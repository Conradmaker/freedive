// Apple's on-device speech recognition (SpeechAnalyzer, macOS 26) for the mic, through the resident helper
// `freedive-speech` (native/speech.swift). No key, no model download Freedive manages, nothing leaves the
// Mac. Measured 12-20 on 14 spoken Korean requests: 11/14 word for word, about 0.09 s each, where local
// Whisper base got 4/14 in 0.62 s and Whisper tiny 1/14 in 0.29 s. Freefall falls back to the older
// SFSpeechRecognizer last; Freedive asks this first and keeps Whisper for when it cannot answer.
import { spawn as nodeSpawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export type SpawnSpeech = (binary: string) => ChildProcessWithoutNullStreams

const IDLE_MS = 10 * 60_000
/** A request this long or longer is cut off and left to Whisper. */
const ANSWER_MS = 4000
/** While the model loads (about 1–3 s once), an utterance waits for it: a cold Whisper would be slower still. */
const LOADING_ANSWER_MS = 20_000

/** The helper built by `pnpm build:native`, in the packaged app or the checkout. */
export function appleSpeechBinary(): string | undefined {
  if (process.platform !== 'darwin') return undefined
  const resources = (process as { resourcesPath?: string }).resourcesPath
  const candidates = [
    resources ? join(resources, 'bin', 'freedive-speech') : undefined,
    join(__dirname, '..', '..', 'resources', 'bin', 'freedive-speech'),
    join(process.cwd(), 'resources', 'bin', 'freedive-speech')
  ]
  return candidates.find((path): path is string => Boolean(path && existsSync(path)))
}

/** A whole language tag Apple's recognizer takes ("ko" → "ko-KR"); the helper finds the closest it has. */
export function speechLocale(language: string | undefined): string | undefined {
  const tag = language?.trim()
  if (!tag || tag === 'auto') return undefined
  if (tag.includes('-') || tag.includes('_')) return tag.replace('_', '-')
  const regions: Record<string, string> = {
    ko: 'ko-KR',
    en: 'en-US',
    ja: 'ja-JP',
    zh: 'zh-CN',
    hi: 'hi-IN',
    es: 'es-ES',
    fr: 'fr-FR',
    de: 'de-DE',
    it: 'it-IT',
    pt: 'pt-BR'
  }
  return regions[tag.toLowerCase()] ?? tag
}

export class AppleSpeech {
  private child: ChildProcessWithoutNullStreams | undefined
  private ready: Promise<boolean> | undefined
  private unavailable = false
  /** Languages the helper said it has no recognizer for: left to Whisper from then on. */
  private readonly unsupported = new Set<string>()
  private nextId = 1
  private buffer = ''
  private readonly waiting = new Map<number, (text: string | null) => void>()
  private idle: ReturnType<typeof setTimeout> | undefined
  private warmed = new Set<string>()
  /** Locales whose model has answered once (the warm-up or a transcription). */
  private loaded = new Set<string>()

  constructor(
    private readonly binary: string,
    private readonly spawn: SpawnSpeech = (path) => nodeSpawn(path, [], { stdio: 'pipe' })
  ) {}

  /** False once the helper could not start (older macOS, no recognizer): Whisper only from then on. */
  get available(): boolean {
    return !this.unavailable
  }

  /** Start the helper and load the language's model now, while the user starts to talk (about 2.7 s once). */
  warm(language: string | undefined): void {
    const locale = speechLocale(language)
    if (!locale || this.warmed.has(locale) || this.unavailable) return
    this.warmed.add(locale)
    void this.ask({ locale, warm: true }, 20_000)
  }

  /**
   * The words in 16 kHz 16-bit mono audio; null when this recognizer cannot answer (no helper, a language
   * it lacks, an error, too slow), so the caller can ask Whisper instead.
   */
  async transcribe(pcm16k: Int16Array, language: string | undefined): Promise<string | null> {
    const locale = speechLocale(language)
    if (!locale || this.unavailable || this.unsupported.has(locale) || pcm16k.length === 0) return null
    const audio = Buffer.from(pcm16k.buffer, pcm16k.byteOffset, pcm16k.byteLength).toString('base64')
    return this.ask({ locale, pcm: audio }, this.loaded.has(locale) ? ANSWER_MS : LOADING_ANSWER_MS)
  }

  close(): void {
    if (this.idle) clearTimeout(this.idle)
    this.idle = undefined
    for (const done of this.waiting.values()) done(null)
    this.waiting.clear()
    this.child?.kill()
    this.child = undefined
    this.ready = undefined
    this.warmed.clear()
    this.loaded.clear()
  }

  private async ask(request: { locale: string; pcm?: string; warm?: boolean }, timeoutMs: number): Promise<string | null> {
    if (!(await this.start())) return null
    const child = this.child
    if (!child) return null
    const id = this.nextId++
    this.touch()
    return new Promise<string | null>((resolve) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id)
        resolve(null)
      }, timeoutMs)
      this.waiting.set(id, (text) => {
        clearTimeout(timer)
        resolve(text)
      })
      child.stdin.write(`${JSON.stringify({ id, ...request })}\n`, (error) => {
        if (error) this.waiting.get(id)?.(null)
      })
    }).then((text) => {
      if (text === UNSUPPORTED) {
        this.unsupported.add(request.locale)
        return null
      }
      if (text !== null) this.loaded.add(request.locale)
      return text
    })
  }

  private start(): Promise<boolean> {
    if (this.unavailable) return Promise.resolve(false)
    if (this.ready) return this.ready
    this.ready = new Promise<boolean>((resolve) => {
      let child: ChildProcessWithoutNullStreams
      try {
        child = this.spawn(this.binary)
      } catch {
        this.unavailable = true
        resolve(false)
        return
      }
      this.child = child
      let settled = false
      const settle = (ok: boolean): void => {
        if (settled) return
        settled = true
        if (!ok) this.unavailable = true
        resolve(ok)
      }
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (chunk: string) => {
        this.buffer += chunk
        let newline = this.buffer.indexOf('\n')
        while (newline >= 0) {
          const line = this.buffer.slice(0, newline)
          this.buffer = this.buffer.slice(newline + 1)
          newline = this.buffer.indexOf('\n')
          let message: { ready?: boolean; id?: number; text?: unknown; error?: unknown }
          try {
            message = JSON.parse(line) as typeof message
          } catch {
            continue
          }
          if (typeof message.ready === 'boolean') settle(message.ready)
          else if (typeof message.id === 'number') {
            const answer =
              typeof message.text === 'string'
                ? message.text.trim()
                : message.error === 'unsupported language'
                  ? UNSUPPORTED
                  : null
            this.waiting.get(message.id)?.(answer)
            this.waiting.delete(message.id)
          }
        }
      })
      child.stdin.on('error', () => undefined)
      child.on('error', () => settle(false))
      child.on('exit', () => {
        settle(false)
        for (const done of this.waiting.values()) done(null)
        this.waiting.clear()
        if (this.child === child) {
          this.child = undefined
          this.warmed.clear()
          this.loaded.clear()
          // It ran and stopped (idle, or closed): it may start again. Never ready: leave it off.
          if (settled && !this.unavailable) this.ready = undefined
        }
      })
      setTimeout(() => settle(false), 10_000).unref?.()
    })
    return this.ready
  }

  private touch(): void {
    if (this.idle) clearTimeout(this.idle)
    this.idle = setTimeout(() => this.close(), IDLE_MS)
    this.idle.unref?.()
  }
}

const UNSUPPORTED = '\u0000unsupported'
