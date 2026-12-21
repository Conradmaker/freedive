import type { Action } from '@shared/actions'
import type {
  FramePayload,
  RealtimeConnectOptions,
  RealtimeEvent,
  RealtimeProvider,
  RealtimeSession,
  ToolResultInput
} from '@shared/provider'
import { resamplePcmBuffer } from '../../audio/vad'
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
 *
 * Speech prefetch, early tool-call forwarding and round/call-id guards are
 * adapted from Opensky `app/realtime.js` (MIT) — see THIRD_PARTY_NOTICES.md.
 */

export interface RealtimeResidentOptions {
  sessionId: string
  instructions?: string
  outputModalities?: Array<'text' | 'audio'>
  voice?: string
  onEvent: (event: RealtimeEvent) => void
  /** Audio sink for realtime-model speech (generation-gated). */
  audioSink?: RealtimeAudioSink
  /** Egress accounting hook: audio seconds + frame count, no content. */
  onEgress?: (kind: 'audio' | 'frame', amount: number) => void
  /** Frame send interval gate (ms). Identical frames are always skipped. */
  minFrameIntervalMs?: number
  /**
   * Frame sampler for the 350 ms speech prefetch (Opensky realtime.js): the
   * opening frame is uploaded when speech starts, later samples stay local
   * and only the latest is uploaded when the utterance commits.
   */
  sampleFrame?: () => Promise<FramePayload | null>
  prefetchIntervalMs?: number
  now?: () => number
}

const RESIDENT_AUDIO_RATE = 24000
const PREFETCH_INTERVAL_MS = 350
const PREFETCH_MAX_AGE_MS = 500
const MAX_RESIDENT_ROUNDS = 20

interface PrefetchedFrame {
  frame: FramePayload
  at: number
}

