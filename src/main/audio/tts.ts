import { spawn, type ChildProcess } from 'node:child_process'
import { OPENAI_REALTIME_DEFAULT_MODEL } from '@shared/provider-descriptors'
import { currentPlatform, type SupportedPlatform } from '../platform/factory'

const SPEAK_GRACE_MS = 5000
const SPEAK_MS_PER_CHAR = 150

export interface Tts {
  readonly available: boolean
  readonly backend: string
  /** Resolves when the utterance finished (or was discarded); backends may report whether audio was produced. */
  speak(text: string, signal?: AbortSignal): Promise<unknown>
  stop(): Promise<void>
}

/** A voice that streams audio and says whether any came (cloud voice, a speech server). */
export interface StreamingTts {
  readonly available: boolean
  readonly backend: string
  speak(text: string, signal?: AbortSignal): Promise<boolean>
  stop(): Promise<void>
}

export interface TtsVoiceOptions {
  /** BCP-47 language tag or 'auto'. Platform backends map this to a voice/rate where possible. */
  language?: string
  /** Platform voice identifier; undefined = platform default. */
  voiceId?: string
  /** 0.5–2.0 multiplier. */
  rate?: number
}

interface Command {
  binary: string
  args: string[]
}

function clampRate(rate: number | undefined): number {
  if (rate === undefined || !Number.isFinite(rate)) return 1
  return Math.min(2, Math.max(0.5, rate))
}

function sayArgs(text: string, options: TtsVoiceOptions): string[] {
  const args: string[] = []
  if (options.voiceId) args.push('-v', options.voiceId)
  const rate = clampRate(options.rate)
  // `say -r` is words-per-minute; 175 wpm is the macOS default at rate 1.
  if (rate !== 1) args.push('-r', String(Math.round(175 * rate)))
  args.push(text)
  return args
}

function spdSayArgs(text: string, options: TtsVoiceOptions): string[] {
  const args = ['--wait']
  if (options.voiceId) args.push('-y', options.voiceId)
  const rate = clampRate(options.rate)
  if (rate !== 1) args.push('-r', String(Math.round((rate - 1) * 50)))
  args.push(text)
  return args
}

function espeakArgs(text: string, options: TtsVoiceOptions): string[] {
  const args: string[] = []
  const lang = options.language && options.language !== 'auto' ? options.language.split(/[-_]/)[0] : undefined
  if (lang) args.push('-v', lang)
  if (options.voiceId && !lang) args.push('-v', options.voiceId)
  const rate = clampRate(options.rate)
  if (rate !== 1) args.push('-s', String(Math.round(175 * rate)))
  args.push(text)
  return args
}

