import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AudioController } from '../../src/main/audio/audio-controller'
import {
  DEFAULT_STT_MODEL,
  LocalStt,
  STT_MODEL_OPTIONS,
  SttConsentRequiredError,
  clearSttModelCache,
  defaultSttCacheDir,
  inspectSttModelCache,
  modelCachePath,
  resolveSttLanguage,
  type SttPipelineLoader,
  type Transcriber
} from '../../src/main/audio/stt'
import {
  CloudTts,
  PlatformTts,
  RealtimeAudioArbiter,
  TieredTts,
  type Tts
} from '../../src/main/audio/tts'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

/** A Realtime socket that answers response.create with the given audio chunks, then response.done. */
class FakeVoiceSocket {
  static last: FakeVoiceSocket | undefined
  static chunks: number[][] = [[1, 2, 3, 4], [5, 6]]
  static reply = true
  sent: Array<Record<string, unknown>> = []
  private readonly listeners = new Map<string, Array<(event: { data?: unknown }) => void>>()
  constructor(readonly url: string, readonly protocols?: string | string[]) {
    FakeVoiceSocket.last = this
    queueMicrotask(() => this.emit('open'))
  }
  send(data: string): void {
    const message = JSON.parse(data) as Record<string, unknown>
    this.sent.push(message)
    if (message['type'] !== 'response.create' || !FakeVoiceSocket.reply) return
    queueMicrotask(() => {
      for (const chunk of FakeVoiceSocket.chunks) {
        const delta = Buffer.from(chunk).toString('base64')
        this.emit('message', { data: JSON.stringify({ type: 'response.output_audio.delta', delta }) })
      }
      this.emit('message', { data: JSON.stringify({ type: 'response.done' }) })
    })
  }
  close(): void {
    this.emit('close')
  }
  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }
  private emit(type: string, event: { data?: unknown } = {}): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event)
  }
}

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

describe('AudioController early final transcription (Opensky)', () => {
  const quiet = (ms: number) => pcmBase64(new Int16Array(Math.round((ms / 1000) * 16000)))
  function makeAudio() {
    const transcripts: string[] = []
    let call = 0
    const transcribe = vi.fn(async () => `call ${(call += 1)}`)
    const audio = new AudioController({
      stt: { transcribe } as unknown as LocalStt,
      getSettings: () => ({ ...DEFAULT_SETTINGS, pushToTalk: true, autoListen: false }),
      onTranscript: (text) => {
        transcripts.push(text)
      }
    })
    audio.startListening()
    return { audio, transcribe, transcripts }
  }
  const feed = async (audio: AudioController, chunk: () => string, ms: number) => {
    for (let t = 0; t < ms; t += 100) await audio.handleChunk(chunk(), 16000)
  }

  it('starts transcribing when the pause begins and uses it once the end is confirmed', async () => {
    const h = makeAudio()
    await feed(h.audio, () => speech(220, 100), 600)
    await feed(h.audio, () => quiet(100), 300)
    // Still inside the 900 ms end-of-speech wait, yet the transcription is already running.
    expect(h.transcribe).toHaveBeenCalledTimes(1)
    expect(h.transcripts).toEqual([])
    await feed(h.audio, () => quiet(100), 700)
    await vi.waitFor(() => expect(h.transcripts).toEqual(['call 1']))
    expect(h.transcribe).toHaveBeenCalledTimes(1)
  })

  it('drops the early transcription when you keep talking after a pause', async () => {
    const h = makeAudio()
    await feed(h.audio, () => speech(220, 100), 400)
    await feed(h.audio, () => quiet(100), 300)
    await feed(h.audio, () => speech(220, 100), 400)
    await feed(h.audio, () => quiet(100), 1000)
    await vi.waitFor(() => expect(h.transcripts).toEqual(['call 2']))
    expect(h.transcribe).toHaveBeenCalledTimes(2)
  })
})

