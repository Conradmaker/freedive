import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync
} from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { matchSupportedLocale } from '@shared/locale'
import { AUTO_STT_MODEL, sttModelFor, sttModelInfo, WHISPER_BASE } from '@shared/stt-models'
import type { Heard } from './apple-speech'
import { soundsAlike } from './own-voice'
import { isStopPhrase } from './utterance'
import { int16ToFloat32, resamplePcm } from './vad'

export type Transcriber = (
  pcm: Float32Array,
  sampleRate: number,
  /** `guessed`: the language is the computer's, not one the person set. */
  options: { language?: string; guessed?: boolean }
) => Promise<string>

export interface SttConsentRequest {
  model: string
  cacheDir: string
  /** `recover` when a corrupt/partial local cache was just cleaned. */
  reason: 'download' | 'recover'
}

export type SttConsentHook = (request: SttConsentRequest) => boolean | Promise<boolean>

/**
 * Download consent gate. `false`/omitted blocks every network download;
 * `true` grants it; a hook is called right before a download is needed.
 */
export type SttConsent = boolean | SttConsentHook

/** One transformers.js progress event: a file starts, grows, or is done. */
export interface SttProgressEvent {
  status: string
  file?: string
  loaded?: number
  total?: number
}

export type SttPipelineLoader = (
  model: string,
  options: { cacheDir: string; localOnly: boolean; onProgress?: (event: SttProgressEvent) => void }
) => Promise<Transcriber>

/** A model file on its way down, in bytes (affectUI Model Pull's layer). */
export interface SttDownloadFile {
  name: string
  loaded: number
  total: number
  done: boolean
}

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
  /** Root cache directory for model files; defaults to defaultSttCacheDir(). */
  cacheDir?: string
  /** Explicit consent requirement before any model download. */
  consent?: SttConsent
  /** Test seam replacing the transformers.js pipeline loader. */
  loadPipeline?: SttPipelineLoader
  /** Apple's on-device recognizer (apple-speech.ts), asked before Whisper while `engine` is 'auto'. */
  onDevice?: OnDeviceSpeech
  /** 'auto': the on-device recognizer when it answers, else Whisper. 'whisper': Whisper only. */
  engine?: SttEngine
  /** A transcription server the person picked (server-speech.ts), asked first while `engine` is 'server'. */
  server?: SpeechService | null
  serverWhen?: SttServerWhen
}

/** 'server': the picked service with Apple's recognizer before it, or alone, then Whisper. */
export type SttEngine = 'auto' | 'whisper' | 'server'

/** What the picked service hears: only finished sentences this Mac is unsure of, or every finished one. */
export type SttServerWhen = 'doubt' | 'always'

/** A preview less sure than this is not taken for the finished sentence: it is read once more (native/speech.swift, or the picked service). */
export const UNSURE_BELOW = 0.88
/** Less sure than this and it is mostly music or noise: 23 of 55 misheard clips, none of 57 heard right (12-23). It goes to no service. */
export const MISHEARD_BELOW = 0.6
/** With this Mac's words in hand, the service has this long to better them. */
const SECOND_OPINION_MS = 1500
/** Two readings this alike are of the same sentence. */
const SAME_SENTENCE = 0.6

export interface OnDeviceSpeech {
  readonly available: boolean
  warm(language: string | undefined): void
  /** null: cannot answer (no recognizer for the language, an error, too slow): Whisper answers instead. */
  transcribe(pcm16k: Int16Array, language: string | undefined, also?: string): Promise<string | null>
  /** The same with how sure it is, where the engine says. */
  hear?(pcm16k: Int16Array, language: string | undefined, also?: string, finished?: boolean): Promise<Heard | null>
}

/** A service that writes down speech (server-speech.ts). */
export interface SpeechService {
  readonly available: boolean
  warm(language: string | undefined): void
  transcribe(pcm16k: Int16Array, language: string | undefined, waitMs?: number): Promise<string | null>
}

