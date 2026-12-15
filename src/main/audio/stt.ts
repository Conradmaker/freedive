import { int16ToFloat32, resamplePcm } from './vad'

export type Transcriber = (pcm: Float32Array, sampleRate: number) => Promise<string>

export interface SttOptions {
  model?: string
  /** Injectable transcriber for tests/self-test without downloading a model. */
  transcriber?: Transcriber
  targetSampleRate?: number
}

/**
 * Local speech-to-text using Transformers.js Whisper ONNX. The model is loaded
 * lazily on first use and cached by the library. No audio leaves the machine.
 */
export class LocalStt {
  private pipelinePromise: Promise<Transcriber> | null = null
  private readonly model: string
  private readonly injected?: Transcriber
  private readonly targetRate: number

  constructor(options: SttOptions = {}) {
    this.model = options.model ?? 'Xenova/whisper-tiny'
    this.injected = options.transcriber
    this.targetRate = options.targetSampleRate ?? 16000
  }

  isModelLoaded(): boolean {
    return this.injected !== undefined || this.pipelinePromise !== null
  }

  async load(): Promise<void> {
    await this.getTranscriber()
  }

  private async getTranscriber(): Promise<Transcriber> {
    if (this.injected) return this.injected
    if (!this.pipelinePromise) {
      this.pipelinePromise = (async () => {
        const transformers = await import('@huggingface/transformers')
        const pipe = await transformers.pipeline('automatic-speech-recognition', this.model)
        return async (pcm: Float32Array): Promise<string> => {
          const result = (await pipe(pcm, { language: 'en', task: 'transcribe' } as never)) as
            | { text?: string }
            | Array<{ text?: string }>
          const text = Array.isArray(result) ? result[0]?.text : result.text
          return (text ?? '').trim()
        }
      })()
      this.pipelinePromise.catch(() => {
        this.pipelinePromise = null
      })
    }
    return this.pipelinePromise
  }

  async transcribe(pcm16: Int16Array, sampleRate: number): Promise<string> {
    if (pcm16.length === 0) return ''
    const resampled =
      sampleRate === this.targetRate ? pcm16 : resamplePcm(pcm16, sampleRate, this.targetRate)
    const transcriber = await this.getTranscriber()
    const text = await transcriber(int16ToFloat32(resampled), this.targetRate)
    return text.trim()
  }
}
