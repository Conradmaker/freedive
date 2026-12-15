import { int16ToFloat32, resamplePcm, rmsEnergy, VadDetector } from './vad'
import type { LocalStt } from './stt'
import type { FreediveSettings } from '../core/settings'

export interface AudioControllerDeps {
  stt: LocalStt
  getSettings: () => FreediveSettings
  onTranscript: (text: string) => void | Promise<void>
  onLevel?: (level: number) => void
  /** Called with accepted audio duration (seconds); used for realtime egress. */
  onProcessed?: (seconds: number) => void
  onSpeechStart?: () => void
  onSpeechEnd?: () => void
  onError?: (message: string) => void
}

export interface AudioChunkResult {
  accepted: boolean
  level?: number
}

/**
 * Microphone pipeline in the main process:
 * base64 PCM chunks -> gating (push-to-talk / auto-listen) -> resample to 16 kHz
 * -> sample-count VAD -> local Whisper transcription.
 *
 * When push-to-talk is on and the hotkey is not held, chunks are dropped before
 * any processing or provider forwarding: nothing is listened to or sent.
 */
export class AudioController {
  private readonly vad = new VadDetector(16000)
  private listening = false
  private transcribing = false

  constructor(private readonly deps: AudioControllerDeps) {}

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
  }

  stopListening(): void {
    this.listening = false
    // Push-to-talk release: finish the utterance that is still open so its
    // transcription does not wait for a silence hangover that will never arrive.
    if (this.vad.pendingSamples > 0) {
      const utterance = this.vad.takeUtterance()
      this.vad.reset()
      if (utterance.length > 0) {
        this.deps.onSpeechEnd?.()
        void this.transcribe(utterance)
      }
    }
  }

  /** True while a push-to-talk hold is active (renderer keydown/keyup). */
  holdStart(): void {
    this.startListening()
  }

  holdEnd(): void {
    this.stopListening()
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
    for (const event of events) {
      if (event.type === 'speech-start') this.deps.onSpeechStart?.()
      if (event.type === 'speech-end' || event.type === 'forced-end') {
        this.deps.onSpeechEnd?.()
        const utterance = this.vad.takeUtterance()
        if (utterance.length > 0) {
          void this.transcribe(utterance)
        }
      }
    }
    return { accepted: true, level }
  }

  private async transcribe(utterance: Int16Array): Promise<void> {
    if (this.transcribing) return
    this.transcribing = true
    try {
      const text = await this.deps.stt.transcribe(utterance, 16000)
      if (text.trim()) await this.deps.onTranscript(text.trim())
    } catch (error) {
      this.deps.onError?.(error instanceof Error ? error.message : String(error))
    } finally {
      this.transcribing = false
    }
  }

  /** Exposed for tests: float32 view of an utterance (kept for diagnostics). */
  static toFloat32(pcm: Int16Array): Float32Array {
    return int16ToFloat32(pcm)
  }
}
