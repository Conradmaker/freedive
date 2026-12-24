import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STT_MODELS, sttModelFor, sttModelInfo, WHISPER_BASE, type SttModel } from '@shared/stt-models'
import { BANDS, fbank } from '../../src/main/audio/fbank'
import { downloadSmallModel, openSmallModel, type Runtime } from '../../src/main/audio/small-speech'
import { inspectSttModelCache, LocalStt, type SttPipelineLoader } from '../../src/main/audio/stt'

let dir: string
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'freedive-small-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const SENSE = 'onnx-community/SenseVoiceSmall-ONNX'
const REAZON = 'reazon-research/reazonspeech-k2-v2'
const INDIC = 'onnx-community/indicwav2vec-hindi-ONNX'
const tone = (hz: number, seconds = 1): Float32Array => Float32Array.from({ length: 16000 * seconds }, (_, i) => 0.3 * Math.sin((2 * Math.PI * hz * i) / 16000))
const put = (path: string, text: string): void => {
  mkdirSync(dirname(join(dir, path)), { recursive: true })
  writeFileSync(join(dir, path), text)
}

describe('which model hears a language (TASK-87)', () => {
  it('takes the one that was best for it, and Whisper for the rest', () => {
    expect(['ko', 'en', 'zh', 'ja', 'hi', 'fr', undefined].map((l) => sttModelFor('auto', l))).toEqual([SENSE, SENSE, SENSE, REAZON, INDIC, WHISPER_BASE, WHISPER_BASE])
  })

  it('keeps a picked model for the languages it knows, and takes the best one for others', () => {
    expect(sttModelFor(SENSE, 'ja')).toBe(SENSE)
    expect(sttModelFor(REAZON, 'ko')).toBe(SENSE)
    expect(sttModelFor('Xenova/whisper-small', 'ko')).toBe('Xenova/whisper-small')
    expect(sttModelFor('somebody/else', 'ko')).toBe('somebody/else')
  })

  it('names a version and the exact file for everything it downloads itself, each smaller than Whisper base', () => {
    for (const model of STT_MODELS.filter((m) => m.kind !== 'whisper')) {
      expect(model.commit).toMatch(/^[0-9a-f]{40}$/)
      expect(model.files!.every((file) => /^[0-9a-f]{64}$/.test(file.sha256))).toBe(true)
      const mb = model.files!.reduce((sum, file) => sum + file.bytes, 0) / 1e6
      expect(Math.abs(mb - model.mb)).toBeLessThan(1)
      expect(mb).toBeLessThan(sttModelInfo(WHISPER_BASE)!.mb)
    }
  })
})

describe('the sound picture', () => {
  it('puts a low tone in a low band and a high one in a high band', () => {
    const loudest = (hz: number): number => {
      const { data } = fbank(tone(hz), { window: 'povey', high: 7600, whole: false, scale: 1 })
      const frame = data.subarray(50 * BANDS, 51 * BANDS)
      return frame.indexOf(Math.max(...frame))
    }
    expect(loudest(300)).toBeGreaterThan(5)
    expect(loudest(300)).toBeLessThan(20)
    expect(loudest(4000)).toBeGreaterThan(55)
  })

  it('counts frames as Kaldi does', () => {
    expect(fbank(tone(200), { window: 'hamming', high: 8000, whole: true, scale: 32768 }).frames).toBe(98)
    expect(fbank(tone(200), { window: 'povey', high: 7600, whole: false, scale: 1 }).frames).toBe(100)
    expect(fbank(new Float32Array(100), { window: 'hamming', high: 8000, whole: true, scale: 32768 }).frames).toBe(0)
  })
})

/** Answers with one token per step, as if the model had been that sure of them. */
function fake(answer: (inputs: Record<string, { data: ArrayLike<number | bigint>; dims: readonly number[] }>, file: string) => Record<string, unknown>): Runtime {
  return {
    Tensor: class {
      constructor(readonly type: string, readonly data: unknown, readonly dims: number[]) {}
    } as never,
    InferenceSession: { create: async (file: string) => ({ run: async (inputs: never) => answer(inputs, file) }) as never }
  }
}
const logits = (tokens: number[], width: number): { data: Float32Array; dims: number[] } => {
  const data = new Float32Array(tokens.length * width)
  tokens.forEach((token, i) => (data[i * width + token] = 1))
  return { data, dims: [1, tokens.length, width] }
}

