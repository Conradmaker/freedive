import { describe, expect, it, vi } from 'vitest'
import { AudioController } from '../../src/main/audio/audio-controller'
import {
  DEFAULT_STT_MODEL,
  LocalStt,
  STT_MODEL_OPTIONS,
  resolveSttLanguage
} from '../../src/main/audio/stt'
import {
  CloudTts,
  PlatformTts,
  RealtimeAudioArbiter,
  TieredTts,
  type Tts
} from '../../src/main/audio/tts'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

function pcmBase64(samples: Int16Array): string {
  return Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength).toString('base64')
}

function speech(x: number, ms: number, sampleRate = 16000): string {
  const count = Math.round((ms / 1000) * sampleRate)
  const samples = new Int16Array(count)
  for (let i = 0; i < count; i += 1) {
    samples[i] = Math.round(Math.sin((2 * Math.PI * x * i) / sampleRate) * 12000)
  }
  return pcmBase64(samples)
}

describe('STT language resolution', () => {
  it('resolves auto from the OS locale and explicit tags by primary subtag', () => {
    expect(resolveSttLanguage('auto', 'ko-KR')).toBe('ko')
    expect(resolveSttLanguage('auto', 'en-US')).toBe('en')
    expect(resolveSttLanguage('auto', 'fr-FR')).toBe('fr')
    expect(resolveSttLanguage('ja-JP')).toBe('ja')
    expect(resolveSttLanguage('zh-Hans-CN')).toBe('zh')
    expect(resolveSttLanguage('HI')).toBe('hi')
    expect(resolveSttLanguage(undefined, undefined)).toBeUndefined()
    expect(resolveSttLanguage('auto', undefined)).toBeUndefined()
  })

  it('passes the resolved language to the transcriber and defaults to whisper-base', async () => {
    const seen: Array<string | undefined> = []
    const stt = new LocalStt({
      language: 'auto',
      osLocale: 'ko-KR',
      transcriber: async (_pcm, _rate, options) => {
        seen.push(options?.language)
        return '안녕하세요'
      }
    })
    expect(stt.currentModel).toBe(DEFAULT_STT_MODEL)
    expect(DEFAULT_STT_MODEL).toBe('Xenova/whisper-base')
    expect(STT_MODEL_OPTIONS).toContain('Xenova/whisper-tiny')
    expect(STT_MODEL_OPTIONS).toContain('Xenova/whisper-small')
    const text = await stt.transcribe(new Int16Array([100, -100, 100]), 16000)
    expect(text).toBe('안녕하세요')
    expect(seen).toEqual(['ko'])
    expect(stt.resolvedLanguage).toBe('ko')
    expect(stt.cacheStatus()).toMatchObject({ loaded: true, language: 'ko' })
  })

  it('updates language/model at runtime without a restart', async () => {
    const stt = new LocalStt({
      language: 'en',
      transcriber: async () => 'hello'
    })
    stt.updateOptions({ language: 'ja' })
    expect(stt.resolvedLanguage).toBe('ja')
    stt.updateOptions({ model: 'Xenova/whisper-small' })
    expect(stt.currentModel).toBe('Xenova/whisper-small')
  })
})

describe('AudioController partial transcription (~1s)', () => {
  function makeAudio(withPartial: boolean) {
    const settings: FreediveSettings = { ...DEFAULT_SETTINGS }
    const transcripts: string[] = []
    const partials: string[] = []
    let call = 0
    const transcribe = vi.fn(async () => {
      call += 1
      // Partials arrive while the utterance is still short; the final
      // transcription (on release/VAD-end) sees the complete utterance.
      return call === 1 ? 'scroll' : 'scroll down'
    })
    const audio = new AudioController({
      stt: { transcribe } as unknown as LocalStt,
      getSettings: () => settings,
      onTranscript: (text) => {
        transcripts.push(text)
      },
      onPartialTranscript: withPartial
        ? (text) => {
            partials.push(text)
          }
        : undefined
    })
    return { audio, transcripts, partials, transcribe, calls: () => call }
  }

  it('fires partials while speaking and the final on release', async () => {
    const h = makeAudio(true)
    h.audio.holdStart()
    await h.audio.handleChunk(speech(220, 600), 16000)
    await h.audio.handleChunk(speech(220, 600), 16000)
    await vi.waitFor(() => expect(h.partials.length).toBeGreaterThanOrEqual(1))
    expect(h.partials[0]).toBe('scroll')
    h.audio.holdEnd()
    await vi.waitFor(() => expect(h.transcripts).toEqual(['scroll down']))
    void h.calls
  })

  it('costs nothing extra when no partial callback is wired', async () => {
    const h = makeAudio(false)
    h.audio.holdStart()
    await h.audio.handleChunk(speech(220, 1500), 16000)
    expect(h.transcribe).not.toHaveBeenCalled()
    h.audio.holdEnd()
    // The single (first) transcription is the final one here.
    await vi.waitFor(() => expect(h.transcripts).toEqual(['scroll']))
    expect(h.transcribe).toHaveBeenCalledTimes(1)
  })

  it('drops chunks without partials while push-to-talk is not held', async () => {
    const h = makeAudio(true)
    await h.audio.handleChunk(speech(220, 1500), 16000)
    expect(h.partials).toEqual([])
    expect(h.transcribe).not.toHaveBeenCalled()
  })
})

