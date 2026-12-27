import { spawn } from 'node:child_process'
import { pointerPath } from '../core/pointer-path'
import type { Action } from '@shared/actions'
import { systemKeyOf, type SystemKey } from '@shared/system-keys'
import { normalizedToDip, normalizedToPhysical, type DisplayGeometry, type PixelPoint } from '../core/coordinates'
import type { DispatchContext, DispatchResult } from '../core/orchestrator'
import { parseKeyCombo } from '../core/risk'
import {
  AppInventory,
  appResolutionFailureDetail,
  standardFolder,
  type AppResolution
} from './apps'
import { createClipboardDeps, goesInWhole, isDrawing, pastePreservingClipboard, shouldUseClipboardPaste } from './paste'
import type { PlatformDriver } from './types'
import { planUnicodeTyping } from './unicode-typing'

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Self-event tag (`'FRDV'`) attached to SendInput dwExtraInfo (Opensky self-event marker). */
export const FREEDIVE_WIN_EXTRA_INFO = 0x46524456

const INPUT_MOUSE = 0
const INPUT_KEYBOARD = 1

const MOUSEEVENTF_MOVE = 0x0001
const MOUSEEVENTF_LEFTDOWN = 0x0002
const MOUSEEVENTF_LEFTUP = 0x0004
const MOUSEEVENTF_RIGHTDOWN = 0x0008
const MOUSEEVENTF_RIGHTUP = 0x0010
const MOUSEEVENTF_WHEEL = 0x0800
const MOUSEEVENTF_HWHEEL = 0x01000
const MOUSEEVENTF_VIRTUALDESK = 0x4000
const MOUSEEVENTF_ABSOLUTE = 0x8000

export function encodeWheelDelta(direction: 'up' | 'down' | 'left' | 'right', amount: number): number {
  const clicks = Math.max(1, Math.round(amount)) * 120
  const signed = direction === 'up' || direction === 'right' ? clicks : -clicks
  // MOUSEINPUT.mouseData is uint32 in Win32/Koffi; convert signed delta to two's complement.
  return signed >>> 0
}

const KEYEVENTF_KEYUP = 0x0002
const KEYEVENTF_UNICODE = 0x0004
const KEYEVENTF_EXTENDEDKEY = 0x0001

/** Windows has one key for play and pause, one for mute and unmute, and none for light. */
const SYSTEM_VK: Partial<Record<SystemKey, number>> = {
  'volume-up': 0xaf,
  'volume-down': 0xae,
  mute: 0xad,
  unmute: 0xad,
  play: 0xb3,
  pause: 0xb3,
  'next-track': 0xb0,
  'previous-track': 0xb1
}

const VK: Record<string, number> = {
  backspace: 0x08,
  tab: 0x09,
  enter: 0x0d,
  return: 0x0d,
  shift: 0x10,
  ctrl: 0x11,
  control: 0x11,
  alt: 0x12,
  option: 0x12,
  pause: 0x13,
  escape: 0x1b,
  esc: 0x1b,
  space: 0x20,
  pageup: 0x21,
  pagedown: 0x22,
  end: 0x23,
  home: 0x24,
  left: 0x25,
  up: 0x26,
  right: 0x27,
  down: 0x28,
  delete: 0x2e,
  'forward-delete': 0x2e,
  cmd: 0x5b,
  meta: 0x5b,
  win: 0x5b,
  f1: 0x70,
  f2: 0x71,
  f3: 0x72,
  f4: 0x73,
  f5: 0x74,
  f6: 0x75,
  f7: 0x76,
  f8: 0x77,
  f9: 0x78,
  f10: 0x79,
  f11: 0x7a,
  f12: 0x7b,
  '=': 0xbb,
  '-': 0xbd,
  ';': 0xba,
  ',': 0xbc,
  '.': 0xbe,
  '/': 0xbf,
  '`': 0xc0,
  '[': 0xdb,
  '\\': 0xdc,
  ']': 0xdd,
  "'": 0xde
}