describe('AudioController partial transcription (~1s)', () => {
  function makeAudio(withPartial: boolean) {
    const settings: FreediveSettings = { ...DEFAULT_SETTINGS, pushToTalk: true, autoListen: false }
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

  it('discarding drops what was heard instead of transcribing it', async () => {
    const h = makeAudio(false)
    h.audio.holdStart()
    await h.audio.handleChunk(speech(220, 1500), 16000)
    h.audio.stopListening(true)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(h.transcribe).not.toHaveBeenCalled()
    expect(h.transcripts).toEqual([])
  })

  it('a discard also drops a transcription that is already running', async () => {
    const h = makeAudio(false)
    h.audio.holdStart()
    await h.audio.handleChunk(speech(220, 1500), 16000)
    h.audio.holdEnd()
    h.audio.stopListening(true)
    await vi.waitFor(() => expect(h.transcribe).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(h.transcripts).toEqual([])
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
      webSocketImpl: FakeVoiceSocket,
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

  it('cloud speak reads the text through a Realtime socket; the key stays in the handshake', async () => {
    const chunks: number[] = []
    const cloud = new CloudTts({
      apiKey: 'sk-secret-key',
      voice: 'cedar',
      webSocketImpl: FakeVoiceSocket,
      onAudioChunk: (pcm) => chunks.push(...new Uint8Array(pcm))
    })
    expect(await cloud.speak('testing')).toBe(true)
    const socket = FakeVoiceSocket.last!
    expect(socket.url).toBe('wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini')
    expect(socket.sent[0]).toMatchObject({
      type: 'session.update',
      session: { output_modalities: ['audio'], audio: { output: { format: { type: 'audio/pcm', rate: 24000 }, voice: 'cedar' } } }
    })
    expect(socket.sent[1]).toMatchObject({
      type: 'response.create',
      response: { conversation: 'none', input: [{ role: 'user', content: [{ type: 'input_text', text: 'testing' }] }] }
    })
    expect(chunks).toEqual([1, 2, 3, 4, 5, 6])
    // The key goes only in the handshake, never in a message or the backend name.
    expect(JSON.stringify(socket.sent)).not.toContain('sk-secret-key')
    expect(cloud.backend).not.toContain('sk-secret-key')
  })

  it('cloud stop() ends an utterance that is still waiting for audio', async () => {
    FakeVoiceSocket.reply = false
    try {
      const cloud = new CloudTts({ apiKey: 'sk-test', webSocketImpl: FakeVoiceSocket })
      const speaking = cloud.speak('a long sentence')
      await new Promise((resolve) => setTimeout(resolve, 0))
      await cloud.stop()
      expect(await speaking).toBe(false)
    } finally {
      FakeVoiceSocket.reply = true
    }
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
    const cloud = new CloudTts({ apiKey: 'sk-test', webSocketImpl: FakeVoiceSocket })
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

const sttTempDirs: string[] = []

function makeSttCacheDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-stt-'))
  sttTempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (sttTempDirs.length > 0) {
    rmSync(sttTempDirs.pop()!, { recursive: true, force: true })
  }
})

function writeCompleteModelCache(cacheDir: string, model = DEFAULT_STT_MODEL): string {
  const dir = modelCachePath(model, cacheDir)!
  mkdirSync(join(dir, 'onnx'), { recursive: true })
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ model_type: 'whisper' }))
  writeFileSync(join(dir, 'tokenizer.json'), JSON.stringify({ version: '1.0' }))
  writeFileSync(join(dir, 'tokenizer_config.json'), JSON.stringify({}))
  writeFileSync(join(dir, 'preprocessor_config.json'), JSON.stringify({}))
  writeFileSync(join(dir, 'onnx', 'encoder_model.onnx'), Buffer.from('encoder-weights'))
  writeFileSync(join(dir, 'onnx', 'decoder_model_merged.onnx'), Buffer.from('decoder-weights'))
  return dir
}

function fakeTranscriber(text = 'ok'): Transcriber {
  return async () => text
}

function samplePcm(): Int16Array {
  return new Int16Array([100, -100, 100])
}

describe('LocalStt consent and cache integrity', () => {
  it('refuses the first download without consent and does not create a pipeline', async () => {
    const cacheDir = makeSttCacheDir()
    const loadPipeline = vi.fn<SttPipelineLoader>(async () => fakeTranscriber())
    const stt = new LocalStt({ cacheDir, loadPipeline })

    await expect(stt.transcribe(samplePcm(), 16000)).rejects.toBeInstanceOf(
      SttConsentRequiredError
    )
    expect(loadPipeline).not.toHaveBeenCalled()
    expect(existsSync(modelCachePath(DEFAULT_STT_MODEL, cacheDir)!)).toBe(false)
    const status = stt.cacheStatus()
    expect(status).toMatchObject({
      loaded: false,
      loading: false,
      cacheState: 'missing',
      cached: false,
      loadedOffline: false,
      downloadBlockedByConsent: true,
      consentConfigured: false,
      consentGranted: false
    })
    expect(status.lastError).toContain('consent')
  })

  it('calls a consent hook before downloading and stays blocked when it declines', async () => {
    const cacheDir = makeSttCacheDir()
    const loadPipeline = vi.fn<SttPipelineLoader>(async () => fakeTranscriber())
    const hook = vi.fn(() => false)
    const stt = new LocalStt({ cacheDir, consent: hook, loadPipeline })

    await expect(stt.transcribe(samplePcm(), 16000)).rejects.toSatisfy((error: unknown) =>
      error instanceof SttConsentRequiredError
    )
    expect(hook).toHaveBeenCalledTimes(1)
    expect(hook).toHaveBeenCalledWith({
      model: DEFAULT_STT_MODEL,
      cacheDir,
      reason: 'download'
    })
    expect(loadPipeline).not.toHaveBeenCalled()
    expect(stt.cacheStatus().downloadBlockedByConsent).toBe(true)
  })

  it('reports the download file by file, then null once it ends (Model Pull)', async () => {
    const loadPipeline: SttPipelineLoader = async (_model, options) => {
      options.onProgress?.({ status: 'initiate', file: 'config.json' })
      options.onProgress?.({ status: 'done', file: 'config.json' })
      options.onProgress?.({ status: 'progress', file: 'onnx/encoder_model.onnx', loaded: 0, total: 80 })
      options.onProgress?.({ status: 'done', file: 'onnx/encoder_model.onnx' })
      return fakeTranscriber('hello')
    }
    const stt = new LocalStt({ cacheDir: makeSttCacheDir(), consent: true, loadPipeline })
    const seen: unknown[] = []
    stt.onDownload = (files) => seen.push(files)
    expect(await stt.transcribe(samplePcm(), 16000)).toBe('hello')
    expect(seen.at(-2)).toEqual([
      { name: 'config.json', loaded: 0, total: 0, done: true },
      { name: 'onnx/encoder_model.onnx', loaded: 80, total: 80, done: true }
    ])
    expect(seen.at(-1)).toBeNull()
  })

  it('downloads once when consent is granted by flag or hook, then reuses the pipeline', async () => {
    const cacheDir = makeSttCacheDir()
    const calls: Array<{ model: string; cacheDir: string; localOnly: boolean }> = []
    const loadPipeline: SttPipelineLoader = async (model, options) => {
      calls.push({ model, cacheDir: options.cacheDir, localOnly: options.localOnly })
      return fakeTranscriber('hello')
    }
    const stt = new LocalStt({ cacheDir, consent: true, loadPipeline })
    expect(await stt.transcribe(samplePcm(), 16000)).toBe('hello')
    expect(await stt.transcribe(samplePcm(), 16000)).toBe('hello')
    expect(calls).toEqual([
      { model: DEFAULT_STT_MODEL, cacheDir, localOnly: false }
    ])
    expect(stt.cacheStatus()).toMatchObject({
      loaded: true,
      loading: false,
      loadedOffline: false,
      consentConfigured: true,
      consentGranted: true,
      downloadBlockedByConsent: false
    })

    const hookCacheDir = makeSttCacheDir()
    const hook = vi.fn(async () => true)
    const hookLoader = vi.fn<SttPipelineLoader>(async () => fakeTranscriber('via-hook'))
    const viaHook = new LocalStt({ cacheDir: hookCacheDir, consent: hook, loadPipeline: hookLoader })
    expect(await viaHook.transcribe(samplePcm(), 16000)).toBe('via-hook')
    expect(hook).toHaveBeenCalledWith({
      model: DEFAULT_STT_MODEL,
      cacheDir: hookCacheDir,
      reason: 'download'
    })
    expect(hookLoader).toHaveBeenCalledTimes(1)
    expect(hookLoader.mock.calls[0]?.[1]).toMatchObject({ cacheDir: hookCacheDir, localOnly: false })
  })

  it('loads a complete local cache offline without consent or network', async () => {
    const cacheDir = makeSttCacheDir()
    writeCompleteModelCache(cacheDir)
    expect(inspectSttModelCache(DEFAULT_STT_MODEL, cacheDir)).toMatchObject({
      state: 'complete',
      missing: [],
      corrupt: []
    })
    const calls: Array<{ cacheDir: string; localOnly: boolean }> = []
    const loadPipeline: SttPipelineLoader = async (_model, options) => {
      calls.push(options)
      return fakeTranscriber('offline-text')
    }
    const hook = vi.fn(() => false)
    const stt = new LocalStt({ cacheDir, consent: hook, loadPipeline })

    expect(await stt.transcribe(samplePcm(), 16000)).toBe('offline-text')
    expect(calls).toEqual([{ cacheDir, localOnly: true }])
    expect(hook).not.toHaveBeenCalled()
    expect(stt.cacheStatus()).toMatchObject({
      loaded: true,
      loadedOffline: true,
      cached: true,
      cacheState: 'complete',
      downloadBlockedByConsent: false,
      consentGranted: false
    })
  })

  it('warms a downloaded model in the background, and never downloads one that is missing', async () => {
    const cacheDir = makeSttCacheDir()
    writeCompleteModelCache(cacheDir)
    const loadPipeline = vi.fn<SttPipelineLoader>(async () => fakeTranscriber('warm'))
    const stt = new LocalStt({ cacheDir, consent: () => false, loadPipeline })
    stt.warm()
    stt.warm()
    await vi.waitFor(() => expect(stt.cacheStatus().loaded).toBe(true))
    expect(loadPipeline).toHaveBeenCalledTimes(1)
    // The first words then need no load.
    expect(await stt.transcribe(samplePcm(), 16000)).toBe('warm')
    expect(loadPipeline).toHaveBeenCalledTimes(1)

    const empty = makeSttCacheDir()
    const missing = vi.fn<SttPipelineLoader>(async () => fakeTranscriber('x'))
    new LocalStt({ cacheDir: empty, consent: () => true, loadPipeline: missing }).warm()
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(missing).not.toHaveBeenCalled()
  })

  it('cleans a structurally complete cache that fails offline load and still requires consent', async () => {
    const cacheDir = makeSttCacheDir()
    const modelDir = writeCompleteModelCache(cacheDir)
    const loadPipeline = vi.fn<SttPipelineLoader>(async (_model, options) => {
      if (options.localOnly) throw new Error('invalid onnx weights')
      return fakeTranscriber('downloaded')
    })
    const stt = new LocalStt({ cacheDir, loadPipeline })

    await expect(stt.transcribe(samplePcm(), 16000)).rejects.toSatisfy((error: unknown) => {
      return (
        error instanceof SttConsentRequiredError &&
        error.model === DEFAULT_STT_MODEL &&
        error.reason === 'recover'
      )
    })
    // Only the offline read was attempted; no download happened without consent.
    expect(loadPipeline).toHaveBeenCalledTimes(1)
    expect(loadPipeline.mock.calls[0]?.[1]).toEqual({ cacheDir, localOnly: true })
    expect(existsSync(modelDir)).toBe(false)
    const status = stt.cacheStatus()
    expect(status).toMatchObject({
      loaded: false,
      cacheState: 'missing',
      downloadBlockedByConsent: true,
      corruptCacheCleanups: 1,
      lastCacheAction: 'cleaned-corrupt-cache'
    })
  })

  it('detects a corrupt cache, removes it, and downloads after consent', async () => {
    const cacheDir = makeSttCacheDir()
    const modelDir = modelCachePath(DEFAULT_STT_MODEL, cacheDir)!
    mkdirSync(join(modelDir, 'onnx'), { recursive: true })
    writeFileSync(join(modelDir, 'config.json'), '{not-json')
    writeFileSync(join(modelDir, 'tokenizer.json'), '{}')
    writeFileSync(join(modelDir, 'tokenizer_config.json'), '{}')
    writeFileSync(join(modelDir, 'preprocessor_config.json'), '{}')
    writeFileSync(join(modelDir, 'onnx', 'encoder_model.onnx'), Buffer.alloc(0))
    writeFileSync(join(modelDir, 'onnx', 'decoder_model_merged.onnx'), Buffer.from('decoder'))
    expect(inspectSttModelCache(DEFAULT_STT_MODEL, cacheDir)).toMatchObject({ state: 'corrupt' })
    expect(inspectSttModelCache(DEFAULT_STT_MODEL, cacheDir).corrupt).toEqual(
      expect.arrayContaining(['config.json', 'onnx/encoder_model.onnx'])
    )

    let existedInsideLoader: boolean | undefined
    const calls: Array<{ localOnly: boolean }> = []
    const loadPipeline: SttPipelineLoader = async (_model, options) => {
      calls.push({ localOnly: options.localOnly })
      existedInsideLoader = existsSync(modelDir)
      writeCompleteModelCache(cacheDir)
      return fakeTranscriber('recovered')
    }
    const stt = new LocalStt({ cacheDir, consent: true, loadPipeline })
    expect(await stt.transcribe(samplePcm(), 16000)).toBe('recovered')
    expect(calls).toEqual([{ localOnly: false }])
    expect(existedInsideLoader).toBe(false)
    expect(stt.cacheStatus()).toMatchObject({
      loaded: true,
      cacheState: 'complete',
      corruptCacheCleanups: 1,
      lastCacheAction: 'cleaned-corrupt-cache'
    })
  })

  it('detects an incomplete cache and cleans it before downloading', async () => {
    const cacheDir = makeSttCacheDir()
    const modelDir = writeCompleteModelCache(cacheDir)
    rmSync(join(modelDir, 'onnx', 'decoder_model_merged.onnx'))
    expect(inspectSttModelCache(DEFAULT_STT_MODEL, cacheDir)).toMatchObject({
      state: 'incomplete'
    })
    const loadPipeline = vi.fn<SttPipelineLoader>(async (_model, options) => {
      expect(options.localOnly).toBe(false)
      expect(existsSync(modelDir)).toBe(false)
      writeCompleteModelCache(cacheDir)
      return fakeTranscriber('fresh')
    })
    const stt = new LocalStt({ cacheDir, consent: true, loadPipeline })
    expect(await stt.transcribe(samplePcm(), 16000)).toBe('fresh')
    expect(loadPipeline).toHaveBeenCalledTimes(1)
    expect(stt.cacheStatus().corruptCacheCleanups).toBe(1)
  })

  it('cleans a partial download and retries once', async () => {
    const cacheDir = makeSttCacheDir()
    const modelDir = modelCachePath(DEFAULT_STT_MODEL, cacheDir)!
    let attempts = 0
    const loadPipeline: SttPipelineLoader = async (_model, options) => {
      attempts += 1
      if (attempts === 1) {
        mkdirSync(join(modelDir, 'onnx'), { recursive: true })
        writeFileSync(join(modelDir, 'onnx', 'encoder_model.onnx'), Buffer.alloc(0))
        writeFileSync(join(modelDir, 'onnx', 'encoder_model.onnx.tmp.1.abc'), 'partial')
        throw new Error('network interrupted')
      }
      expect(options.localOnly).toBe(false)
      expect(existsSync(modelDir)).toBe(false)
      writeCompleteModelCache(cacheDir)
      return fakeTranscriber('retried')
    }
    const stt = new LocalStt({ cacheDir, consent: true, loadPipeline })
    expect(await stt.transcribe(samplePcm(), 16000)).toBe('retried')
    expect(attempts).toBe(2)
    expect(stt.cacheStatus()).toMatchObject({
      loaded: true,
      cacheState: 'complete',
      corruptCacheCleanups: 1,
      lastCacheAction: 'cleaned-failed-download'
    })
  })

  it('surfaces the last download error after both attempts fail and allows a later retry', async () => {
    const cacheDir = makeSttCacheDir()
    const modelDir = modelCachePath(DEFAULT_STT_MODEL, cacheDir)!
    let attempts = 0
    const loadPipeline: SttPipelineLoader = async () => {
      attempts += 1
      if (attempts <= 2) {
        mkdirSync(join(modelDir, 'onnx'), { recursive: true })
        writeFileSync(join(modelDir, 'onnx', 'encoder_model.onnx'), Buffer.alloc(0))
        throw new Error(`download failed #${attempts}`)
      }
      writeCompleteModelCache(cacheDir)
      return fakeTranscriber('later')
    }
    const stt = new LocalStt({ cacheDir, consent: true, loadPipeline })
    await expect(stt.transcribe(samplePcm(), 16000)).rejects.toThrow('download failed #2')
    expect(attempts).toBe(2)
    expect(existsSync(modelDir)).toBe(false)
    expect(stt.cacheStatus()).toMatchObject({
      loaded: false,
      loading: false,
      cacheState: 'missing',
      corruptCacheCleanups: 2
    })
    expect(stt.cacheStatus().lastError).toContain('download failed #2')
    expect(await stt.transcribe(samplePcm(), 16000)).toBe('later')
    expect(attempts).toBe(3)
  })

  it('can grant consent at runtime after a blocked attempt', async () => {
    const cacheDir = makeSttCacheDir()
    const loadPipeline = vi.fn<SttPipelineLoader>(async () => fakeTranscriber('allowed'))
    const stt = new LocalStt({ cacheDir, loadPipeline })
    await expect(stt.transcribe(samplePcm(), 16000)).rejects.toBeInstanceOf(
      SttConsentRequiredError
    )
    expect(loadPipeline).not.toHaveBeenCalled()
    stt.setConsent(true)
    expect(await stt.transcribe(samplePcm(), 16000)).toBe('allowed')
    expect(loadPipeline).toHaveBeenCalledTimes(1)
    expect(stt.cacheStatus().downloadBlockedByConsent).toBe(false)
  })

  it('inspects caches safely and honours FREEDIVE_HOME for the default cache root', () => {
    const cacheDir = makeSttCacheDir()
    expect(defaultSttCacheDir({ FREEDIVE_HOME: '/tmp/freedive-home' })).toBe(
      join('/tmp/freedive-home', 'models', 'transformers')
    )
    expect(modelCachePath('../escape', cacheDir)).toBeNull()
    expect(modelCachePath('/absolute/model', cacheDir)).toBeNull()
    expect(inspectSttModelCache('Xenova/whisper-tiny', cacheDir)).toMatchObject({
      state: 'missing'
    })
    writeCompleteModelCache(cacheDir)
    expect(inspectSttModelCache(DEFAULT_STT_MODEL, cacheDir).state).toBe('complete')
    const cleanup = clearSttModelCache(DEFAULT_STT_MODEL, cacheDir)
    expect(cleanup).toMatchObject({ existed: true, removed: true })
    expect(inspectSttModelCache(DEFAULT_STT_MODEL, cacheDir).state).toBe('missing')
    expect(clearSttModelCache('../escape', cacheDir)).toMatchObject({
      path: null,
      existed: false,
      removed: false
    })
  })
})
