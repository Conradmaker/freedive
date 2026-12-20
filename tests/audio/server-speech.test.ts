import { describe, expect, it } from 'vitest'
import { LocalStt } from '../../src/main/audio/stt'
import { ServerSpeech, transcriptionLanguage, wavFile } from '../../src/main/audio/server-speech'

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

  it('LocalStt asks the server first with engine "server", then this Mac when it cannot', async () => {
    const calls: string[] = []
    const server = { available: true, warm: () => undefined, transcribe: async () => { calls.push('server'); return null } }
    const onDevice = { available: true, warm: () => undefined, transcribe: async () => { calls.push('apple'); return '애플' } }
    const stt = new LocalStt({ language: 'ko', engine: 'server', server, onDevice, consent: true })
    expect(await stt.transcribe(new Int16Array(1600), 16000)).toBe('애플')
    expect(calls).toEqual(['server', 'apple'])
    stt.updateOptions({ engine: 'auto' })
    await stt.transcribe(new Int16Array(1600), 16000)
    expect(calls).toEqual(['server', 'apple', 'apple'])
  })
})
