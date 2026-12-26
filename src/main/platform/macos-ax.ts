import { spawn as nodeSpawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import type { SoundNow } from '@shared/system-keys'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { cleanAxLabel, cleanWholeName } from '../core/element-table'
import type { FocusedFieldInfo, PageLink, PageLinks, Pressed, UiElementHint, WindowAt } from './types'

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
  /** What it is called on disk, where that is another name ("Notes" for 메모). */
  file?: string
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
  /** The whole name, sent when it is longer than `label` holds. */
  whole?: string
  cx: number
  cy: number
  width?: number
  height?: number
  handle?: string
  pressable?: boolean
  /** A checkbox, switch or radio button's state, when it has one. */
  on?: boolean
  /** A row of a list that is chosen now. */
  selected?: boolean
  /** Part of a web page, not of the app's own window. */
  page?: boolean
  /** Greyed out (AXEnabled false). */
  disabled?: boolean
  /** The dialog or sheet it is in: its number in this list. */
  dialog?: number
  /** A pop-up's chosen item or a slider's position (never a text field's contents). */
  value?: string
}

interface RawFocusedInfo {
  role?: string
  label?: string
  editable?: boolean
  secure?: boolean
  readOnly?: boolean
}

interface RawHelperReply {
  /** What a page says (`page-text`). */
  text?: unknown
  /** "reveal": what can be pressed itself. */
  press?: unknown
  /** "links": where each of them leads. */
  to?: unknown
  /** "links": the address of the page they stand in. */
  page?: unknown
  /** "all-links": handle, address and name of each. */
  links?: unknown
  rows?: unknown
  /** "followed": the link led to another place on the same page. */
  within?: boolean
  /** "press": sent, but the app had not answered yet. */
  late?: boolean
  id?: number
  ready?: boolean
  trusted?: boolean
  ok?: boolean
  app?: AxAppInfo
  secure?: boolean
  focused?: RawFocusedInfo
  elements?: RawAxElement[]
  error?: string
  value?: string
  menu?: unknown[]
  called?: unknown[]
  names?: unknown[]
  /** All of the window's texts were read. */
  whole?: boolean
  /** "windows-at": per point, the windows there from front to back. */
  stacks?: unknown[]
  /** "place": x, y, width and height. */
  at?: unknown[]
  /** "sound": the speakers' volume (none on many monitors) and whether they are muted; it was so already. */
  volume?: number
  muted?: boolean
  already?: boolean
  /** "playing": another app plays sound. */
  playing?: boolean
}

export function sanitizeFocusedField(raw: RawFocusedInfo | undefined | null): FocusedFieldInfo | null {
  if (!raw || typeof raw.role !== 'string' || !raw.role.trim()) return null
  const secure = Boolean(raw.secure)
  const label = secure ? '' : cleanAxLabel(raw.label)
  return {
    role: raw.role.trim().slice(0, 32),
    editable: !secure && Boolean(raw.editable),
    secure,
    ...(raw.readOnly ? { readOnly: true } : {}),
    ...(label ? { label } : {})
  }
}

const IDLE_MS = 10 * 60_000
const STARTUP_MS = 2000
const ACTIVE_TIMEOUT_MS = 250
const QUERY_TIMEOUT_MS = 600

const wordsOf = (given: unknown): string[] | null => (Array.isArray(given) ? given.filter((one): one is string => typeof one === 'string') : null)
const ACTION_TIMEOUT_MS = 250

