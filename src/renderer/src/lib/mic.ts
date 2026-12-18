/**
 * Microphone capture for push-to-talk voice input. Audio is converted to
 * 16-bit PCM chunks and sent over the bridge to the local VAD/transcription
 * pipeline. Nothing is written to disk.
 */
export type ChunkHandler = (pcm16Base64: string, sampleRate: number) => void
export type LevelHandler = (level: number, seconds: number) => void

function floatToInt16(input: Float32Array): Int16Array {
  const output = new Int16Array(input.length)
  for (let i = 0; i < input.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, input[i]!))
    output[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff
  }
  return output
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)
  let binary = ''
  const step = 0x8000
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step))
  }
  return btoa(binary)
}

/** A quiet room still hisses; this long of exact zeros is a muted or stalled input (Opensky VOICE-8). */
export const DEAD_MIC_MS = 5000

export class MicCapture {
  private context: AudioContext | undefined
  private stream: MediaStream | undefined
  private source: MediaStreamAudioSourceNode | undefined
  private processor: ScriptProcessorNode | undefined
  private chunkHandler: ChunkHandler | undefined
  private levelHandler: LevelHandler | undefined
  private lastLevel = 0
  private lastLevelAt = 0
  private startSeq = 0
  private silentSince: number | undefined

  get active(): boolean {
    return this.context !== undefined
  }

  /**
   * `onEnded`: the input went away mid-capture (a headset unplugged), not stopped by us.
   * `onDead`: the input is still there but sends nothing at all (a mute switch, a stalled headset).
   */
  async start(onChunk: ChunkHandler, onLevel: LevelHandler, onEnded?: () => void, onDead?: () => void): Promise<void> {
    if (this.context) return
    const seq = ++this.startSeq
    this.chunkHandler = onChunk
    this.levelHandler = onLevel
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone capture is not available in this environment')
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true
      }
    })
    // If stop() ran while getUserMedia was pending, release tracks immediately.
    if (seq !== this.startSeq) {
      for (const track of stream.getTracks()) track.stop()
      return
    }
    this.stream = stream
    // track.stop() fires no 'ended', so this is only ever the device leaving.
    stream.getAudioTracks()[0]?.addEventListener('ended', () => {
      if (seq === this.startSeq) onEnded?.()
    })
    const context = new AudioContext()
    this.context = context
    const source = context.createMediaStreamSource(stream)
    this.source = source
    // ScriptProcessor is deprecated but available everywhere without extra
    // worklet assets bundled by electron-vite.
    const processor = context.createScriptProcessor(4096, 1, 1)
    this.processor = processor
    processor.onaudioprocess = (event) => {
      const input = event.inputBuffer.getChannelData(0)
      const pcm = floatToInt16(input)
      const peak = computePeak(input)
      const now = performance.now()
      if (peak > 0) this.silentSince = undefined
      else this.silentSince ??= now
      if (this.silentSince !== undefined && now - this.silentSince >= DEAD_MIC_MS) {
        this.silentSince = undefined
        onDead?.()
        return
      }
      const smoothed = Math.max(peak, this.lastLevel * 0.72)
      this.lastLevel = smoothed
      if (now - this.lastLevelAt > 60) {
        this.lastLevelAt = now
        this.levelHandler?.(Math.min(1, smoothed), input.length / context.sampleRate)
      }
      try {
        this.chunkHandler?.(int16ToBase64(pcm), context.sampleRate)
      } catch {
        // ignore conversion errors
      }
    }
    source.connect(processor)
    processor.connect(context.destination)
    if (context.state === 'suspended') {
      await context.resume().catch(() => undefined)
    }
  }

  stop(): void {
    this.startSeq += 1
    try {
      this.processor?.disconnect()
      this.source?.disconnect()
    } catch {
      // ignore disconnect errors
    }
    this.processor = undefined
    this.source = undefined
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop()
    }
    this.stream = undefined
    if (this.context) {
      void this.context.close().catch(() => undefined)
    }
    this.context = undefined
    this.lastLevel = 0
    this.silentSince = undefined
    this.levelHandler?.(0, 0)
  }
}

function computePeak(input: Float32Array): number {
  let peak = 0
  for (let i = 0; i < input.length; i += 1) {
    const value = Math.abs(input[i]!)
    if (value > peak) peak = value
  }
  return peak
}
