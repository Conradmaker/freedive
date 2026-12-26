// Apple's on-device speech recognition (SpeechAnalyzer, macOS 26) for the mic, through the resident helper
// `freedive-speech` (native/speech.swift). No key, no model download Freedive manages, nothing leaves the
// Mac. Measured 12-20 on 14 spoken Korean requests: 11/14 word for word, about 0.09 s each, where local
// Whisper base got 4/14 in 0.62 s and Whisper tiny 1/14 in 0.29 s. Freefall falls back to the older
// SFSpeechRecognizer last; Freedive asks this first and keeps Whisper for when it cannot answer.
import { spawn as nodeSpawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

/** Words heard, and how sure the recognizer is of them (0..1) when it says. */
export interface Heard {
  text: string
  sure?: number
  /** The same clip as it may be read as well, the likeliest first. */
  others?: string[]
}

export type SpawnSpeech = (binary: string) => ChildProcessWithoutNullStreams

const IDLE_MS = 10 * 60_000
/** A request this long or longer is cut off and left to Whisper. */
const ANSWER_MS = 4000
/** After this many without an answer the helper is started anew. */
const LATE_IN_A_ROW = 2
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
  private readonly waiting = new Map<number, (heard: Heard | null) => void>()
  /** Requests in a row that got no answer in time. */
  private late = 0
  private idle: ReturnType<typeof setTimeout> | undefined
  private warmed = new Set<string>()
  /** Locales whose model has answered once (the warm-up or a transcription). */
  private loaded = new Set<string>()

  constructor(
    private readonly binary: string,
    private readonly spawn: SpawnSpeech = (path) => nodeSpawn(path, [], { stdio: 'pipe' }),
    private readonly answerMs = ANSWER_MS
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
   * it lacks, an error, too slow), so the caller can ask Whisper instead. `also`: another language the person
   * may be speaking, tried when the first is heard doubtfully.
   */
  async transcribe(pcm16k: Int16Array, language: string | undefined, also?: string): Promise<string | null> {
    return (await this.hear(pcm16k, language, also))?.text ?? null
  }

  /** As `transcribe`, with how sure the recognizer is of the words (0..1). `finished`: read again when it is in doubt. */
  async hear(pcm16k: Int16Array, language: string | undefined, also?: string, finished = false): Promise<Heard | null> {
    const locale = speechLocale(language)
    if (!locale || this.unavailable || this.unsupported.has(locale) || pcm16k.length === 0) return null
    const audio = Buffer.from(pcm16k.buffer, pcm16k.byteOffset, pcm16k.byteLength).toString('base64')
    const other = speechLocale(also)
    return this.ask({ locale, pcm: audio, ...(other && other !== locale ? { also: other } : {}), ...(finished ? { again: true } : {}) }, this.loaded.has(locale) ? this.answerMs : LOADING_ANSWER_MS)
  }

  close(): void {
    if (this.idle) clearTimeout(this.idle)
    this.idle = undefined
    this.late = 0
    for (const done of this.waiting.values()) done(null)
    this.waiting.clear()
    this.child?.kill()
    this.child = undefined
    this.ready = undefined
    // Half a line of the old helper would spoil the first line of the next one.
    this.buffer = ''
    this.warmed.clear()
    this.loaded.clear()
  }

  private async ask(request: { locale: string; pcm?: string; warm?: boolean; also?: string; again?: boolean }, timeoutMs: number): Promise<Heard | null> {
    if (!(await this.start())) return null
    const child = this.child
    if (!child) return null
    const id = this.nextId++
    this.touch()
    return new Promise<Heard | null>((resolve) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id)
        resolve(null)
        // It reads one clip after the other: a clip it hangs on would leave every later one unanswered as well.
        this.late += 1
        if (this.late >= LATE_IN_A_ROW && this.child === child) this.close()
      }, timeoutMs)
      this.waiting.set(id, (heard) => {
        clearTimeout(timer)
        this.late = 0
        resolve(heard)
      })
      child.stdin.write(`${JSON.stringify({ id, ...request })}\n`, (error) => {
        if (error) this.waiting.get(id)?.(null)
      })
    }).then((heard) => {
      if (heard?.text === UNSUPPORTED) {
        this.unsupported.add(request.locale)
        return null
      }
      if (heard !== null) this.loaded.add(request.locale)
      return heard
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
        if (this.child !== child) return
        this.buffer += chunk
        let newline = this.buffer.indexOf('\n')
        while (newline >= 0) {
          const line = this.buffer.slice(0, newline)
          this.buffer = this.buffer.slice(newline + 1)
          newline = this.buffer.indexOf('\n')
          let message: { ready?: boolean; id?: number; text?: unknown; sure?: unknown; others?: unknown; error?: unknown }
          try {
            message = JSON.parse(line) as typeof message
          } catch {
            continue
          }
          if (typeof message.ready === 'boolean') settle(message.ready)
          else if (typeof message.id === 'number') {
            const answer: Heard | null =
              typeof message.text === 'string'
                ? { text: message.text.trim(), ...(typeof message.sure === 'number' ? { sure: message.sure } : {}), ...othersIn(message.others) }
                : message.error === 'unsupported language'
                  ? { text: UNSUPPORTED }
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
        if (this.child === child) {
          for (const done of this.waiting.values()) done(null)
          this.waiting.clear()
          this.buffer = ''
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

const othersIn = (sent: unknown): Pick<Heard, 'others'> => {
  const others = Array.isArray(sent) ? [...new Set(sent.filter((one): one is string => typeof one === 'string' && one.trim() !== ''))] : []
  return others.length > 0 ? { others } : {}
}