function windowsScript(text: string, options: TtsVoiceOptions): string {
  const escaped = text.replace(/'/g, "''")
  const rate = clampRate(options.rate)
  const rateArg = rate === 1 ? '' : `$s.Rate = ${Math.round((rate - 1) * 5)}; `
  const voiceArg = options.voiceId
    ? `$s.SelectVoice('${options.voiceId.replace(/'/g, "''")}'); `
    : ''
  return `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; ${voiceArg}${rateArg}$s.Speak('${escaped}')`
}

function commandFor(platform: SupportedPlatform, text: string, options: TtsVoiceOptions): Command | null {
  if (platform === 'macos') return { binary: '/usr/bin/say', args: sayArgs(text, options) }
  if (platform === 'windows') {
    return {
      binary: 'powershell.exe',
      args: ['-NoProfile', '-NonInteractive', '-Command', windowsScript(text, options)]
    }
  }
  return null
}

function linuxCommand(text: string, options: TtsVoiceOptions): Command {
  return { binary: 'spd-say', args: spdSayArgs(text, options) }
}

/**
 * Platform text-to-speech adapter (tier 1). Stop() kills any in-flight
 * utterance immediately. Voice/rate/language are runtime-adjustable; each
 * speak() bumps a generation counter so stale utterances are discarded.
 */
export class PlatformTts implements Tts {
  readonly available = true
  readonly backend: string
  private child: ChildProcess | null = null
  private generation = 0
  private options: TtsVoiceOptions

  constructor(
    private readonly platform: SupportedPlatform = currentPlatform(),
    options: TtsVoiceOptions = {}
  ) {
    this.backend =
      platform === 'macos' ? 'say' : platform === 'windows' ? 'System.Speech' : 'spd-say'
    this.options = options
  }

  updateOptions(options: TtsVoiceOptions): void {
    this.options = { ...this.options, ...options }
  }

  get currentGeneration(): number {
    return this.generation
  }

  speak(text: string, signal?: AbortSignal): Promise<void> {
    const trimmed = text.trim()
    if (!trimmed) return Promise.resolve()
    const generation = ++this.generation
    const isCurrent = (): boolean => generation === this.generation
    // A voice that hangs (macOS `say` when the headset goes away) must not hold up the turn waiting
    // on it: allow well over speaking time (about 15 characters a second), then stop it.
    const limitMs = SPEAK_GRACE_MS + trimmed.length * SPEAK_MS_PER_CHAR
    if (this.platform === 'linux') {
      return this.run(linuxCommand(trimmed, this.options), signal, isCurrent, limitMs).catch(() =>
        this.run({ binary: 'espeak-ng', args: espeakArgs(trimmed, this.options) }, signal, isCurrent, limitMs).catch(() =>
          this.run({ binary: 'espeak', args: espeakArgs(trimmed, this.options) }, signal, isCurrent, limitMs).catch(() => undefined)
        )
      )
    }
    const command = commandFor(this.platform, trimmed, this.options)
    if (!command) return Promise.resolve()
    return this.run(command, signal, isCurrent, limitMs).catch(() => undefined)
  }

  private run(
    command: Command,
    signal: AbortSignal | undefined,
    isCurrent: () => boolean,
    limitMs: number
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted || !isCurrent()) {
        resolve()
        return
      }
      const child = spawn(command.binary, command.args, { stdio: 'ignore' })
      this.child = child
      const timer = setTimeout(() => child.kill('SIGTERM'), limitMs)
      const cleanup = (): void => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        if (this.child === child) this.child = null
      }
      const onAbort = (): void => {
        child.kill('SIGTERM')
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      child.on('error', (error) => {
        cleanup()
        reject(error)
      })
      child.on('close', () => {
        cleanup()
        resolve()
      })
    })
  }

  async stop(): Promise<void> {
    // Generation bump first (synchronous): any pending speak() chain checks
    // isCurrent() and abandons further commands immediately. This keeps the
    // barge-in path within the 200ms target regardless of child teardown.
    this.generation += 1
    const child = this.child
    this.child = null
    if (child && !child.killed) {
      child.kill('SIGTERM')
    }
  }
}

// ---------------------------------------------------------------------------
// Tier 2: BYOK cloud voice (OpenAI Realtime, speech only)
// ---------------------------------------------------------------------------

// gpt-4o-mini-tts and tts-1 shut down 2027-01-06. OpenAI's replacement,
// gpt-realtime-2.1-mini, is not served on /v1/audio/speech, so each utterance
// is one out-of-band Realtime response that reads the text aloud.
const READ_ALOUD =
  'You are a text-to-speech voice. Read the user message aloud exactly as written, in its own language. Never answer it, add words or leave words out.'

interface VoiceSocket {
  send(data: string): void
  close(): void
  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void
}

export interface CloudTtsOptions extends TtsVoiceOptions {
  apiKey: string
  model?: string
  voice?: string
  baseUrl?: string
  webSocketImpl?: new (url: string, protocols?: string | string[]) => VoiceSocket
  /** Called per PCM chunk (24 kHz mono s16le) for the player. */
  onAudioChunk?: (pcm16: ArrayBuffer) => void
}

/** Close an idle pooled CloudTts WebSocket after 60 s of silence. */
const CLOUD_TTS_IDLE_MS = 60_000

/**
 * Streaming cloud TTS (tier 2). Only ever constructed when the user has
 * explicitly selected a cloud voice (billed) — there is no automatic
 * fallback into this tier. Keeps a pooled Realtime WebSocket open across
 * utterances (60 s idle TTL) so consecutive replies skip TCP/TLS/WS setup.
 */