class FakeTts implements Tts {
  readonly available = true
  readonly backend = 'fake'
  spoken: string[] = []
  stops = 0
  async speak(text: string): Promise<void> {
    this.spoken.push(text)
  }
  async stop(): Promise<void> {
    this.stops += 1
  }
}

describe('TTS tiers and barge-in', () => {
  it('platform tier speaks first by default', async () => {
    const platform = new FakeTts()
    const tts = new TieredTts({ platform })
    await tts.speak('hello')
    expect(platform.spoken).toEqual(['hello'])
    expect(tts.activeBackend).toBe('fake')
  })

  it('cloud tier runs only when a cloud instance was supplied (explicit voice pick)', async () => {
    const platform = new FakeTts()
    const chunks: ArrayBuffer[] = []
    const cloud = new CloudTts({
      apiKey: 'sk-test',
      fetchImpl: (async () =>
        new Response(new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array([1, 2, 3, 4]))
            controller.enqueue(new Uint8Array([5, 6]))
            controller.close()
          }
        }))) as unknown as typeof fetch,
      onAudioChunk: (pcm) => chunks.push(pcm)
    })
    // Without an explicit cloud selection the tier is unavailable.
    const noCloud = new TieredTts({ platform })
    await noCloud.speak('hi')
    expect(platform.spoken).toEqual(['hi'])
    // With one supplied (user picked a cloud voice), it streams chunks.
    const tiered = new TieredTts({ platform, cloud })
    await tiered.speak('hello from the cloud')
    expect(chunks.length).toBe(2)
    expect(platform.spoken).toEqual(['hi']) // platform not used for the cloud utterance
  })

  it('cloud speak posts to /audio/speech with the configured voice/model and never leaks the key into state', async () => {
    let seenUrl = ''
    let seenBody = ''
    const cloud = new CloudTts({
      apiKey: 'sk-secret-key',
      voice: 'nova',
      model: 'gpt-4o-mini-tts',
      fetchImpl: (async (url: unknown, init?: { body?: string }) => {
        seenUrl = String(url)
        seenBody = init?.body ?? ''
        return new Response(new ReadableStream({ start(c) { c.close() } }))
      }) as unknown as typeof fetch
    })
    await cloud.speak('testing')
    expect(seenUrl).toBe('https://api.openai.com/v1/audio/speech')
    expect(JSON.parse(seenBody)).toMatchObject({ model: 'gpt-4o-mini-tts', voice: 'nova', input: 'testing' })
    // The key must never appear in anything derived from the instance for
    // display/logging (it lives only in the private options for the header).
    expect(seenBody).not.toContain('sk-secret-key')
    expect(cloud.backend).not.toContain('sk-secret-key')
  })

  it('barge-in discards the generation in under 200ms (platform)', async () => {
    const tts = new PlatformTts('macos')
    const started = performance.now()
    await tts.stop()
    const elapsed = performance.now() - started
    expect(elapsed).toBeLessThan(200)
    const before = tts.currentGeneration
    await tts.stop()
    expect(tts.currentGeneration).toBe(before + 1)
  })

  it('tiered stop() bumps generation and stops every tier immediately', async () => {
    const platform = new FakeTts()
    const cloud = new CloudTts({
      apiKey: 'sk-test',
      fetchImpl: (async () => new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array([1])); } }))) as unknown as typeof fetch
    })
    const tts = new TieredTts({ platform, cloud })
    await tts.bargeIn()
    expect(platform.stops).toBe(1)
    expect(tts.currentGeneration).toBeGreaterThan(0)
  })

  it('realtime arbiter drops stale-generation chunks after barge-in', () => {
    const played: number[] = []
    const arbiter = new RealtimeAudioArbiter({
      play: (pcm) => played.push(new Uint8Array(pcm)[0] ?? 0),
      interrupt: () => played.push(999)
    })
    const g1 = arbiter.beginResponse()
    expect(arbiter.play(g1, new Uint8Array([7]).buffer)).toBe(true)
    arbiter.bargeIn()
    expect(arbiter.play(g1, new Uint8Array([8]).buffer)).toBe(false)
    const g2 = arbiter.beginResponse()
    expect(arbiter.play(g2, new Uint8Array([9]).buffer)).toBe(true)
    expect(played).toEqual([7, 999, 9])
  })

  it('exposes voice/rate/language options on the platform adapter', () => {
    const tts = new PlatformTts('macos', { voiceId: 'Samantha', rate: 1.4, language: 'en-US' })
    expect(tts.backend).toBe('say')
    tts.updateOptions({ rate: 0.8 })
    expect(tts.currentGeneration).toBe(0)
  })
})
