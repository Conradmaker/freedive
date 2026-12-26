/**
 * The other end of `native/eyes.swift`: a picture stream of one display that is open while Freedive works. A look is the picture macOS
 * handed over last, not a new capture, and "until something moves" is answered by the first picture after it. Everything answers null
 * when the helper is not there, not allowed or slow: the caller then takes its picture the old way.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export interface EyesTarget {
  /** macOS's own number of the display, which is Electron's as well. */
  display?: number
  /** Tests only: the largest window of this process, and nothing else. */
  pid?: number
  /** The size the pictures come in. */
  width: number
  height: number
  /** Processes whose windows are left out, Freedive's own, but for these windows of theirs. */
  without?: readonly number[]
  but?: readonly number[]
}

export interface Look {
  /** Goes up with every picture that differs from the one before. */
  seq: number
  /** How long ago that was, in ms. */
  age: number
  width: number
  height: number
  /** BGRA, four bytes a pixel. */
  bytes: Buffer
}

type Box = readonly [x: number, y: number, width: number, height: number]

export interface Waited {
  seq: number
  /** Something has moved after `since`. */
  moved: boolean
  /** What was waited for is so. */
  done: boolean
  /** All that changed, in the pictures' own pixels. */
  box?: Box
}

interface Reply extends Partial<Omit<Look, 'bytes'>>, Partial<Waited> {
  id: number
  ok: boolean
  same?: boolean
  bytes?: number
  error?: string
  picture?: Buffer
}

const OPEN_MS = 2_500
const LOOK_MS = 400
/** Failed so often: not tried again for this run of the app, as each try costs time. */
const STRIKES = 3

/** The compiled helper, in the app or in a checkout. */
export function eyesBinary(): string | undefined {
  if (process.platform !== 'darwin') return undefined
  const roots = [...(process.resourcesPath ? [join(process.resourcesPath, 'bin')] : []), join(__dirname, '..', '..', 'resources', 'bin'), join(process.cwd(), 'resources', 'bin')]
  return roots.map((root) => join(root, 'freedive-eyes')).find((path) => existsSync(path))
}

export class Eyes {
  private child: ChildProcessWithoutNullStreams | undefined
  private readonly asked = new Map<number, (reply: Reply | null) => void>()
  private next = 0
  /** What has come of a line, or of the picture behind it. */
  private line = ''
  private picture: { reply: Reply; bytes: Buffer; at: number } | undefined
  private last: Look | undefined
  /** The stream that is open, or being opened. */
  private target: string | undefined
  private opening: Promise<boolean> | undefined
  private isReady = false
  private strikes = 0

  constructor(
    private readonly path: string,
    private readonly args: readonly string[] = []
  ) {}

  /** The stream for this target, opened when it is not. */
  open(target: EyesTarget): Promise<boolean> {
    if (this.strikes >= STRIKES) return Promise.resolve(false)
    const key = JSON.stringify(target)
    if (key === this.target && this.opening) return this.opening
    this.forget()
    this.target = key
    const opening = this.ask({ cmd: 'open', ...target }, OPEN_MS).then((reply) => {
      // Another one was asked for meanwhile, or it was closed.
      if (this.opening !== opening) return false
      if (reply?.ok) return (this.isReady = true)
      this.forget()
      // Without the permission it is asked for where it always was, and given only to an app that starts anew.
      this.strikes = reply?.error === 'not-allowed' ? STRIKES : this.strikes + 1
      return false
    })
    return (this.opening = opening)
  }

  /** The stream is open, and it is this one. */
  ready(target: EyesTarget): boolean {
    return this.isReady && this.target === JSON.stringify(target)
  }

  async close(): Promise<void> {
    if (!this.opening) return
    this.forget()
    await this.ask({ cmd: 'close' }, LOOK_MS)
  }

