import { spawn as nodeSpawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { cleanAxLabel } from '../core/element-table'
import type { FocusedFieldInfo, UiElementHint } from './types'

export type SpawnAxHelper = (binary: string) => ChildProcessWithoutNullStreams

export interface AxBounds {
  x: number
  y: number
  width: number
  height: number
}

export interface AxAppInfo {
  name: string
  pid: number
  bundleId?: string
  title?: string
  bounds?: AxBounds
}

export interface AxActiveResult {
  app: AxAppInfo | null
  secure: boolean
  focused?: FocusedFieldInfo | null
}

export interface AxQueryResult {
  app: AxAppInfo | null
  secure: boolean
  focused?: FocusedFieldInfo | null
  elements: UiElementHint[]
}

interface RawAxElement {
  role: string
  label: string
  cx: number
  cy: number
  width?: number
  height?: number
  handle?: string
  pressable?: boolean
  /** A checkbox, switch or radio button's state, when it has one. */
  on?: boolean
  /** Greyed out (AXEnabled false). */
  disabled?: boolean
  /** A pop-up's chosen item or a slider's position (never a text field's contents). */
  value?: string
}

interface RawFocusedInfo {
  role?: string
  label?: string
  editable?: boolean
  secure?: boolean
}

interface RawHelperReply {
  id?: number
  ready?: boolean
  trusted?: boolean
  ok?: boolean
  app?: AxAppInfo
  secure?: boolean
  focused?: RawFocusedInfo
  elements?: RawAxElement[]
  error?: string
}

export function sanitizeFocusedField(raw: RawFocusedInfo | undefined | null): FocusedFieldInfo | null {
  if (!raw || typeof raw.role !== 'string' || !raw.role.trim()) return null
  const secure = Boolean(raw.secure)
  const label = secure ? '' : cleanAxLabel(raw.label)
  return {
    role: raw.role.trim().slice(0, 32),
    editable: !secure && Boolean(raw.editable),
    secure,
    ...(label ? { label } : {})
  }
}

const IDLE_MS = 10 * 60_000
const STARTUP_MS = 2000
const ACTIVE_TIMEOUT_MS = 250
const QUERY_TIMEOUT_MS = 600
const ACTION_TIMEOUT_MS = 250

/** Resolves the compiled `freedive-ax` native macOS helper in packaged or dev builds. */
export function axHelperBinary(): string | undefined {
  if (process.platform !== 'darwin') return undefined
  const resources = (process as { resourcesPath?: string }).resourcesPath
  const candidates = [
    resources ? join(resources, 'bin', 'freedive-ax') : undefined,
    join(__dirname, '..', '..', 'resources', 'bin', 'freedive-ax'),
    join(process.cwd(), 'resources', 'bin', 'freedive-ax')
  ]
  return candidates.find((path): path is string => Boolean(path && existsSync(path)))
}

/**
 * Normalizes global DIP element centers returned by `freedive-ax` into Freedive's
 * [0, 1000] display coordinate grid with deduplication.
 */
export function mapRawAxElements(
  raw: readonly RawAxElement[],
  bounds: AxBounds
): UiElementHint[] {
  const w = Math.max(1, bounds.width)
  const h = Math.max(1, bounds.height)
  const mapped: UiElementHint[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item.label !== 'string') continue
    const label = cleanAxLabel(item.label)
    if (!label) continue
    const nx = Math.round(((item.cx - bounds.x) / w) * 1000)
    const ny = Math.round(((item.cy - bounds.y) / h) * 1000)
    if (nx < 0 || nx > 1000 || ny < 0 || ny > 1000) continue
    const nw = typeof item.width === 'number' && item.width > 0 ? Math.max(1, Math.round((item.width / w) * 1000)) : undefined
    const nh = typeof item.height === 'number' && item.height > 0 ? Math.max(1, Math.round((item.height / h) * 1000)) : undefined
    const dedupKey = `${item.role}:${label}:${Math.round(nx / 8)}:${Math.round(ny / 8)}`
    if (seen.has(dedupKey)) continue
    seen.add(dedupKey)
    mapped.push({
      role: item.role,
      label,
      x: nx,
      y: ny,
      ...(nw !== undefined ? { width: nw } : {}),
      ...(nh !== undefined ? { height: nh } : {}),
      ...(item.handle ? { axHandle: item.handle } : {}),
      ...(item.pressable !== undefined ? { pressable: item.pressable } : {}),
      ...(typeof item.on === 'boolean' ? { on: item.on } : {}),
      ...(item.disabled === true ? { disabled: true } : {}),
      ...(typeof item.value === 'string' && item.value.trim() ? { value: item.value.trim().slice(0, 40) } : {})
    })
  }
  return mapped
}

/**
 * Resident JSONL client for `resources/bin/freedive-ax`.
 * Replaces 300–800ms `/usr/bin/osascript` JXA spawns with <15ms native Accessibility IPC,
 * supports `AXManualAccessibility` (Chrome/Electron DOM), direct `AXPress`/`AXFocus`,
 * and fast `NSRunningApplication.activate` focus handback.
 */
export class MacOsAxClient {
  private child: ChildProcessWithoutNullStreams | undefined
  private ready: Promise<boolean> | undefined
  private unavailable = false
  private nextId = 1
  private buffer = ''
  private readonly waiting = new Map<number, (reply: RawHelperReply | null) => void>()
  private idle: ReturnType<typeof setTimeout> | undefined

  constructor(
    private readonly binary: string,
    private readonly spawn: SpawnAxHelper = (path) => nodeSpawn(path, [], { stdio: 'pipe' })
  ) {}