export interface ResidentActionsResult {
  actions: Action[]
  say?: string
  callId?: string
}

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
  private invalidated = false
  private socketClosed = false
  private pendingTurn: {
    resolve: (result: ResidentActionsResult) => void
    reject: (error: Error) => void
    timer: ReturnType<typeof setTimeout>
    signal?: AbortSignal
    onAbort?: () => void
  } | null = null
  /** Drop assistant/speech/actions from the response cancelled by barge-in. */
  private dropResponse = false
  /** True only after real mic audio has been streamed on this socket (blocks unsolicited server tool calls). */
  private streamedAudio = false
  private voiceTurnPending = false
  /** True while a voice-initiated multi-step tool chain is actively exchanging tool results. */
  private voiceChainActive = false
  private lastUserTranscript: string | undefined
  /** Accumulated non-final user transcript deltas (Gemini Live emits inputTranscription with final=false). */
  private pendingUserTranscript = ''
  private lastServerEventAt = 0
  private rounds = 0
  private seenCallIds = new Set<string>()
  private audioSeconds = 0
  private framesSent = 0
  private lastFrameFingerprint: string | null = null
  private lastFrameAt = 0
  private currentResponseGeneration: number | null = null
  private prefetchTimer: ReturnType<typeof setTimeout> | undefined
  private prefetchGeneration = 0
  private prefetchFirstSentKey: string | null = null
  private prefetchUploadedKey: string | null = null
  private prefetchLatest: PrefetchedFrame | null = null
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
    return this.session !== null && !this.closed && !this.invalidated && !this.socketClosed
  }

  get hasPendingTurn(): boolean {
    return this.pendingTurn !== null
  }

  /**
   * Claims a voice-initiated turn when mic audio was streamed and committed on
   * this socket. Returns false for unsolicited server tool calls with no user speech.
   */
  consumeVoiceTurn(): boolean {
    if (this.pendingTurn !== null || !this.voiceTurnPending) return false
    this.voiceTurnPending = false
    this.voiceChainActive = true
    return true
  }

  /** True while a voice-initiated multi-step tool chain is still awaiting the next server step. */
  get isVoiceChainActive(): boolean {
    return this.voiceChainActive
  }

  /** Latest finalized or accumulated user speech transcript heard by the Realtime session (for scope checks). */
  get latestUserTranscript(): string | undefined {
    const trimmed = this.pendingUserTranscript.trim()
    return this.lastUserTranscript ?? (trimmed || undefined)
  }

  get sessionId(): string {
    return this.options.sessionId
  }

  get stats(): { audioSeconds: number; framesSent: number; epoch: number; rounds: number; lastServerEventAt: number } {
    return {
      audioSeconds: this.audioSeconds,
      framesSent: this.framesSent,
      epoch: this.epoch,
      rounds: this.rounds,
      lastServerEventAt: this.lastServerEventAt
    }
  }

  private now(): number {
    return this.options.now ? this.options.now() : Date.now()
  }

  private sessionAbort = new AbortController()
  private pendingAssistantText = ''

  async connect(signal?: AbortSignal): Promise<void> {
    if (this.session) return
    const epochAtConnect = this.epoch
    if (signal?.aborted) throw new Error('Realtime connection aborted')
    // Own a session-scoped AbortController so aborting or steering a single
    // turn never tears down the persistent WebSocket connection.
    this.sessionAbort = new AbortController()
    const onHandshakeAbort = (): void => this.sessionAbort.abort()
    signal?.addEventListener('abort', onHandshakeAbort, { once: true })
    let live: RealtimeSession
    try {
      live = await this.provider.connect({
        sessionId: this.options.sessionId,
        turnId: `resident-${epochAtConnect}`,
        instructions: this.options.instructions,
        ...(this.options.outputModalities ? { outputModalities: this.options.outputModalities } : {}),
        ...(this.options.voice ? { voice: this.options.voice } : {}),
        signal: this.sessionAbort.signal,
        onEvent: (event) => this.handleServerEvent(event)
      } satisfies RealtimeConnectOptions)
    } finally {
      signal?.removeEventListener('abort', onHandshakeAbort)
    }
    if (this.epoch !== epochAtConnect || this.closed || this.invalidated) {
      await live.close().catch(() => undefined)
      return
    }
    this.session = live
    this.socketClosed = false
  }

  private resetRoundGuards(): void {
    this.rounds = 0
    this.seenCallIds.clear()
  }

  private settlePending(outcome: { result: ResidentActionsResult } | { error: Error }): void {
    const pending = this.pendingTurn
    if (!pending) return
    this.pendingTurn = null
    this.pendingAssistantText = ''
    clearTimeout(pending.timer)
    if (pending.signal && pending.onAbort) {
      pending.signal.removeEventListener('abort', pending.onAbort)
    }
    if ('result' in outcome) pending.resolve(outcome.result)
    else pending.reject(outcome.error)
  }

  private rejectPending(error: Error): void {
    if (this.pendingTurn) this.settlePending({ error })
  }

  private pause(message: string): void {
    this.options.onEvent({ type: 'error', message, recoverable: false })
    this.rejectPending(new Error(message))
  }

  private handleServerEvent(event: RealtimeEvent): void {
    if (this.closed || this.invalidated) return
    this.lastServerEventAt = this.now()
    if (this.dropResponse) {
      const fromCancelledResponse =
        event.type === 'speech' ||
        event.type === 'speech.done' ||
        (event.type === 'transcript' && event.role === 'assistant') ||
        event.type === 'actions'
      if (fromCancelledResponse) return
    }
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
      case 'actions': {
        // Early first tool call: the validated actions are forwarded the
        // moment the item completes, without waiting for response.done.
        if (event.callId) {
          if (this.seenCallIds.has(event.callId)) {
            this.pause('Paused · Duplicate or missing tool ID.')
            return
          }
          this.seenCallIds.add(event.callId)
        }
        this.rounds += 1
        if (this.rounds > MAX_RESIDENT_ROUNDS) {
          this.pause('Paused after 20 steps. Ask to continue.')
          return
        }
        this.options.onEvent(event)
        this.settlePending({
          result: {
            actions: event.actions,
            ...(event.say !== undefined ? { say: event.say } : {}),
            ...(event.callId ? { callId: event.callId } : {})
          }
        })
        return
      }
      case 'transcript': {
        if (event.role === 'user') {
          if (event.final && event.text.trim()) {
            this.lastUserTranscript = event.text.trim()
            this.pendingUserTranscript = ''
            // Opensky `gemini-wire.js`: Gemini Live may emit inputTranscription without a
            // preceding voiceActivity frame; arm the voice turn whenever user speech arrived.
            if (this.streamedAudio && !this.pendingTurn) this.voiceTurnPending = true
          } else if (!event.final && event.text) {
            this.pendingUserTranscript = `${this.pendingUserTranscript}${event.text}`
            if (this.streamedAudio && !this.pendingTurn && event.text.trim()) {
              this.voiceTurnPending = true
            }
          }
        }
        if (event.role === 'assistant' && this.pendingTurn) {
          this.pendingAssistantText = event.final
            ? event.text
            : `${this.pendingAssistantText}${event.text}`
        }
        this.options.onEvent(event)
        return
      }
      case 'status':
        if (event.status === 'speech_started') {
          // Interrupt any response in flight, then start the 350 ms prefetch
          // for the utterance that just began.
          this.bargeIn()
          this.lastUserTranscript = undefined
          this.pendingUserTranscript = ''
          if (this.streamedAudio) this.voiceTurnPending = true
          this.startPrefetch()
        } else if (event.status === 'audio_committed') {
          // New utterance committed: stop discarding, flush the latest
          // prefetched frame, reset the tool-round counter, then ask for a
          // response because server VAD runs with create_response:false.
          this.dropResponse = false
          if (this.streamedAudio) this.voiceTurnPending = true
          this.resetRoundGuards()
          this.flushPrefetch()
          this.session?.requestResponse?.()
        } else if (event.status === 'response_started') {
          this.dropResponse = false
          this.pendingAssistantText = ''
          // Preserve round/callId guards across steps of an active voice tool chain
          // so the 20-round cap and duplicate call-ID guard cannot be defeated.
          if (!this.voiceChainActive) this.resetRoundGuards()
          this.stopPrefetch()
        } else if (event.status === 'tool_cancelled') {
          this.voiceTurnPending = false
          this.voiceChainActive = false
        } else if (event.status === 'idle') {
          // Text-only reply finished without calling the `act` tool: settle
          // immediately instead of waiting 30 s for a timeout.
          if (this.pendingTurn) {
            const say = this.pendingAssistantText.trim()
            this.settlePending({
              result: {
                actions: [],
                ...(say ? { say } : {})
              }
            })
          }
        } else if (event.status === 'closed') {
          this.socketClosed = true
          this.voiceTurnPending = false
          this.voiceChainActive = false
          this.rejectPending(new Error('Realtime connection closed'))
        }
        this.options.onEvent(event)
        return
      case 'error':
        if (!event.recoverable) this.rejectPending(new Error(event.message))
        this.options.onEvent(event)
        return
      default:
        this.options.onEvent(event)
    }
  }

  private startPrefetch(): void {
    this.stopPrefetch()
    const sample = this.options.sampleFrame
    if (!sample) return
    const generation = this.prefetchGeneration
    const interval = Math.max(50, this.options.prefetchIntervalMs ?? PREFETCH_INTERVAL_MS)
    const tick = async (): Promise<void> => {
      this.prefetchTimer = undefined
      if (this.closed || this.invalidated || this.prefetchGeneration !== generation) return
      let frame: FramePayload | null = null
      try {
        frame = await sample()
      } catch {
        frame = null
      }
      if (this.closed || this.invalidated || this.prefetchGeneration !== generation) return
      if (frame) {
        this.prefetchLatest = { frame, at: this.now() }
        const key = frameFingerprint(frame)
        // Opening frame goes out immediately; later samples stay local and
        // only the latest is uploaded when the utterance commits.
        if (this.prefetchFirstSentKey === null) {
          if (this.sendFrame(frame, { immediate: true })) {
            this.prefetchFirstSentKey = key
            this.prefetchUploadedKey = key
          }
        }
      }
      this.prefetchTimer = setTimeout(() => {
        void tick()
      }, interval)
      ;(this.prefetchTimer as { unref?: () => void }).unref?.()
    }
    void tick()
  }

  private flushPrefetch(): void {
    this.stopPrefetchTimer()
    const latest = this.prefetchLatest
    if (!latest) {
      this.stopPrefetch()
      return
    }
    const fresh = this.now() - latest.at <= PREFETCH_MAX_AGE_MS
    const key = frameFingerprint(latest.frame)
    if (fresh && key !== this.prefetchUploadedKey) {
      this.sendFrame(latest.frame, { immediate: true })
    }
    this.stopPrefetch()
  }

  private stopPrefetchTimer(): void {
    if (this.prefetchTimer !== undefined) clearTimeout(this.prefetchTimer)
    this.prefetchTimer = undefined
  }

  private stopPrefetch(): void {
    this.prefetchGeneration += 1
    this.stopPrefetchTimer()
    this.prefetchFirstSentKey = null
    this.prefetchUploadedKey = null
    this.prefetchLatest = null
  }

  /**
   * Start one orchestrator turn on the resident socket: register the waiter,
   * reset per-turn round guards, and send the turn prompt (input_text +
   * response.create). Resolves with the validated `act` tool call.
   */
  requestActions(
    prompt: string,
    options: { signal?: AbortSignal; timeoutMs?: number } = {}
  ): Promise<ResidentActionsResult> {
    if (!this.session || this.closed || this.invalidated || this.socketClosed) {
      return Promise.reject(new Error('Realtime resident session is not connected'))
    }
    if (this.pendingTurn) {
      return Promise.reject(new Error('Realtime turn already in progress'))
    }
    if (options.signal?.aborted) {
      return Promise.reject(new Error('Realtime request cancelled'))
    }
    const live = this.session
    return new Promise<ResidentActionsResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pendingTurn?.timer === timer) {
          // No answer at all: after sleep or a Wi-Fi change the socket can be half-open and never close.
          // Count it as gone so the next turn opens a fresh one instead of waiting here again.
          this.socketClosed = true
          this.settlePending({ error: new Error('Realtime provider timed out waiting for actions') })
        }
      }, options.timeoutMs ?? 30_000)
      ;(timer as { unref?: () => void }).unref?.()
      const signal = options.signal
      const onAbort = (): void => {
        this.settlePending({ error: new Error('Realtime request cancelled') })
      }
      if (signal) signal.addEventListener('abort', onAbort, { once: true })
      this.pendingTurn = {
        resolve,
        reject,
        timer,
        ...(signal ? { signal, onAbort } : {})
      }
      this.resetRoundGuards()
      try {
        live.sendText(prompt)
      } catch (error) {
        this.settlePending({
          error: error instanceof Error ? error : new Error(String(error))
        })
      }
    })
  }

  /**
   * Return the action outcome (+ optional fresh frame) for `callId` on the
   * same socket. Returns false when the socket is gone or lacks tool support.
   */
  submitToolResult(callId: string, result: ToolResultInput): boolean {
    if (!this.session || this.closed || this.invalidated || this.socketClosed) return false
    const send = this.session.sendToolResult
    if (typeof send !== 'function') return false
    const silent = result.continueResponse === false
    if (silent) {
      send.call(this.session, callId, result.summary, undefined, { silent: true })
    } else {
      send.call(this.session, callId, result.summary, result.frame)
    }
    // Allow multi-step voice tool continuation up to MAX_RESIDENT_ROUNDS while
    // still keeping unsolicited calls (no prior user audio) strictly blocked.
    if (silent) {
      this.voiceChainActive = false
      this.voiceTurnPending = false
    } else if (this.voiceChainActive && this.streamedAudio && this.rounds < MAX_RESIDENT_ROUNDS) {
      this.voiceTurnPending = true
    }
    if (result.continueResponse && this.voiceChainActive && this.rounds < MAX_RESIDENT_ROUNDS) {
      // OpenAI Realtime omits automatic response.create inside sendToolResult; trigger it
      // explicitly when an external voice chain has more steps to execute.
      this.session.requestResponse?.()
    }
    if (result.frame && !silent) {
      this.lastFrameFingerprint = frameFingerprint(result.frame)
      this.lastFrameAt = this.now()
      this.framesSent += 1
      this.options.onEgress?.('frame', 1)
    }
    return true
  }

  /**
   * Stream one mic chunk to the server. Caller owns the push-to-talk gate:
   * chunks only arrive here while listening is allowed. Returns false when
   * no live session exists (chunk dropped, nothing buffered).
   */
  sendAudio(pcm16: ArrayBuffer, sampleRate: number): boolean {
    if (!this.session || this.closed || this.invalidated) return false
    const validRate = Number.isFinite(sampleRate) && sampleRate > 0
    // Resample once directly to the provider's native rate (16 kHz for Gemini, 24 kHz for OpenAI)
    // to avoid double-resampling degradation and extra CPU work.
    const targetRate = this.session.inputRate ?? RESIDENT_AUDIO_RATE
    const aligned = pcm16.byteLength % 2 === 0 ? pcm16 : pcm16.slice(0, pcm16.byteLength - 1)
    const resampled =
      validRate && sampleRate !== targetRate
        ? resamplePcmBuffer(aligned, sampleRate, targetRate)
        : aligned
    this.session.sendAudio(resampled, validRate ? targetRate : sampleRate)
    this.streamedAudio = true
    const seconds = validRate ? pcm16.byteLength / 2 / sampleRate : 0
    this.audioSeconds += seconds
    if (seconds > 0) this.options.onEgress?.('audio', seconds)
    return true
  }

  /** Send a screen frame; identical consecutive frames and sub-interval frames are skipped. */
  sendFrame(frame: FramePayload, options: { immediate?: boolean } = {}): boolean {
    if (!this.session || this.closed || this.invalidated) return false
    const fingerprint = frameFingerprint(frame)
    if (fingerprint === this.lastFrameFingerprint) return false
    const now = this.now()
    const minInterval = this.options.minFrameIntervalMs ?? 0
    if (
      !options.immediate &&
      minInterval > 0 &&
      this.lastFrameFingerprint !== null &&
      now - this.lastFrameAt < minInterval
    ) {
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
   * User barge-in (speech over playback, Esc, steering): bump the epoch,
   * discard late events from the cancelled response, cancel the server
   * response, and silence local playback immediately.
   */
  bargeIn(): void {
    this.epoch += 1
    this.dropResponse = true
    this.voiceTurnPending = false
    this.voiceChainActive = false
    this.rejectPending(new Error('Realtime request cancelled'))
    this.stopPrefetch()
    this.currentResponseGeneration = null
    this.audioArbiter?.bargeIn()
    this.session?.interrupt()
  }

  /** Invalidate everything in flight (stop / session replacement) without closing the socket. */
  invalidate(reason = 'invalidated'): void {
    void reason
    this.epoch += 1
    this.invalidated = true
    this.dropResponse = false
    this.streamedAudio = false
    this.voiceTurnPending = false
    this.voiceChainActive = false
    this.lastUserTranscript = undefined
    this.pendingUserTranscript = ''
    this.rejectPending(new Error('Realtime request cancelled'))
    this.stopPrefetch()
    this.currentResponseGeneration = null
    this.audioArbiter?.stop()
    this.session?.interrupt()
  }

  async close(): Promise<void> {
    this.closed = true
    this.epoch += 1
    this.streamedAudio = false
    this.voiceTurnPending = false
    this.voiceChainActive = false
    this.lastUserTranscript = undefined
    this.pendingUserTranscript = ''
    this.sessionAbort.abort()
    this.rejectPending(new Error('Realtime session closed'))
    this.stopPrefetch()
    this.currentResponseGeneration = null
    const live = this.session
    this.session = null
    this.lastFrameFingerprint = null
    if (live) await live.close().catch(() => undefined)
  }

  /** Resident audio egress rate constant for callers accounting at 24 kHz. */
  static readonly inputRate = RESIDENT_AUDIO_RATE
}