  /** What is on the screen now. The same object as before when nothing has moved since. */
  async look(): Promise<Look | null> {
    if (!this.isReady) return null
    const stream = this.opening
    const reply = await this.ask({ cmd: 'look', ...(this.last ? { have: this.last.seq } : {}) }, LOOK_MS)
    if (this.opening !== stream) return null
    if (!reply?.ok) return (this.forget(), null)
    if (reply.same && this.last) return ((this.last.age = reply.age ?? 0), this.last)
    if (!reply.picture || !reply.width || !reply.height) return null
    return (this.last = { seq: reply.seq ?? 0, age: reply.age ?? 0, width: reply.width, height: reply.height, bytes: reply.picture })
  }

  /**
   * Waits for the next picture after `since`, `ms` at most; with `still`, until nothing big has moved for so long inside `area`, or in
   * the whole picture without one. Null when there is no stream: nobody waited.
   */
  async wait(options: { since?: number; ms: number; still?: number; area?: Box }): Promise<Waited | null> {
    if (!this.isReady) return null
    const stream = this.opening
    const reply = await this.ask({ cmd: 'wait', ...options }, options.ms + LOOK_MS)
    if (this.opening !== stream) return null
    if (!reply?.ok) return (this.forget(), null)
    return { seq: reply.seq ?? 0, moved: reply.moved === true, done: reply.done === true, ...(reply.box ? { box: reply.box } : {}) }
  }

  dispose(): void {
    this.forget()
    this.child?.kill()
    this.child = undefined
  }

  private forget(): void {
    ;[this.target, this.opening, this.last, this.isReady] = [undefined, undefined, undefined, false]
  }

  private start(): ChildProcessWithoutNullStreams | undefined {
    if (this.child) return this.child
    try {
      const child = spawn(this.path, [...this.args], { stdio: 'pipe' })
      const gone = (): void => {
        if (this.child !== child) return
        this.child = undefined
        this.line = ''
        this.picture = undefined
        this.strikes += 1
        this.forget()
        for (const done of [...this.asked.values()]) done(null)
      }
      child.on('error', gone)
      child.on('exit', gone)
      child.stdin.on('error', gone)
      child.stderr.resume()
      child.stdout.on('data', (chunk: Buffer) => this.take(chunk))
      this.child = child
      return child
    } catch {
      this.strikes = STRIKES
      return undefined
    }
  }

  private ask(message: Record<string, unknown>, timeoutMs: number): Promise<Reply | null> {
    const child = this.start()
    if (!child) return Promise.resolve(null)
    const id = (this.next += 1)
    return new Promise((resolve) => {
      const done = (reply: Reply | null): void => {
        clearTimeout(timer)
        this.asked.delete(id)
        resolve(reply)
      }
      const timer = setTimeout(() => done(null), timeoutMs)
      this.asked.set(id, done)
      child.stdin.write(`${JSON.stringify({ id, ...message })}\n`)
    })
  }

  /** Lines, and behind some of them a picture of so many bytes. */
  private take(chunk: Buffer): void {
    let at = 0
    while (at < chunk.length) {
      if (this.picture) {
        const { bytes, reply } = this.picture
        const part = Math.min(bytes.length - this.picture.at, chunk.length - at)
        chunk.copy(bytes, this.picture.at, at, at + part)
        this.picture.at += part
        at += part
        if (this.picture.at < bytes.length) return
        this.picture = undefined
        this.asked.get(reply.id)?.({ ...reply, picture: bytes })
        continue
      }
      const end = chunk.indexOf(0x0a, at)
      if (end < 0) {
        this.line += chunk.toString('utf8', at)
        return
      }
      const text = this.line + chunk.toString('utf8', at, end)
      this.line = ''
      at = end + 1
      try {
        const reply = JSON.parse(text) as Reply
        if (reply.bytes) this.picture = { reply, bytes: Buffer.allocUnsafe(reply.bytes), at: 0 }
        else this.asked.get(reply.id)?.(reply)
      } catch {
        // Not a line of ours.
      }
    }
  }
}
