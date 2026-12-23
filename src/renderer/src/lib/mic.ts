/**
 * Microphone capture for push-to-talk / auto-listen voice input.
 * Uses a 20 ms AudioWorklet off the UI thread when available (Opensky `app/audio.js`),
 * falling back to a 1024-sample ScriptProcessorNode (~21 ms) when AudioWorklet is
 * unavailable (e.g. headless jsdom tests). Nothing is written to disk.
 */
export type ChunkHandler = (pcm16Base64: string, sampleRate: number) => void
export type LevelHandler = (level: number, seconds: number) => void

/** Target frame size for AudioWorklet capture (~20 ms at 48 kHz = 960 samples). */
export const WORKLET_FRAME_MS = 20

const WORKLET_PROCESSOR_NAME = 'freedive-pcm-capture'
const WORKLET_CODE = `
class FreedivePcmCapture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const target = options?.processorOptions?.frameSamples || 960;
    this.target = Math.max(128, target);
    this.buf = new Float32Array(this.target);
    this.offset = 0;
  }
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    let i = 0;
    while (i < channel.length) {
      const take = Math.min(this.target - this.offset, channel.length - i);
      this.buf.set(channel.subarray(i, i + take), this.offset);
      this.offset += take;
      i += take;
      if (this.offset >= this.target) {
        const out = this.buf.slice(0);
        this.port.postMessage(out, [out.buffer]);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('${WORKLET_PROCESSOR_NAME}', FreedivePcmCapture);
`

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

/** Taking the Mac's own sound out was refused, or did not work here: the ordinary microphone for the rest of this run. */
let plainOnly = false
/** A refused permission ends the track within moments; later than this it is the device that left. */
const REFUSED_WITHIN_MS = 15_000

/**
 * `true` takes out only what Freedive itself plays. `'all'` takes out everything the Mac plays (Chromium 156 taps the
 * system's sound for it, macOS 14.2+, and asks once for "System Audio Recording"), at the price of about 170 ms, so it is
 * asked for only while another app plays something.
 */
async function openMic(music: boolean): Promise<{ stream: MediaStream; all: boolean }> {
  const audio = { channelCount: 1, noiseSuppression: true }
  if (music && !plainOnly) {
    try {
      const echoCancellation = { exact: 'all' } as unknown as ConstrainBoolean
      return { stream: await navigator.mediaDevices.getUserMedia({ audio: { ...audio, echoCancellation } }), all: true }
    } catch (error) {
      // Refused the microphone itself: the caller says so. Anything else: this Mac cannot do it.
      if (error instanceof DOMException && error.name === 'NotAllowedError') throw error
      plainOnly = true
    }
  }
  return { stream: await navigator.mediaDevices.getUserMedia({ audio: { ...audio, echoCancellation: true } }), all: false }
}

export class MicCapture {
  private context: AudioContext | undefined
  private stream: MediaStream | undefined
  private source: MediaStreamAudioSourceNode | undefined
  private processor: ScriptProcessorNode | AudioWorkletNode | undefined
  private silentSink: GainNode | undefined
  private workletUrl: string | undefined
  private chunkHandler: ChunkHandler | undefined
  private levelHandler: LevelHandler | undefined
  private lastLevel = 0
  private lastLevelAt = 0
  private startSeq = 0
  private silentSince: number | undefined

  /** What the Mac plays is taken out of what is heard. */
  withoutMusic = false

  get active(): boolean {
    return this.context !== undefined
  }