describe('small models at work', () => {
  const PIECES = ['<unk>', '<|ko|>', '<|en|>', '<|ja|>', '▁피그마', '▁열어', '줘', '.', '▁open']
  function sense(heardFirst: number): { ort: Runtime; asked: number[] } {
    put('config.json', JSON.stringify({ lid_dict: { auto: 0, en: 4, ko: 12, ja: 11 }, textnorm_dict: { withitn: 14 } }))
    put('preprocessor_config.json', JSON.stringify({ lfr_m: 7, lfr_n: 6, cmvn_shift: new Array(560).fill(0), cmvn_scale: new Array(560).fill(1) }))
    put('tokenizer.json', JSON.stringify({ model: { vocab: PIECES.map((p) => [p, 0]) } }))
    const asked: number[] = []
    return {
      asked,
      ort: fake((inputs) => {
        const as = Number(inputs['language']!.data[0])
        asked.push(as)
        return { logits: as === 12 ? logits([1, 4, 4, 0, 5, 6, 7], 9) : logits([heardFirst, 8, 0, 4], 9) }
      })
    }
  }

  it('SenseVoice: joins the pieces, drops its own marks and repeats, in the language it is told', async () => {
    const { ort, asked } = sense(3)
    const read = await openSmallModel(sttModelInfo(SENSE)!, dir, ort)
    expect(await read(tone(300), 16000, { language: 'ko' })).toBe('피그마 열어줘.')
    expect(asked).toEqual([12])
  })

  it('SenseVoice: with only the computer’s language to go by, English is taken as it is and a third language read again', async () => {
    const english = sense(2)
    expect(await (await openSmallModel(sttModelInfo(SENSE)!, dir, english.ort))(tone(300), 16000, { language: 'ko', guessed: true })).toBe('open 피그마')
    expect(english.asked).toEqual([0])
    const japanese = sense(3)
    expect(await (await openSmallModel(sttModelInfo(SENSE)!, dir, japanese.ort))(tone(300), 16000, { language: 'ko', guessed: true })).toBe('피그마 열어줘.')
    expect(japanese.asked).toEqual([0, 12])
  })

  it('ReazonSpeech: adds a letter only where one is heard, knowing the two before it', async () => {
    put('tokens.txt', '<blk>\t0\n設\t1\n定\t2\n<unk>\t3\n')
    const before: number[][] = []
    const steps = [0, 1, 0, 3, 2]
    let step = 0
    const ort = fake((inputs, file) => {
      if (file.includes('encoder')) return { encoder_out: { data: new Float32Array(5 * 4), dims: [1, 5, 4] } }
      if (file.includes('decoder')) {
        before.push(Array.from(inputs['y']!.data, Number))
        return { decoder_out: {} }
      }
      return { logit: { data: logits([steps[step++]!], 4).data, dims: [1, 4] } }
    })
    expect(await (await openSmallModel(sttModelInfo(REAZON)!, dir, ort))(tone(300), 16000, {})).toBe('設定')
    expect(before).toEqual([[-1, 0], [0, 1], [1, 2]])
  })

  it('IndicWav2Vec: letters, with its bar as the space; a click of sound is nothing', async () => {
    put('vocab.json', JSON.stringify({ '<pad>': 0, '|': 1, 'क': 2, 'र': 3, 'ो': 4 }))
    const read = await openSmallModel(sttModelInfo(INDIC)!, dir, fake(() => ({ logits: logits([2, 0, 3, 4, 1, 1, 2], 5) })))
    expect(await read(tone(300), 16000, {})).toBe('करो क')
    expect(await read(new Float32Array(100), 16000, {})).toBe('')
  })

  it('cuts more than half a minute where it is quiet', async () => {
    put('vocab.json', JSON.stringify({ '<pad>': 0, 'क': 1 }))
    const lengths: number[] = []
    const read = await openSmallModel(sttModelInfo(INDIC)!, dir, fake((inputs) => {
      lengths.push(inputs['input_values']!.dims[1]!)
      return { logits: logits([1], 2) }
    }))
    const long = tone(300, 40)
    long.fill(0, 22 * 16000, 22.5 * 16000)
    expect(await read(long, 16000, {})).toBe('क क')
    expect(lengths[0]! / 16000).toBeGreaterThan(21.9)
    expect(lengths[0]! / 16000).toBeLessThan(22.6)
    expect(lengths[0]! + lengths[1]!).toBe(long.length)
  })
})

