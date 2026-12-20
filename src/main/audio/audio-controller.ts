import { soundsFinished } from './sentence-end'
import { int16ToFloat32, resamplePcm, rmsEnergy, VadDetector } from './vad'
import type { LocalStt } from './stt'
import type { FreediveSettings } from '../core/settings'
import { cleanTranscript, heardSpeech, isStopPhrase } from './utterance'

export interface AudioControllerDeps {
  stt: LocalStt
  getSettings: () => FreediveSettings
  onTranscript: (text: string) => void | Promise<void>
  onLevel?: (level: number) => void
  /** Called with accepted audio duration (seconds); used for realtime egress. */
  onProcessed?: (seconds: number) => void
  onSpeechStart?: () => void
  /** Sustained clear voice above the echo floor (~180 ms): triggers crisp auto barge-in without false positives. */
  onSustainedVoice?: () => void
  onSpeechEnd?: () => void
  /** Whole-utterance stop word ("stop", "정지", "やめて", ...) arrived. */
  onStopPhrase?: () => void
  onError?: (message: string) => void
  /** Drop echo/duplicate transcripts before stop-phrase or user routing. */
  shouldIgnoreTranscript?: (text: string) => boolean
  /**
   * Partial transcription callback (TASK-8): fired roughly once per second
   * while an utterance is in progress, with the accumulated-so-far text.
   * Provisional by definition — consumers must gate any early start through
   * the decision layer and never execute non-reversible actions on it.
   */
  onPartialTranscript?: (text: string) => void | Promise<void>
  /** True when the text runs without a model (an instant command), so it need not wait out the pause. */
  isInstant?: (text: string) => boolean
  /** Speech paused and this is what was said so far (not an instant command): planning may start now. */
  onPausedTranscript?: (text: string) => void
  /** Speech went on after that pause: drop what was started for it. */
  onPauseResumed?: () => void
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
/** A pause this long starts the final transcription early. */
const EARLY_PAUSE_SAMPLES = 16000 * 0.2
/** Sooner for a clip short enough to be a command (Opensky: 120 ms, clips up to 3 s). */
const EARLY_COMMAND_PAUSE_SAMPLES = 16000 * 0.12
const COMMAND_MAX_SAMPLES = 16000 * 3
/** An instant command still waits for this much quiet, so a gap between words does not cut it (Opensky: 260 ms). */
const INSTANT_END_SAMPLES = 16000 * 0.26
/**
 * Opensky #376: a pause for thought must not cut a request in two, so a sentence
 * ends after 0.9 s of quiet; an instant command or "stop" heard at the early pause ends at once.
 */
const END_OF_SPEECH_MS = 900
/** "I speak slowly" (accessibility, P2-17): twice the pause before a sentence ends. */
const SLOW_END_OF_SPEECH_MS = 1800

/** Strict-quiet margin (Freefall `audio/early.py`): soft speech 6 dB over noise floor invalidates an early snapshot. */
const EARLY_QUIET_MARGIN_DB = 6
/** Sustained loud voice needed for smart `auto` barge-in (avoids speaker-echo false stops). */
const SUSTAINED_BARGE_IN_MS = 180
const SUSTAINED_BARGE_IN_DB_MARGIN = 12
const SUSTAINED_BARGE_IN_MIN_RMS = 0.035
/** Suppress identical back-to-back final transcripts inside this window (except explicit repeat words). */
const DUPLICATE_TRANSCRIPT_MS = 1500
const ALLOW_REPEAT_PHRASE =
  /^(?:again|repeat|more|a\s+little\s+more|one\s+more|다시|한\s*번\s*더|계속|조금\s*더|좀\s*더|더|もう一度|もっと|再来|再一次|继续|繼續|फिर\s*से)[.!。！?\s]*$/i

export class AudioController {
  private readonly vad = new VadDetector(16000, { silenceHangoverMs: END_OF_SPEECH_MS })
  private listening = false
  private transcribing = false
  private readonly transcriptionQueue: Array<() => Promise<string>> = []
  /** The transcription started when the current pause began (see maybeEarly). */
  private early: Promise<string> | null = null
  /** The early transcription is an instant command: end once the pause is long enough. */
  private instant = false
  /** Bumped by each discard, so a transcription that finishes afterwards is dropped. */
  private discards = 0
  private partial: PartialState | null = null
  private sustainedVoiceMs = 0
  private sustainedVoiceFired = false
  private lastTranscript: { key: string; at: number } | null = null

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
    return this.listening
  }

