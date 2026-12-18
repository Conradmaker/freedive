// "마이크 눌러줘" with an English app in front: the screen says "Microphone". Apple's on-device model
// (macOS 26, no key, no download) gives the English label a Mac app would show for a spoken name, in
// about 0.35 s; Freedive itself matches it against the controls on screen. Without the helper or the
// model, names match by exact label only, as before.
import { spawn as nodeSpawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export type SpawnNames = (binary: string) => ChildProcessWithoutNullStreams

const CACHE_LIMIT = 200
const IDLE_MS = 10 * 60_000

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

export class ControlNames {
  private child: ChildProcessWithoutNullStreams | undefined
  private ready: Promise<boolean> | undefined
  private unavailable = false
  private nextId = 1
  private buffer = ''
  private readonly waiting = new Map<number, (names: string[]) => void>()
  private readonly cache = new Map<string, Promise<string[]>>()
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
    void this.ask('ok', 15_000)
  }

  /** English labels for a spoken control name, most likely first; [] when unknown or too slow. */
  english(name: string, timeoutMs = 1500): Promise<string[]> {
    const key = name.trim().toLowerCase()
    if (!key || key.length > 60 || this.unavailable) return Promise.resolve([])
    const cached = this.cache.get(key)
    if (cached) return cached
    const asked = this.ask(key, timeoutMs)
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
    for (const resolve of this.waiting.values()) resolve([])
    this.waiting.clear()
    this.child?.kill()
    this.child = undefined
    this.ready = undefined
    this.warmed = false
  }

  private async ask(name: string, timeoutMs: number): Promise<string[]> {
    if (!(await this.start())) return []
    const child = this.child
    if (!child) return []
    const id = this.nextId++
    this.touch()
    return new Promise<string[]>((resolve) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id)
        resolve([])
      }, timeoutMs)
      this.waiting.set(id, (names) => {
        clearTimeout(timer)
        resolve(names)
      })
      child.stdin.write(`${JSON.stringify({ id, name })}\n`)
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
          let message: { ready?: boolean; id?: number; english?: unknown }
          try {
            message = JSON.parse(line) as typeof message
          } catch {
            continue
          }
          if (typeof message.ready === 'boolean') settle(message.ready)
          else if (typeof message.id === 'number') {
            const names = Array.isArray(message.english)
              ? message.english.filter((n): n is string => typeof n === 'string' && n.trim().length > 0).map((n) => n.trim()).slice(0, 3)
              : []
            this.waiting.get(message.id)?.(names)
            this.waiting.delete(message.id)
          }
        }
      })
      child.on('error', () => settle(false))
      child.on('exit', () => {
        settle(false)
        for (const done of this.waiting.values()) done([])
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
