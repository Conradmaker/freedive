import type {
  FramePayload,
  RealtimeConnectOptions,
  RealtimeEvent,
  RealtimeProvider,
  RealtimeSession
} from '@shared/provider'
import { RealtimeAudioArbiter, type RealtimeAudioSink } from '../../audio/tts'

/**
 * Resident Realtime session orchestration (TASK-8, plan §6, G1 fix).
 *
 * Promotes the one-shot turn adapter into a long-lived session:
 * - microphone audio streams continuously while the session is attached,
 * - server VAD events mark speech start/end; a user speech-start during
 *   playback triggers barge-in (generation bump + response.cancel),
 * - screen frames are sent on demand and de-duplicated (identical payload
 *   is skipped),
 * - tool calls (`act`) arrive as validated `actions` events that the caller
 *   routes through the existing SafetyPolicy/approval path — this class
 *   never executes actions itself,
 * - an epoch guards every async callback: bumping the epoch (stop, new
 *   session, barge-in) discards late server events,
 * - egress accounting is reported via a callback (seconds of audio, frames),
 *   the session itself stores no audio or frames.
 */

export interface RealtimeResidentOptions {
  sessionId: string
  instructions?: string
  onEvent: (event: RealtimeEvent) => void
  /** Audio sink for realtime-model speech (generation-gated). */
  audioSink?: RealtimeAudioSink
  /** Egress accounting hook: audio seconds + frame count, no content. */
  onEgress?: (kind: 'audio' | 'frame', amount: number) => void
  /** Frame send interval gate (ms). Identical frames are always skipped. */
  minFrameIntervalMs?: number
  now?: () => number
}

const RESIDENT_AUDIO_RATE = 24000

function frameFingerprint(frame: FramePayload): string {
  // Cheap content hash: length + sampled characters. Exact equality of the
  // base64 payload is what matters for de-duplication; this fingerprint is
  // only a fast reject, so collisions merely skip a redundant frame.
  const data = frame.dataBase64
  const sample =
    data.length > 64
      ? `${data.slice(0, 16)}|${data.slice(Math.floor(data.length / 2), Math.floor(data.length / 2) + 16)}|${data.slice(-16)}`
      : data
  return `${frame.mimeType}:${frame.width}x${frame.height}:${data.length}:${sample}`
}

export class RealtimeResidentSession {
  private session: RealtimeSession | null = null
  private epoch = 0
  private closed = false
  private audioSeconds = 0
  private framesSent = 0
  private lastFrameFingerprint: string | null = null
  private lastFrameAt = 0
  private currentResponseGeneration: number | null = null
  readonly audioArbiter: RealtimeAudioArbiter | null

  constructor(
    private readonly provider: RealtimeProvider,
    private readonly options: RealtimeResidentOptions
  ) {
    this.audioArbiter = options.audioSink ? new RealtimeAudioArbiter(options.audioSink) : null
  }

  get currentEpoch(): number {
    return this.epoch
  }

  get isConnected(): boolean {
    return this.session !== null && !this.closed
  }

  get stats(): { audioSeconds: number; framesSent: number; epoch: number } {
    return { audioSeconds: this.audioSeconds, framesSent: this.framesSent, epoch: this.epoch }
  }

  async connect(signal?: AbortSignal): Promise<void> {
    if (this.session) return
    const epochAtConnect = this.epoch
    const controller = signal ?? new AbortController().signal
    // The provider contract requires a signal; resident sessions own their
    // lifetime via close()/invalidate(), so an external signal is only an
    // additional abort source.
    const live = await this.provider.connect({
      sessionId: this.options.sessionId,
      turnId: `resident-${epochAtConnect}`,
      instructions: this.options.instructions,
      signal: controller,
      onEvent: (event) => this.handleServerEvent(event, epochAtConnect)
    } satisfies RealtimeConnectOptions)
    if (this.epoch !== epochAtConnect || this.closed) {
      await live.close().catch(() => undefined)
      return
    }
    this.session = live
  }

  private handleServerEvent(event: RealtimeEvent, epochAtEvent: number): void {
    if (this.closed || this.epoch !== epochAtEvent) return // stale epoch: discard
    switch (event.type) {
      case 'speech': {
        const generation = this.currentResponseGeneration
        if (this.audioArbiter && generation !== null) {
          try {
            const buffer = Buffer.from(event.audioBase64, 'base64')
            this.audioArbiter.play(
              generation,
              buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
            )
          } catch {
            // malformed audio chunk: skip playback, keep the session alive
          }
        }
        this.options.onEvent(event)
        return
      }
      case 'speech.done':
        this.currentResponseGeneration = null
        this.options.onEvent(event)
        return
      case 'status':
        if (event.status === 'speech_started') {
          this.bargeIn()
        }
        this.options.onEvent(event)
        return
      default:
        this.options.onEvent(event)
    }
  }

  /**
   * Stream one mic chunk to the server. Caller owns the push-to-talk gate:
   * chunks only arrive here while listening is allowed. Returns false when
   * no live session exists (chunk dropped, nothing buffered).
   */
  sendAudio(pcm16: ArrayBuffer, sampleRate: number): boolean {
    if (!this.session || this.closed) return false
    this.session.sendAudio(pcm16, sampleRate)
    const seconds = sampleRate > 0 ? pcm16.byteLength / 2 / sampleRate : 0
    this.audioSeconds += seconds
    if (seconds > 0) this.options.onEgress?.('audio', seconds)
    return true
  }

  /** Send a screen frame; identical consecutive frames and sub-interval frames are skipped. */
  sendFrame(frame: FramePayload): boolean {
    if (!this.session || this.closed) return false
    const fingerprint = frameFingerprint(frame)
    if (fingerprint === this.lastFrameFingerprint) return false
    const now = this.options.now ? this.options.now() : Date.now()
    const minInterval = this.options.minFrameIntervalMs ?? 0
    if (minInterval > 0 && this.lastFrameFingerprint !== null && now - this.lastFrameAt < minInterval) {
      return false
    }
    this.session.sendFrame(frame)
    this.lastFrameFingerprint = fingerprint
    this.lastFrameAt = now
    this.framesSent += 1
    this.options.onEgress?.('frame', 1)
    return true
  }

  /** Mark the start of a server response so its audio chunks can be generation-tagged. */
  beginResponse(): number | null {
    if (!this.audioArbiter) return null
    const generation = this.audioArbiter.beginResponse()
    this.currentResponseGeneration = generation
    return generation
  }

  /**
   * User barge-in (speech over playback, Esc, steering): bump the epoch so
   * late events from the interrupted response are discarded, cancel the
   * server response, and silence local playback immediately.
   */
  bargeIn(): void {
    this.epoch += 1
    this.currentResponseGeneration = null
    this.audioArbiter?.bargeIn()
    this.session?.interrupt()
  }

  /** Invalidate everything in flight (stop / session replacement) without closing the socket. */
  invalidate(reason = 'invalidated'): void {
    void reason
    this.epoch += 1
    this.currentResponseGeneration = null
    this.audioArbiter?.stop()
    this.session?.interrupt()
  }

  async close(): Promise<void> {
    this.closed = true
    this.epoch += 1
    this.currentResponseGeneration = null
    const live = this.session
    this.session = null
    this.lastFrameFingerprint = null
    if (live) await live.close().catch(() => undefined)
  }

  /** Resident audio egress rate constant for callers accounting at 24 kHz. */
  static readonly inputRate = RESIDENT_AUDIO_RATE
}
