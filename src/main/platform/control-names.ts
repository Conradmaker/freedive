// "마이크 눌러줘" with an English app in front: the screen says "Microphone". Apple's on-device model
// (macOS 26, no key, no download) gives the English label a Mac app would show for a spoken name, in
// about 0.35 s; Freedive itself matches it against the controls on screen. Without the helper or the
// model, names match by exact label only, as before. The same model says in a few words what somebody wants
// ("손에 밀가루 묻어서 그러는데 이거 잠깐만 세워줘" → "Stop video") in about 0.2 s, read by short-said.ts (TASK-92).
import { spawn as nodeSpawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export type SpawnNames = (binary: string) => ChildProcessWithoutNullStreams

const CACHE_LIMIT = 200
const IDLE_MS = 10 * 60_000
/** Everyday requests are short; a long one is for the brain, and takes this model longer. */
const SHORT_MAX = 80
/** Half a second is usual at the worst; what comes later comes after the brain. */
const SHORT_WAIT_MS = 1500
const saidKey = (text: string): string => text.normalize('NFC').trim().replace(/\s+/g, ' ').replace(/[.!?~。！？…]+$/g, '').toLowerCase()

/** The helper built by `pnpm build:native`, in the packaged app or the checkout. */
export function controlNamesBinary(): string | undefined {
  if (process.platform !== 'darwin') return undefined
  const resources = (process as { resourcesPath?: string }).resourcesPath
  const candidates = [
    resources ? join(resources, 'bin', 'freedive-names') : undefined,
    join(__dirname, '..', '..', 'resources', 'bin', 'freedive-names'),
    join(process.cwd(), 'resources', 'bin', 'freedive-names')
  ]
  return candidates.find((path): path is string => Boolean(path && existsSync(path)))
}

interface Answer {
  english?: string[]
  short?: string
}

export class ControlNames {
  private child: ChildProcessWithoutNullStreams | undefined
  private ready: Promise<boolean> | undefined
  private unavailable = false
  private nextId = 1
  private buffer = ''
  private readonly waiting = new Map<number, (answer: Answer) => void>()
  private readonly cache = new Map<string, Promise<string[]>>()
  private readonly said = new Map<string, Promise<string>>()
  private readonly known = new Map<string, string>()
  private asking = false
  private next: { key: string; said: string; scene: string; done: (short: string) => void } | undefined
  private idle: ReturnType<typeof setTimeout> | undefined

  constructor(
    private readonly binary: string,
    private readonly spawn: SpawnNames = (path) => nodeSpawn(path, [], { stdio: 'pipe' })
  ) {}

  private warmed = false

  /**
   * Start the helper and load the model now: the first question after launch takes about 2 s, a
   * question after that about 0.35 s. Answered once per helper run; costs nothing on the screen.
   */
  warm(): void {
    if (this.warmed) return
    this.warmed = true
    void this.ask({ name: 'ok' }, 15_000)
    // Its own prompt: the first sentence takes 0.7 s, the ones after it 0.2 s.
    void this.ask({ said: 'ok', scene: 'a web page' }, 15_000)
  }

  /**
   * What the computer is asked to do, in a few English words, for what the screen shows ("a web page"); '' when it is not
   * known or takes too long. One sentence at a time: words heard while the person speaks change with every one of them, so of
   * those that come meanwhile only the newest is asked.
   */
  short(text: string, scene: string): Promise<string> {
    const said = saidKey(text)
    if (!said || said.length > SHORT_MAX || this.unavailable) return Promise.resolve('')
    const key = `${scene}\n${said}`
    const asked = this.said.get(key)
    if (asked) return asked
    const answer = new Promise<string>((done) => {
      if (this.next) {
        this.said.delete(this.next.key)
        this.next.done('')
      }
      this.next = { key, said, scene, done }
    })
    this.said.set(key, answer)
    if (this.said.size > CACHE_LIMIT) this.said.delete(this.said.keys().next().value as string)
    void this.askNext()
    return answer
  }

  /** The same, if it is known already. */
  shortReady(text: string, scene: string): string | undefined {
    return this.known.get(`${scene}\n${saidKey(text)}`)
  }

  private async askNext(): Promise<void> {
    if (this.asking) return
    this.asking = true
    try {
      while (this.next) {
        const { key, said, scene, done } = this.next
        this.next = undefined
        const short = (await this.ask({ said, scene }, SHORT_WAIT_MS)).short?.trim() ?? ''
        // A failure is not remembered: the next time may work.
        if (!short) this.said.delete(key)
        else {
          this.known.set(key, short)
          if (this.known.size > CACHE_LIMIT) this.known.delete(this.known.keys().next().value as string)
        }
        done(short)
      }
    } finally {
      this.asking = false
    }
  }

  /** English labels for a spoken control name, most likely first; [] when unknown or too slow. */
  english(name: string, timeoutMs = 1500): Promise<string[]> {
    const key = name.trim().toLowerCase()
    if (!key || key.length > 60 || this.unavailable) return Promise.resolve([])
    const cached = this.cache.get(key)
    if (cached) return cached
    const asked = this.ask({ name: key }, timeoutMs).then((answer) => answer.english ?? [])
    this.cache.set(key, asked)
    if (this.cache.size > CACHE_LIMIT) this.cache.delete(this.cache.keys().next().value as string)
    // A failure is not remembered: the next time may work.
    void asked.then((names) => {
      if (names.length === 0) this.cache.delete(key)
    })
    return asked
  }

  close(): void {
    if (this.idle) clearTimeout(this.idle)
    this.idle = undefined
    for (const resolve of this.waiting.values()) resolve({})
    this.waiting.clear()
    this.child?.kill()
    this.child = undefined
    this.ready = undefined
    this.warmed = false
  }

  private async ask(question: { name: string } | { said: string; scene: string }, timeoutMs: number): Promise<Answer> {
    if (!(await this.start())) return {}
    const child = this.child
    if (!child) return {}
    const id = this.nextId++
    this.touch()
    return new Promise<Answer>((resolve) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id)
        resolve({})
      }, timeoutMs)
      this.waiting.set(id, (answer) => {
        clearTimeout(timer)
        resolve(answer)
      })
      child.stdin.write(`${JSON.stringify({ id, ...question })}\n`)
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
          let message: { ready?: boolean; id?: number; english?: unknown; short?: unknown }
          try {
            message = JSON.parse(line) as typeof message
          } catch {
            continue
          }
          if (typeof message.ready === 'boolean') settle(message.ready)
          else if (typeof message.id === 'number') {
            const english = Array.isArray(message.english)
              ? message.english.filter((n): n is string => typeof n === 'string' && n.trim().length > 0).map((n) => n.trim()).slice(0, 3)
              : []
            this.waiting.get(message.id)?.({ english, ...(typeof message.short === 'string' ? { short: message.short.slice(0, 200) } : {}) })
            this.waiting.delete(message.id)
          }
        }
      })
      child.on('error', () => settle(false))
      child.on('exit', () => {
        settle(false)
        for (const done of this.waiting.values()) done({})
        this.waiting.clear()
        if (this.child === child) {
          this.child = undefined
          // It ran and stopped (idle, or closed): it may start again. Never ready: leave it off.
          if (settled && !this.unavailable) this.ready = undefined
        }
      })
      // Apple Intelligence off, or the model still downloading: answer "not ready" rather than hang.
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
