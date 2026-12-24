import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { InferenceSession, Tensor } from 'onnxruntime-node'
import type { SttModel } from '@shared/stt-models'
import { BANDS, fbank } from './fbank'
import type { SttProgressEvent, Transcriber } from './stt'

/** The parts of onnxruntime-node used here: the runtime transformers.js already brings along. */
export interface Runtime {
  InferenceSession: { create(path: string, options?: InferenceSession.SessionOptions): Promise<Pick<InferenceSession, 'run'>> }
  Tensor: new (type: 'float32' | 'int64', data: Float32Array | BigInt64Array, dims: number[]) => Tensor
}
const runtime = async (): Promise<Runtime> => {
  const ort = await import('onnxruntime-node')
  return (('default' in ort ? ort.default : ort) as unknown) as Runtime
}
const OPTIONS: InferenceSession.SessionOptions = { intraOpNumThreads: 4, interOpNumThreads: 1, logSeverityLevel: 3 }

const RATE = 16000
/** These models hear about 30 s at once. A longer one is cut where it is quietest in the last third. */
const WINDOW = 28 * RATE

function windows(pcm: Float32Array): Float32Array[] {
  const parts: Float32Array[] = []
  let from = 0
  while (pcm.length - from > WINDOW) {
    let quietest = Infinity
    let cut = from + WINDOW
    for (let at = from + Math.floor((WINDOW * 2) / 3); at + 1600 <= from + WINDOW; at += 800) {
      let sum = 0
      for (let i = at; i < at + 1600; i++) sum += pcm[i]! ** 2
      if (sum < quietest) [quietest, cut] = [sum, at + 800]
    }
    parts.push(pcm.subarray(from, cut))
    from = cut
  }
  parts.push(pcm.subarray(from))
  return parts
}

const ids = (values: number[], ort: Runtime, dims = [values.length]): Tensor => new ort.Tensor('int64', BigInt64Array.from(values, BigInt), dims)
/** Marks a model writes about the sound rather than words: `<blk>`, `<|ko|>`, `<unk>`. */
const isMark = (piece: string | undefined): boolean => piece === undefined || /^<.*>$/.test(piece)
const written = (pieces: string[]): string => pieces.join('').replace(/[▁|]/g, ' ').replace(/\s+/g, ' ').trim()

function highest(scores: Float32Array, from: number, count: number): number {
  let best = 0
  for (let i = 1; i < count; i++) if (scores[from + i]! > scores[from + best]!) best = i
  return best
}
/** One guess per step; the same one twice in a row is one letter, and 0 is none. */
function ctc(logits: Tensor, pieces: string[]): string {
  const [, steps, width] = logits.dims as [number, number, number]
  const said: string[] = []
  let last = 0
  for (let step = 0; step < steps; step++) {
    const next = highest(logits.data as Float32Array, step * width, width)
    if (next !== last && next !== 0 && !isMark(pieces[next])) said.push(pieces[next]!)
    last = next
  }
  return written(said)
}

/** Zipformer transducers from k2 (ReazonSpeech): the encoder once, then one small step per 40 ms of sound. */
async function transducer(dir: string, ort: Runtime): Promise<Transcriber> {
  const open = (file: string): Promise<Pick<InferenceSession, 'run'>> => ort.InferenceSession.create(join(dir, `${file}.onnx`), OPTIONS)
  const [encoder, decoder, joiner] = await Promise.all([open('encoder-epoch-99-avg-1.int8'), open('decoder-epoch-99-avg-1'), open('joiner-epoch-99-avg-1.int8')])
  const pieces: string[] = []
  for (const line of readFileSync(join(dir, 'tokens.txt'), 'utf8').split('\n')) {
    const [, piece, id] = /^(.*)[ \t](\d+)\s*$/.exec(line) ?? []
    if (id !== undefined) pieces[Number(id)] = piece!
  }
  return async (pcm) => {
    const { data, frames } = fbank(pcm, { window: 'povey', high: 7600, whole: false, scale: 1 })
    if (frames < 20) return ''
    const { encoder_out: heard } = await encoder.run({ x: new ort.Tensor('float32', data, [1, frames, BANDS]), x_lens: ids([frames], ort) })
    const [, steps, width] = heard!.dims as [number, number, number]
    const said = [-1, 0]
    const soFar = async (): Promise<Tensor> => (await decoder.run({ y: ids(said.slice(-2), ort, [1, 2]) }))['decoder_out']!
    let context = await soFar()
    for (let step = 0; step < steps; step++) {
      const now = new ort.Tensor('float32', (heard!.data as Float32Array).subarray(step * width, (step + 1) * width), [1, width])
      const { logit } = await joiner.run({ encoder_out: now, decoder_out: context })
      const next = highest(logit!.data as Float32Array, 0, logit!.dims[1]!)
      if (isMark(pieces[next])) continue
      said.push(next)
      context = await soFar()
    }
    return written(said.slice(2).map((id) => pieces[id]!))
  }
}

/**
 * SenseVoice Small: the whole sentence in one step. With only the computer's language to go by, it says itself which
 * one it heard ("open Figma" on a Korean computer), and is told when that is neither the computer's nor English.
 */