export const DEFAULT_STT_MODEL = AUTO_STT_MODEL

export type SttCacheState = 'missing' | 'incomplete' | 'corrupt' | 'complete'

export interface SttCacheInspection {
  model: string
  cacheDir: string
  path: string
  state: SttCacheState
  /** Required files that are absent (cache incomplete/in-progress). */
  missing: string[]
  /** Files present but unreadable, empty, malformed or leftover temp files. */
  corrupt: string[]
}

export interface SttCacheCleanup {
  path: string | null
  existed: boolean
  removed: boolean
}

export interface SttCacheStatus {
  model: string
  /** Pipeline instance is created (or a transcriber injected) and usable. */
  loaded: boolean
  /** Model load/download/consent check is currently in flight. */
  loading: boolean
  /** Last pipeline load error, if any (cleared on the next successful attempt). */
  lastError?: string
  /** Language that will be passed to the model right now, if resolvable. */
  language?: string
  /** Structural inspection of the local model cache. */
  cacheState: SttCacheState
  /** True when the local cache is structurally complete and can load offline. */
  cached: boolean
  /** True when the loaded pipeline came from local cache with no network. */
  loadedOffline: boolean
  /** True when the latest load was refused because consent was not granted. */
  downloadBlockedByConsent: boolean
  /** True when an explicit consent flag or hook is configured. */
  consentConfigured: boolean
  /** True after consent was granted (static `true` or the hook returned true). */
  consentGranted: boolean
  /** Number of corrupt/partial model caches cleaned in this instance. */
  corruptCacheCleanups: number
  /** Last cache recovery action, if any. */
  lastCacheAction?: 'cleaned-corrupt-cache' | 'cleaned-failed-download'
  /** Cache root directory currently in use. */
  cacheDir: string
  /** Apple's on-device recognizer answers first (engine 'auto' and the helper is there). */
  onDevice?: boolean
  /** A transcription server the person picked answers first. */
  server?: boolean
  /** Most recent STT engine that produced a transcript and its duration in ms. */
  lastEngine?: 'server' | 'apple-speech' | 'whisper'
  lastLatencyMs?: number
}

export class SttConsentRequiredError extends Error {
  readonly code = 'stt-consent-required'
  constructor(
    readonly model: string,
    readonly reason: SttConsentRequest['reason'] = 'download'
  ) {
    super(`Download consent is required before loading speech model "${model}".`)
    this.name = 'SttConsentRequiredError'
  }
}

/** Default cache root: under FREEDIVE_HOME (tests/e2e) or ~/.freedive. */
export function defaultSttCacheDir(env: NodeJS.ProcessEnv = process.env): string {
  const home = env['FREEDIVE_HOME']?.trim() || join(homedir(), '.freedive')
  return join(home, 'models', 'transformers')
}

/**
 * Resolve the per-model cache directory, refusing path traversal outside the
 * cache root (model ids are untrusted settings strings).
 */
export function modelCachePath(
  model: string,
  cacheDir: string = defaultSttCacheDir()
): string | null {
  const root = resolve(cacheDir)
  const raw = model.trim()
  if (!raw || raw.includes('\0') || isAbsolute(raw)) return null
  const segments = raw.split(/[\\/]+/).filter(Boolean)
  if (segments.length === 0 || segments.some((part) => part === '.' || part === '..')) {
    return null
  }
  const target = resolve(root, ...segments)
  const rel = relative(root, target)
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return null
  return target
}

const REQUIRED_JSON_FILES = [
  'config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'preprocessor_config.json'
] as const

function checkJsonFile(
  filePath: string,
  relativePath: string,
  missing: string[],
  corrupt: string[]
): void {
  if (!existsSync(filePath)) {
    missing.push(relativePath)
    return
  }
  try {
    const stat = statSync(filePath)
    if (!stat.isFile() || stat.size === 0) {
      corrupt.push(relativePath)
      return
    }
    const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as unknown
    if (parsed === null || typeof parsed !== 'object') corrupt.push(relativePath)
  } catch {
    corrupt.push(relativePath)
  }
}

