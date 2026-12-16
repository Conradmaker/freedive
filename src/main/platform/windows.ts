import { spawn } from 'node:child_process'
import type { Action } from '@shared/actions'
import { displayPoint, type PixelPoint } from '../core/coordinates'
import type { DispatchContext, DispatchResult } from '../core/orchestrator'
import { parseKeyCombo } from '../core/risk'
import type { PlatformDriver } from './types'

/* eslint-disable @typescript-eslint/no-explicit-any */

const INPUT_MOUSE = 0
const INPUT_KEYBOARD = 1
const GA_ROOT = 2
const SHELL_CLASSES = new Set(['progman', 'workerw', 'shell_traywnd', 'shell_secondarytraywnd'])
const VK_LBUTTON = 0x01
// Physical mouse buttons, Shift, Ctrl, Alt and both Windows keys. F8 can still be down at confirmation.
const MANUAL_INPUT_KEYS = [VK_LBUTTON, 0x02, 0x04, 0x05, 0x06, 0x10, 0x11, 0x12, 0x5b, 0x5c]

// Check for manual typing only while sending text. F8 may still be down.
const TYPING_KEYS = [
  0x08, 0x09, 0x0d, 0x20, 0x2e,
  ...Array.from({ length: 10 }, (_, i) => 0x30 + i),
  ...Array.from({ length: 26 }, (_, i) => 0x41 + i)
]

const MOUSEEVENTF_MOVE = 0x0001
const MOUSEEVENTF_LEFTDOWN = 0x0002
const MOUSEEVENTF_LEFTUP = 0x0004
const MOUSEEVENTF_RIGHTDOWN = 0x0008
const MOUSEEVENTF_RIGHTUP = 0x0010
const MOUSEEVENTF_WHEEL = 0x0800
const MOUSEEVENTF_HWHEEL = 0x01000
const MOUSEEVENTF_VIRTUALDESK = 0x4000
const MOUSEEVENTF_ABSOLUTE = 0x8000

const KEYEVENTF_KEYUP = 0x0002
const KEYEVENTF_UNICODE = 0x0004
const KEYEVENTF_EXTENDEDKEY = 0x0001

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
  '-': 0xbd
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

type Hwnd = number | bigint
type KeyPress = { vk: number; scan: number; flags: number }
type InputPress = KeyPress | { buttonUp: number }

type Native = {
  SendInput: (...args: any[]) => number
  GetCursorPos: (...args: any[]) => boolean
  GetForegroundWindow: () => Hwnd
  GetDesktopWindow: () => Hwnd
  GetShellWindow: () => Hwnd
  GetAncestor: (hwnd: Hwnd, flag: number) => Hwnd
  GetWindowThreadProcessId: (hwnd: Hwnd, out: number[]) => number
  GetClassNameW: (hwnd: Hwnd, out: Buffer, capacity: number) => number
  GetPhysicalCursorPos: (out: Array<PixelPoint | null>) => number
  WindowFromPhysicalPoint: (point: PixelPoint) => Hwnd
  GetSystemMetrics: (index: number) => number
  GetAsyncKeyState: (vk: number) => number
  inputSize: number
}

let cachedNative: Native | null | undefined

function getNative(): Native | null {
  if (cachedNative !== undefined) return cachedNative
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi') as any
    const user32 = koffi.load('user32.dll')
    koffi.struct('POINT', { x: 'int32', y: 'int32' })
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
    const native: Native = {
      SendInput: user32.func('uint32 SendInput(uint32 cInputs, INPUT *pInputs, int cbSize)'),
      GetCursorPos: user32.func('bool GetCursorPos(_Out_ POINT *point)'),
      GetForegroundWindow: user32.func('uintptr __stdcall GetForegroundWindow()'),
      GetDesktopWindow: user32.func('uintptr __stdcall GetDesktopWindow()'),
      GetShellWindow: user32.func('uintptr __stdcall GetShellWindow()'),
      GetAncestor: user32.func('uintptr __stdcall GetAncestor(uintptr, uint32)'),
      GetWindowThreadProcessId: user32.func('uint32 __stdcall GetWindowThreadProcessId(uintptr, _Out_ uint32 *)'),
      GetClassNameW: user32.func('int __stdcall GetClassNameW(uintptr, _Out_ uint16 *, int)'),
      GetPhysicalCursorPos: user32.func('int __stdcall GetPhysicalCursorPos(_Out_ POINT *)'),
      WindowFromPhysicalPoint: user32.func('uintptr __stdcall WindowFromPhysicalPoint(POINT)'),
      GetSystemMetrics: user32.func('int GetSystemMetrics(int index)'),
      GetAsyncKeyState: user32.func('int16 GetAsyncKeyState(int vKey)'),
      inputSize: koffi.sizeof(input)
    }
    cachedNative = native
    return native
  } catch {
    cachedNative = null
    return null
  }
}