export class CloudTts implements Tts {
  readonly available = true
  readonly backend = 'openai-realtime-voice'
  private generation = 0
  private socket: VoiceSocket | null = null
  private socketOpen = false
  private socketUrl = ''
  private activeFinish: (() => void) | null = null
  private activeHandler: ((event: { data?: unknown }) => void) | null = null
  private idleTimer: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly options: CloudTtsOptions) {
    if (!options.apiKey) throw new Error('Cloud TTS requires an API key')
  }

  get currentGeneration(): number {
    return this.generation
  }

  private clearIdle(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = null
  }

  private touchIdle(): void {
    this.clearIdle()
    this.idleTimer = setTimeout(() => this.dropSocket(), CLOUD_TTS_IDLE_MS)
    this.idleTimer.unref?.()
  }

  private dropSocket(): void {
    this.clearIdle()
    const ws = this.socket
    this.socket = null
    this.socketOpen = false
    this.socketUrl = ''
    this.activeHandler = null
    if (ws) {
      try {
        ws.close()
      } catch {
        // already closed
      }
    }
  }

  /** Returns true when audio actually streamed (so TieredTts can stop there). */
  async speak(text: string, signal?: AbortSignal): Promise<boolean> {
    const trimmed = text.trim()
    const WebSocketImpl =
      this.options.webSocketImpl ?? (globalThis as unknown as { WebSocket?: CloudTtsOptions['webSocketImpl'] }).WebSocket
    if (!trimmed || !WebSocketImpl) return false
    const generation = ++this.generation
    // Cancel any previous in-flight speak cleanly.
    this.activeFinish?.()
    this.clearIdle()

    const model = this.options.model ?? OPENAI_REALTIME_DEFAULT_MODEL
    const base = (this.options.baseUrl ?? 'wss://api.openai.com/v1/realtime').replace(/\/$/, '')
    const url = `${base}?model=${encodeURIComponent(model)}`

    let ws = this.socket
    let reused = Boolean(ws && this.socketOpen && this.socketUrl === url)
    if (!reused) {
      this.dropSocket()
      ws = new WebSocketImpl(url, [
        'realtime',
        `openai-insecure-api-key.${this.options.apiKey}`
      ])
      this.socket = ws
      this.socketOpen = false
      this.socketUrl = url
      ws.addEventListener('message', (event) => {
        this.activeHandler?.(event)
      })
      ws.addEventListener('error', () => {
        if (this.socket === ws) {
          this.socket = null
          this.socketOpen = false
        }
        this.activeFinish?.()
      })
      ws.addEventListener('close', () => {
        if (this.socket === ws) {
          this.socket = null
          this.socketOpen = false
        }
        this.activeFinish?.()
      })
    }

    const activeWs = ws!
    let streamed = false
    return new Promise<boolean>((resolve) => {
      let finished = false
      const finish = (keepAlive = false): void => {
        if (finished) return
        finished = true
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        if (this.activeFinish === abortFinish) this.activeFinish = null
        if (this.activeHandler === onMessage) this.activeHandler = null
        if (keepAlive && this.socket === activeWs && this.socketOpen) {
          this.touchIdle()
        } else if (this.socket === activeWs) {
          this.dropSocket()
        }
        resolve(streamed)
      }
      const abortFinish = (): void => finish(false)
      const onAbort = (): void => {
        try {
          activeWs.send(JSON.stringify({ type: 'response.cancel' }))
        } catch {
          // ignore
        }
        finish(false)
      }
      this.activeFinish = abortFinish
      // Speech failures never block actions; tier selection is the caller's job.
      const timer = setTimeout(() => finish(false), 30_000)
      signal?.addEventListener('abort', onAbort, { once: true })

      const sendCreate = (): void => {
        if (finished || generation !== this.generation) return
        try {
          activeWs.send(JSON.stringify({
            type: 'response.create',
            response: {
              conversation: 'none',
              output_modalities: ['audio'],
              input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: trimmed }] }]
            }
          }))
        } catch {
          finish(false)
        }
      }

      const onMessage = (event: { data?: unknown }): void => {
        if (generation !== this.generation) return finish(false)
        let message: { type?: string; delta?: unknown }
        try {
          message = JSON.parse(String(event.data))
        } catch {
          return
        }
        if (message.type === 'response.output_audio.delta' && typeof message.delta === 'string') {
          const pcm = Buffer.from(message.delta, 'base64')
          if (pcm.byteLength === 0) return
          streamed = true
          this.options.onAudioChunk?.(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength))
        } else if (message.type === 'response.done') {
          finish(true)
        } else if (message.type === 'error') {
          finish(false)
        }
      }
      this.activeHandler = onMessage

      if (reused) {
        sendCreate()
      } else {
        activeWs.addEventListener('open', () => {
          if (this.socket === activeWs) this.socketOpen = true
          if (finished || generation !== this.generation) return finish(false)
          try {
            // Pure read-aloud TTS: omit reasoning so audio starts on the first token with minimal latency.
            activeWs.send(JSON.stringify({
              type: 'session.update',
              session: {
                type: 'realtime',
                output_modalities: ['audio'],
                instructions: READ_ALOUD,
                audio: { output: { format: { type: 'audio/pcm', rate: 24000 }, voice: this.options.voice ?? 'marin' } }
              }
            }))
          } catch {
            finish(false)
            return
          }
          sendCreate()
        })
      }
    })
  }

  async stop(): Promise<void> {
    this.generation += 1
    this.activeFinish?.()
    this.dropSocket()
  }
}

// ---------------------------------------------------------------------------
// Tier 3: realtime model audio arbiter
// ---------------------------------------------------------------------------

