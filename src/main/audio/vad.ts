/**
 * Sample-count based voice activity detection.
 *
 * Every timing decision is computed from the number of samples received, never
 * from assumed chunk durations. That keeps 22.05 kHz, 44.1 kHz and 16 kHz streams
 * exact and avoids the clock drift seen in chunk-truncating implementations.
 *
 * From Freefall `vad.py`: speech has to rise 12 dB above the room's learned
 * noise floor, and a steady sound well under the speech (a fan, a hum) ends the
 * utterance after 750 ms instead of holding it open until the hard limit.
 *
 * From Opensky `app/speech.js` (`Room`): the floor is also the quietest 5% of the last 3 s, kept from one request to
 * the next. Learned from quiet frames only, a fan louder than -40 dBFS counted as speech from the first frame, never
 * became the floor, and left no pause for the fast endings to see.
 */
export interface VadOptions {
  /** Samples per analysis frame at the stream rate (default 10 ms). */
  frameMs?: number
  /** RMS threshold above which a frame counts as speech (0..1 scale of int16). */
  energyThreshold?: number
  /** Trailing silence, in milliseconds, that ends an utterance. */
  silenceHangoverMs?: number
  /** Speech needed before an utterance starts, in milliseconds. */
  speechOnsetMs?: number
  /** Maximum utterance length in milliseconds before a forced end. */
  maxUtteranceMs?: number
}

export type VadState = 'silence' | 'speech'

export interface VadEvent {
  /** `false-start`: what opened the utterance was the room's own noise; nothing was said. */
  type: 'speech-start' | 'speech-end' | 'forced-end' | 'false-start'
  /** Samples accumulated in the current utterance (at the stream rate). */
  samples: number
  sampleRate: number
}

export function rmsEnergy(frame: Int16Array): number {
  if (frame.length === 0) return 0
  let sum = 0
  for (let i = 0; i < frame.length; i += 1) {
    const value = (frame[i] ?? 0) / 32768
    sum += value * value
  }
  return Math.sqrt(sum / frame.length)
}

/** Convert a millisecond duration to an integer sample count without drift. */
export function msToSamples(ms: number, sampleRate: number): number {
  return Math.round((ms / 1000) * sampleRate)
}

/**
 * Resample int16 PCM to a target rate.
 * When downsampling (e.g. 48 kHz -> 16 kHz), applies a fast triangular anti-aliasing
 * prefilter across each decimation window so high-frequency energy does not fold back
 * into speech bands; upsampling/mild ratios use linear interpolation.
 */
export function resamplePcm(input: Int16Array, fromRate: number, toRate: number): Int16Array {
  if (fromRate === toRate || input.length === 0) return input
  const ratio = fromRate / toRate
  const length = Math.max(1, Math.round(input.length / ratio))
  const output = new Int16Array(length)
  if (ratio > 1.5 && input.length >= 8) {
    const radius = ratio
    for (let i = 0; i < length; i += 1) {
      const center = i * ratio
      const start = Math.max(0, Math.floor(center - radius + 1))
      const end = Math.min(input.length - 1, Math.ceil(center + radius - 1))
      let weightedSum = 0
      let totalWeight = 0
      for (let j = start; j <= end; j += 1) {
        const w = 1 - Math.abs(j - center) / radius
        if (w <= 0) continue
        weightedSum += (input[j] ?? 0) * w
        totalWeight += w
      }
      output[i] = totalWeight > 0 ? Math.round(weightedSum / totalWeight) : (input[Math.min(input.length - 1, Math.round(center))] ?? 0)
    }
    return output
  }
  for (let i = 0; i < length; i += 1) {
    const position = i * ratio
    const left = Math.floor(position)
    const right = Math.min(input.length - 1, left + 1)
    const weight = position - left
    const a = input[left] ?? 0
    const b = input[right] ?? 0
    output[i] = Math.round(a + (b - a) * weight)
  }
  return output
}