function foregroundRoot(native: Native): Hwnd {
  const hwnd = native.GetForegroundWindow()
  return hwnd && native.GetAncestor(hwnd, GA_ROOT)
}

function ownerPid(native: Native, hwnd: Hwnd): number {
  const out = [0]
  return native.GetWindowThreadProcessId(hwnd, out) ? out[0] ?? 0 : 0
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel)
      resolve()
    }, ms)
    function cancel(): void {
      clearTimeout(timer)
      reject(new Error('Input cancelled'))
    }
    signal.addEventListener('abort', cancel, { once: true })
  })
}

export class WindowsDriver implements PlatformDriver {
  readonly id = 'windows-sendinput'
  readonly label = 'Windows SendInput (Koffi)'
  readonly available: boolean
  readonly unavailableReason?: string
  private readonly scrollPositions = new WeakMap<() => boolean, PixelPoint>()
  private readonly heldInputs = new Set<InputPress>()

  constructor(private readonly native: Native | null = getNative()) {
    this.available = this.native !== null
    if (!this.native) {
      this.unavailableReason =
        'user32.dll could not be loaded through Koffi; falling back to dry-run input.'
    }
  }

  captureTarget(): (() => boolean) | null {
    const native = this.native
    if (!native) return null
    try {
      const hwnd = foregroundRoot(native)
      const desktop = native.GetDesktopWindow()
      const shell = native.GetShellWindow()
      if (!hwnd || !desktop || !shell || hwnd === desktop || hwnd === shell) return null
      const pid = ownerPid(native, hwnd)
      if (!pid || pid === process.pid) return null
      const name = Buffer.alloc(512)
      const length = native.GetClassNameW(hwnd, name, name.length / 2)
      if (!length || SHELL_CLASSES.has(name.toString('utf16le', 0, length * 2).toLowerCase())) return null
      return () => {
        try {
          return foregroundRoot(native) === hwnd && ownerPid(native, hwnd) === pid
        } catch {
          return false
        }
      }
    } catch {
      return null
    }
  }

  private sendMouse(
    flags: number,
    dx = 0,
    dy = 0,
    mouseData = 0
  ): void {
    const native = this.native
    if (!native) return
    const sent = native.SendInput(
      1,
      [{ type: INPUT_MOUSE, u: { mi: { dx, dy, mouseData, dwFlags: flags, time: 0, dwExtraInfo: 0 } } }],
      native.inputSize
    )
    if (sent !== 1) throw new Error('SendInput rejected a mouse event')
  }

  private sendKey(vk: number, scan: number, flags: number): void {
    const native = this.native
    if (!native) return
    const sent = native.SendInput(
      1,
      [{ type: INPUT_KEYBOARD, u: { ki: { wVk: vk, wScan: scan, dwFlags: flags, time: 0, dwExtraInfo: 0 } } }],
      native.inputSize
    )
    if (sent !== 1) throw new Error('SendInput rejected a keyboard event')
  }

  private pressKey(vk: number, scan = 0, flags = 0): KeyPress {
    this.sendKey(vk, scan, flags)
    const key = { vk, scan, flags }
    this.heldInputs.add(key)
    return key
  }

  private pressButton(right = false): InputPress {
    this.sendMouse(right ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_LEFTDOWN)
    const button = { buttonUp: right ? MOUSEEVENTF_RIGHTUP : MOUSEEVENTF_LEFTUP }
    this.heldInputs.add(button)
    return button
  }

  private absolutePoint(point: PixelPoint, guarded: boolean): { dx: number; dy: number } {
    const native = this.native
    if (!native) return { dx: 0, dy: 0 }
    const vx = native.GetSystemMetrics(76)
    const vy = native.GetSystemMetrics(77)
    const vw = native.GetSystemMetrics(78)
    const vh = native.GetSystemMetrics(79)
    if (guarded) {
      const x = point.x - vx
      const y = point.y - vy
      if (!(x >= 0 && x < vw && y >= 0 && y < vh)) throw new Error('Invalid target display bounds')
      // Aim at the pixel center so Win32 truncation cannot shift a guarded click by one pixel.
      return { dx: Math.floor(((x + 0.5) * 65536) / vw), dy: Math.floor(((y + 0.5) * 65536) / vh) }
    }
    const dx = Math.round(((point.x - vx) * 65535) / Math.max(1, vw - 1))
    const dy = Math.round(((point.y - vy) * 65535) / Math.max(1, vh - 1))
    return {
      dx: Math.min(65535, Math.max(0, dx)),
      dy: Math.min(65535, Math.max(0, dy))
    }
  }

