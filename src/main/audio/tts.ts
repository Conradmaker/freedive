import { spawn, type ChildProcess } from 'node:child_process'
import { currentPlatform, type SupportedPlatform } from '../platform/factory'

export interface Tts {
  readonly available: boolean
  readonly backend: string
  /** Resolves when the utterance finished (or was discarded); backends may report whether audio was produced. */
  speak(text: string, signal?: AbortSignal): Promise<unknown>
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

/** Target barge-in latency: stop() resolves after the generation bump (sync work), well under 200ms. */
export const TTS_BARGE_IN_TARGET_MS = 200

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
    if (this.platform === 'linux') {
      return this.run(linuxCommand(trimmed, this.options), signal, isCurrent).catch(() =>
        this.run({ binary: 'espeak-ng', args: espeakArgs(trimmed, this.options) }, signal, isCurrent).catch(() =>
          this.run({ binary: 'espeak', args: espeakArgs(trimmed, this.options) }, signal, isCurrent).catch(() => undefined)
        )
      )
    }
    const command = commandFor(this.platform, trimmed, this.options)
    if (!command) return Promise.resolve()
    return this.run(command, signal, isCurrent).catch(() => undefined)
  }

  private run(
    command: Command,
    signal: AbortSignal | undefined,
    isCurrent: () => boolean
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted || !isCurrent()) {
        resolve()
        return
      }
      const child = spawn(command.binary, command.args, { stdio: 'ignore' })
      this.child = child
      const cleanup = (): void => {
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
// Tier 2: BYOK cloud voice streaming (OpenAI /v1/audio/speech)
// ---------------------------------------------------------------------------

export interface CloudTtsOptions extends TtsVoiceOptions {
  apiKey: string
  model?: string
  voice?: string
  baseUrl?: string
  fetchImpl?: typeof fetch
  /** Called per PCM chunk (24 kHz mono s16le from OpenAI) for the player. */
  onAudioChunk?: (pcm16: ArrayBuffer) => void
}

/**
 * Streaming cloud TTS (tier 2). Only ever constructed when the user has
 * explicitly selected a cloud voice (billed) — there is no automatic
 * fallback into this tier. Streams PCM chunks to onAudioChunk as they
 * arrive so playback can start on the first chunk (~100ms) rather than
 * after the full response.
 */
export class CloudTts implements Tts {
  readonly available = true
  readonly backend = 'openai-speech'
  private generation = 0
  private controller: AbortController | null = null

  constructor(private readonly options: CloudTtsOptions) {
    if (!options.apiKey) throw new Error('Cloud TTS requires an API key')
  }

  get currentGeneration(): number {
    return this.generation
  }

  /** Returns true when audio actually streamed (so TieredTts can stop there). */
  async speak(text: string, signal?: AbortSignal): Promise<boolean> {
    const trimmed = text.trim()
    if (!trimmed) return false
    const generation = ++this.generation
    const controller = new AbortController()
    this.controller = controller
    const onAbort = (): void => controller.abort()
    signal?.addEventListener('abort', onAbort, { once: true })
    const fetchImpl = this.options.fetchImpl ?? fetch
    const base = (this.options.baseUrl ?? 'https://api.openai.com/v1').replace(/\/$/, '')
    let streamed = false
    try {
      const response = await fetchImpl(`${base}/audio/speech`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${this.options.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: this.options.model ?? 'gpt-4o-mini-tts',
          voice: this.options.voice ?? this.options.voiceId ?? 'alloy',
          input: trimmed,
          response_format: 'pcm',
          speed: clampRate(this.options.rate)
        })
      })
      if (!response.ok || !response.body) return false
      const reader = response.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (generation !== this.generation || controller.signal.aborted) {
          try {
            await reader.cancel()
          } catch {
            // ignore
          }
          break
        }
        if (value && value.byteLength > 0) {
          streamed = true
          this.options.onAudioChunk?.(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength))
        }
      }
      return streamed
    } catch {
      // Speech failures never block actions; tier selection is the caller's job.
      return streamed
    } finally {
      signal?.removeEventListener('abort', onAbort)
      if (this.controller === controller) this.controller = null
    }
  }

  async stop(): Promise<void> {
    this.generation += 1
    this.controller?.abort()
    this.controller = null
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
  /** Constructed only when the user explicitly selected a cloud voice. */
  cloud?: CloudTts | null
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
  private readonly cloud: CloudTts | null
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