  /**
   * `onEnded`: the input went away mid-capture (a headset unplugged), not stopped by us.
   * `onDead`: the input is still there but sends nothing at all (a mute switch, a stalled headset).
   */
  async start(onChunk: ChunkHandler, onLevel: LevelHandler, onEnded?: () => void, onDead?: () => void, music = false): Promise<void> {
    if (this.context) return
    const seq = ++this.startSeq
    this.chunkHandler = onChunk
    this.levelHandler = onLevel
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone capture is not available in this environment')
    }
    const { stream, all } = await openMic(music)
    this.withoutMusic = all
    const openedAt = performance.now()
    let heardAny = false
    // If stop() ran while getUserMedia was pending, release tracks immediately.
    if (seq !== this.startSeq) {
      for (const track of stream.getTracks()) track.stop()
      return
    }
    this.stream = stream
    // track.stop() fires no 'ended', so this is only ever the device leaving.
    stream.getAudioTracks()[0]?.addEventListener('ended', () => {
      if (seq !== this.startSeq) return
      if (all && performance.now() - openedAt < REFUSED_WITHIN_MS) plainOnly = true
      onEnded?.()
    })
    const context = new AudioContext()
    this.context = context
    const source = context.createMediaStreamSource(stream)
    this.source = source

    const handleFrame = (input: Float32Array): void => {
      if (seq !== this.startSeq) return
      const pcm = floatToInt16(input)
      const peak = computePeak(input)
      const now = performance.now()
      if (peak > 0) heardAny = true
      if (peak > 0) this.silentSince = undefined
      else this.silentSince ??= now
      if (this.silentSince !== undefined && now - this.silentSince >= DEAD_MIC_MS) {
        this.silentSince = undefined
        // Nothing at all since it opened this way: permission not given yet, not a muted microphone.
        if (all && !heardAny) {
          plainOnly = true
          onEnded?.()
        } else onDead?.()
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

    const workletAttached = await this.tryAttachWorklet(context, source, seq, handleFrame)
    if (seq !== this.startSeq) return
    if (!workletAttached) {
      // Fallback for runtimes without AudioWorklet (e.g. jsdom unit tests): 1024 samples (~21ms @ 48kHz).
      const processor = context.createScriptProcessor(1024, 1, 1)
      this.processor = processor
      processor.onaudioprocess = (event) => {
        handleFrame(event.inputBuffer.getChannelData(0))
      }
      source.connect(processor)
      processor.connect(context.destination)
    }
    if (context.state === 'suspended') {
      await context.resume().catch(() => undefined)
    }
  }

  private async tryAttachWorklet(
    context: AudioContext,
    source: MediaStreamAudioSourceNode,
    seq: number,
    handleFrame: (input: Float32Array) => void
  ): Promise<boolean> {
    if (
      !context.audioWorklet ||
      typeof AudioWorkletNode === 'undefined' ||
      typeof Blob === 'undefined' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      return false
    }
    let blobUrl: string | undefined
    try {
      blobUrl = URL.createObjectURL(new Blob([WORKLET_CODE], { type: 'application/javascript' }))
      this.workletUrl = blobUrl
      await context.audioWorklet.addModule(blobUrl)
      if (seq !== this.startSeq) return true
      const frameSamples = Math.max(128, Math.round((context.sampleRate * WORKLET_FRAME_MS) / 1000))
      const node = new AudioWorkletNode(context, WORKLET_PROCESSOR_NAME, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 1,
        processorOptions: { frameSamples }
      })
      node.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (event.data instanceof Float32Array) handleFrame(event.data)
      }
      // Route through a muted GainNode so Chromium keeps pulling the AudioWorklet graph without feedback.
      const sink = context.createGain()
      sink.gain.value = 0
      this.processor = node
      this.silentSink = sink
      source.connect(node)
      node.connect(sink)
      sink.connect(context.destination)
      return true
    } catch {
      if (blobUrl && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(blobUrl)
        if (this.workletUrl === blobUrl) this.workletUrl = undefined
      }
      return false
    }
  }

  stop(): void {
    this.startSeq += 1
    try {
      if (this.processor && 'port' in this.processor) {
        this.processor.port.onmessage = null
      }
      this.processor?.disconnect()
      this.silentSink?.disconnect()
      this.source?.disconnect()
    } catch {
      // ignore disconnect errors
    }
    this.processor = undefined
    this.silentSink = undefined
    this.source = undefined
    if (this.workletUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(this.workletUrl)
    }
    this.workletUrl = undefined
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
