import { soundsFinished, soundsUnfinished } from './sentence-end'
import { int16ToFloat32, resamplePcm, rmsEnergy, VadDetector } from './vad'
import type { Heard } from './apple-speech'
import { MISHEARD_BELOW, UNSURE_BELOW, type LocalStt } from './stt'
import type { FreediveSettings } from '../core/settings'
import { cleanTranscript, heardSpeech, isStopPhrase } from './utterance'

export interface AudioControllerDeps {
  stt: LocalStt
  getSettings: () => FreediveSettings
  /** `sure`: how certain the recognizer is of the words (0..1), where it says. */
  onTranscript: (text: string, sure?: number) => void | Promise<void>
  onLevel?: (level: number) => void
  /** Called with accepted audio duration (seconds); used for realtime egress. */
  onProcessed?: (seconds: number) => void
  onSpeechStart?: () => void
  /** Sustained clear voice above the echo floor (~180 ms): triggers crisp auto barge-in without false positives. */
  onSustainedVoice?: () => void
  onSpeechEnd?: () => void
  /** What began as speech was noise, or held no words for Freedive. */
  onNothingSaid?: () => void
  /** Whole-utterance stop word ("stop", "정지", "やめて", ...) arrived. */
  onStopPhrase?: (text?: string) => void
  onError?: (message: string) => void
  /**
   * The words a person said, without Freedive's own voice coming back through the microphone. `enough` is false while
   * they are too few or too doubtful to be taken for a person's.
   */
  personsWords?: (text: string, sure: number) => { words: string; enough: boolean }
  /** The words of a finished sentence as they were most likely said, where they were heard as something that means nothing here. */
  heardRight?: (words: string, others: readonly string[]) => string
  /** The person's words so far, at every reading while speech goes on, however doubtful (`enough`: as in personsWords). */
  onWordsSoFar?: (text: string, sure: number, enough: boolean) => void
  /**
   * Partial transcription callback (TASK-8): fired roughly once per second
   * while an utterance is in progress, with the accumulated-so-far text.
   * Provisional by definition — consumers must gate any early start through
   * the decision layer and never execute non-reversible actions on it.
   */
  onPartialTranscript?: (text: string) => void | Promise<void>
  /** True when the text runs without a model (an instant command), so it need not wait out the pause. */
  isInstant?: (text: string) => boolean
  /** The same for words that need a moment to be understood without a model: the sentence ends as soon as that is known. */
  instantSoon?: (text: string) => Promise<boolean>
  /** Speech paused and this is what was said so far (not an instant command): planning may start now. */
  onPausedTranscript?: (text: string) => void
  /** The same for words that need no plan: more is to come ("볼륨 줄이고 …"), or no model is asked. What is over of them can be done. */
  onPausedParts?: (text: string) => void
  /** Speech went on after that pause: drop what was started for it. */
  onPauseResumed?: () => void
  /**
   * The words so far, for the screen only: between two partials, while speech goes on. Never planned on. Asked for
   * every `previewIntervalMs` of speech; undefined means the engine is too slow or paid for it.
   */
  onPreviewTranscript?: (text: string) => void
  previewIntervalMs?: () => number | undefined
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
  /** Samples covered by the last request of either kind (partial or preview). */
  seenSamples?: number
  /** The request in flight, and where the last voice in its audio ended. */
  running?: { text: Promise<Heard>; voicedEnd: number; tail: number }
  /** The words the last readings agree on, and how much audio there was when they were first complete. */
  settled?: { words: string; at: number }
  /** Those words are being read once more before the sentence is taken for over. */
  checking?: boolean
}

/** The letters alone, to compare two readings. */
const bare = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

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
/** After words that promise more ("open Notes and…"), the pause may be this long. */
const UNFINISHED_END_OF_SPEECH_MS = 2000
const SLOW_UNFINISHED_END_OF_SPEECH_MS = 2800
/** The longest single request: 15 s cut a dictated paragraph in two. Held down, the button says when it ends. */
const MAX_UTTERANCE_MS = 45_000
const MAX_HELD_UTTERANCE_MS = 120_000
/** Past this length the words on screen follow at the partial cadence only: each preview reads the whole clip again. */
const PREVIEW_MAX_SAMPLES = 16000 * 8
/** A running preview that already heard this much quiet after the last word is the final reading too. */
const REUSE_TAIL_SAMPLES = 16000 * 0.06

