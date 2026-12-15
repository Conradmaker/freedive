import { matchSupportedLocale } from '@shared/locale'
import { int16ToFloat32, resamplePcm } from './vad'

export type Transcriber = (
  pcm: Float32Array,
  sampleRate: number,
  options: { language?: string }
) => Promise<string>

export interface SttOptions {
  model?: string
  /**
   * BCP-47 language tag, supported locale, or 'auto' (resolve from the OS
   * locale). Replaces the v0.1 hard-coded 'en' (TASK-8, ux-gap defect).
   */
  language?: string
  /** OS locale used when `language` is 'auto'. Function form reads it lazily. */
  osLocale?: string | (() => string | undefined)
  /** Injectable transcriber for tests/self-test without downloading a model. */
  transcriber?: Transcriber
  targetSampleRate?: number
}

/** Default upgraded from whisper-tiny (v0.1) per promise R6. Verified to exist on the Xenova mirror. */
export const DEFAULT_STT_MODEL = 'Xenova/whisper-base'

/** Selectable local Whisper models (tiny = fastest, small = most accurate). */
export const STT_MODEL_OPTIONS = [
  'Xenova/whisper-tiny',
  'Xenova/whisper-base',
  'Xenova/whisper-small'
] as const

export type SttModelOption = (typeof STT_MODEL_OPTIONS)[number]

export interface SttCacheStatus {
  model: string
  /** Pipeline instance created (or a transcriber injected): transcription will not download. */
  loaded: boolean
  /** Model download/load is currently in flight. */
  loading: boolean
  /** Last pipeline load error, if any (cleared on the next attempt). */
  lastError?: string
  /** Language that will be passed to the model right now, if resolvable. */
  language?: string
}

function primarySubtag(tag: string): string | undefined {
  const primary = tag.trim().toLowerCase().split(/[-_]/)[0]
  return primary && /^[a-z]{2,3}$/.test(primary) ? primary : undefined
}

/**
 * Resolve the effective Whisper language code.
 * - Explicit setting (en/zh/ja/ko/hi or any BCP-47 tag) → its primary subtag.
 * - 'auto' or missing → OS locale primary subtag (Whisper is multilingual),
 *   preferring the shipped locales when the OS tag matches one.
 * - Nothing resolvable → undefined, letting the pipeline auto-detect.
 */
export function resolveSttLanguage(
  languageSetting: string | undefined,
  osLocale?: string | null
): string | undefined {
  const setting = languageSetting?.trim().toLowerCase()
  if (setting && setting !== 'auto') {
    return primarySubtag(setting)
  }
  if (osLocale) {
    const shipped = matchSupportedLocale(osLocale)
    if (shipped) return shipped
    return primarySubtag(osLocale)
  }
  return undefined
}

/**
 * Local speech-to-text using Transformers.js Whisper ONNX. The model is
 * loaded lazily on first use and cached by the library (first use requires
 * network + explicit user consent at the app layer; audio never leaves the
 * machine). Language and model are runtime-adjustable via updateOptions so
 * settings changes never require a process restart.
 */
export class LocalStt {
  private pipelinePromise: Promise<Transcriber> | null = null
  private model: string
  private languageSetting: string | undefined
  private readonly osLocale: SttOptions['osLocale']
  private readonly injected?: Transcriber
  private readonly targetRate: number
  private lastError: string | undefined

  constructor(options: SttOptions = {}) {
    this.model = options.model ?? DEFAULT_STT_MODEL
    this.languageSetting = options.language
    this.osLocale = options.osLocale
    this.injected = options.transcriber
    this.targetRate = options.targetSampleRate ?? 16000
  }

  get currentModel(): string {
    return this.model
  }

  /** Language code that will be used for the next transcription, if resolvable. */
  get resolvedLanguage(): string | undefined {
    return resolveSttLanguage(this.languageSetting, this.readOsLocale())
  }

  private readOsLocale(): string | undefined {
    if (typeof this.osLocale === 'function') {
      try {
        return this.osLocale()
      } catch {
        return undefined
      }
    }
    return this.osLocale
  }

  /** Update model/language at runtime. Changing the model drops the loaded pipeline. */
  updateOptions(options: { model?: string; language?: string }): void {
    if (options.language !== undefined) {
      this.languageSetting = options.language
    }
    if (options.model && options.model !== this.model) {
      this.model = options.model
      this.pipelinePromise = null
      this.lastError = undefined
    }
  }

  isModelLoaded(): boolean {
    return this.injected !== undefined || this.pipelinePromise !== null
  }

  cacheStatus(): SttCacheStatus {
    return {
      model: this.model,
      loaded: this.isModelLoaded(),
      loading: this.pipelinePromise !== null && this.injected === undefined,
      lastError: this.lastError,
      language: this.resolvedLanguage
    }
  }

  async load(): Promise<void> {
    await this.getTranscriber()
  }

  private async getTranscriber(): Promise<Transcriber> {
    if (this.injected) return this.injected
    if (!this.pipelinePromise) {
      const model = this.model
      this.pipelinePromise = (async () => {
        const transformers = await import('@huggingface/transformers')
        const pipe = await transformers.pipeline('automatic-speech-recognition', model)
        return async (
          pcm: Float32Array,
          _sampleRate: number,
          options: { language?: string }
        ): Promise<string> => {
          const args: Record<string, unknown> = { task: 'transcribe' }
          if (options.language) args['language'] = options.language
          const result = (await pipe(pcm, args as never)) as
            | { text?: string }
            | Array<{ text?: string }>
          const text = Array.isArray(result) ? result[0]?.text : result.text
          return (text ?? '').trim()
        }
      })()
      this.pipelinePromise.catch((error: unknown) => {
        this.lastError = error instanceof Error ? error.message : String(error)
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
    const text = await transcriber(int16ToFloat32(resampled), this.targetRate, {
      language: this.resolvedLanguage
    })
    return text.trim()
  }
}