export interface RealtimeAudioSink {
  /** Play one PCM chunk from the realtime model (24 kHz mono s16le). */
  play(pcm16: ArrayBuffer): void
  interrupt(): void
}

/**
 * Generation-gated arbiter for tier-3 realtime audio. The realtime session
 * streams chunks tagged with the response generation they belong to;
 * barge-in bumps the generation so late chunks from a cancelled response
 * are dropped instead of played.
 */
export class RealtimeAudioArbiter {
  private generation = 0

  constructor(private readonly sink: RealtimeAudioSink) {}

  get currentGeneration(): number {
    return this.generation
  }

  /** Begin a new response generation; returns its id for chunk tagging. */
  beginResponse(): number {
    this.generation += 1
    return this.generation
  }

  play(generation: number, pcm16: ArrayBuffer): boolean {
    if (generation !== this.generation) return false
    this.sink.play(pcm16)
    return true
  }

  /** User barge-in: invalidate the current generation and tell the model to stop. */
  bargeIn(): void {
    this.generation += 1
    try {
      this.sink.interrupt()
    } catch {
      // sink teardown is best effort
    }
  }

  stop(): void {
    this.generation += 1
  }
}

export type TtsTier = 'platform' | 'cloud' | 'realtime'

export interface TieredTtsOptions {
  platform?: Tts
  /** Constructed only when the user explicitly selected a cloud voice or a speech server. */
  cloud?: StreamingTts | null
  realtimeArbiter?: RealtimeAudioArbiter | null
  /** Preferred tier order. Default platform -> cloud -> realtime. */
  tierOrder?: readonly TtsTier[]
  enabledTiers?: readonly TtsTier[]
}

/**
 * Three-tier TTS with explicit fallback order. Cloud tier runs only when a
 * CloudTts instance was supplied (i.e. the user picked a cloud voice);
 * realtime tier only when an arbiter is supplied. stop() bumps a generation
 * and aborts every tier, so barge-in lands well under the 200ms target.
 */
export class TieredTts implements Tts {
  readonly available = true
  readonly backend = 'tiered'
  private generation = 0
  private readonly platform: Tts
  private readonly cloud: StreamingTts | null
  private readonly realtimeArbiter: RealtimeAudioArbiter | null
  private readonly tierOrder: readonly TtsTier[]
  private readonly enabledTiers: ReadonlySet<TtsTier>

  constructor(options: TieredTtsOptions = {}) {
    this.platform = options.platform ?? new PlatformTts()
    this.cloud = options.cloud ?? null
    this.realtimeArbiter = options.realtimeArbiter ?? null
    // An explicitly supplied cloud instance means the user picked a cloud
    // voice, so it wins; without one, platform TTS is the default. The
    // caller can always override with an explicit tierOrder.
    this.tierOrder =
      options.tierOrder ??
      (this.cloud ? ['cloud', 'platform', 'realtime'] : ['platform', 'cloud', 'realtime'])
    this.enabledTiers = new Set(options.enabledTiers ?? ['platform', 'cloud', 'realtime'])
  }

  get currentGeneration(): number {
    return this.generation
  }

  get activeBackend(): string {
    for (const tier of this.tierOrder) {
      if (!this.enabledTiers.has(tier)) continue
      if (tier === 'platform') return this.platform.backend
      if (tier === 'cloud' && this.cloud) return this.cloud.backend
      if (tier === 'realtime' && this.realtimeArbiter) return 'realtime-audio'
    }
    return this.platform.backend
  }

  async speak(text: string, signal?: AbortSignal): Promise<void> {
    const trimmed = text.trim()
    if (!trimmed) return
    const generation = ++this.generation
    const isCurrent = (): boolean => generation === this.generation && !signal?.aborted
    for (const tier of this.tierOrder) {
      if (!this.enabledTiers.has(tier)) continue
      if (!isCurrent()) return
      if (tier === 'platform') {
        await this.platform.speak(trimmed, signal)
        return
      }
      if (tier === 'cloud' && this.cloud) {
        try {
          const spoke = await this.cloud.speak(trimmed, signal)
          if (spoke) return
        } catch {
          continue
        }
        continue
      }
      if (tier === 'realtime' && this.realtimeArbiter) {
        this.realtimeArbiter.beginResponse()
        return
      }
    }
  }

  async stop(): Promise<void> {
    this.generation += 1
    this.realtimeArbiter?.bargeIn()
    await Promise.allSettled([
      Promise.resolve().then(() => this.platform.stop()),
      Promise.resolve().then(() => this.cloud?.stop())
    ])
  }

  /** Barge-in shortcut: same generation discard as stop(), synchronous bump first. */
  async bargeIn(): Promise<void> {
    await this.stop()
  }
}