/** The code of a key by its name; undefined for one that Windows has no code for. */
export function windowsKeyCode(key: string): number | undefined {
  if (VK[key] !== undefined) return VK[key]
  return /^[0-9a-z]$/i.test(key) ? key.toUpperCase().charCodeAt(0) : undefined
}

const EXTENDED_KEYS = new Set([
  'delete',
  'forward-delete',
  'home',
  'end',
  'pageup',
  'pagedown',
  'left',
  'right',
  'up',
  'down',
  'cmd',
  'meta',
  'win'
])

type Native = {
  koffi: any
  SendInput: (...args: any[]) => number
  SetCursorPos: (...args: any[]) => boolean
  GetCursorPos: (...args: any[]) => boolean
  GetSystemMetrics: (...args: any[]) => number
  GetAsyncKeyState: (...args: any[]) => number
  GetForegroundWindow?: () => unknown
  GetWindowTextW?: (hwnd: unknown, buf: Buffer, maxCount: number) => number
  GetWindowRect?: (hwnd: unknown, rect: { left: number; top: number; right: number; bottom: number }) => boolean
  inputSize: number
  pointSize: number
}

let cachedNative: Native | null | undefined

function getNative(): Native | null {
  if (cachedNative !== undefined) return cachedNative
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi') as any
    const user32 = koffi.load('user32.dll')
    const point = koffi.struct('POINT', { x: 'int32', y: 'int32' })
    const mouseInput = koffi.struct('MOUSEINPUT', {
      dx: 'int32',
      dy: 'int32',
      mouseData: 'uint32',
      dwFlags: 'uint32',
      time: 'uint32',
      dwExtraInfo: 'uintptr'
    })
    const keybdInput = koffi.struct('KEYBDINPUT', {
      wVk: 'uint16',
      wScan: 'uint16',
      dwFlags: 'uint32',
      time: 'uint32',
      dwExtraInfo: 'uintptr'
    })
    const inputUnion = koffi.union('INPUT_UNION', { mi: mouseInput, ki: keybdInput })
    const input = koffi.struct('INPUT', { type: 'uint32', u: inputUnion })
    const rect = koffi.struct('RECT', {
      left: 'int32',
      top: 'int32',
      right: 'int32',
      bottom: 'int32'
    })
    const native: Native = {
      koffi,
      SendInput: user32.func('uint32 SendInput(uint32 cInputs, INPUT *pInputs, int cbSize)'),
      SetCursorPos: user32.func('bool SetCursorPos(int x, int y)'),
      GetCursorPos: user32.func('bool GetCursorPos(_Out_ POINT *point)'),
      GetSystemMetrics: user32.func('int GetSystemMetrics(int index)'),
      GetAsyncKeyState: user32.func('int16 GetAsyncKeyState(int vKey)'),
      GetForegroundWindow: user32.func('uintptr GetForegroundWindow()'),
      GetWindowTextW: user32.func('int GetWindowTextW(uintptr hWnd, _Out_ uint16 *lpString, int nMaxCount)'),
      GetWindowRect: user32.func('bool GetWindowRect(uintptr hWnd, _Out_ RECT *lpRect)'),
      inputSize: koffi.sizeof(input),
      pointSize: koffi.sizeof(point)
    }
    void rect
    cachedNative = native
    return native
  } catch {
    cachedNative = null
    return null
  }
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve()
      return
    }
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true }
    )
  })
}

export class WindowsDriver implements PlatformDriver {
  readonly id = 'windows-sendinput'
  readonly label = 'Windows SendInput (Koffi)'
  readonly available: boolean
  readonly unavailableReason?: string
  private native: Native | null
  private readonly appInventory = new AppInventory({ list: { platform: 'win32' } })
  private activeWindowCache: {
    app: { name: string; title?: string } | null
    bounds: { x: number; y: number; width: number; height: number } | null
    at: number
  } | null = null