/** Copy little-endian PCM16 bytes into an Int16Array (odd trailing byte ignored). */
export function pcm16BufferToInt16(buffer: ArrayBuffer): Int16Array {
  const length = Math.floor(buffer.byteLength / 2)
  const output = new Int16Array(length)
  const view = new DataView(buffer)
  for (let i = 0; i < length; i += 1) output[i] = view.getInt16(i * 2, true)
  return output
}

/** Resample a little-endian PCM16 buffer to a target rate via linear interpolation. */
export function resamplePcmBuffer(buffer: ArrayBuffer, fromRate: number, toRate: number): ArrayBuffer {
  if (!Number.isFinite(fromRate) || fromRate <= 0 || fromRate === toRate) return buffer
  const input = pcm16BufferToInt16(buffer)
  if (input.length === 0) return buffer
  const output = resamplePcm(input, fromRate, toRate)
  return output.buffer.slice(output.byteOffset, output.byteOffset + output.byteLength) as ArrayBuffer
}

export function int16ToFloat32(input: Int16Array): Float32Array {
  const output = new Float32Array(input.length)
  for (let i = 0; i < input.length; i += 1) output[i] = (input[i] ?? 0) / 32768
  return output
}

const NOISE_MARGIN_DB = 12
const NOISE_ESCAPE_MS = 750
/** Quiet kept before speech so its soft first sound is not cut off. */
const PREROLL_MS = 200
const NOISE_ESCAPE_DB = 10
const NOISE_STEADY_DB = 6
/** The room's level: the quietest 5% of the last 3 s, once 1.5 s were heard; looked at every 100 ms. */
const ROOM_WINDOW_MS = 3000
const ROOM_LEARN_MS = 1500
const ROOM_LOOK_MS = 100
const ROOM_QUIETEST = 0.05
/** A loud stretch must not raise the threshold above clear speech (Opensky: 4096 of 32768, -18 dBFS). */
const ROOM_MAX_DB = -18 - NOISE_MARGIN_DB
/** A jump this large in the learned floor re-reads what the open utterance is made of. */
const ROOM_JUMP_DB = 3
/** A soft first word heard while the room was being learned still counts (Opensky: 3.5 dB under the threshold). */
const ROOM_SOFT_DB = 3.5
/** Mid-pause noise immunity (Opensky `app/speech.js`): ignore brief clicks (<60ms) during trailing silence. */
const MID_PAUSE_GUARD_START_MS = 260
const MID_PAUSE_RESUME_MS = 60

export class VadDetector {
  private readonly frameMs: number
  private readonly energyThreshold: number
  /** How long a pause ends the sentence; the audio controller sets it from settings. */
  silenceHangoverMs: number
  private readonly speechOnsetMs: number
  /** The longest utterance before it is cut; the audio controller sets it. */
  maxUtteranceMs: number

  private state: VadState = 'silence'
  private carry: Int16Array = new Int16Array(0)
  private utterance: Int16Array[] = []
  /**
   * The last quiet frames before speech: a soft first sound ("스타", "help", "fine") rises above the
   * threshold only after it has begun, and without these frames the recognizer hears "타 눌러줘".
   */
  private preroll: Int16Array[] = []
  private prerollSamples = 0
  private completed: Int16Array | null = null
  private utteranceSamples = 0
  private speechOnsetSamples = 0
  private silenceSamples = 0
  private resumedVoiceSamples = 0
  private noiseDb = -60
  private peakDb = -120
  private lastDb = -120
  private steadySamples = 0
  private steadyLo = 0
  private steadyHi = 0
  /** Levels only, never audio: the room as last heard. Kept by `reset()`. */
  private roomLevels: number[] = []
  private roomSinceLook = 0
  private sampleRate: number

  constructor(sampleRate = 16000, options: VadOptions = {}) {
    this.sampleRate = sampleRate
    this.frameMs = options.frameMs ?? 10
    this.energyThreshold = options.energyThreshold ?? 0.01
    this.silenceHangoverMs = options.silenceHangoverMs ?? 500
    this.speechOnsetMs = options.speechOnsetMs ?? 60
    this.maxUtteranceMs = options.maxUtteranceMs ?? 15000
  }