async function senseVoice(dir: string, ort: Runtime): Promise<Transcriber> {
  const json = (name: string): unknown => JSON.parse(readFileSync(join(dir, name), 'utf8'))
  const { lid_dict: languages, textnorm_dict: marks } = json('config.json') as { lid_dict: Record<string, number>; textnorm_dict: { withitn: number } }
  const { lfr_m: wide, lfr_n: on, cmvn_shift: shift, cmvn_scale: scale } = json('preprocessor_config.json') as { cmvn_shift: number[]; cmvn_scale: number[]; lfr_m: number; lfr_n: number }
  const pieces = (json('tokenizer.json') as { model: { vocab: Array<[string, number]> } }).model.vocab.map(([piece]) => piece)
  const session = await ort.InferenceSession.create(join(dir, 'onnx', 'model_int8.onnx'), OPTIONS)
  return async (pcm, _rate, { language, guessed }) => {
    const { data, frames } = fbank(pcm, { window: 'hamming', high: 8000, whole: true, scale: 32768 })
    if (frames === 0) return ''
    // Seven frames side by side, moving on six at a time; the ends repeat the outermost frame.
    const steps = Math.ceil(frames / on)
    const size = wide * BANDS
    const input = new Float32Array(steps * size)
    for (let step = 0; step < steps; step++) {
      for (let at = 0; at < size; at++) {
        const frame = Math.min(frames - 1, Math.max(0, step * on + Math.floor(at / BANDS) - (wide - 1) / 2))
        input[step * size + at] = (data[frame * BANDS + (at % BANDS)]! + shift[at]!) * scale[at]!
      }
    }
    const read = async (as: string): Promise<Tensor> => {
      const { logits } = await session.run({
        input_features: new ort.Tensor('float32', input, [1, steps, size]),
        attention_mask: ids(new Array<number>(steps).fill(1), ort, [1, steps]),
        language: ids([languages[as] ?? languages['auto']!], ort),
        textnorm: ids([marks.withitn], ort)
      })
      return logits!
    }
    if (!guessed || !language) return ctc(await read(language ?? 'auto'), pieces)
    const logits = await read('auto')
    const heard = pieces[highest(logits.data as Float32Array, 0, logits.dims[2]!)]
    return ctc(heard === '<|en|>' || heard === `<|${language}|>` ? logits : await read(language), pieces)
  }
}

/** IndicWav2Vec: reads the sound itself, letter by letter. */
async function wav2vec2(dir: string, ort: Runtime): Promise<Transcriber> {
  const pieces: string[] = []
  for (const [piece, id] of Object.entries(JSON.parse(readFileSync(join(dir, 'vocab.json'), 'utf8')) as Record<string, number>)) pieces[id] = piece
  const session = await ort.InferenceSession.create(join(dir, 'onnx', 'model_q4f16.onnx'), OPTIONS)
  return async (pcm) => {
    if (pcm.length < 1600) return ''
    let mean = 0
    for (const v of pcm) mean += v
    mean /= pcm.length
    let spread = 0
    for (const v of pcm) spread += (v - mean) ** 2
    spread = Math.sqrt(spread / pcm.length + 1e-7)
    const { logits } = await session.run({
      input_values: new ort.Tensor('float32', pcm.map((v) => (v - mean) / spread), [1, pcm.length]),
      attention_mask: ids(new Array<number>(pcm.length).fill(1), ort, [1, pcm.length])
    })
    return ctc(logits!, pieces)
  }
}

const OPENS = { transducer, sensevoice: senseVoice, wav2vec2 }

async function hash(file: string): Promise<string> {
  const sum = createHash('sha256')
  for await (const chunk of createReadStream(file)) sum.update(chunk as Buffer)
  return sum.digest('hex')
}

/** Fetch what is missing, at the measured version, and keep a file only when it is the very one that was measured. */
export async function downloadSmallModel(model: SttModel, dir: string, onProgress?: (event: SttProgressEvent) => void, get: typeof fetch = fetch): Promise<void> {
  for (const { path, bytes, sha256 } of model.files ?? []) {
    const file = join(dir, path)
    if (existsSync(file) && statSync(file).size === bytes) continue
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    const part = `${file}.part`
    const report = (status: string, loaded: number): void => onProgress?.({ status, file: path, loaded, total: bytes })
    try {
      const answer = await get(`https://huggingface.co/${model.id}/resolve/${model.commit}/${path}`)
      if (!answer.ok || !answer.body) throw new Error(`${model.name}: ${path} did not download (${answer.status}).`)
      let loaded = 0
      const count = new Transform({
        transform(chunk: Buffer, _encoding, done) {
          loaded += chunk.length
          report('progress', loaded)
          done(null, chunk)
        }
      })
      await pipeline(Readable.fromWeb(answer.body as never), count, createWriteStream(part))
      if ((await hash(part)) !== sha256) throw new Error(`${model.name}: ${path} is not the file that was expected.`)
      renameSync(part, file)
      report('done', bytes)
    } finally {
      rmSync(part, { force: true })
    }
  }
}

export async function openSmallModel(model: SttModel, dir: string, ort?: Runtime): Promise<Transcriber> {
  const read = await OPENS[model.kind as keyof typeof OPENS](dir, ort ?? (await runtime()))
  return async (pcm, rate, options) => {
    const said: string[] = []
    for (const part of windows(pcm)) said.push(await read(part, rate, options))
    return said.filter(Boolean).join(' ')
  }
}