describe('downloading them', () => {
  const body = 'a model'
  const sha = createHash('sha256').update(body).digest('hex')
  const model = (sha256 = sha): SttModel => ({ id: 'a/b', name: 'B', mb: 1, kind: 'wav2vec2', commit: 'c'.repeat(40), files: [{ path: 'onnx/m.onnx', bytes: body.length, sha256 }] })

  it('asks for the measured version, says how far it is, and does not fetch it twice', async () => {
    const get = vi.fn(async () => new Response(body))
    const seen: string[] = []
    await downloadSmallModel(model(), dir, (e) => seen.push(`${e.status} ${e.file} ${e.loaded}/${e.total}`), get as never)
    expect(get).toHaveBeenCalledWith(`https://huggingface.co/a/b/resolve/${'c'.repeat(40)}/onnx/m.onnx`)
    expect(readFileSync(join(dir, 'onnx/m.onnx'), 'utf8')).toBe(body)
    expect(seen).toEqual(['progress onnx/m.onnx 7/7', 'done onnx/m.onnx 7/7'])
    await downloadSmallModel(model(), dir, undefined, get as never)
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('keeps nothing of a file that is not the measured one, or did not come', async () => {
    await expect(downloadSmallModel(model('0'.repeat(64)), dir, undefined, (async () => new Response(body)) as never)).rejects.toThrow('not the file that was expected')
    await expect(downloadSmallModel(model(), dir, undefined, (async () => new Response('', { status: 503 })) as never)).rejects.toThrow('503')
    expect(readdirSync(join(dir, 'onnx'))).toEqual([])
  })
})

describe('LocalStt with them', () => {
  const whisperIsHere = (): void => {
    const at = join(dir, WHISPER_BASE)
    mkdirSync(join(at, 'onnx'), { recursive: true })
    for (const file of ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'preprocessor_config.json']) writeFileSync(join(at, file), '{"a":1}')
    for (const file of ['encoder_model.onnx', 'decoder_model_merged.onnx']) writeFileSync(join(at, 'onnx', file), 'x')
  }
  const loader = (): ReturnType<typeof vi.fn<SttPipelineLoader>> => vi.fn<SttPipelineLoader>(async (model) => async () => model)
  const pcm = new Int16Array(1600).fill(900)

  it('is missing until every file is there at its full size', () => {
    expect(inspectSttModelCache(INDIC, dir).state).toBe('missing')
    mkdirSync(join(dir, INDIC, 'onnx'), { recursive: true })
    writeFileSync(join(dir, INDIC, 'vocab.json'), 'x'.repeat(880))
    expect(inspectSttModelCache(INDIC, dir)).toMatchObject({ state: 'incomplete', missing: ['onnx/model_q4f16.onnx'] })
    writeFileSync(join(dir, INDIC, 'onnx/model_q4f16.onnx'), 'half')
    expect(inspectSttModelCache(INDIC, dir)).toMatchObject({ state: 'corrupt', corrupt: ['onnx/model_q4f16.onnx'] })
  })

  it('goes on with a Whisper that is already here, without asking for a download', async () => {
    whisperIsHere()
    const load = loader()
    const stt = new LocalStt({ language: 'ko', cacheDir: dir, loadPipeline: load })
    stt.warm()
    expect(await stt.transcribe(pcm, 16000)).toBe(WHISPER_BASE)
    expect(load.mock.calls.map(([model]) => model)).toEqual([WHISPER_BASE])
  })

  it('with downloads allowed, fetches the better one behind it and changes over', async () => {
    whisperIsHere()
    let arrive = (): void => undefined
    const load = vi.fn<SttPipelineLoader>(async (model) => {
      if (model === SENSE) await new Promise<void>((done) => (arrive = done))
      return async () => model
    })
    const stt = new LocalStt({ language: 'ko', cacheDir: dir, consent: true, loadPipeline: load })
    stt.warm()
    stt.warm()
    expect(await stt.transcribe(pcm, 16000)).toBe(WHISPER_BASE)
    arrive()
    await vi.waitFor(async () => expect(await stt.transcribe(pcm, 16000)).toBe(SENSE))
    expect(load.mock.calls.map(([model]) => model).sort()).toEqual([WHISPER_BASE, SENSE].sort())
  })

  it('is not left loading when the better one is ready before Whisper is', async () => {
    whisperIsHere()
    let late = (): void => undefined
    const load = vi.fn<SttPipelineLoader>(async (model) => {
      if (model === WHISPER_BASE) await new Promise<void>((done) => (late = done))
      return async () => model
    })
    const stt = new LocalStt({ language: 'ko', cacheDir: dir, consent: true, loadPipeline: load })
    stt.warm()
    await vi.waitFor(() => expect(stt.currentModel).toBe(SENSE))
    late()
    await new Promise((done) => setTimeout(done, 5))
    expect(await stt.transcribe(pcm, 16000)).toBe(SENSE)
    expect(stt.cacheStatus().loading).toBe(false)
  })

  it('changes model with the language', async () => {
    const stt = new LocalStt({ language: 'ko', cacheDir: dir, consent: true, loadPipeline: loader() })
    expect(await stt.transcribe(pcm, 16000)).toBe(SENSE)
    stt.updateOptions({ language: 'ja' })
    expect(await stt.transcribe(pcm, 16000)).toBe(REAZON)
  })

  it('tells the model when the language is only the computer’s', async () => {
    const seen: unknown[] = []
    const stt = new LocalStt({ language: 'auto', osLocale: 'ko-KR', cacheDir: dir, consent: true, loadPipeline: async () => async (_pcm, _rate, options) => (seen.push(options), '') })
    await stt.transcribe(pcm, 16000)
    stt.updateOptions({ language: 'ko' })
    await stt.transcribe(pcm, 16000)
    expect(seen).toEqual([{ language: 'ko', guessed: true }, { language: 'ko', guessed: false }])
  })
})