  get currentState(): VadState {
    return this.state
  }

  /** How long the open utterance has been quiet, in samples (0 outside speech). */
  get trailingSilenceSamples(): number {
    return this.state === 'speech' ? this.silenceSamples : 0
  }

  /** Learned room noise floor in dBFS (used by strict-quiet early-transcription guard). */
  get noiseFloorDb(): number {
    return this.noiseDb
  }

  /** Energy of the most recently processed frame in dBFS. */
  get lastFrameDb(): number {
    return this.lastDb
  }

  reset(): void {
    this.state = 'silence'
    this.carry = new Int16Array(0)
    this.utterance = []
    this.preroll = []
    this.prerollSamples = 0
    this.completed = null
    this.utteranceSamples = 0
    this.speechOnsetSamples = 0
    this.silenceSamples = 0
    this.resumedVoiceSamples = 0
    this.noiseDb = this.roomDb() ?? -60
    this.peakDb = -120
    this.lastDb = -120
    this.steadySamples = 0
  }

  /** The level of the room by its quietest moments, once enough was heard. */
  private roomDb(): number | undefined {
    if (this.roomLevels.length < ROOM_LEARN_MS / this.frameMs) return undefined
    const sorted = [...this.roomLevels].sort((a, b) => a - b)
    return Math.max(-60, Math.min(ROOM_MAX_DB, sorted[Math.floor(sorted.length * ROOM_QUIETEST)]!))
  }

  /**
   * The floor rose by a jump while an utterance is open: the room was taken for speech. Keep only what stands out of
   * it, with a short lead-in, and count the pause again. False when nothing does: it was no request.
   */
  private rereadUtterance(frameSize: number): boolean {
    const levels = this.utterance.map((frame) => {
      const energy = rmsEnergy(frame)
      return energy > 0 ? 20 * Math.log10(energy) : -120
    })
    const soft = this.noiseDb + NOISE_MARGIN_DB - ROOM_SOFT_DB
    // 40 ms in a row: one loud frame is a click.
    const need = Math.max(2, Math.round(40 / this.frameMs))
    let run = 0
    let first = -1
    for (let i = 0; i < levels.length && first < 0; i += 1) {
      run = levels[i]! > soft ? run + 1 : 0
      if (run >= need) first = i - need + 1
    }
    if (first < 0) return false
    this.utterance = this.utterance.slice(Math.max(0, first - Math.round(PREROLL_MS / this.frameMs)))
    this.utteranceSamples = this.utterance.reduce((sum, frame) => sum + frame.length, 0)
    const loud = this.noiseDb + NOISE_MARGIN_DB
    let quiet = 0
    for (let i = levels.length - 1; i >= first && levels[i]! <= loud; i -= 1) quiet += frameSize
    this.silenceSamples = quiet
    this.steadySamples = 0
    return true
  }

  private frameSamples(): number {
    return Math.max(1, msToSamples(this.frameMs, this.sampleRate))
  }