function checkOnnxFile(
  onnxDir: string,
  entries: string[],
  prefix: string,
  missing: string[],
  corrupt: string[]
): void {
  const matches = entries.filter((name) => name.startsWith(prefix) && name.endsWith('.onnx'))
  if (matches.length === 0) {
    missing.push(`onnx/${prefix}*.onnx`)
    return
  }
  for (const name of matches) {
    try {
      const stat = statSync(join(onnxDir, name))
      if (!stat.isFile() || stat.size === 0) corrupt.push(`onnx/${name}`)
    } catch {
      corrupt.push(`onnx/${name}`)
    }
  }
}

/**
 * Inspect the transformers.js filesystem cache for a Whisper model without
 * touching the network. transformers.js stores files at
 * `<cacheDir>/<model>/<file>` with no checksum sidecar, so this verifies the
 * required files exist, are non-empty, and JSON metadata parses.
 */
export function inspectSttModelCache(
  model: string,
  cacheDir: string = defaultSttCacheDir()
): SttCacheInspection {
  const root = resolve(cacheDir)
  const path = modelCachePath(model, cacheDir)
  const missing: string[] = []
  const corrupt: string[] = []
  const files = sttModelInfo(model)?.files
  if (path && files) {
    const size = (file: string): number | undefined => statSync(join(path, file), { throwIfNoEntry: false })?.size
    for (const file of files) {
      const bytes = size(file.path)
      if (bytes === undefined) missing.push(file.path)
      else if (bytes !== file.bytes) corrupt.push(file.path)
    }
    const state: SttCacheState = corrupt.length > 0 ? 'corrupt' : missing.length === files.length ? 'missing' : missing.length > 0 ? 'incomplete' : 'complete'
    return { model, cacheDir: root, path, state, missing, corrupt }
  }
  if (!path) {
    return {
      model,
      cacheDir: root,
      path: join(root, '__invalid_model__'),
      state: 'missing',
      missing: ['invalid model id'],
      corrupt
    }
  }
  if (!existsSync(path)) {
    return {
      model,
      cacheDir: root,
      path,
      state: 'missing',
      missing: [...REQUIRED_JSON_FILES, 'onnx/'],
      corrupt
    }
  }
  let entries: string[]
  try {
    if (!statSync(path).isDirectory()) {
      return { model, cacheDir: root, path, state: 'corrupt', missing, corrupt: ['.'] }
    }
    entries = readdirSync(path)
  } catch {
    return { model, cacheDir: root, path, state: 'corrupt', missing, corrupt: ['.'] }
  }
  if (entries.length === 0) {
    return {
      model,
      cacheDir: root,
      path,
      state: 'missing',
      missing: [...REQUIRED_JSON_FILES, 'onnx/'],
      corrupt
    }
  }
  for (const entry of entries.filter((name) => name.includes('.tmp.'))) {
    corrupt.push(`${entry} (partial download)`)
  }
  for (const file of REQUIRED_JSON_FILES) {
    checkJsonFile(join(path, file), file, missing, corrupt)
  }
  const onnxDir = join(path, 'onnx')
  if (!existsSync(onnxDir)) {
    missing.push('onnx/')
  } else {
    try {
      const onnxEntries = readdirSync(onnxDir)
      for (const entry of onnxEntries.filter((name) => name.includes('.tmp.'))) {
        corrupt.push(`onnx/${entry} (partial download)`)
      }
      checkOnnxFile(onnxDir, onnxEntries, 'encoder_model', missing, corrupt)
      checkOnnxFile(onnxDir, onnxEntries, 'decoder_model_merged', missing, corrupt)
    } catch {
      corrupt.push('onnx/')
    }
  }
  const state: SttCacheState =
    corrupt.length > 0 ? 'corrupt' : missing.length > 0 ? 'incomplete' : 'complete'
  return { model, cacheDir: root, path, state, missing, corrupt }
}