/**
 * Music in the room keeps the energy up after the last word, so no pause ever comes (measured 12-23: with music 5 dB
 * under the voice 0 of 14 requests ended by their pause). The words themselves say it: readings of the growing clip that
 * stay the same are the end of speech. A closed sentence ("…눌러줘") needs less of it.
 */
const SETTLED_FINISHED_MS = 500
/** Only sound and no words for this long: music. The clip is cut to its last second, so the request is not read behind it. */
const WORDLESS_SAMPLES = 16000 * 3
const WORDLESS_KEEP_SAMPLES = 16000
export { MISHEARD_BELOW }

/** Strict-quiet margin (Freefall `audio/early.py`): soft speech 6 dB over noise floor invalidates an early snapshot. */
const EARLY_QUIET_MARGIN_DB = 6
/** A "stop" heard on the way, this sure of it, counts even when the whole clip then reads as Freedive's own sentence. */
const STOP_SURE = 0.7
/** Nor does one last word less sure than this undo it: "Stop." read at 0.79 ended as "Stock." at 0.71. */
const STOP_UNDONE_SURE = 0.8
const undoesStop = (words: string, sure: number): boolean => /\s/.test(words) || sure >= STOP_UNDONE_SURE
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
  /** The mic button is held down: letting go ends the request, not a pause (Freefall: one hold, one request). */
  private held = false
  /** The transcription at the current pause ended mid-sentence. */
  private unfinished: Promise<Heard> | null = null
  private transcribing = false
  private readonly transcriptionQueue: Array<{ read: () => Promise<Heard>; stop: boolean; held: boolean }> = []
  /** The last words read in this utterance were a stop word: said over Freedive's voice, it drowns in what follows. */
  private stopHeard = false
  /** The transcription started when the current pause began (see maybeEarly). */
  private early: Promise<Heard> | null = null
  /** A transcription started at a pause is still being read, dropped or not. */
  private reading = false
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

  /** Someone is speaking, or it sounds like it. */
  get isHearing(): boolean {
    return this.vad.pendingSamples > 0
  }

  get isListening(): boolean {
    return this.listening
  }

  canCapture(): boolean {
    const settings = this.deps.getSettings()
    if (settings.autoListen && !settings.pushToTalk) return true
    return this.listening
  }

  startListening(held = false): void {
    this.listening = true
    this.held = held
    this.vad.reset()
    this.early = null
    this.sustainedVoiceMs = 0
    this.sustainedVoiceFired = false
    this.partial = { sentSamples: 0, lastPending: 0, inFlight: false, dirty: false }
  }

  stopListening(discard = false): void {
    this.listening = false
    // What was said while the button was down is read after it was let go.
    const held = this.held
    this.held = false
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
        this.transcribe(utterance, held)
      }
    } else {
      this.partial = null
    }
  }

  /** True while a push-to-talk hold is active (renderer keydown/keyup). */
  holdStart(): void {
    this.startListening(true)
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
    if (settings.sttEngine === 'server' && !settings.streamingIntentEnabled && this.deps.previewIntervalMs?.() === undefined) return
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
    if (!due) {
      this.maybePreview(state, pending)
      return
    }
    if (state.inFlight) {
      state.dirty = true
      return
    }
    if (!isSpeechOngoing && this.vad.currentState !== 'speech') return
    const snapshot = this.vad.peekUtterance()
    state.sentSamples = pending
    void this.runPartial(state, snapshot, callback)
  }

  /** The words so far on screen, sooner than the partials that planning reads (Opensky: every 300 ms). */
  private maybePreview(state: PartialState, pending: number): void {
    const show = this.deps.onPreviewTranscript
    const every = show ? this.deps.previewIntervalMs?.() : undefined
    if (!show || every === undefined || state.inFlight || this.vad.currentState !== 'speech') return
    const interval = Math.round((every / 1000) * 16000)
    if (pending < interval || pending > PREVIEW_MAX_SAMPLES || pending - (state.seenSamples ?? 0) < interval) return
    void this.runPartial(state, this.vad.peekUtterance(), show)
  }

  private persons(heard: Heard): { words: string; enough: boolean } {
    const text = cleanTranscript(heard.text)
    return (text && this.deps.personsWords?.(text, heard.sure ?? 1)) || { words: text, enough: true }
  }

  /** The same once the sentence is over: "창타다" is "창 닫아". Mumbling, and what may be Freedive's own voice, stays as it is. */
  private meant(heard: Heard, held = this.held): { words: string; enough: boolean } {
    const { words, enough } = this.persons(heard)
    if (!words || !enough || !this.deps.heardRight || (!held && (heard.sure ?? 1) < MISHEARD_BELOW)) return { words, enough }
    // The other readings are of the whole clip: of no use once a part of it was the app's own voice.
    const others = words === cleanTranscript(heard.text) ? (heard.others ?? []).map(cleanTranscript).filter(Boolean) : []
    return { words: this.deps.heardRight(words, others), enough }
  }

  /** `finished`: the sentence is over, so a doubtful one is worth reading once more. */
  private async read(pcm: Int16Array, finished = false, held = this.held): Promise<Heard> {
    const stt = this.deps.stt as Partial<Pick<LocalStt, 'hear'>> & Pick<LocalStt, 'transcribe'>
    return stt.hear ? stt.hear(pcm, 16000, finished, held) : { text: await stt.transcribe(pcm, 16000) }
  }

  /** A preview's words taken for the finished sentence; read once more when they are in doubt. */
  private async surer(preview: Promise<Heard>, clip: Int16Array): Promise<Heard> {
    const heard = await preview
    if ((heard.sure ?? 1) >= UNSURE_BELOW) return heard
    const again = await this.read(clip, true).catch(() => heard)
    return cleanTranscript(again.text) && (again.sure ?? 1) >= (heard.sure ?? 1) ? again : heard
  }

  /** The room is not quiet but the words stopped coming: the sentence is over, or there was none. */
  private endBySettledWords(state: PartialState, heard: Heard, length: number): void {
    // Only where reading the clip again and again is quick and free, and never while the button is held.
    if (this.partial !== state || this.held || this.early || this.vad.currentState !== 'speech' || this.deps.previewIntervalMs?.() === undefined) return
    const said = this.persons(heard).words
    const words = bare(said)
    if (!words) {
      state.settled = undefined
      if (length >= WORDLESS_SAMPLES) {
        this.vad.trimUtterance(WORDLESS_KEEP_SAMPLES)
        state.sentSamples = state.seenSamples = this.vad.pendingSamples
      }
      return
    }
    if (state.settled?.words !== words) {
      state.settled = { words, at: length }
      return
    }
    const slow = this.deps.getSettings().slowSpeech
    const need = soundsUnfinished(said)
      ? slow ? SLOW_UNFINISHED_END_OF_SPEECH_MS : UNFINISHED_END_OF_SPEECH_MS
      : slow ? SLOW_END_OF_SPEECH_MS : soundsFinished(said) || this.deps.isInstant?.(this.meant(heard).words) ? SETTLED_FINISHED_MS : END_OF_SPEECH_MS
    if (((length - state.settled.at) / 16000) * 1000 < need) return
    if ((heard.sure ?? 1) >= UNSURE_BELOW) return this.endWith(heard)
    // In doubt it is read once more, and first: with two people talking, the reading stood still while the words went on.
    if (state.checking) return
    state.checking = true
    const clip = this.vad.peekUtterance()
    void this.read(clip, true)
      .catch(() => heard)
      .then((again) => {
        state.checking = false
        if (this.partial !== state || this.held || this.early || this.vad.currentState !== 'speech') return
        const now = bare(this.persons(again).words)
        if (now.length > words.length && now !== words) state.settled = { words: now, at: clip.length }
        else this.endWith(now && (again.sure ?? 1) >= (heard.sure ?? 1) ? again : heard)
      })
  }

  /** The sentence is over, and this is what it says. */
  private endWith(heard: Heard): void {
    this.early = Promise.resolve(heard)
    this.endUtterance()
  }

  private async runPartial(state: PartialState, snapshot: Int16Array, callback: (text: string) => void | Promise<void>): Promise<void> {
    if (snapshot.length === 0) return
    state.seenSamples = snapshot.length
    // Silence gate: never send a quiet recording to local or cloud STT.
    if (!heardSpeech(snapshot, 16000)) return
    state.inFlight = true
    const tail = this.vad.trailingSilenceSamples
    const reading = this.read(snapshot)
    state.running = { text: reading, voicedEnd: snapshot.length - tail, tail }
    try {
      const heard = await reading
      const { words, enough } = this.persons(heard)
      const sure = heard.sure ?? 1
      // Drop stale partials: a newer request may already have superseded this
      // state (listening restarted), and only the latest text matters.
      if (this.partial === state && words) {
        if (isStopPhrase(words)) this.stopHeard ||= enough && sure >= STOP_SURE
        else if (enough && undoesStop(words, sure)) this.stopHeard = false
        this.deps.onWordsSoFar?.(words, sure, enough)
        if (enough && sure >= MISHEARD_BELOW) await callback(words)
      }
      this.endBySettledWords(state, heard, snapshot.length)
    } catch (error) {
      this.deps.onError?.(error instanceof Error ? error.message : String(error))
    } finally {
      state.inFlight = false
      state.running = undefined
      if (state.dirty && this.partial === state) {
        state.dirty = false
        const pending = this.vad.pendingSamples
        if (
          pending >= this.partialMinSamples() &&
          pending - state.sentSamples >= this.partialIntervalSamples()
        ) {
          const fresh = this.vad.peekUtterance()
          state.sentSamples = pending
          if (this.deps.onPartialTranscript) void this.runPartial(state, fresh, this.deps.onPartialTranscript)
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
    this.vad.silenceHangoverMs = this.endOfSpeechMs()
    this.vad.maxUtteranceMs = this.held ? MAX_HELD_UTTERANCE_MS : MAX_UTTERANCE_MS
    const events = this.vad.push(pcm16k)
    let ended = false
    for (const event of events) {
      if (event.type === 'speech-start') {
        this.sustainedVoiceMs = 0
        this.sustainedVoiceFired = false
        this.stopHeard = false
        this.deps.onSpeechStart?.()
      }
      if (event.type === 'false-start') {
        // The room's noise, not a voice: nothing to transcribe, and nothing started for it is kept.
        if (this.early) this.deps.onPauseResumed?.()
        this.early = null
        this.instant = false
        this.partial = null
        this.sustainedVoiceMs = 0
        this.deps.onNothingSaid?.()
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

  private endOfSpeechMs(): number {
    if (this.held) return Infinity
    const slow = this.deps.getSettings().slowSpeech
    if (this.unfinished !== null && this.unfinished === this.early) return slow ? SLOW_UNFINISHED_END_OF_SPEECH_MS : UNFINISHED_END_OF_SPEECH_MS
    return slow ? SLOW_END_OF_SPEECH_MS : END_OF_SPEECH_MS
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
    if (this.instant && !this.held && quiet >= INSTANT_END_SAMPLES) return this.endUtterance()
    if (this.early) return
    // One reading at a time: with talk behind the voice a pause begins and ends several times a second, and the
    // recognizer reads clip after clip. Eleven of them were waiting, and the last answered 3.5 s late (TASK-85).
    if (this.reading) return
    const snapshot = this.vad.peekUtterance()
    if (!heardSpeech(snapshot, 16000)) return
    // A preview begun just after the last word is reading the same words: take its answer instead of queueing behind it.
    const running = this.partial?.running
    const same = running && running.tail >= REUSE_TAIL_SAMPLES && running.voicedEnd === snapshot.length - quiet
    const text = same ? this.surer(running.text, snapshot) : this.read(snapshot, true)
    this.reading = true
    text.catch(() => undefined).finally(() => (this.reading = false)) // a dropped one must not surface as unhandled
    this.early = text
    void text.then((reading) => {
      const { words, enough } = this.meant(reading)
      const heard = enough ? words : ''
      const sure = reading.sure ?? 1
      // Still quiet since the pause began, and nothing a model needs: end the utterance once the pause is long enough.
      if (this.early !== text) {
        // Not quiet after all: with someone else talking behind it, this reading too shows whether the words went on.
        if (this.partial) this.endBySettledWords(this.partial, reading, snapshot.length)
        return
      }
      // A request that closes its sentence ("…눌러줘") ends at the short pause too, unless the user speaks slowly.
      const finished = !this.deps.getSettings().slowSpeech && soundsFinished(heard)
      if (!(isStopPhrase(heard) || this.deps.isInstant?.(heard) || finished)) {
        if (soundsUnfinished(heard)) {
          // Half a request: wait for the rest, and plan nothing on it.
          this.unfinished = text
          if (heard && sure >= MISHEARD_BELOW) this.deps.onPausedParts?.(heard)
          return
        }
        if (heard && sure >= MISHEARD_BELOW) {
          this.deps.onPausedTranscript?.(heard)
          void this.deps.instantSoon?.(heard).then((yes) => {
            // Still the same pause: nothing was said since.
            if (!yes || this.early !== text) return
            this.instant = true
            if (!this.held && this.vad.trailingSilenceSamples >= INSTANT_END_SAMPLES) this.endUtterance()
          }, () => undefined)
        }
        return
      }
      this.instant = true
      // "로그인 눌러줘": the words are here ~50 ms before the end is confirmed; planning can start on them.
      // Not for "stop" or a local instant command, which need no model.
      if (heard && sure >= MISHEARD_BELOW && !isStopPhrase(heard)) {
        if (this.deps.isInstant?.(heard)) this.deps.onPausedParts?.(heard)
        else if (finished) this.deps.onPausedTranscript?.(heard)
      }
      if (!this.held && this.vad.trailingSilenceSamples >= INSTANT_END_SAMPLES) this.endUtterance()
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

  private transcribe(utterance: Int16Array, held = this.held): void {
    // Reuse the transcription started at the pause: it already covers every voiced sample.
    const early = this.early
    this.early = null
    // Silence gate: nothing quieter than -55 dBFS in every 30 ms window is
    // transcribed or forwarded to a cloud speech service.
    if (!heardSpeech(utterance, 16000)) return this.deps.onNothingSaid?.()
    // Preserve every utterance: a transcription already in flight must not
    // make the next finished utterance disappear.
    // Opensky PR #565 voice-request recovery: if the speculative early transcription threw
    // or returned empty/noise-only text, transparently retry once on the full final clip.
    const job = early
      ? async (): Promise<Heard> => {
          try {
            const heard = await early
            if (cleanTranscript(heard.text)) return heard
          } catch {
            // Fall through to full-utterance recovery below.
          }
          return this.read(utterance, true, held)
        }
      : () => this.read(utterance, true, held)
    this.transcriptionQueue.push({ read: job, stop: this.stopHeard, held })
    this.stopHeard = false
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
          const heard = await job.read()
          const { words, enough } = this.meant(heard, job.held)
          const text = enough ? words : ''
          if (discards !== this.discards) {
            this.deps.onNothingSaid?.()
            continue
          }
          if (job.stop && !(text && undoesStop(text, heard.sure ?? 1))) {
            this.deps.onStopPhrase?.(text)
            continue
          }
          if (!text) {
            this.deps.onNothingSaid?.()
            continue
          }
          if (isStopPhrase(text)) {
            this.deps.onStopPhrase?.(text)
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
          await (heard.sure === undefined ? this.deps.onTranscript(text) : this.deps.onTranscript(text, heard.sure))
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