function middleOf(at: unknown): { x: number; y: number } | null {
  const [x, y, width, height] = Array.isArray(at) ? at.map(Number) : []
  return x !== undefined && y !== undefined && width !== undefined && height !== undefined && [x, y, width, height].every(Number.isFinite)
    ? { x: x + width / 2, y: y + height / 2 }
    : null
}
/** The helper answers a press within 0.2 s. No answer: it is behind with other work, and the press is still to come. */
const PRESS_TIMEOUT_MS = 800
/** Until when the helper may press a covered control: time enough for its answer to arrive before we stop waiting. */
const COVERED_PRESS_MS = 500
/** 40-150 ms for a whole app; a command that opens a dialog answers after a second at most. */
const MENU_TIMEOUT_MS = 1600
/** A long page is searched for at most 0.9 s. */
const REVEAL_TIMEOUT_MS = 1600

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
    const whole = item.whole ? cleanWholeName(item.whole) : ''
    mapped.push({
      role: item.role,
      label,
      ...(whole ? { whole } : {}),
      x: nx,
      y: ny,
      ...(nw !== undefined ? { width: nw } : {}),
      ...(nh !== undefined ? { height: nh } : {}),
      ...(item.handle ? { axHandle: item.handle } : {}),
      ...(item.pressable !== undefined ? { pressable: item.pressable } : {}),
      ...(typeof item.page === 'boolean' ? { inPage: item.page } : {}),
      ...(typeof item.on === 'boolean' ? { on: item.on } : {}),
      ...(item.disabled === true ? { disabled: true } : {}),
      ...(item.selected === true ? { selected: true } : {}),
      ...(typeof item.dialog === 'number' ? { dialog: item.dialog } : {}),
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

  /**
   * False only when nothing was pressed. A press the app does not answer in time was sent all the same ('sent'): a click
   * after it was a second one, on whatever had opened there. "Done" put up "Save changes?", and the click that followed
   * landed on "Don't Save" (the user's edit was gone, TASK-62).
   */
  async press(handle: string, onlyCovered = false): Promise<Pressed> {
    if (!handle) return false
    // Asked whether it is covered, no answer in time is a no: a click follows. The helper must not press after that.
    const reply = onlyCovered
      ? await this.ask({ cmd: 'press', handle, onlyCovered, before: Date.now() + COVERED_PRESS_MS }, PRESS_TIMEOUT_MS)
      : await this.ask({ cmd: 'press', handle }, PRESS_TIMEOUT_MS, { ok: true, late: true })
    return reply?.ok ? (reply.late ? 'sent' : true) : false
  }

  /** AXPress only when something else lies over the control; false when a click reaches it. */
  pressIfCovered(handle: string): Promise<Pressed> {
    return this.press(handle, true)
  }

  async noteLink(handle: string): Promise<boolean> {
    return Boolean((await this.ask({ cmd: 'link', handle }, ACTION_TIMEOUT_MS))?.ok)
  }

  async followedLink(handle: string, target: { pid?: number; excludePid?: number }): Promise<{ within: boolean } | null> {
    const reply = await this.ask({ cmd: 'followed', handle, ...target }, ACTION_TIMEOUT_MS)
    return reply?.ok ? { within: reply.within === true } : null
  }

  /** Where these links of the page in front lead, first those by handle; null for what is no link. For `page-read.ts` alone. */
  async linkTargets(handles: readonly string[], labels: readonly string[], target: { pid?: number; excludePid?: number }): Promise<Array<string | string[] | null> | null> {
    const reply = await this.ask({ cmd: 'links', handles, labels, ...target }, REVEAL_TIMEOUT_MS)
    return reply?.ok && Array.isArray(reply.to) ? reply.to.map((one: unknown) => (typeof one === 'string' ? one : wordsOf(one))) : null
  }

  /** Where each of these links leads, and the page they stand in. */
  async pageLinks(handles: readonly string[], target: { pid?: number; excludePid?: number }): Promise<PageLinks | null> {
    const reply = await this.ask({ cmd: 'links', handles, page: true, ...target }, QUERY_TIMEOUT_MS)
    if (!reply?.ok || !Array.isArray(reply.to) || reply.to.length !== handles.length) return null
    return { ...(typeof reply.page === 'string' ? { page: reply.page } : {}), to: reply.to.map((one: unknown) => (typeof one === 'string' ? one : null)) }
  }

  /** Every link of the page this one stands in, in the page's own order; null when there are too many to list. */
  async allLinks(handle: string, target: { pid?: number; excludePid?: number }): Promise<PageLink[] | null> {
    const reply = await this.ask({ cmd: 'all-links', handle, ...target }, REVEAL_TIMEOUT_MS)
    if (!reply?.ok || !Array.isArray(reply.links)) return null
    return (reply.links as unknown[]).flatMap((one) => (Array.isArray(one) && typeof one[0] === 'string' && typeof one[1] === 'string' ? [{ handle: one[0], to: one[1], label: typeof one[2] === 'string' ? one[2] : '' }] : []))
  }

  async bringUp(handle: string): Promise<boolean> {
    return Boolean((await this.ask({ cmd: 'bring-up', handle }, ACTION_TIMEOUT_MS))?.ok)
  }

  /** The first words of the row each of these controls stands in, for names that several have. */
  async rowTexts(handles: readonly string[], labels: readonly string[], target: { pid?: number; excludePid?: number }): Promise<Array<string[] | null> | null> {
    const reply = await this.ask({ cmd: 'rows', handles, labels, ...target }, QUERY_TIMEOUT_MS)
    return reply?.ok && Array.isArray(reply.rows) && reply.rows.length === handles.length ? reply.rows.map(wordsOf) : null
  }

  /** Scrolls the one control of this name into view, wherever in the front window it is; `near`: the one in the row with these words. */
  async reveal(label: string, target: { pid?: number; excludePid?: number }, near?: string): Promise<boolean | { handle: string; role: string; to: { x: number; y: number } }> {
    const reply = await this.ask({ cmd: 'reveal', label, ...(near ? { near } : {}), ...target }, REVEAL_TIMEOUT_MS)
    const press = reply?.ok ? (reply.press as { handle?: unknown; role?: unknown; to?: unknown } | undefined) : undefined
    const [x, y] = Array.isArray(press?.to) ? (press.to as unknown[]) : []
    return typeof press?.handle === 'string' && typeof press.role === 'string' && typeof x === 'number' && typeof y === 'number'
      ? { handle: press.handle, role: press.role, to: { x, y } }
      : Boolean(reply?.ok)
  }

  /** A click on the middle of this control would get to it: nothing lies over it. */
  async reached(handle: string): Promise<boolean> {
    return Boolean((await this.ask({ cmd: 'reached', handle }, ACTION_TIMEOUT_MS))?.ok)
  }

  /** Where the middle of this control is now, in screen points; 'gone' when the page has taken it away, null when unknown. */
  async placeNow(handle: string): Promise<{ x: number; y: number } | 'gone' | null> {
    const reply = await this.ask({ cmd: 'now', handle }, ACTION_TIMEOUT_MS)
    return reply?.error === 'gone' ? 'gone' : middleOf(reply?.at)
  }

  /** The middle of the one thing of this name in view (a text, a picture, a control), in screen points. */
  async place(label: string, target: { pid?: number; excludePid?: number }): Promise<{ x: number; y: number } | null> {
    return middleOf((await this.ask({ cmd: 'place', label, ...target }, QUERY_TIMEOUT_MS))?.at)
  }

  async focus(handle: string): Promise<boolean> {
    if (!handle) return false
    const reply = await this.ask({ cmd: 'focus', handle }, ACTION_TIMEOUT_MS)
    return Boolean(reply?.ok)
  }

  /** Sets a slider or stepper ("70", "70%"); the value it then reads, or undefined when it did not take it. */
  async set(handle: string, value: string): Promise<string | undefined> {
    if (!handle) return undefined
    const reply = await this.ask({ cmd: 'set', handle, value }, ACTION_TIMEOUT_MS)
    return reply?.ok ? (reply.value ?? '') : undefined
  }

  /** What the web page in front has, in view or not, by name; null for an app without a page. */
  async pageControls(target: { pid?: number; excludePid?: number }): Promise<unknown[] | null> {
    const reply = await this.ask({ cmd: 'page', ...target }, REVEAL_TIMEOUT_MS)
    return reply?.ok && Array.isArray(reply.names) ? reply.names : null
  }

  /** The text of the web page in front, in view or not; null for an app without a page. */
  async pageText(target: { pid?: number; excludePid?: number }): Promise<string | null> {
    const reply = await this.ask({ cmd: 'page-text', ...target }, REVEAL_TIMEOUT_MS)
    return reply?.ok && typeof reply.text === 'string' ? reply.text : null
  }

  /** The short texts in the front window; null when it has more than could be read in a moment. */
  async windowTexts(target: { pid?: number; excludePid?: number }): Promise<string[] | null> {
    const reply = await this.ask({ cmd: 'texts', ...target }, QUERY_TIMEOUT_MS)
    return reply?.ok && reply.whole === true && Array.isArray(reply.names) ? reply.names.filter((text): text is string => typeof text === 'string') : null
  }

  /** Whose windows lie at each point, front to back, down to the first ordinary one; null when the helper cannot say. */
  async windowsAt(points: ReadonlyArray<{ x: number; y: number }>, ignore: readonly number[] = []): Promise<WindowAt[][] | null> {
    const reply = await this.ask({ cmd: 'windows-at', points: points.map((point) => [point.x, point.y]), ignore }, ACTION_TIMEOUT_MS)
    if (!reply?.ok || !Array.isArray(reply.stacks) || reply.stacks.length !== points.length) return null
    return reply.stacks.map((stack) =>
      (Array.isArray(stack) ? (stack as Array<Record<string, unknown>>) : []).map((one) => ({
        pid: Number(one['pid']) || 0,
        owner: String(one['owner'] ?? ''),
        bundleId: String(one['bundleId'] ?? ''),
        ...(one['file'] ? { file: String(one['file']) } : {}),
        layer: Number(one['layer']) || 0
      }))
    )
  }

  /** Another app plays sound now (`ignore`: Freedive's own processes); null when the helper cannot say. */
  async playing(ignore: readonly number[]): Promise<boolean | null> {
    const reply = await this.ask({ cmd: 'playing', ignore }, ACTION_TIMEOUT_MS)
    return reply?.ok && typeof reply.playing === 'boolean' ? reply.playing : null
  }

  /** The computer's sound: "state" only reads it, any other key acts as the keyboard's own does. */
  async sound(key: string, ignore: readonly number[], amount?: number): Promise<{ ok: boolean; error?: string; already?: boolean } & SoundNow> {
    const reply = await this.ask({ cmd: 'sound', key, ignore, ...(amount === undefined ? {} : { amount }) }, ACTION_TIMEOUT_MS)
    if (!reply) return { ok: false, error: 'no-answer' }
    return {
      ok: reply.ok === true,
      ...(reply.error ? { error: reply.error } : {}),
      ...(reply.already ? { already: true } : {}),
      ...(typeof reply.playing === 'boolean' ? { playing: reply.playing } : {}),
      ...(typeof reply.volume === 'number' ? { volume: reply.volume } : {}),
      ...(typeof reply.muted === 'boolean' ? { muted: reply.muted } : {})
    }
  }

  /** Every menu bar command of the app in front (or `pid`), as the helper lists them; null when it could not. */
  async menu(target: { pid?: number; excludePid?: number }): Promise<{ app: AxAppInfo | null; items: unknown[] } | null> {
    const reply = await this.ask({ cmd: 'menu', ...target }, MENU_TIMEOUT_MS)
    return reply?.ok && Array.isArray(reply.menu) ? { app: reply.app ?? null, items: reply.menu } : null
  }

  /** Runs one command by its titles; what stood in the way otherwise ("disabled", "not-found"). */
  async pressMenu(path: readonly string[], target: { pid?: number; excludePid?: number }): Promise<{ ok: boolean; error?: string }> {
    const reply = await this.ask({ cmd: 'menu-press', path, ...target }, MENU_TIMEOUT_MS)
    return reply?.ok ? { ok: true } : { ok: false, ...(reply?.error ? { error: reply.error } : {}) }
  }

  /** What the apps at these paths are called in the person's language, "" where only their file says it; null when it could not tell. */
  async appNames(paths: readonly string[]): Promise<string[] | null> {
    const reply = await this.ask({ cmd: 'names', path: paths }, MENU_TIMEOUT_MS)
    return reply?.ok && Array.isArray(reply.called) ? reply.called.map(String) : null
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
    timeoutMs: number,
    /** What no answer in time means, for a request that is carried out all the same. */
    whenLate: RawHelperReply | null = null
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
        resolve(whenLate)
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
            // File and app names may come with Korean and Japanese letters taken apart ("계산기" as nine jamo): the same words, another string.
            parsed = JSON.parse(line.normalize('NFC')) as RawHelperReply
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