  /** `dipToScreen`: Electron's `screen.dipToScreenPoint`, right for monitors with different scaling. */
  constructor(private readonly dipToScreen?: (point: PixelPoint) => PixelPoint) {
    this.native = getNative()
    this.available = this.native !== null
    if (!this.native) {
      this.unavailableReason =
        'user32.dll could not be loaded through Koffi; falling back to dry-run input.'
    }
  }

  private screenPoint(x: number, y: number, display: DisplayGeometry): PixelPoint {
    if (!this.dipToScreen) return normalizedToPhysical(x, y, display)
    const point = this.dipToScreen(normalizedToDip(x, y, display))
    return { x: Math.round(point.x), y: Math.round(point.y) }
  }

  private sendMouse(
    flags: number,
    dx = 0,
    dy = 0,
    mouseData = 0
  ): void {
    const native = this.native
    if (!native) return
    native.SendInput(
      1,
      [{ type: INPUT_MOUSE, u: { mi: { dx, dy, mouseData, dwFlags: flags, time: 0, dwExtraInfo: FREEDIVE_WIN_EXTRA_INFO } } }],
      native.inputSize
    )
  }

  private sendKey(vk: number, scan: number, flags: number): void {
    const native = this.native
    if (!native) return
    native.SendInput(
      1,
      [{ type: INPUT_KEYBOARD, u: { ki: { wVk: vk, wScan: scan, dwFlags: flags, time: 0, dwExtraInfo: FREEDIVE_WIN_EXTRA_INFO } } }],
      native.inputSize
    )
  }

  private modifierKeys(modifiers: readonly string[] | undefined): Array<{ code: number; ext: number }> {
    if (!modifiers || modifiers.length === 0) return []
    return modifiers
      .map((name) => {
        const lower = name.toLowerCase()
        const code = windowsKeyCode(lower)
        return code === undefined ? undefined : { code, ext: EXTENDED_KEYS.has(lower) ? KEYEVENTF_EXTENDEDKEY : 0 }
      })
      .filter((entry): entry is { code: number; ext: number } => entry !== undefined)
  }

  private async withModifiers<T>(modifiers: readonly string[] | undefined, run: () => Promise<T>): Promise<T> {
    const mods = this.modifierKeys(modifiers)
    for (const mod of mods) this.sendKey(mod.code, 0, mod.ext)
    try {
      return await run()
    } finally {
      for (const mod of [...mods].reverse()) this.sendKey(mod.code, 0, mod.ext | KEYEVENTF_KEYUP)
    }
  }

  private absolutePoint(point: { x: number; y: number }): { dx: number; dy: number } {
    const native = this.native
    if (!native) return { dx: 0, dy: 0 }
    const vx = native.GetSystemMetrics(76)
    const vy = native.GetSystemMetrics(77)
    const vw = Math.max(1, native.GetSystemMetrics(78))
    const vh = Math.max(1, native.GetSystemMetrics(79))
    const dx = Math.round(((point.x - vx) * 65535) / Math.max(1, vw - 1))
    const dy = Math.round(((point.y - vy) * 65535) / Math.max(1, vh - 1))
    return {
      dx: Math.min(65535, Math.max(0, dx)),
      dy: Math.min(65535, Math.max(0, dy))
    }
  }

  /** Move to a click target (gliding when asked); false when Stop came first. */
  private async glideTo(point: { x: number; y: number }, ctx: DispatchContext): Promise<boolean> {
    const glide = ctx.glideMs ?? 0
    const from = glide > 0 ? this.pointerPosition() : null
    // Like a hand: fast out, slowing into the target, on a slight bow (pointer-path.ts).
    for (const step of from ? pointerPath(from, point, glide) : [{ ...point, waitMs: 0 }]) {
      if (ctx.signal.aborted) break
      this.moveTo(step)
      if (step.waitMs > 0) await delay(step.waitMs, ctx.signal)
    }
    await delay(10, ctx.signal)
    return !ctx.signal.aborted
  }

