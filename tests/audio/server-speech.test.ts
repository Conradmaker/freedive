import { describe, expect, it } from 'vitest'
import { LocalStt } from '../../src/main/audio/stt'
import { ServerSpeech, transcriptionLanguage, wavFile } from '../../src/main/audio/server-speech'
import { STT_SERVICES, sttModel, sttService, sttWeakAt } from '../../src/shared/stt-services'
import type { Heard } from '../../src/main/audio/apple-speech'

function fakeFetch(status: number, body: unknown, seen: Array<{ url: string; init: RequestInit }>): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    seen.push({ url, init })
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch
}

describe('transcription server (OpenAI, Groq, whisper.cpp, speaches)', () => {
  it('posts a WAV to /audio/transcriptions with the model, the language code and the key in a header', async () => {
    const seen: Array<{ url: string; init: RequestInit }> = []
    const server = new ServerSpeech({ baseUrl: 'https://api.groq.com/openai/v1/', model: 'whisper-large-v3-turbo', apiKey: 'gk', fetchImpl: fakeFetch(200, { text: ' 로그인 눌러줘 ' }, seen) })
    expect(await server.transcribe(new Int16Array(1600), 'ko-KR')).toBe('로그인 눌러줘')
    expect(seen[0]!.url).toBe('https://api.groq.com/openai/v1/audio/transcriptions')
    expect((seen[0]!.init.headers as Record<string, string>).authorization).toBe('Bearer gk')
    const form = seen[0]!.init.body as FormData
    expect(form.get('model')).toBe('whisper-large-v3-turbo')
    expect(form.get('language')).toBe('ko')
    const file = form.get('file') as Blob
    expect(file.size).toBe(44 + 3200)
  })

  it('answers null when it cannot, and stops asking a server that refused the key', async () => {
    const refused = new ServerSpeech({ baseUrl: 'http://127.0.0.1:8080/v1', model: 'whisper-1', fetchImpl: fakeFetch(401, {}, []) })
    expect(await refused.transcribe(new Int16Array(160), 'en')).toBeNull()
    expect(refused.available).toBe(false)
    const busy = new ServerSpeech({ baseUrl: 'http://127.0.0.1:8080/v1', model: 'whisper-1', fetchImpl: fakeFetch(503, {}, []) })
    expect(await busy.transcribe(new Int16Array(160), 'en')).toBeNull()
    expect(busy.available).toBe(true)
  })

  it('makes a valid 16 kHz mono WAV and ISO language codes', () => {
    const wav = wavFile(new Int16Array([1, -1]))
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF')
    expect(wav.readUInt32LE(24)).toBe(16000)
    expect(wav.byteLength).toBe(48)
    expect(transcriptionLanguage('auto')).toBeUndefined()
    expect(transcriptionLanguage('zh_CN')).toBe('zh')
  })
})

describe('the services a person already uses', () => {
  const ask = async (id: string, status = 200, body: unknown = { text: '로그인 눌러줘' }) => {
    const seen: Array<{ url: string; init: RequestInit }> = []
    const service = sttService(id)
    const speech = new ServerSpeech({ baseUrl: service.baseUrl, model: service.model, service, apiKey: 'k', fetchImpl: fakeFetch(status, body, seen) })
    return { text: await speech.transcribe(new Int16Array(1600), 'ko-KR'), ...seen[0]!, form: seen[0]!.init.body as FormData }
  }

  it('asks each one the way its documentation says', async () => {
    const openai = await ask('openai')
    expect(openai.url).toBe('https://api.openai.com/v1/audio/transcriptions')
    expect(openai.form.get('model')).toBe('gpt-transcribe')
    // `languages` replaced `language`; both at once are refused.
    expect([openai.form.get('languages[]'), openai.form.get('language'), openai.form.get('temperature')]).toEqual(['ko', null, null])
    const xai = await ask('xai')
    expect(xai.url).toBe('https://api.x.ai/v1/stt')
    expect([...xai.form.keys()].at(-1)).toBe('file')
    expect((await ask('zai')).form.get('language')).toBeNull()
    const groq = await ask('groq')
    expect([groq.form.get('language'), groq.form.get('temperature')]).toEqual(['ko', '0'])
  })

  it('reads the closing event of the Step Plan', async () => {
    const seen: Array<{ url: string; init: RequestInit }> = []
    const answers = (stream: string) =>
      new ServerSpeech({
        ...sttService('step'),
        service: sttService('step'),
        apiKey: 'k',
        fetchImpl: (async (url: string, init: RequestInit) => (seen.push({ url, init }), new Response(stream))) as unknown as typeof fetch
      }).transcribe(new Int16Array(1600), 'en-US')
    const delta = 'data: {"type":"transcript.text.delta","delta":"Open"}\n\n'
    expect(await answers(`${delta}data: {"type":"transcript.text.done","text":"Open settings."}\n\ndata: [DONE]\n`)).toBe('Open settings.')
    expect(await answers(`${delta}data: {"type":"error","message":"no"}\n`)).toBeNull()
    expect(seen[0]!.url).toBe('https://api.stepfun.ai/step_plan/v1/audio/asr/sse')
    const body = JSON.parse(seen[0]!.init.body as string) as { audio: { data: string; input: { transcription: unknown } } }
    expect(body.audio.input.transcription).toEqual({ model: 'stepaudio-2.5-asr', language: 'en', enable_itn: true })
    expect(Buffer.from(body.audio.data, 'base64').toString('ascii', 0, 4)).toBe('RIFF')
  })

  it('knows who is poor at a language, and what follows a model that ends', () => {
    expect(sttWeakAt(sttService('step'), 'ko-KR')).toBe(true)
    expect(sttWeakAt(sttService('step'), 'ja')).toBe(false)
    expect(sttWeakAt(sttService('step'), 'auto')).toBe(false)
    expect(sttWeakAt(sttService('openai'), 'ko')).toBe(false)
    expect(sttModel(sttService('openai'), 'gpt-4o-mini-transcribe')).toBe('gpt-transcribe')
    expect(sttModel(sttService('custom'), 'whisper-1')).toBe('whisper-1')
    expect(new Set(STT_SERVICES.map((service) => service.id)).size).toBe(STT_SERVICES.length)
  })
})