  /**
   * Push a chunk of PCM. Chunks may be any length and at any rate; when the rate
   * changes the detector resamples and restarts cleanly.
   */
  push(chunk: Int16Array, sampleRate = this.sampleRate): VadEvent[] {
    const events: VadEvent[] = []
    if (sampleRate !== this.sampleRate) {
      this.roomLevels = []
      this.reset()
      this.sampleRate = sampleRate
    }
    if (chunk.length === 0) return events

    const merged = new Int16Array(this.carry.length + chunk.length)
    merged.set(this.carry, 0)
    merged.set(chunk, this.carry.length)

    const frameSize = this.frameSamples()
    const frameCount = Math.floor(merged.length / frameSize)
    const remainder = merged.length - frameCount * frameSize
    this.carry = merged.slice(frameCount * frameSize, frameCount * frameSize + remainder)

    const frameMs = frameSize * 1000 / this.sampleRate
    const onsetFrames = Math.max(1, Math.round(this.speechOnsetMs / frameMs))
    const hangoverSamples = msToSamples(this.silenceHangoverMs, this.sampleRate)
    const maxSamples = msToSamples(this.maxUtteranceMs, this.sampleRate)
    const escapeSamples = msToSamples(NOISE_ESCAPE_MS, this.sampleRate)
    const midPauseStartSamples = msToSamples(MID_PAUSE_GUARD_START_MS, this.sampleRate)
    const midPauseResumeSamples = msToSamples(MID_PAUSE_RESUME_MS, this.sampleRate)

    for (let f = 0; f < frameCount; f += 1) {
      const frame = merged.subarray(f * frameSize, (f + 1) * frameSize)
      const energy = rmsEnergy(frame)
      const db = energy > 0 ? 20 * Math.log10(energy) : -120
      this.lastDb = db
      this.roomLevels.push(db)
      if (this.roomLevels.length > ROOM_WINDOW_MS / this.frameMs) this.roomLevels.shift()
      this.roomSinceLook += frameMs
      if (this.roomSinceLook >= ROOM_LOOK_MS) {
        this.roomSinceLook = 0
        const room = this.roomDb()
        if (room !== undefined && room > this.noiseDb) {
          const jumped = room - this.noiseDb >= ROOM_JUMP_DB
          this.noiseDb = room
          if (jumped && this.state === 'speech' && !this.rereadUtterance(frameSize)) {
            events.push({ type: 'false-start', samples: this.utteranceSamples, sampleRate: this.sampleRate })
            this.finishUtterance()
            this.completed = null
          }
        }
      }
      const voiced = energy >= this.energyThreshold && db > this.noiseDb + NOISE_MARGIN_DB
      if (!voiced && this.state === 'silence') this.noiseDb = 0.95 * this.noiseDb + 0.05 * db
      if (voiced) this.peakDb = Math.max(this.peakDb, db)

      if (this.state === 'silence') {
        if (voiced) {
          if (this.utterance.length === 0 && this.preroll.length > 0) {
            this.utterance = this.preroll
            this.utteranceSamples = this.prerollSamples
            this.preroll = []
            this.prerollSamples = 0
          }
          this.utterance.push(frame.slice())
          this.utteranceSamples += frameSize
          this.speechOnsetSamples += frameSize
          if (this.speechOnsetSamples >= onsetFrames * frameSize) {
            this.state = 'speech'
            this.silenceSamples = 0
            events.push({
              type: 'speech-start',
              samples: this.utteranceSamples,
              sampleRate: this.sampleRate
            })
          }
        } else {
          // Keep a short pre-roll so the onset is not clipped; older quiet is dropped.
          this.keepPreroll([...this.utterance, frame.slice()])
          this.utterance = []
          this.utteranceSamples = 0
          this.speechOnsetSamples = 0
          this.peakDb = -120
        }
      } else {
        this.utterance.push(frame.slice())
        this.utteranceSamples += frameSize
        if (voiced) {
          // Opensky mid-pause noise immunity: once trailing silence has passed 260 ms (and isn't
          // within 60 ms of the hangover cutoff), require >=60 ms of sustained voice to reset the
          // pause timer so transient clicks/taps never restart the 900 ms end-of-speech countdown.
          const inMidPause =
            this.silenceSamples >= midPauseStartSamples &&
            this.silenceSamples < Math.max(midPauseStartSamples, hangoverSamples - midPauseResumeSamples)
          if (inMidPause) {
            this.resumedVoiceSamples += frameSize
            if (this.resumedVoiceSamples >= midPauseResumeSamples) {
              this.silenceSamples = 0
              this.resumedVoiceSamples = 0
            } else {
              this.silenceSamples += frameSize
            }
          } else {
            this.silenceSamples = 0
            this.resumedVoiceSamples = 0
          }
          this.trackSteady(db, frameSize)
        } else {
          this.resumedVoiceSamples = 0
          this.silenceSamples += frameSize
        }
        // While the mic button is held (no pause ends it) a steady sound does not end it either.
        const escaped = this.steadySamples >= escapeSamples && Number.isFinite(this.silenceHangoverMs)
        // That steady sound is the room now: the next request must rise above it.
        if (escaped) this.noiseDb = Math.max(this.noiseDb, this.steadyHi)
        if (this.silenceSamples >= hangoverSamples || escaped) {
          events.push({
            type: 'speech-end',
            samples: this.utteranceSamples,
            sampleRate: this.sampleRate
          })
          this.finishUtterance()
        } else if (this.utteranceSamples >= maxSamples) {
          events.push({
            type: 'forced-end',
            samples: this.utteranceSamples,
            sampleRate: this.sampleRate
          })
          this.finishUtterance()
        }
      }
    }
    return events
  }