  private moveTo(point: { x: number; y: number }): void {
    const abs = this.absolutePoint(point)
    this.sendMouse(MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK, abs.dx, abs.dy)
  }

  async execute(action: Action, ctx: DispatchContext): Promise<DispatchResult> {
    const native = this.native
    if (!native) return { ok: false, detail: this.unavailableReason ?? 'Native APIs unavailable' }
    if (ctx.dryRun) return { ok: true, detail: 'Dry run: input not injected' }
    try {
      switch (action.type) {
        case 'move': {
          const point = this.screenPoint(action.x, action.y, ctx.display)
          this.moveTo(point)
          ctx.onAnchor(point)
          return { ok: true }
        }
        case 'click':
        case 'double-click':
        case 'triple-click': {
          const point = this.screenPoint(action.x, action.y, ctx.display)
          if (!(await this.glideTo(point, ctx))) return { ok: false, detail: 'Stopped' }
          const repeats = action.type === 'triple-click' ? 3 : action.type === 'double-click' ? 2 : 1
          await this.withModifiers(action.modifiers, async () => {
            for (let i = 0; i < repeats; i += 1) {
              this.sendMouse(MOUSEEVENTF_LEFTDOWN)
              await delay(20, ctx.signal)
              this.sendMouse(MOUSEEVENTF_LEFTUP)
              if (i < repeats - 1) await delay(40, ctx.signal)
            }
          })
          ctx.onAnchor(point)
          return { ok: true }
        }
        case 'right-click': {
          const point = this.screenPoint(action.x, action.y, ctx.display)
          if (!(await this.glideTo(point, ctx))) return { ok: false, detail: 'Stopped' }
          await this.withModifiers(action.modifiers, async () => {
            this.sendMouse(MOUSEEVENTF_RIGHTDOWN)
            await delay(20, ctx.signal)
            this.sendMouse(MOUSEEVENTF_RIGHTUP)
          })
          ctx.onAnchor(point)
          return { ok: true }
        }
        case 'drag': {
          const from = this.screenPoint(action.from.x, action.from.y, ctx.display)
          const to = this.screenPoint(action.to.x, action.to.y, ctx.display)
          const duration = action.durationMs ?? 350
          this.moveTo(from)
          await delay(15, ctx.signal)
          this.sendMouse(MOUSEEVENTF_LEFTDOWN)
          try {
            const steps = Math.max(1, Math.min(24, Math.round(duration / 15)))
            for (let i = 1; i <= steps; i += 1) {
              if (ctx.signal.aborted) break
              const t = i / steps
              this.moveTo({
                x: from.x + (to.x - from.x) * t,
                y: from.y + (to.y - from.y) * t
              })
              await delay(duration / steps, ctx.signal)
            }
          } finally {
            this.sendMouse(MOUSEEVENTF_LEFTUP)
          }
          ctx.onAnchor(to)
          return { ok: !ctx.signal.aborted }
        }
        case 'scroll': {
          if (action.x !== undefined && action.y !== undefined) {
            this.moveTo(this.screenPoint(action.x, action.y, ctx.display))
          }
          const delta = encodeWheelDelta(action.direction, action.amount)
          if (action.direction === 'left' || action.direction === 'right') {
            this.sendMouse(MOUSEEVENTF_HWHEEL, 0, 0, delta)
          } else {
            this.sendMouse(MOUSEEVENTF_WHEEL, 0, 0, delta)
          }
          return { ok: true }
        }
        case 'type': {
          // Fast non-destructive clipboard paste for long single-line text (Opensky paste.js).
          if (goesInWhole(action.text) || shouldUseClipboardPaste(action.text)) {
            const pasted = await pastePreservingClipboard(
              action.text,
              createClipboardDeps(
                'win32',
                async () => {
                  this.sendKey(0x11, 0, 0)
                  this.sendKey(0x56, 0, 0)
                  await delay(12, ctx.signal)
                  this.sendKey(0x56, 0, KEYEVENTF_KEYUP)
                  this.sendKey(0x11, 0, KEYEVENTF_KEYUP)
                },
                delay
              ),
              { signal: ctx.signal }
            )
            if (pasted) return { ok: true, detail: 'clipboard-paste' }
            if (isDrawing(action.text)) return { ok: false, detail: 'the clipboard holds something that cannot be put back, so the drawing was not pasted' }
          }
          for (const step of planUnicodeTyping(action.text)) {
            if (ctx.signal.aborted) break
            if (step.kind === 'enter') {
              this.sendKey(0x0d, 0, 0)
              this.sendKey(0x0d, 0, KEYEVENTF_KEYUP)
            } else {
              for (const unit of step.codeUnits) {
                this.sendKey(0, unit, KEYEVENTF_UNICODE)
                this.sendKey(0, unit, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP)
              }
            }
            await delay(4, ctx.signal)
          }
          return { ok: true }
        }
        case 'key': {
          const system = systemKeyOf(action.keys)
          if (system) {
            const code = SYSTEM_VK[system.key]
            if (code === undefined) return { ok: false, detail: `Windows has no key for ${system.key}` }
            for (let press = 0; press < Math.min(16, Math.max(1, system.amount ?? 1)); press += 1) {
              this.sendKey(code, 0, KEYEVENTF_EXTENDEDKEY)
              this.sendKey(code, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP)
            }
            return { ok: true }
          }
          const combo = parseKeyCombo(action.keys)
          const vk = windowsKeyCode(combo.key)
          if (vk === undefined) return { ok: false, detail: `Unsupported key: ${combo.key}` }
          const modifiers = combo.modifiers
            .map((name) => {
              const code = windowsKeyCode(name)
              return code === undefined ? undefined : { code, ext: EXTENDED_KEYS.has(name) ? KEYEVENTF_EXTENDEDKEY : 0 }
            })
            .filter((value): value is { code: number; ext: number } => value !== undefined)
          const extended = EXTENDED_KEYS.has(combo.key) ? KEYEVENTF_EXTENDEDKEY : 0
          for (const mod of modifiers) this.sendKey(mod.code, 0, mod.ext)
          this.sendKey(vk, 0, extended)
          await delay(12, ctx.signal)
          this.sendKey(vk, 0, extended | KEYEVENTF_KEYUP)
          for (const mod of [...modifiers].reverse()) this.sendKey(mod.code, 0, mod.ext | KEYEVENTF_KEYUP)
          return { ok: true }
        }
        case 'open-app': {
          const trimmed = action.app.trim()
          const folder = standardFolder(trimmed, 'win32')
          if (folder) {
            const child = spawn('explorer.exe', [folder], { detached: true, stdio: 'ignore', windowsHide: true })
            child.on('error', () => undefined)
            child.unref()
            return { ok: true, detail: `Open requested: ${folder}` }
          }
          if (/^https?:\/\//i.test(trimmed)) {
            // A named browser opens the page itself; otherwise (or if it is not found) the default does.
            const browser = action.browser ? await this.resolveApp(action.browser) : undefined
            const exe = browser?.ok && browser.app.path && /\.exe$/i.test(browser.app.path) ? browser.app.path : undefined
            if (exe) {
              const own = spawn(exe, [trimmed], { detached: true, stdio: 'ignore' })
              own.on('error', () => undefined)
              own.unref()
              return { ok: true, detail: `Open requested: ${trimmed}` }
            }
            const child = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', trimmed], {
              detached: true,
              stdio: 'ignore',
              windowsHide: true
            })
            child.on('error', () => undefined)
            child.unref()
            return { ok: true, detail: `Open requested: ${trimmed}` }
          }
          const resolution = await this.resolveApp(action.app)
          if (!resolution.ok) {
            return { ok: false, detail: appResolutionFailureDetail(action.app, resolution) }
          }
          const target = resolution.app.path ?? trimmed
          const child = /\.exe$/i.test(target)
            ? spawn(target, [], { detached: true, stdio: 'ignore' })
            : spawn('explorer.exe', [target], { detached: true, stdio: 'ignore', windowsHide: true })
          child.on('error', () => undefined)
          child.unref()
          return { ok: true, detail: `Open requested: ${action.app}` }
        }
        case 'wait': {
          await delay(Math.min(action.ms, 60000), ctx.signal)
          return { ok: true }
        }
        case 'say':
        case 'annotate':
        case 'inspect':
        case 'read':
        case 'ask':
        case 'done':
          return { ok: true, detail: 'Handled by the engine' }
        default:
          return { ok: false, detail: 'Unsupported action' }
      }
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : String(error) }
    }
  }

  async releaseKeys(): Promise<void> {
    this.sendMouse(MOUSEEVENTF_LEFTUP)
    this.sendKey(0x5b, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP)
    for (const vk of [0x10, 0x11, 0x12]) this.sendKey(vk, 0, KEYEVENTF_KEYUP)
  }

  installedApps(): ReadonlyArray<{ name: string; aliases?: readonly string[] }> {
    return this.appInventory.list()
  }

  async resolveApp(query: string): Promise<AppResolution> {
    try {
      return this.appInventory.resolve(query)
    } catch {
      return { ok: true, app: { id: query, name: query, path: query, aliases: [] } }
    }
  }

  pointerPosition(): { x: number; y: number } | null {
    const native = this.native
    if (!native) return null
    try {
      const out = { x: 0, y: 0 }
      if (!native.GetCursorPos(out)) return null
      return { x: out.x, y: out.y }
    } catch {
      return null
    }
  }

  private readForegroundWindow(): {
    app: { name: string; title?: string } | null
    bounds: { x: number; y: number; width: number; height: number } | null
  } {
    const now = Date.now()
    if (this.activeWindowCache && now - this.activeWindowCache.at < 500) {
      return { app: this.activeWindowCache.app, bounds: this.activeWindowCache.bounds }
    }
    const native = this.native
    if (!native?.GetForegroundWindow || !native.GetWindowTextW) {
      return { app: null, bounds: null }
    }
    try {
      const hwnd = native.GetForegroundWindow()
      if (!hwnd) return { app: null, bounds: null }
      const buf = Buffer.alloc(512)
      const len = native.GetWindowTextW(hwnd, buf, 255)
      const title = len > 0 ? buf.subarray(0, len * 2).toString('utf16le').trim() : ''
      const segments = title.split(/\s+[-—–]\s+/).filter(Boolean)
      const name = segments.length > 1 ? segments.at(-1)! : title
      const app = name ? (title && title !== name ? { name, title } : { name }) : null
      let bounds: { x: number; y: number; width: number; height: number } | null = null
      if (native.GetWindowRect) {
        const r = { left: 0, top: 0, right: 0, bottom: 0 }
        if (native.GetWindowRect(hwnd, r) && r.right > r.left && r.bottom > r.top) {
          bounds = { x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top }
        }
      }
      this.activeWindowCache = { app, bounds, at: now }
      return { app, bounds }
    } catch {
      return { app: null, bounds: null }
    }
  }

  activeApp(): { name: string; title?: string } | null {
    return this.readForegroundWindow().app
  }

  frontWindowBounds(): { x: number; y: number; width: number; height: number } | null {
    return this.readForegroundWindow().bounds
  }

  pressedInputs(): string[] {
    const native = this.native
    if (!native) return []
    const pressed: string[] = []
    try {
      const watch: Array<[string, number]> = [
        ['shift', 0x10],
        ['ctrl', 0x11],
        ['alt', 0x12],
        ['cmd', 0x5b]
      ]
      for (const [name, vk] of watch) {
        if ((native.GetAsyncKeyState(vk) & 0x8000) !== 0) pressed.push(name)
      }
    } catch {
      return []
    }
    return pressed
  }
}