describe('this Mac first, the service for what it is unsure of', () => {
  function pair(apple: Heard | null, service: string | null, when?: 'doubt' | 'always') {
    const asked: string[] = []
    const stt = new LocalStt({
      language: 'ko',
      engine: 'server',
      ...(when ? { serverWhen: when } : {}),
      server: { available: true, warm: () => undefined, transcribe: async (_pcm, _language, waitMs) => (asked.push(`service ${waitMs ?? '-'}`), service) },
      onDevice: { available: true, warm: () => undefined, transcribe: async () => apple?.text ?? null, hear: async () => (asked.push('mac'), apple) },
      consent: true
    })
    return { stt, asked, hear: (finished = true, meant = false) => stt.hear(new Int16Array(1600), 16000, finished, meant) }
  }

  it('does not wait for a service when it is sure', async () => {
    const sure = pair({ text: '아니 별표 말고 하트로 해줘', sure: 0.93 }, 'x')
    expect(await sure.hear()).toEqual({ text: '아니 별표 말고 하트로 해줘', sure: 0.93 })
    expect(sure.asked).toEqual(['mac'])
  })

  it('takes the better words for the same sentence, and trusts them', async () => {
    const h = pair({ text: '아니 별표 말고 파트로 해줘', sure: 0.78 }, '아니 별표 말고 하트로 해 줘.')
    // What this Mac heard stays as another reading of it (TASK-98).
    expect(await h.hear()).toEqual({ text: '아니 별표 말고 하트로 해 줘.', sure: 0.88, others: ['아니 별표 말고 파트로 해줘'] })
    expect(h.asked).toEqual(['mac', 'service 1500'])
  })

  it('does not trust a song because it is written out neatly', async () => {
    const h = pair({ text: '사랑은 어디에 있나', sure: 0.66 }, '오늘 밤 네 곁에 머물러 있을게')
    expect((await h.hear()).sure).toBe(0.66)
  })

  it('sends nothing of the words on their way, the talk of the room or a stop', async () => {
    const h = pair({ text: '아니 별표', sure: 0.7 }, 'x')
    await h.hear(false)
    const room = pair({ text: '여보세요 어디', sure: 0.4 }, 'x')
    await room.hear()
    const stop = pair({ text: '그만해', sure: 0.72 }, 'x', 'always')
    await stop.hear()
    expect([...h.asked, ...room.asked, ...stop.asked]).toEqual(['mac', 'mac', 'mac'])
    // With the button held it is for Freedive, however doubtful.
    await room.hear(true, true)
    expect(room.asked.at(-1)).toBe('service 1500')
  })

  it('keeps its own words when the service is late or says nothing', async () => {
    for (const nothing of [null, '']) expect(await pair({ text: '파트로 해줘', sure: 0.78 }, nothing).hear()).toEqual({ text: '파트로 해줘', sure: 0.78 })
  })

  it('asks for every finished sentence when told to, and for all of them where this Mac cannot', async () => {
    const always = pair({ text: '설정 열어줘', sure: 0.97 }, '설정 열어 줘.', 'always')
    expect(await always.hear()).toEqual({ text: '설정 열어 줘.', sure: 0.97, others: ['설정 열어줘'] })
    const without = pair(null, '설정 열어 줘.')
    expect(await without.hear()).toEqual({ text: '설정 열어 줘.' })
    expect(without.asked).toEqual(['mac', 'service -'])
    // Reading ahead stays free, so the quick endings stay.
    expect(always.stt.quickAndFree).toBe(true)
  })
})