/** Remove a model's local cache directory (never outside the cache root). */
export function clearSttModelCache(
  model: string,
  cacheDir: string = defaultSttCacheDir()
): SttCacheCleanup {
  const path = modelCachePath(model, cacheDir)
  if (!path) return { path: null, existed: false, removed: false }
  if (!existsSync(path)) return { path, existed: false, removed: false }
  try {
    rmSync(path, { recursive: true, force: true })
    return { path, existed: true, removed: !existsSync(path) }
  } catch {
    return { path, existed: true, removed: false }
  }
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

/** Loudest sample below this (of 32767) is quiet speech; it is lifted toward `LIFTED_PEAK`, at most `MAX_LIFT` times. */
const QUIET_PEAK = 8000
const LIFTED_PEAK = 16000
const MAX_LIFT = 8

/**
 * Someone far from the mic or speaking softly (open-skydive lifts quiet audio before recognition). Measured
 * 12-22 on 12 Korean requests at 2% volume: 4 right as recorded, 7 lifted; normal volume is left as it is.
 */
export function liftQuiet(pcm: Int16Array): Int16Array {
  let peak = 0
  for (const sample of pcm) peak = Math.max(peak, Math.abs(sample))
  if (peak === 0 || peak >= QUIET_PEAK) return pcm
  const gain = Math.min(MAX_LIFT, LIFTED_PEAK / peak)
  return pcm.map((sample) => Math.round(sample * gain))
}

async function defaultLoadPipeline(
  model: string,
  options: { cacheDir: string; localOnly: boolean; onProgress?: (event: SttProgressEvent) => void }
): Promise<Transcriber> {
  const small = sttModelInfo(model)
  if (small?.files) {
    const { downloadSmallModel, openSmallModel } = await import('./small-speech')
    const dir = modelCachePath(model, options.cacheDir)!
    if (!options.localOnly) await downloadSmallModel(small, dir, options.onProgress)
    return openSmallModel(small, dir)
  }
  const transformers = await import('@huggingface/transformers')
  // transformers.js metadata probes (tokenizer/processor detection) ignore
  // per-call cache_dir/local_files_only and use env instead. Point env at our
  // cache and disable remote access during offline loads so no network probe
  // can escape before consent.
  const env = transformers.env
  const previousCacheDir = env.cacheDir
  const previousAllowRemote = env.allowRemoteModels
  env.cacheDir = options.cacheDir
  env.useFSCache = true
  env.allowRemoteModels = !options.localOnly
  try {
    const pipe = await transformers.pipeline('automatic-speech-recognition', model, {
      cache_dir: options.cacheDir,
      local_files_only: options.localOnly,
      ...(options.onProgress ? { progress_callback: options.onProgress as never } : {})
    })
    return async (
      pcm: Float32Array,
      _sampleRate: number,
      transcribeOptions: { language?: string }
    ): Promise<string> => {
      const args: Record<string, unknown> = { task: 'transcribe' }
      if (transcribeOptions.language) args['language'] = transcribeOptions.language
      // Whisper hears 30 s at a time and drops the rest unless told to go on in windows.
      if (pcm.length > 30 * 16000) Object.assign(args, { chunk_length_s: 30, stride_length_s: 5 })
      const result = (await pipe(pcm, args as never)) as
        | { text?: string }
        | Array<{ text?: string }>
      const text = Array.isArray(result) ? result[0]?.text : result.text
      return (text ?? '').trim()
    }
  } finally {
    env.cacheDir = previousCacheDir
    env.allowRemoteModels = previousAllowRemote
  }
}

/**
 * Local speech-to-text: Apple's recognizer where there is one, else a model of our own (shared/stt-models.ts: one
 * made for the language, or Whisper through Transformers.js). A complete local
 * cache loads offline with no consent or network; otherwise the first model
 * download requires explicit consent (`consent` flag/hook). Corrupt or partial
 * caches are detected, cleaned and retried. Language and model are
 * runtime-adjustable via updateOptions so settings changes never require a
 * process restart.
 */
export class LocalStt {
  private loadPromise: Promise<Transcriber> | null = null
  private loadedTranscriber: Transcriber | null = null
  private loading = false
  private movingUp = false
  /** The first model download as it comes in (affectUI Model Pull); null when it ends. */
  onDownload?: (files: SttDownloadFile[] | null) => void
  /** What the person picked, or 'auto'. */
  private picked: string
  /** The one that is used. */
  private model: string
  private languageSetting: string | undefined
  private readonly osLocale: SttOptions['osLocale']
  private readonly injected?: Transcriber
  private readonly targetRate: number
  private readonly cacheDir: string
  private readonly loadPipeline: SttPipelineLoader
  private consent: SttConsent | undefined
  private lastError: string | undefined
  private loadedOffline = false
  private downloadBlockedByConsent = false
  private consentGranted: boolean
  private corruptCacheCleanups = 0
  private lastCacheAction: SttCacheStatus['lastCacheAction']
  private lastEngine: SttCacheStatus['lastEngine']
  private lastLatencyMs: number | undefined
  private onDevice?: OnDeviceSpeech
  private server: SpeechService | null
  private serverWhen: SttServerWhen
  private engine: SttEngine

  constructor(options: SttOptions = {}) {
    this.picked = options.model ?? DEFAULT_STT_MODEL
    this.languageSetting = options.language
    this.osLocale = options.osLocale
    this.injected = options.transcriber
    this.targetRate = options.targetSampleRate ?? 16000
    this.cacheDir = resolve(options.cacheDir ?? defaultSttCacheDir())
    this.consent = options.consent
    this.consentGranted = options.consent === true
    this.loadPipeline = options.loadPipeline ?? defaultLoadPipeline
    this.onDevice = options.onDevice
    this.server = options.server ?? null
    this.serverWhen = options.serverWhen ?? 'doubt'
    this.engine = options.engine ?? 'auto'
    this.model = this.choose()
  }

  /** The best for the language, or the Whisper that is already here until the better one is. */
  private choose(): string {
    const best = sttModelFor(this.picked, this.resolvedLanguage)
    const has = (model: string): boolean => inspectSttModelCache(model, this.cacheDir).state === 'complete'
    return this.picked === AUTO_STT_MODEL && !has(best) && has(WHISPER_BASE) ? WHISPER_BASE : best
  }

  /** With downloads allowed, fetch the better model while Whisper goes on answering, then change over. */
  private async moveUp(): Promise<void> {
    const best = sttModelFor(this.picked, this.resolvedLanguage)
    if (best === this.model || this.consent !== true || this.movingUp) return
    this.movingUp = true
    try {
      const transcriber = await this.loadPipeline(best, { cacheDir: this.cacheDir, localOnly: false })
      if (sttModelFor(this.picked, this.resolvedLanguage) !== best) return
      this.model = best
      this.loadPromise = null
      this.loadedTranscriber = transcriber
      this.loading = false
    } catch {
      // Whisper stays; the next time the mic opens it is tried again.
    } finally {
      this.movingUp = false
    }
  }

  private useServer(): boolean {
    return !this.injected && this.engine === 'server' && Boolean(this.server?.available)
  }

  private useOnDevice(): boolean {
    return !this.injected && (this.engine === 'auto' || this.engine === 'server') && Boolean(this.onDevice?.available)
  }

  /** On-device recognition reads the words on their way, for free and fast enough to be asked several times a second. */
  get quickAndFree(): boolean {
    return this.useOnDevice()
  }

  get currentModel(): string {
    return this.model
  }

  get currentCacheDir(): string {
    return this.cacheDir
  }

  /** Language code that will be used for the next transcription, if resolvable. */
  get resolvedLanguage(): string | undefined {
    return resolveSttLanguage(this.languageSetting, this.readOsLocale())
  }

  private get languageGuessed(): boolean {
    return !this.languageSetting || this.languageSetting.trim().toLowerCase() === 'auto'
  }

  /** On a Mac in another language with the language on Auto, a request may well be English ("open Figma"). */
  private get otherLanguage(): string | undefined {
    return this.languageGuessed && this.resolvedLanguage !== undefined && this.resolvedLanguage !== 'en' ? 'en' : undefined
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

  /** Update the download consent gate at runtime (e.g. after a settings change). */
  setConsent(consent: SttConsent | undefined): void {
    this.consent = consent
    this.consentGranted = consent === true
    this.downloadBlockedByConsent = false
  }

  /** Update model/language/consent at runtime. Changing the model drops the loaded pipeline. */
  updateOptions(options: { model?: string; language?: string; consent?: SttConsent; engine?: SttEngine; server?: SpeechService | null; serverWhen?: SttServerWhen; onDevice?: OnDeviceSpeech }): void {
    if (options.onDevice !== undefined) this.onDevice = options.onDevice
    if (options.engine !== undefined) this.engine = options.engine
    if (options.server !== undefined) this.server = options.server
    if (options.serverWhen !== undefined) this.serverWhen = options.serverWhen
    if (options.language !== undefined) {
      this.languageSetting = options.language
    }
    if (options.consent !== undefined) {
      this.setConsent(options.consent)
    }
    if (options.model) this.picked = options.model
    const model = this.choose()
    if (model !== this.model) {
      this.model = model
      this.loadPromise = null
      this.loadedTranscriber = null
      this.loading = false
      this.lastError = undefined
      this.loadedOffline = false
      this.downloadBlockedByConsent = false
      this.consentGranted = this.consent === true
      this.lastCacheAction = undefined
    }
  }

  isModelLoaded(): boolean {
    return this.injected !== undefined || this.loadedTranscriber !== null
  }

  cacheStatus(): SttCacheStatus {
    const inspection = inspectSttModelCache(this.model, this.cacheDir)
    return {
      model: this.model,
      loaded: this.isModelLoaded(),
      loading: this.loading,
      lastError: this.lastError,
      language: this.resolvedLanguage,
      cacheState: inspection.state,
      cached: inspection.state === 'complete',
      loadedOffline: this.loadedOffline,
      downloadBlockedByConsent: this.downloadBlockedByConsent,
      consentConfigured: this.consent === true || typeof this.consent === 'function',
      consentGranted: this.consentGranted,
      corruptCacheCleanups: this.corruptCacheCleanups,
      lastCacheAction: this.lastCacheAction,
      cacheDir: this.cacheDir,
      onDevice: this.useOnDevice(),
      server: this.useServer(),
      ...(this.lastEngine ? { lastEngine: this.lastEngine } : {}),
      ...(this.lastLatencyMs !== undefined ? { lastLatencyMs: this.lastLatencyMs } : {})
    }
  }

  getDiagnostics(): { lastEngine?: 'server' | 'apple-speech' | 'whisper'; lastLatencyMs?: number } {
    return {
      ...(this.lastEngine ? { lastEngine: this.lastEngine } : {}),
      ...(this.lastLatencyMs !== undefined ? { lastLatencyMs: this.lastLatencyMs } : {})
    }
  }

  async load(): Promise<void> {
    await this.getTranscriber()
  }

  /**
   * Load an already downloaded model in the background, so the first thing said does not wait
   * for it (1 to 3 s on an M-series Mac). Never downloads: a missing model
   * still waits for consent.
   */
  warm(): void {
    // Apple's recognizer needs no other model in memory; one still loads when it is first needed.
    if (this.useServer()) this.server!.warm(this.resolvedLanguage)
    if (this.useOnDevice()) return this.onDevice!.warm(this.resolvedLanguage)
    if (this.injected) return
    void this.moveUp()
    if (this.loadedTranscriber || this.loadPromise) return
    if (inspectSttModelCache(this.model, this.cacheDir).state !== 'complete') return
    this.load().catch(() => undefined)
  }

  private cleanModelCache(
    model: string,
    action: NonNullable<SttCacheStatus['lastCacheAction']>
  ): void {
    const cleanup = clearSttModelCache(model, this.cacheDir)
    if (cleanup.existed && !cleanup.removed) {
      throw new Error(
        `Could not clean the local speech model cache at "${cleanup.path ?? this.cacheDir}".`
      )
    }
    if (cleanup.existed) {
      this.corruptCacheCleanups += 1
      this.lastCacheAction = action
    }
  }

  private async evaluateConsent(
    model: string,
    reason: SttConsentRequest['reason']
  ): Promise<boolean> {
    const consent = this.consent
    if (consent === true) {
      this.consentGranted = true
      return true
    }
    if (typeof consent !== 'function') {
      this.consentGranted = false
      return false
    }
    try {
      const granted = Boolean(
        await consent({ model, cacheDir: this.cacheDir, reason })
      )
      this.consentGranted = granted
      return granted
    } catch {
      this.consentGranted = false
      return false
    }
  }

  private async resolvePipeline(model: string): Promise<Transcriber> {
    const inspection = inspectSttModelCache(model, this.cacheDir)
    let recoveredCorruptCache = false
    if (inspection.state === 'incomplete' || inspection.state === 'corrupt') {
      this.cleanModelCache(model, 'cleaned-corrupt-cache')
      recoveredCorruptCache = true
    }
    if (inspection.state === 'complete') {
      try {
        const transcriber = await this.loadPipeline(model, {
          cacheDir: this.cacheDir,
          localOnly: true
        })
        this.loadedOffline = true
        this.downloadBlockedByConsent = false
        return transcriber
      } catch {
        // Required files exist but could not be loaded (truncated/bad weights):
        // treat as corrupt and clean. Downloading again still needs consent.
        this.cleanModelCache(model, 'cleaned-corrupt-cache')
        recoveredCorruptCache = true
      }
    }

    const reason: SttConsentRequest['reason'] = recoveredCorruptCache ? 'recover' : 'download'
    const granted = await this.evaluateConsent(model, reason)
    if (!granted) {
      this.downloadBlockedByConsent = true
      const error = new SttConsentRequiredError(model, reason)
      this.lastError = error.message
      throw error
    }
    this.downloadBlockedByConsent = false

    // Every file's progress, sent at most every 200ms, then null once the download ends.
    const files = new Map<string, SttDownloadFile>()
    let sentAt = 0
    const onProgress = (event: SttProgressEvent): void => {
      if (!event.file) return
      const file = files.get(event.file) ?? { name: event.file, loaded: 0, total: 0, done: false }
      if (event.total) file.total = event.total
      file.loaded = event.status === 'done' ? Math.max(file.loaded, file.total) : (event.loaded ?? file.loaded)
      file.done ||= event.status === 'done'
      files.set(event.file, file)
      if (event.status === 'progress' && Date.now() - sentAt < 200) return
      sentAt = Date.now()
      this.onDownload?.([...files.values()].map((entry) => ({ ...entry })))
    }

    let lastError: unknown
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        if (!existsSync(this.cacheDir)) {
          mkdirSync(this.cacheDir, { recursive: true, mode: 0o700 })
        }
        const transcriber = await this.loadPipeline(model, {
          cacheDir: this.cacheDir,
          localOnly: false,
          onProgress
        })
        this.loadedOffline = false
        this.onDownload?.(null)
        return transcriber
      } catch (error) {
        lastError = error
        try {
          // Remove partial/corrupt files before the single retry.
          this.cleanModelCache(model, 'cleaned-failed-download')
        } catch (cleanError) {
          lastError = cleanError
          break
        }
      }
    }
    this.onDownload?.(null)
    const message = lastError instanceof Error ? lastError.message : String(lastError)
    throw lastError instanceof Error ? lastError : new Error(message)
  }

  private async getTranscriber(): Promise<Transcriber> {
    if (this.injected) return this.injected
    if (this.loadedTranscriber) return this.loadedTranscriber
    if (!this.loadPromise) {
      const model = this.model
      this.loading = true
      this.lastError = undefined
      const attempt = this.resolvePipeline(model)
      this.loadPromise = attempt
      void attempt.then(
        (transcriber) => {
          if (this.loadPromise === attempt) {
            this.loadedTranscriber = transcriber
            this.loading = false
            this.loadPromise = null
            this.lastError = undefined
          }
        },
        (error: unknown) => {
          if (this.loadPromise === attempt) {
            this.loading = false
            this.loadPromise = null
            this.lastError = error instanceof Error ? error.message : String(error)
          }
        }
      )
    }
    return this.loadPromise
  }

  async transcribe(pcm16: Int16Array, sampleRate: number): Promise<string> {
    return (await this.hear(pcm16, sampleRate)).text
  }

  /**
   * The words, and how sure the engine is of them where it says (Apple's recognizer does). `finished`: not words on
   * their way. `meant`: the button is held, so it is for Freedive however doubtful.
   *
   * With a service picked, this Mac still reads first: it takes 0.1 s and says how sure it is. Of 205 whole sentences
   * read in noise (TASK-87) it was sure of 106 of the 152 it got right, and unsure of 38 of the 53 it got wrong.
   */
  async hear(pcm16: Int16Array, sampleRate: number, finished = false, meant = false): Promise<Heard> {
    if (pcm16.length === 0) return { text: '' }
    const started = Date.now()
    const resampled =
      liftQuiet(sampleRate === this.targetRate ? pcm16 : resamplePcm(pcm16, sampleRate, this.targetRate))
    const byService = async (first?: Heard): Promise<Heard | null> => {
      const text = await this.server!.transcribe(resampled, this.resolvedLanguage, first && SECOND_OPINION_MS)
      if (text === null || (first && !text)) return null
      this.lastEngine = 'server'
      this.lastLatencyMs = Math.max(0, Date.now() - started)
      if (first?.sure === undefined) return { text }
      // Two that heard nearly the same can be trusted; a song written out neatly is still a song.
      return { text, sure: soundsAlike(text, first.text) >= SAME_SENTENCE ? Math.max(first.sure, UNSURE_BELOW) : first.sure, others: [first.text, ...(first.others ?? [])] }
    }
    if (this.useServer() && !this.useOnDevice() && this.targetRate === 16000) {
      const heard = await byService()
      if (heard !== null) return heard
    }
    if (this.useOnDevice() && this.targetRate === 16000) {
      const onDevice = this.onDevice!
      const text = onDevice.hear ? null : await onDevice.transcribe(resampled, this.resolvedLanguage, this.otherLanguage)
      const heard = onDevice.hear ? await onDevice.hear(resampled, this.resolvedLanguage, this.otherLanguage, finished) : text === null ? null : { text }
      if (heard !== null) {
        const sure = heard.sure ?? 1
        // A stop waits for nobody.
        const forFreedive = heard.text !== '' && (sure >= MISHEARD_BELOW || meant) && !isStopPhrase(heard.text)
        if (finished && forFreedive && this.useServer() && (sure < UNSURE_BELOW || this.serverWhen === 'always')) {
          const better = await byService(heard)
          if (better !== null) return better
        }
        this.lastEngine = 'apple-speech'
        this.lastLatencyMs = Math.max(0, Date.now() - started)
        return heard
      }
      if (this.useServer()) {
        const instead = await byService()
        if (instead !== null) return instead
      }
    }
    const transcriber = await this.getTranscriber()
    const text = await transcriber(int16ToFloat32(resampled), this.targetRate, {
      language: this.resolvedLanguage,
      guessed: this.languageGuessed
    })
    this.lastEngine = 'whisper'
    this.lastLatencyMs = Math.max(0, Date.now() - started)
    return { text: text.trim() }
  }
}