  private checkTarget(
    ctx: DispatchContext,
    { point, atCursor, held }: { point?: PixelPoint; atCursor?: boolean; held?: readonly number[] } = {}
  ): PixelPoint | undefined {
    if (!ctx.targetActive) return
    const native = this.native
    if (!native) throw new Error('Window checks unavailable')
    for (const vk of MANUAL_INPUT_KEYS) {
      if (!held?.includes(vk) && (native.GetAsyncKeyState(vk) & 0x8000) !== 0) {
        throw new Error('Release mouse buttons and modifier keys before continuing')
      }
    }
    if (atCursor) {
      const out: Array<PixelPoint | null> = [null]
      const cursor = native.GetPhysicalCursorPos(out) && out[0]
      if (!cursor || (point && (point.x !== cursor.x || point.y !== cursor.y))) {
        throw new Error('Pointer is no longer at the requested position')
      }
      point = cursor
    }
    if (point) {
      const hit = native.WindowFromPhysicalPoint(point)
      const root = hit && native.GetAncestor(hit, GA_ROOT)
      if (!root || root !== foregroundRoot(native)) {
        throw new Error('Pointer target is outside the foreground window')
      }
    }
    if (!ctx.targetActive()) throw new Error('Selected window is no longer active')
    ctx.signal.throwIfAborted()
    return point
  }

  private moveTo(point: PixelPoint, ctx: DispatchContext, held?: readonly number[]): void {
    const abs = this.absolutePoint(point, !!ctx.targetActive)
    this.checkTarget(ctx, { point, held })
    this.sendMouse(MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK, abs.dx, abs.dy)
  }

  private vkFor(key: string): number | undefined {
    if (VK[key] !== undefined) return VK[key]
    if (key.length === 1) {
      const upper = key.toUpperCase()
      const code = upper.charCodeAt(0)
      if (code >= 48 && code <= 90) return code
    }
    return undefined
  }

