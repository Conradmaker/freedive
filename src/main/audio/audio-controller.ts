import { int16ToFloat32, resamplePcm, rmsEnergy, VadDetector } from './vad'
import type { LocalStt } from './stt'
import type { FreediveSettings } from '../core/settings'
import { cleanTranscript, heardSpeech, isStopPhrase } from './utterance'

export interface AudioControllerDeps {
  stt: LocalStt
  getSettings: () => FreediveSettings
  onTranscript: (text: string) => void | Promise<void>
  /** Called after the current final settles, including empty text and errors. */
  onTranscriptionEnd?: () => void
  onLevel?: (level: number) => void
  /** Called with accepted audio duration (seconds); used for realtime egress. */
  onProcessed?: (seconds: number) => void
  onSpeechStart?: () => void
  onSpeechEnd?: () => void
  /** Whole-utterance stop word ("stop", "정지", "やめて", ...) arrived. */
  onStopPhrase?: () => void
  onError?: (message: string) => void
  /**
   * Partial transcription callback (TASK-8): fired roughly once per second
   * while an utterance is in progress, with the accumulated-so-far text.
   * Provisional by definition — consumers must gate any early start through
   * the decision layer and never execute non-reversible actions on it.
   */
  onPartialTranscript?: (text: string) => void | Promise<void>
  /** Partial transcription cadence in ms of accumulated speech. Default 1000. */
  partialIntervalMs?: number
  /** Minimum accumulated speech (ms) before the first partial. Default 400. */
  partialMinMs?: number
}

export interface AudioChunkResult {
  accepted: boolean
  level?: number
}

interface PartialState {
  /** Samples (16 kHz) already covered by the last partial transcription request. */
  sentSamples: number
  /** Samples of the currently open utterance at last check. */
  lastPending: number
  inFlight: boolean
  /** Set when a newer partial trigger arrived while one was in flight. */
  dirty: boolean
}

/**
 * Microphone pipeline in the main process:
 * base64 PCM chunks -> gating (push-to-talk / auto-listen) -> resample to 16 kHz
 * -> sample-count VAD -> local Whisper transcription.
 *
 * When push-to-talk is on and the hotkey is not held, chunks are dropped before
 * any processing or provider forwarding: nothing is listened to or sent.
 *
 * Partial transcription: while an utterance is open, the accumulated PCM is
 * transcribed about once per second and reported via onPartialTranscript.
 * Partials are throttled to one in-flight request at a time and are fully
 * suppressed when the callback is not wired (zero extra STT cost).
 */
export class AudioController {
  private readonly vad = new VadDetector(16000)
  private captureState: 'idle' | 'listening' | 'cancelled' = 'idle'
  private pendingFinal?: symbol
  private partial: PartialState | null = null

  constructor(private readonly deps: AudioControllerDeps) {}

  private partialIntervalSamples(): number {
    const ms = this.deps.partialIntervalMs ?? 1000
    return Math.max(1, Math.round((ms / 1000) * 16000))
  }

  private partialMinSamples(): number {
    const ms = this.deps.partialMinMs ?? 400
    return Math.max(1, Math.round((ms / 1000) * 16000))
  }

  get isListening(): boolean {
    return this.captureState === 'listening'
  }

  get isTranscribing(): boolean {
    return this.pendingFinal !== undefined
  }

  canCapture(): boolean {
    if (this.captureState === 'cancelled') return false
    const settings = this.deps.getSettings()
    if (settings.autoListen && !settings.pushToTalk) return true
    return this.isListening
  }

  startListening(): void {
    this.captureState = 'listening'
    this.pendingFinal = undefined
    this.vad.reset()
    this.partial = { sentSamples: 0, lastPending: 0, inFlight: false, dirty: false }
  }

  /** Discard speech and invalidate outstanding STT until an explicit restart. */
  cancelListening(): void {
    this.captureState = 'cancelled'
    this.pendingFinal = undefined
    this.partial = null
    this.vad.reset()
  }

  stopListening(): void {
    if (this.captureState === 'cancelled') return
    this.captureState = 'idle'
    // Push-to-talk release: finish the utterance that is still open so its
    // transcription does not wait for a silence hangover that will never arrive.
    if (this.vad.pendingSamples > 0) {
      const utterance = this.vad.takeUtterance()
      this.vad.reset()
      this.partial = null
      if (utterance.length > 0) {
        this.deps.onSpeechEnd?.()
        void this.transcribe(utterance)
      }
    } else {
      this.partial = null
    }
  }

  /** True while a push-to-talk hold is active (renderer keydown/keyup). */
  holdStart(): void {
    this.startListening()
  }

  holdEnd(): void {
    this.stopListening()
  }

  /**
   * Snapshot of the audio accumulated for the current utterance (16 kHz),
   * without consuming it. Used by the partial-transcription path; returns an
   * empty array when no utterance is open.
   */
  peekPendingUtterance(): Int16Array {
    return this.vad.peekUtterance()
  }