  canCapture(): boolean {
    const settings = this.deps.getSettings()
    if (settings.autoListen && !settings.pushToTalk) return true
    return this.listening
  }

  startListening(): void {
    this.listening = true
    this.vad.reset()
    this.early = null
    this.sustainedVoiceMs = 0
    this.sustainedVoiceFired = false
    this.partial = { sentSamples: 0, lastPending: 0, inFlight: false, dirty: false }
  }

  stopListening(discard = false): void {
    this.listening = false
    if (discard) {
      // Anything heard but not yet acted on is dropped, including transcriptions in flight.
      this.transcriptionQueue.length = 0
      this.discards += 1
      this.early = null
    }
    // Push-to-talk release: finish the utterance that is still open so its
    // transcription does not wait for a silence hangover that will never arrive.
    // Discard drops it instead.
    if (this.vad.pendingSamples > 0) {
      const utterance = this.vad.takeUtterance()
      this.vad.reset()
      this.partial = null
      if (utterance.length > 0 && !discard) {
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
    // Avoid paid 1 Hz cloud STT uploads when streaming early-start is disabled.
    const settings = this.deps.getSettings()
    if (settings.sttEngine === 'server' && !settings.streamingIntentEnabled) return
    // Once a pause begins (or early final transcription is already in flight),
    // do not launch a competing partial STT job on the same CPU/device.
    if (this.early || this.vad.trailingSilenceSamples >= EARLY_COMMAND_PAUSE_SAMPLES) return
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
      if (this.partial === state && trimmed && !this.deps.shouldIgnoreTranscript?.(trimmed)) {
        await callback(trimmed)
      }
    } catch (error) {
      this.deps.onError?.(error instanceof Error ? error.message : String(error))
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

    const rawRms = rmsEnergy(int16)
    const level = Math.min(1, rawRms * 4)
    this.deps.onLevel?.(level)
    const chunkSeconds = sampleCount / sampleRate
    this.deps.onProcessed?.(chunkSeconds)

    const pcm16k = sampleRate === 16000 ? int16 : resamplePcm(int16, sampleRate, 16000)
    this.vad.silenceHangoverMs = this.deps.getSettings().slowSpeech ? SLOW_END_OF_SPEECH_MS : END_OF_SPEECH_MS
    const events = this.vad.push(pcm16k)
    let ended = false
    for (const event of events) {
      if (event.type === 'speech-start') {
        this.sustainedVoiceMs = 0
        this.sustainedVoiceFired = false
        this.deps.onSpeechStart?.()
      }
      if (event.type === 'speech-end' || event.type === 'forced-end') {
        ended = true
        this.sustainedVoiceMs = 0
        this.sustainedVoiceFired = false
        this.deps.onSpeechEnd?.()
        const utterance = this.vad.takeUtterance()
        this.partial = null
        if (utterance.length > 0) {
          void this.transcribe(utterance)
        }
      }
    }
    if (!ended && this.deps.onSustainedVoice && !this.sustainedVoiceFired) {
      const loudVoice =
        this.vad.currentState === 'speech' &&
        rawRms >= SUSTAINED_BARGE_IN_MIN_RMS &&
        this.vad.lastFrameDb >= this.vad.noiseFloorDb + SUSTAINED_BARGE_IN_DB_MARGIN
      if (loudVoice) {
        this.sustainedVoiceMs += chunkSeconds * 1000
        if (this.sustainedVoiceMs >= SUSTAINED_BARGE_IN_MS) {
          this.sustainedVoiceFired = true
          this.deps.onSustainedVoice()
        }
      } else {
        this.sustainedVoiceMs = Math.max(0, this.sustainedVoiceMs - chunkSeconds * 500)
      }
    }
    if (!ended) {
      this.maybePartial(this.vad.currentState === 'speech')
      this.maybeEarly()
    }
    return { accepted: true, level }
  }

  /**
   * Opensky: start the final transcription as soon as a pause begins, so the
   * end-of-speech wait and the transcription overlap. Speaking again drops it.
   */
  private maybeEarly(): void {
    const quiet = this.vad.trailingSilenceSamples
    const startAt = this.vad.pendingSamples <= COMMAND_MAX_SAMPLES ? EARLY_COMMAND_PAUSE_SAMPLES : EARLY_PAUSE_SAMPLES
    const softTrailingVoice =
      this.early !== null &&
      this.vad.lastFrameDb > this.vad.noiseFloorDb + EARLY_QUIET_MARGIN_DB &&
      this.vad.lastFrameDb > -48
    if (quiet < startAt || softTrailingVoice) {
      if (this.early) this.deps.onPauseResumed?.()
      this.early = null
      this.instant = false
      return
    }
    if (this.instant && quiet >= INSTANT_END_SAMPLES) return this.endUtterance()
    if (this.early) return
    const snapshot = this.vad.peekUtterance()
    if (!heardSpeech(snapshot, 16000)) return
    const text = this.deps.stt.transcribe(snapshot, 16000)
    text.catch(() => undefined) // a dropped one must not surface as unhandled
    this.early = text
    void text.then((raw) => {
      const heard = cleanTranscript(raw)
      // Still quiet since the pause began, and nothing a model needs: end the utterance once the pause is long enough.
      if (this.early !== text) return
      // A request that closes its sentence ("…눌러줘") ends at the short pause too, unless the user speaks slowly.
      const finished = !this.deps.getSettings().slowSpeech && soundsFinished(heard)
      if (!(isStopPhrase(heard) || this.deps.isInstant?.(heard) || finished)) {
        if (heard && !this.deps.shouldIgnoreTranscript?.(heard)) this.deps.onPausedTranscript?.(heard)
        return
      }
      this.instant = true
      // "로그인 눌러줘": the words are here ~50 ms before the end is confirmed; planning can start on them.
      // Not for "stop" or a local instant command, which need no model.
      if (finished && heard && !isStopPhrase(heard) && !this.deps.isInstant?.(heard) && !this.deps.shouldIgnoreTranscript?.(heard)) {
        this.deps.onPausedTranscript?.(heard)
      }
      if (this.vad.trailingSilenceSamples >= INSTANT_END_SAMPLES) this.endUtterance()
    }, () => undefined)
  }

  private endUtterance(): void {
    this.instant = false
    const utterance = this.vad.takeUtterance()
    this.vad.reset()
    this.partial = null
    this.deps.onSpeechEnd?.()
    this.transcribe(utterance)
  }

  private transcribe(utterance: Int16Array): void {
    // Reuse the transcription started at the pause: it already covers every voiced sample.
    const early = this.early
    this.early = null
    // Silence gate: nothing quieter than -55 dBFS in every 30 ms window is
    // transcribed or forwarded to a cloud speech service.
    if (!heardSpeech(utterance, 16000)) return
    // Preserve every utterance: a transcription already in flight must not
    // make the next finished utterance disappear.
    // Opensky PR #565 voice-request recovery: if the speculative early transcription threw
    // or returned empty/noise-only text, transparently retry once on the full final clip.
    const job = early
      ? async (): Promise<string> => {
          try {
            const text = await early
            if (cleanTranscript(text)) return text
          } catch {
            // Fall through to full-utterance recovery below.
          }
          return this.deps.stt.transcribe(utterance, 16000)
        }
      : () => this.deps.stt.transcribe(utterance, 16000)
    this.transcriptionQueue.push(job)
    if (this.transcriptionQueue.length > 8) this.transcriptionQueue.shift()
    void this.drainTranscriptions()
  }

  private async drainTranscriptions(): Promise<void> {
    if (this.transcribing) return
    this.transcribing = true
    try {
      while (this.transcriptionQueue.length > 0) {
        const job = this.transcriptionQueue.shift()!
        const discards = this.discards
        try {
          const raw = await job()
          const text = cleanTranscript(raw)
          if (!text || discards !== this.discards) continue
          if (this.deps.shouldIgnoreTranscript?.(text)) continue
          if (isStopPhrase(text)) {
            this.deps.onStopPhrase?.()
            continue
          }
          const now = Date.now()
          const dedupeKey = text.toLowerCase().replace(/\s+/g, ' ').trim()
          if (
            !ALLOW_REPEAT_PHRASE.test(text) &&
            this.lastTranscript &&
            this.lastTranscript.key === dedupeKey &&
            now - this.lastTranscript.at < DUPLICATE_TRANSCRIPT_MS
          ) {
            continue
          }
          this.lastTranscript = { key: dedupeKey, at: now }
          await this.deps.onTranscript(text)
        } catch (error) {
          this.deps.onError?.(error instanceof Error ? error.message : String(error))
        }
      }
    } finally {
      this.transcribing = false
    }
  }

  /** Exposed for tests: float32 view of an utterance (kept for diagnostics). */
  static toFloat32(pcm: Int16Array): Float32Array {
    return int16ToFloat32(pcm)
  }
}