  get available(): boolean {
    return !this.unavailable
  }

  async active(pid?: number, options?: { excludePid?: number }): Promise<AxActiveResult | null> {
    const reply = await this.ask(
      {
        cmd: 'active',
        ...(pid ? { pid } : {}),
        ...(options?.excludePid ? { excludePid: options.excludePid } : {})
      },
      ACTIVE_TIMEOUT_MS
    )
    if (!reply || !reply.ok) return null
    const focused = sanitizeFocusedField(reply.focused)
    return {
      app: reply.app ?? null,
      secure: Boolean(reply.secure) || Boolean(focused?.secure),
      focused
    }
  }

  async query(
    displayBounds: AxBounds,
    options?: { pid?: number; excludePid?: number; maxControls?: number; maxNodes?: number }
  ): Promise<AxQueryResult | null> {
    const reply = await this.ask(
      {
        cmd: 'query',
        ...(options?.pid ? { pid: options.pid } : {}),
        ...(options?.excludePid ? { excludePid: options.excludePid } : {}),
        ...(options?.maxControls ? { maxControls: options.maxControls } : {}),
        ...(options?.maxNodes ? { maxNodes: options.maxNodes } : {})
      },
      QUERY_TIMEOUT_MS
    )
    if (!reply || !reply.ok) return null
    const focused = sanitizeFocusedField(reply.focused)
    const secure = Boolean(reply.secure) || Boolean(focused?.secure)
    const elements =
      secure || !Array.isArray(reply.elements)
        ? []
        : mapRawAxElements(reply.elements, displayBounds)
    return {
      app: reply.app ?? null,
      secure,
      focused,
      elements
    }
  }

  async press(handle: string): Promise<boolean> {
    if (!handle) return false
    const reply = await this.ask({ cmd: 'press', handle }, ACTION_TIMEOUT_MS)
    return Boolean(reply?.ok)
  }

  async focus(handle: string): Promise<boolean> {
    if (!handle) return false
    const reply = await this.ask({ cmd: 'focus', handle }, ACTION_TIMEOUT_MS)
    return Boolean(reply?.ok)
  }

  async activate(target: string | number): Promise<boolean> {
    const payload =
      typeof target === 'number'
        ? { cmd: 'activate', pid: target }
        : { cmd: 'activate', app: target }
    const reply = await this.ask(payload, ACTION_TIMEOUT_MS)
    return Boolean(reply?.ok)
  }

  close(): void {
    if (this.idle) clearTimeout(this.idle)
    this.idle = undefined
    for (const done of this.waiting.values()) done(null)
    this.waiting.clear()
    this.child?.kill()
    this.child = undefined
    this.ready = undefined
    this.buffer = ''
  }

  private async ask(
    payload: Record<string, unknown>,
    timeoutMs: number
  ): Promise<RawHelperReply | null> {
    if (this.unavailable) return null
    if (!(await this.start())) return null
    const child = this.child
    if (!child) return null
    const id = this.nextId++
    this.touch()
    return new Promise<RawHelperReply | null>((resolve) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id)
        resolve(null)
      }, timeoutMs)
      this.waiting.set(id, (reply) => {
        clearTimeout(timer)
        resolve(reply)
      })
      child.stdin.write(`${JSON.stringify({ id, ...payload })}\n`, (error) => {
        if (!error) return
        clearTimeout(timer)
        this.waiting.delete(id)
        resolve(null)
      })
    })
  }

  private start(): Promise<boolean> {
    if (this.ready) return this.ready
    this.ready = new Promise<boolean>((resolve) => {
      let settled = false
      const finish = (ok: boolean): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (!ok) {
          this.child?.kill()
          this.child = undefined
          this.ready = undefined
        }
        resolve(ok)
      }
      const timer = setTimeout(() => finish(false), STARTUP_MS)
      let child: ChildProcessWithoutNullStreams
      try {
        child = this.spawn(this.binary)
      } catch {
        this.unavailable = true
        finish(false)
        return
      }
      if (!child || !child.stdout || !child.stdin) {
        this.unavailable = true
        finish(false)
        return
      }
      this.child = child
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (chunk: string) => {
        this.buffer += chunk
        for (let nl = this.buffer.indexOf('\n'); nl !== -1; nl = this.buffer.indexOf('\n')) {
          const line = this.buffer.slice(0, nl).trim()
          this.buffer = this.buffer.slice(nl + 1)
          if (!line) continue
          let parsed: RawHelperReply
          try {
            parsed = JSON.parse(line) as RawHelperReply
          } catch {
            continue
          }
          if (!settled && typeof parsed.ready === 'boolean') {
            if (!parsed.ready) this.unavailable = true
            finish(parsed.ready)
            continue
          }
          if (typeof parsed.id === 'number') {
            const done = this.waiting.get(parsed.id)
            if (done) {
              this.waiting.delete(parsed.id)
              done(parsed)
            }
          }
        }
      })
      child.stderr.on('data', () => undefined)
      child.once('error', () => {
        this.unavailable = true
        this.failAll()
        finish(false)
      })
      child.once('exit', () => {
        this.failAll()
        if (this.child === child) {
          this.child = undefined
          this.ready = undefined
        }
        finish(false)
      })
    })
    return this.ready
  }

  private failAll(): void {
    for (const done of this.waiting.values()) done(null)
    this.waiting.clear()
  }

  private touch(): void {
    if (this.idle) clearTimeout(this.idle)
    this.idle = setTimeout(() => this.close(), IDLE_MS)
    this.idle.unref?.()
  }
}