  async execute(action: Action, ctx: DispatchContext): Promise<DispatchResult> {
    const native = this.native
    if (!native) return { ok: false, detail: this.unavailableReason ?? 'Native APIs unavailable' }
    if (ctx.dryRun) return { ok: true, detail: 'Dry run: input not injected' }
    if (this.heldInputs.size) {
      return { ok: false, detail: 'Previous input is still pressed. Further input is blocked.' }
    }
    try {
      ctx.signal.throwIfAborted()
      switch (action.type) {
        case 'move': {
          const point = displayPoint(action.x, action.y, ctx.display)
          this.moveTo(point, ctx)
          ctx.onAnchor(point)
          return { ok: true }
        }
        case 'click':
        case 'right-click':
        case 'double-click': {
          const point = displayPoint(action.x, action.y, ctx.display)
          this.moveTo(point, ctx)
          await delay(10, ctx.signal)
          const right = action.type === 'right-click'
          const repeats = action.type === 'double-click' ? 2 : 1
          for (let i = 0; i < repeats; i += 1) {
            this.checkTarget(ctx, { point, atCursor: true })
            const button = this.pressButton(right)
            try {
              await delay(20, ctx.signal)
            } finally {
              this.releasePressed([button])
            }
            if (repeats > 1) await delay(40, ctx.signal)
          }
          ctx.onAnchor(point)
          return { ok: true }
        }
        case 'drag': {
          const from = displayPoint(action.from.x, action.from.y, ctx.display)
          const to = displayPoint(action.to.x, action.to.y, ctx.display)
          const duration = action.durationMs ?? 350
          this.moveTo(from, ctx)
          await delay(15, ctx.signal)
          this.checkTarget(ctx, { point: from, atCursor: true })
          const button = this.pressButton()
          try {
            const steps = Math.max(1, Math.min(24, Math.round(duration / 15)))
            for (let i = 1; i <= steps; i += 1) {
              const t = i / steps
              const x = from.x + (to.x - from.x) * t
              const y = from.y + (to.y - from.y) * t
              this.moveTo(ctx.targetActive ? { x: Math.round(x), y: Math.round(y) } : { x, y }, ctx, [VK_LBUTTON])
              await delay(duration / steps, ctx.signal)
            }
          } finally {
            this.releasePressed([button])
          }
          ctx.onAnchor(to)
          return { ok: true }
        }
        case 'scroll': {
          const pinned = ctx.targetActive && this.scrollPositions.get(ctx.targetActive)
          let point = pinned
          if (action.x !== undefined && action.y !== undefined) {
            point = displayPoint(action.x, action.y, ctx.display)
            if (pinned && (pinned.x !== point.x || pinned.y !== point.y)) {
              throw new Error('Scroll position changed. Select the target again')
            }
            if (!pinned) {
              this.moveTo(point, ctx)
              if (ctx.targetActive) await delay(10, ctx.signal)
            }
          }
          const amount = Math.max(1, Math.round(action.amount)) * 120
          const delta =
            action.direction === 'up'
              ? amount
              : action.direction === 'down'
                ? -amount
                : action.direction === 'right'
                  ? amount
                  : -amount
          const cursor = this.checkTarget(ctx, { point, atCursor: true })
          if (action.direction === 'left' || action.direction === 'right') {
            this.sendMouse(MOUSEEVENTF_HWHEEL, 0, 0, delta)
          } else {
            this.sendMouse(MOUSEEVENTF_WHEEL, 0, 0, delta)
          }
          if (ctx.targetActive && cursor && !pinned) this.scrollPositions.set(ctx.targetActive, { ...cursor })
          return { ok: true }
        }
        case 'type': {
          let anchor: PixelPoint | undefined
          for (let i = 0; i < action.text.length; i += 1) {
            const code = action.text.charCodeAt(i)
            // CRLF collapses to one Enter, matching the macOS Unicode typer.
            if (code === 13) continue
            this.checkTarget(ctx)
            if (ctx.targetActive) {
              const current: Array<PixelPoint | null> = [null]
              const cursor = native.GetPhysicalCursorPos(current) && current[0]
              if (!cursor) throw new Error('Pointer unavailable')
              anchor ??= { ...cursor }
              if (Math.hypot(cursor.x - anchor.x, cursor.y - anchor.y) > 3) {
                throw new Error('Pointer moved during typing')
              }
              if (TYPING_KEYS.some(vk => (native.GetAsyncKeyState(vk) & 0x8000) !== 0)) {
                throw new Error('Keyboard activity during typing')
              }
            }
            const key = code === 10 ? this.pressKey(0x0d) : this.pressKey(0, code, KEYEVENTF_UNICODE)
            this.releasePressed([key])
            await delay(4, ctx.signal)
          }
          return { ok: true }
        }
        case 'key': {
          const combo = parseKeyCombo(action.keys)
          const vk = this.vkFor(combo.key)
          if (vk === undefined) return { ok: false, detail: `Unsupported key: ${combo.key}` }
          const modifiers = combo.modifiers
            .map((name) => this.vkFor(name))
            .filter((value): value is number => value !== undefined)
          const extended = EXTENDED_KEYS.has(combo.key) ? KEYEVENTF_EXTENDEDKEY : 0
          const held: KeyPress[] = []
          try {
            for (const mod of modifiers) {
              this.checkTarget(ctx, { held: held.map((key) => key.vk) })
              held.push(this.pressKey(mod))
            }
            this.checkTarget(ctx, { held: held.map((key) => key.vk) })
            held.push(this.pressKey(vk, 0, extended))
            await delay(12, ctx.signal)
          } finally {
            this.releasePressed(held.reverse())
          }
          return { ok: true }
        }
        case 'open-app': {
          if (ctx.targetActive) return { ok: false, detail: 'Cannot open apps in a bound window' }
          const child = spawn('cmd', ['/c', 'start', '', action.app], {
            detached: true,
            stdio: 'ignore',
            windowsHide: true
          })
          child.unref()
          return { ok: true, detail: `Open requested: ${action.app}` }
        }
        case 'wait': {
          await delay(Math.min(action.ms, 60000), ctx.signal)
          return { ok: true }
        }
        case 'say':
        case 'annotate':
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

  private tryRelease(presses: InputPress[]): Error | undefined {
    let failure: Error | undefined
    for (const press of presses) {
      // Cancellation and an action's finally block may both try to release this press.
      if (!this.heldInputs.has(press)) continue
      try {
        if ('buttonUp' in press) this.sendMouse(press.buttonUp)
        else this.sendKey(press.vk, press.scan, press.flags | KEYEVENTF_KEYUP)
        this.heldInputs.delete(press)
      } catch (error) {
        failure ??= error instanceof Error ? error : new Error(String(error))
      }
    }
    return failure
  }

  private releasePressed(presses: InputPress[]): void {
    const failure = this.tryRelease(presses)
    if (!failure) return
    if (this.tryRelease(presses)) throw new Error(`${failure.message}. Input is still pressed after retry.`)
    throw failure
  }

  async releaseKeys(): Promise<void> {
    const failure = this.tryRelease([...this.heldInputs].reverse())
    if (failure) throw failure
  }

  pointerPosition(): { x: number; y: number } | null {
    const native = this.native
    if (!native) return null
    try {
      const out: Array<{ x: number; y: number } | null> = [null]
      if (!native.GetCursorPos(out) || !out[0]) return null
      return { x: out[0].x, y: out[0].y }
    } catch {
      return null
    }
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