  /** Count a run of sound well under the speech peak that holds one level. */
  private trackSteady(db: number, samples: number): void {
    if (db > this.peakDb - NOISE_ESCAPE_DB) {
      this.steadySamples = 0
      return
    }
    const lo = Math.min(this.steadyLo, db)
    const hi = Math.max(this.steadyHi, db)
    if (this.steadySamples > 0 && hi - lo <= NOISE_STEADY_DB) {
      this.steadyLo = lo
      this.steadyHi = hi
      this.steadySamples += samples
    } else {
      this.steadyLo = this.steadyHi = db
      this.steadySamples = samples
    }
  }

  private keepPreroll(frames: Int16Array[]): void {
    const limit = msToSamples(PREROLL_MS, this.sampleRate)
    for (const frame of frames) {
      this.preroll.push(frame)
      this.prerollSamples += frame.length
    }
    while (this.preroll.length > 0 && this.prerollSamples - this.preroll[0]!.length >= limit) {
      this.prerollSamples -= this.preroll.shift()!.length
    }
  }

  /** Music, not words, so far: keep the last stretch only, so the request that comes is not read behind all of it. */
  trimUtterance(keepSamples: number): void {
    while (this.utterance.length > 1 && this.utteranceSamples - this.utterance[0]!.length >= keepSamples) {
      this.utteranceSamples -= this.utterance.shift()!.length
    }
  }

  private finishUtterance(): void {
    // Keep the finished audio available to takeUtterance(); callers consume it
    // right after speech-end/forced-end is returned from push().
    const total = this.utterance.reduce((acc, frame) => acc + frame.length, 0)
    if (total > 0) {
      const output = new Int16Array(total)
      let offset = 0
      for (const frame of this.utterance) {
        output.set(frame, offset)
        offset += frame.length
      }
      this.completed = output
    }
    this.state = 'silence'
    this.utterance = []
    this.utteranceSamples = 0
    this.speechOnsetSamples = 0
    this.silenceSamples = 0
    this.resumedVoiceSamples = 0
    this.peakDb = -120
    this.steadySamples = 0
  }

  /** Consume and return the audio captured for the current or just-finished utterance. */
  takeUtterance(): Int16Array {
    if (this.completed) {
      const output = this.completed
      this.completed = null
      return output
    }
    const total = this.utterance.reduce((acc, frame) => acc + frame.length, 0)
    const output = new Int16Array(total)
    let offset = 0
    for (const frame of this.utterance) {
      output.set(frame, offset)
      offset += frame.length
    }
    this.utterance = []
    this.utteranceSamples = 0
    return output
  }

  /** Accumulated samples of the current utterance (for tests/diagnostics). */
  get pendingSamples(): number {
    return this.utteranceSamples
  }

  /**
   * Copy of the audio accumulated for the current (still-open) utterance,
   * without consuming it. Used by the partial-transcription path so the
   * in-progress utterance survives while a copy is transcribed.
   */
  peekUtterance(): Int16Array {
    const total = this.utterance.reduce((acc, frame) => acc + frame.length, 0)
    const output = new Int16Array(total)
    let offset = 0
    for (const frame of this.utterance) {
      output.set(frame, offset)
      offset += frame.length
    }
    return output
  }
}
