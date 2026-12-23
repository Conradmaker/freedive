import { describe, expect, it } from 'vitest'
import { ServerTts } from '../../src/main/audio/server-speech'
import { TieredTts, type Tts } from '../../src/main/audio/tts'

function streamOf(chunks: number[][], hold = false): ReadableStream<Uint8Array> {
  return new ReadableStream({
    async pull(controller) {
      const next = chunks.shift()
      if (next) controller.enqueue(new Uint8Array(next))
      else if (!hold) controller.close()
      else await new Promise(() => undefined)
    }
  })
}

describe('speaking through a speech server (/v1/audio/speech)', () => {
  it('asks for PCM with the model and voice, and plays each piece in whole 16-bit samples as it streams', async () => {
    const seen: Array<{ url: string; body: Record<string, unknown>; auth?: string }> = []
    const played: number[] = []
    const tts = new ServerTts({
      baseUrl: 'http://127.0.0.1:8880/v1/',
      model: 'kokoro',
      voice: 'af_heart',
      apiKey: 'local',
      fetchImpl: (async (url: string, init: RequestInit) => {
        seen.push({ url, body: JSON.parse(String(init.body)), auth: (init.headers as Record<string, string>).authorization })
        return new Response(streamOf([[1, 2, 3], [4, 5, 6, 7], [8]]), { status: 200 })
      }) as unknown as typeof fetch,
      onAudioChunk: (pcm) => played.push(pcm.byteLength)
    })
    expect(await tts.speak('Opened Settings.')).toBe(true)
    expect(seen[0]).toMatchObject({
      url: 'http://127.0.0.1:8880/v1/audio/speech',
      body: { model: 'kokoro', voice: 'af_heart', input: 'Opened Settings.', response_format: 'pcm' },
      auth: 'Bearer local'
    })
    expect(played).toEqual([2, 4, 2])
  })

  it('stops at once on barge-in, and says no audio came when the server fails', async () => {
    let aborted = false
    const tts = new ServerTts({
      baseUrl: 'http://127.0.0.1:8880/v1',
      model: 'kokoro',
      voice: 'af_heart',
      fetchImpl: (async (_url: string, init: RequestInit) => {
        init.signal?.addEventListener('abort', () => {
          aborted = true
        })
        return new Response(streamOf([[1, 2]], true), { status: 200 })
      }) as unknown as typeof fetch
    })
    const speaking = tts.speak('A long answer')
    await new Promise((resolve) => setTimeout(resolve, 10))
    await tts.stop()
    await speaking
    expect(aborted).toBe(true)
    const failing = new ServerTts({
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini-tts',
      voice: 'marin',
      fetchImpl: (async () => new Response('{}', { status: 401 })) as unknown as typeof fetch
    })
    expect(await failing.speak('Hello')).toBe(false)
  })

  it("lets this Mac's voice read the sentence when the server gives no audio", async () => {
    const spoken: string[] = []
    const platform: Tts = { available: true, backend: 'say', speak: async (text) => spoken.push(text), stop: async () => undefined }
    const server = new ServerTts({
      baseUrl: 'http://127.0.0.1:8880/v1',
      model: 'kokoro',
      voice: 'af_heart',
      fetchImpl: (async () => {
        throw new Error('ECONNREFUSED')
      }) as unknown as typeof fetch
    })
    await new TieredTts({ platform, cloud: server }).speak('Done.')
    expect(spoken).toEqual(['Done.'])
  })
})