  private maybePartial(isSpeechOngoing: boolean): void {
    const callback = this.deps.onPartialTranscript
    if (!callback) return
    const pending = this.vad.pendingSamples
    if (!this.partial) {
      this.partial = { sentSamples: 0, lastPending: pending, inFlight: false, dirty: false }
    }
    const state = this.partial
    state.lastPending = pending
    const due =
      pending >= this.partialMinSamples() &&
      pending - state.sentSamples >= this.partialIntervalSamples()
    if (!due) return
    if (state.inFlight) {
      state.dirty = true
      return
    }
    if (!isSpeechOngoing && this.vad.currentState !== 'speech') return
    const snapshot = this.vad.peekUtterance()
    state.sentSamples = pending
    void this.runPartial(state, snapshot)
  }

  private async runPartial(state: PartialState, snapshot: Int16Array): Promise<void> {
    const callback = this.deps.onPartialTranscript
    if (!callback || snapshot.length === 0) return
    // Silence gate: never send a quiet recording to local or cloud STT.
    if (!heardSpeech(snapshot, 16000)) return
    state.inFlight = true
    try {
      const text = await this.deps.stt.transcribe(snapshot, 16000)
      const trimmed = cleanTranscript(text)
      // Drop stale partials: a newer request may already have superseded this
      // state (listening restarted), and only the latest text matters.
      if (this.partial === state && trimmed) {
        await callback(trimmed)
      }
    } catch (error) {
      if (this.partial === state) {
        this.deps.onError?.(error instanceof Error ? error.message : String(error))
      }
    } finally {
      state.inFlight = false
      if (state.dirty && this.partial === state) {
        state.dirty = false
        const pending = this.vad.pendingSamples
        if (
          pending >= this.partialMinSamples() &&
          pending - state.sentSamples >= this.partialIntervalSamples()
        ) {
          const fresh = this.vad.peekUtterance()
          state.sentSamples = pending
          void this.runPartial(state, fresh)
        }
      }
    }
  }

  async handleChunk(pcm16Base64: string, sampleRate: number): Promise<AudioChunkResult> {
    if (!sampleRate || sampleRate < 8000 || sampleRate > 96000) {
      return { accepted: false }
    }
    if (!this.canCapture()) {
      // Push-to-talk is not held: drop the chunk without touching VAD or STT.
      return { accepted: false }
    }
    if (!pcm16Base64) return { accepted: false }
    let raw: Buffer
    try {
      raw = Buffer.from(pcm16Base64, 'base64')
    } catch {
      return { accepted: false }
    }
    const sampleCount = Math.floor(raw.byteLength / 2)
    if (sampleCount === 0) return { accepted: false }
    const int16 = new Int16Array(sampleCount)
    for (let i = 0; i < sampleCount; i += 1) int16[i] = raw.readInt16LE(i * 2)

    const level = Math.min(1, rmsEnergy(int16) * 4)
    this.deps.onLevel?.(level)
    this.deps.onProcessed?.(sampleCount / sampleRate)

    const pcm16k = sampleRate === 16000 ? int16 : resamplePcm(int16, sampleRate, 16000)
    const events = this.vad.push(pcm16k)
    let ended = false
    for (const event of events) {
      if (event.type === 'speech-start') this.deps.onSpeechStart?.()
      if (event.type === 'speech-end' || event.type === 'forced-end') {
        ended = true
        this.deps.onSpeechEnd?.()
        const utterance = this.vad.takeUtterance()
        this.partial = null
        if (utterance.length > 0) {
          void this.transcribe(utterance)
        }
      }
    }
    if (!ended) this.maybePartial(this.vad.currentState === 'speech')
    return { accepted: true, level }
  }

  private async transcribe(utterance: Int16Array): Promise<void> {
    if (this.isTranscribing || this.captureState === 'cancelled') return
    if (!heardSpeech(utterance, 16000)) return
    // Local STT can outlive a cancellation or restart. Only the owning request
    // may deliver results or release the current recording's lock.
    const request = Symbol()
    this.pendingFinal = request
    try {
      const raw = await this.deps.stt.transcribe(utterance, 16000)
      if (this.pendingFinal !== request) return
      const text = cleanTranscript(raw)
      if (!text) return
      if (isStopPhrase(text)) {
        this.deps.onStopPhrase?.()
        return
      }
      await this.deps.onTranscript(text)
    } catch (error) {
      if (this.pendingFinal === request) {
        this.deps.onError?.(error instanceof Error ? error.message : String(error))
      }
    } finally {
      if (this.pendingFinal === request) {
        this.pendingFinal = undefined
        this.deps.onTranscriptionEnd?.()
      }
    }
  }

  /** Exposed for tests: float32 view of an utterance (kept for diagnostics). */
  static toFloat32(pcm: Int16Array): Float32Array {
    return int16ToFloat32(pcm)
  }
}
