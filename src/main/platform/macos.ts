import { lookupTable } from '@shared/lookup-table'
import { execFile, spawn } from 'node:child_process'
import { glideDuration, pointerPath } from '../core/pointer-path'
import type { Action } from '@shared/actions'
import { systemKeyOf, type SoundNow, type SystemKey } from '@shared/system-keys'
import { normalizedToDip } from '../core/coordinates'
import { pageNames, type PageName } from '../core/page-names'
import { menuCommands, type MenuCommand } from '../core/menu-commands'
import type { DispatchContext, DispatchResult } from '../core/orchestrator'
import { parseKeyCombo } from '../core/risk'
import {
  AppInventory,
  appResolutionFailureDetail,
  standardFolder,
  runningIn,
  type AppResolution
} from './apps'
import { axHelperBinary, MacOsAxClient, type AxAppInfo } from './macos-ax'
import { withBorrowedCursor } from './cursor-borrow'
import { createMacOsClipboardDeps, goesInWhole, isDrawing, pastePreservingClipboard, shouldUseClipboardPaste } from './paste'
import type { FocusedFieldInfo, PageLink, PageLinks, PlatformDriver, Pressed, Revealed, UiElementHint, WindowAt } from './types'
import { planUnicodeTyping } from './unicode-typing'

/* eslint-disable @typescript-eslint/no-explicit-any */

/** The longest a drag glides, and how long it is held still over the target before letting go. */
/** How long macOS still calls an app playing after its pause (9-10 s for Chrome, measured 2026-12-26), with room. */
const PAUSE_LINGERS_MS = 15_000
const DRAG_BUDGET_MS = 260
const DROP_REST_MS = 40
const EVENT_TYPES = {
  leftMouseDown: 1,
  leftMouseUp: 2,
  rightMouseDown: 3,
  rightMouseUp: 4,
  mouseMoved: 5,
  leftMouseDragged: 6
} as const

const SCROLL_UNIT_PIXEL = 0
/** What one step of a scroll moves, in pixels: about a click of a mouse wheel in a browser. */
const SCROLL_STEP = 100

const FLAGS = lookupTable<number>({
  cmd: 1 << 20,
  command: 1 << 20,
  meta: 1 << 20,
  shift: 1 << 17,
  alt: 1 << 19,
  option: 1 << 19,
  ctrl: 1 << 18,
  control: 1 << 18
})

const KEYCODES = lookupTable<number>({
  a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, z: 6, x: 7, c: 8, v: 9, b: 11, q: 12, w: 13, e: 14,
  r: 15, y: 16, t: 17, '1': 18, '2': 19, '3': 20, '4': 21, '6': 22, '5': 23, '=': 24, '9': 25,
  '7': 26, '-': 27, '8': 28, '0': 29, ']': 30, o: 31, u: 32, '[': 33, i: 34, p: 35, enter: 36,
  return: 36, l: 37, j: 38, "'": 39, k: 40, ';': 41, '\\': 42, ',': 43, '/': 44, n: 45, m: 46,
  '.': 47, tab: 48, space: 49, '`': 50, backspace: 51, escape: 53, esc: 53, delete: 51,
  'forward-delete': 117, forwarddelete: 117, home: 115, pageup: 116, 'page-up': 116,
  end: 119, pagedown: 121, 'page-down': 121, left: 123, right: 124, down: 125, up: 126,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109,
  f11: 103, f12: 111
})

const SECURE_SUBROLE = 'AXSecureTextField'
/** kCGMouseEventWindowUnderMousePointer(ThatCanHandleThisEvent). */
const WINDOW_UNDER_POINTER = 91
const WINDOW_THAT_CAN_HANDLE = 92

export interface BackgroundTarget {
  pid: number
  windowId: number
  name: string
  title?: string
  bounds: { x: number; y: number; width: number; height: number }
}

/** Windows are listed front to back: the first normal one that isn't Freedive is the target. */
export function pickFrontWindow(windows: Array<Record<string, unknown>>): BackgroundTarget | null {
  for (const w of windows) {
    const b = w['kCGWindowBounds'] as Record<string, number> | undefined
    const name = String(w['kCGWindowOwnerName'] ?? '')
    if (w['kCGWindowLayer'] !== 0 || !b || b['Width']! < 50 || b['Height']! < 50 || /^freedive$/i.test(name) || Number(w['kCGWindowOwnerPID']) === process.pid) continue
    const title = typeof w['kCGWindowName'] === 'string' && w['kCGWindowName'] ? (w['kCGWindowName'] as string) : undefined
    return {
      pid: Number(w['kCGWindowOwnerPID']),
      windowId: Number(w['kCGWindowNumber']),
      name,
      ...(title ? { title } : {}),
      bounds: { x: b['X']!, y: b['Y']!, width: b['Width']!, height: b['Height']! }
    }
  }
  return null
}

function findFrontWindow(): Promise<BackgroundTarget | null> {
  const jxa = `ObjC.import('CoreGraphics');
JSON.stringify(ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly | $.kCGWindowListExcludeDesktopElements, 0))))`
  return new Promise((resolve) =>
    execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', jxa], { timeout: 1500, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => {
      if (error) return resolve(null)
      try {
        resolve(pickFrontWindow(JSON.parse(stdout) as Array<Record<string, unknown>>))
      } catch {
        resolve(null)
      }
    })
  )
}
const UTF8_ENCODING = 0x08000100

type Native = {
  source: unknown
  CGEventCreateMouseEvent: (...args: any[]) => unknown
  CGEventCreateKeyboardEvent: (...args: any[]) => unknown
  CGEventKeyboardSetUnicodeString: (...args: any[]) => void
  CGEventPost: (...args: any[]) => void
  CGEventPostToPid: (...args: any[]) => void
  CGEventSetLocation: (...args: any[]) => void
  CGEventSetFlags: (...args: any[]) => void
  CGEventSetIntegerValueField: (...args: any[]) => void
  CGEventCreateScrollWheelEvent2: (...args: any[]) => unknown
  CGEventCreate: (...args: any[]) => unknown
  CGEventGetLocation: (...args: any[]) => { x: number; y: number }
  CFRelease: (...args: any[]) => void
  CGEventSourceSecondsSinceLastEventType: (...args: any[]) => number
  CGEventSourceCounterForEventType: (...args: any[]) => number
  CGEventSourceKeyState: (...args: any[]) => boolean
  CGEventSourceButtonState: (...args: any[]) => boolean
  AXUIElementCreateSystemWide: (...args: any[]) => unknown
  AXUIElementCreateApplication: (...args: any[]) => unknown
  AXUIElementCopyAttributeValue: (...args: any[]) => number
  CFStringCreateWithCString: (...args: any[]) => unknown
  CFStringGetCString: (...args: any[]) => boolean
  koffi: any
  pointStruct: unknown
}

let cachedNative: Native | null | undefined

function getNative(): Native | null {
  if (cachedNative !== undefined) return cachedNative
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi') as any
    const cg = koffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics')
    const cf = koffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation')
    const ax = koffi.load('/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices')
    const pointStruct = koffi.struct('CGPoint', { x: 'double', y: 'double' })
    const native: Native = {
      koffi,
      pointStruct,
      source: null,
      CGEventCreateMouseEvent: cg.func(
        'void *CGEventCreateMouseEvent(void *source, uint32 mouseType, CGPoint mouseCursorPosition, uint32 mouseButton)'
      ),
      CGEventCreateKeyboardEvent: cg.func(
        'void *CGEventCreateKeyboardEvent(void *source, uint16 virtualKey, bool keyDown)'
      ),
      CGEventKeyboardSetUnicodeString: cg.func(
        'void CGEventKeyboardSetUnicodeString(void *event, unsigned long stringLength, uint16 *unicodeString)'
      ),
      CGEventPost: cg.func('void CGEventPost(uint32 tap, void *event)'),
      CGEventPostToPid: cg.func('void CGEventPostToPid(int32 pid, void *event)'),
      CGEventSetLocation: cg.func('void CGEventSetLocation(void *event, CGPoint location)'),
      CGEventSetFlags: cg.func('void CGEventSetFlags(void *event, uint64 flags)'),
      CGEventSetIntegerValueField: cg.func(
        'void CGEventSetIntegerValueField(void *event, uint32 field, int64 value)'
      ),
      CGEventCreateScrollWheelEvent2: cg.func(
        'void *CGEventCreateScrollWheelEvent2(void *source, uint32 units, uint32 wheelCount, int32 wheel1, int32 wheel2, int32 wheel3)'
      ),
      CGEventCreate: cg.func('void *CGEventCreate(void *source)'),
      CGEventGetLocation: cg.func('CGPoint CGEventGetLocation(void *event)'),
      CFRelease: cf.func('void CFRelease(void *cf)'),
      CGEventSourceSecondsSinceLastEventType: cg.func(
        'double CGEventSourceSecondsSinceLastEventType(int32 stateID, uint32 eventType)'
      ),
      CGEventSourceCounterForEventType: cg.func(
        'uint32 CGEventSourceCounterForEventType(int32 stateID, uint32 eventType)'
      ),
      CGEventSourceKeyState: cg.func('bool CGEventSourceKeyState(int32 stateID, uint16 keycode)'),
      CGEventSourceButtonState: cg.func(
        'bool CGEventSourceButtonState(int32 stateID, uint32 button)'
      ),
      AXUIElementCreateSystemWide: ax.func('void *AXUIElementCreateSystemWide()'),
      AXUIElementCreateApplication: ax.func('void *AXUIElementCreateApplication(int32 pid)'),
      AXUIElementCopyAttributeValue: ax.func(
        'int32 AXUIElementCopyAttributeValue(void *element, void *attribute, _Out_ void **value)'
      ),
      CFStringCreateWithCString: cf.func(
        'void *CFStringCreateWithCString(void *alloc, const char *cStr, uint32 encoding)'
      ),
      CFStringGetCString: cf.func(
        'bool CFStringGetCString(void *string, char *buffer, long size, uint32 encoding)'
      )
    }
    try {
      const sourceCreate = cg.func('void *CGEventSourceCreate(int32 stateID)')
      native.source = sourceCreate(1)
    } catch {
      native.source = null
    }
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

/** Executable paths of every running process; empty if ps fails. */
function processPaths(): Promise<string[]> {
  return new Promise((resolve) => {
    execFile('/bin/ps', ['-axo', 'comm='], { timeout: 1000, encoding: 'utf8', maxBuffer: 4 << 20 }, (error, stdout) =>
      resolve(error ? [] : stdout.split('\n'))
    )
  })
}

const MODIFIER_KEYCODES: Array<{ name: string; keycode: number }> = [
  { name: 'shift', keycode: 56 },
  { name: 'ctrl', keycode: 59 },
  { name: 'alt', keycode: 58 },
  { name: 'cmd', keycode: 55 }
]

/** A place on the screen as 0-1000 of this display; null outside it. */
function inGrid(at: { x: number; y: number }, bounds: { x: number; y: number; width: number; height: number }): { x: number; y: number } | null {
  const x = Math.round(((at.x - bounds.x) / Math.max(1, bounds.width)) * 1000)
  const y = Math.round(((at.y - bounds.y) / Math.max(1, bounds.height)) * 1000)
  return x >= 0 && x <= 1000 && y >= 0 && y <= 1000 ? { x, y } : null
}

const displayKey = (b: { x: number; y: number; width: number; height: number }): string => `${b.x},${b.y},${b.width},${b.height}`

const PASTE_FROM = 300
/** A drawing or a table is read off the clipboard a moment after ⌘V. */
const WHOLE_SETTLE_MS = 350
/** Installed apps whose name in the person's language is read in one go (2 ms each). */
const NAMED_AT_ONCE = 20

export class MacOsDriver implements PlatformDriver {
  readonly id = 'macos-cgevent'
  readonly label = 'macOS CGEvent (Koffi)'
  readonly available: boolean
  readonly unavailableReason?: string
  private native: Native | null
  private readonly appInventory = new AppInventory({ list: { platform: 'darwin' } })
  private activeAppCache: { value: { name: string; title?: string } | null; at: number } | null = null
  private activeAppRefreshing = false
  private frontBounds: { x: number; y: number; width: number; height: number } | null = null
  private behindApp: string | null = null
  /** Positions are parts of one display: a list read for another display would press the wrong place. */
  private elementsCache: { value: UiElementHint[]; at: number; display: string } | null = null
  /** Background mode: the window locked at the start of a task, and the last point sent to it. */
  private target: BackgroundTarget | null = null
  private targetPoint: { x: number; y: number } | null = null
  private elementsRefreshing = false
  private elementsRefreshInflight: Promise<UiElementHint[] | null> | null = null
  /** Bumped by every input that can change the screen; a list read before it is not the screen now. */
  private elementsGeneration = 0
  private elementsInflightGeneration = 0
  private elementsInflightDisplay = ''
  private lastHidKeyDownCount: number | null = null
  private lastFocused: FocusedFieldInfo | null = null
  private readonly axClient: MacOsAxClient | null
  /** Menus are read by a helper of their own: 40-150 ms that reading the controls must not wait behind. */
  private readonly menuClient: MacOsAxClient | null
  private menuCache: { app: string; pid?: number; commands: MenuCommand[] } | null = null
  private menuInflight: Promise<MenuCommand[] | null> | null = null
  private readonly borrowCursor: boolean

  constructor(axClient?: MacOsAxClient | null, options?: { borrowCursor?: boolean; menuClient?: MacOsAxClient | null }) {
    this.native = getNative()
    this.available = this.native !== null
    this.borrowCursor = Boolean(options?.borrowCursor)
    if (axClient !== undefined) {
      this.axClient = axClient
    } else {
      const bin = axHelperBinary()
      this.axClient = bin ? new MacOsAxClient(bin) : null
    }
    const menuBin = axClient === undefined && options?.menuClient === undefined ? axHelperBinary() : undefined
    this.menuClient = options?.menuClient ?? (menuBin ? new MacOsAxClient(menuBin) : null)
    if (!this.native) {
      this.unavailableReason =
        'CoreGraphics/ApplicationServices could not be loaded through Koffi; falling back to dry-run input.'
    }
  }

  focusedField(): FocusedFieldInfo | null {
    return this.lastFocused
  }

  dispose(): void {
    this.axClient?.close()
    this.menuClient?.close()
  }

  invalidateElements(): void {
    this.elementsGeneration += 1
    this.elementsCache = null
  }

  async pressElement(handle: string): Promise<Pressed> {
    if (!this.axClient?.available) return false
    const ok = await this.axClient.press(handle)
    if (ok) this.invalidateElements()
    return ok
  }

  async pressIfCovered(handle: string): Promise<Pressed> {
    if (!this.axClient?.available) return false
    const ok = await this.axClient.pressIfCovered(handle)
    if (ok) this.invalidateElements()
    return ok
  }

  async noteLink(handle: string): Promise<boolean> {
    return this.axClient?.available ? this.axClient.noteLink(handle) : false
  }

  async followedLink(handle: string): Promise<{ within: boolean } | null> {
    return this.axClient?.available ? this.axClient.followedLink(handle, this.menuTarget()) : null
  }

  /** Read by the menu's helper process: the list of what is in view is never kept waiting for it. */
  async readPageNames(): Promise<PageName[] | null> {
    if (!this.menuClient?.available) return null
    const names = await this.menuClient.pageControls(this.menuTarget())
    return names ? pageNames(names) : null
  }

  async readPageText(): Promise<string | null> {
    return this.menuClient?.available ? this.menuClient.pageText(this.menuTarget()) : null
  }

  /** By the menu's helper process: each has handles of its own, so nothing the brain was told of the list goes stale. */
  async labelsNow(displayBounds?: { x: number; y: number; width: number; height: number }): Promise<string[] | null> {
    if (!this.menuClient?.available || !displayBounds || this.isSecureFieldFocused()) return null
    const now = await this.menuClient.query(displayBounds, this.menuTarget())
    return now && !now.secure ? now.elements.map((one) => one.label) : null
  }

  /** By the menu's helper process as well. */
  async readTexts(): Promise<string[] | null> {
    return this.menuClient?.available ? this.menuClient.windowTexts(this.menuTarget()) : null
  }

  async placeNamed(label: string, bounds?: { x: number; y: number; width: number; height: number }): Promise<{ x: number; y: number } | null> {
    if (!this.axClient?.available || !bounds) return null
    const at = await this.axClient.place(label, this.menuTarget())
    return at && inGrid(at, bounds)
  }

  async placeNow(handle: string, bounds?: { x: number; y: number; width: number; height: number }): Promise<{ x: number; y: number } | 'gone' | null> {
    if (!this.axClient?.available || !bounds) return null
    const at = await this.axClient.placeNow(handle)
    return at === 'gone' ? at : at && inGrid(at, bounds)
  }

  async reachesElement(handle: string): Promise<boolean> {
    return this.axClient?.available ? this.axClient.reached(handle) : false
  }

  async linkTargets(handles: readonly string[], labels: readonly string[]): Promise<Array<string | string[] | null> | null> {
    return this.axClient?.available ? this.axClient.linkTargets(handles, labels, this.menuTarget()) : null
  }

  async pageLinks(handles: readonly string[]): Promise<PageLinks | null> {
    return this.axClient?.available ? this.axClient.pageLinks(handles, this.menuTarget()) : null
  }

  async allLinks(handle: string): Promise<PageLink[] | null> {
    return this.axClient?.available ? this.axClient.allLinks(handle, this.menuTarget()) : null
  }

  async bringUp(handle: string): Promise<boolean> {
    if (!this.axClient?.available) return false
    const shown = await this.axClient.bringUp(handle)
    if (shown) this.invalidateElements()
    return shown
  }

  async rowTexts(handles: readonly string[], labels: readonly string[]): Promise<Array<string[] | null> | null> {
    return this.axClient?.available ? this.axClient.rowTexts(handles, labels, this.menuTarget()) : null
  }

  async revealNamed(label: string, bounds?: { x: number; y: number; width: number; height: number }, near?: string): Promise<boolean | Revealed> {
    if (!this.axClient?.available) return false
    const shown = await this.axClient.reveal(label, this.menuTarget(), near)
    if (shown) this.invalidateElements()
    const at = typeof shown === 'object' && bounds ? inGrid(shown.to, bounds) : null
    return typeof shown === 'object' && at ? { handle: shown.handle, role: shown.role, ...at } : Boolean(shown)
  }

  async focusElement(handle: string): Promise<boolean> {
    if (!this.axClient?.available) return false
    return this.axClient.focus(handle)
  }

  async setElement(handle: string, value: string): Promise<string | undefined> {
    if (!this.axClient?.available) return undefined
    const now = await this.axClient.set(handle, value)
    this.invalidateElements()
    return now
  }

  private menuTarget(): { pid?: number; excludePid?: number } {
    return this.target ? { pid: this.target.pid } : { excludePid: process.pid }
  }

  menuCommands(): MenuCommand[] | null {
    if (!this.menuCache) return null
    // Working in the background: the menus of that app and of no other, whatever was in front when they were read.
    if (this.target) return this.menuCache.pid === this.target.pid ? this.menuCache.commands : null
    const front = this.activeAppCache?.value?.name
    return !front || front === this.menuCache.app ? this.menuCache.commands : null
  }

  refreshMenu(): Promise<MenuCommand[] | null> {
    if (!this.menuClient?.available) return Promise.resolve(null)
    this.menuInflight ??= this.menuClient
      .menu(this.menuTarget())
      .then((read) => {
        this.menuCache = read?.app?.name ? { app: read.app.name, ...(read.app.pid ? { pid: read.app.pid } : {}), commands: menuCommands(read.items) } : null
        return this.menuCache?.commands ?? null
      })
      .catch(() => null)
      .finally(() => {
        this.menuInflight = null
      })
    return this.menuInflight
  }

  async pressMenu(path: readonly string[]): Promise<{ ok: boolean; detail?: string }> {
    if (!this.menuClient?.available) return { ok: false, detail: 'menus cannot be read' }
    if (this.target && this.menuCache?.pid !== this.target.pid) return { ok: false, detail: 'not in the menu now' }
    // In the app the command was read from: another one may have come to the front with a "File > Close" of its own.
    const pressed = await this.menuClient.pressMenu(path, this.menuCache?.pid ? { pid: this.menuCache.pid } : this.menuTarget())
    this.invalidateElements()
    if (pressed.ok) return { ok: true }
    return { ok: false, detail: pressed.error === 'disabled' ? 'greyed out now' : 'not in the menu now' }
  }

  installedApps(): ReadonlyArray<{ name: string; aliases?: readonly string[] }> {
    return this.appInventory.list()
  }

  hasApp(name: string): boolean {
    return this.appInventory.has(name)
  }

  appCalled(name: string): string | undefined {
    this.nameApps()
    return this.appInventory.called(name)
  }

  private naming = false
  /** What the installed apps are called in this language: once, a few at a time, so that a menu asked for meanwhile does not wait. */
  private nameApps(): void {
    if (this.naming || !this.menuClient?.available) return
    this.naming = true
    void (async () => {
      const paths = this.appInventory.unnamed()
      for (let at = 0; at < paths.length; at += NAMED_AT_ONCE) {
        const some = paths.slice(at, at + NAMED_AT_ONCE)
        const names = await this.menuClient?.appNames(some)
        // Asked again with the next one that is not known.
        if (!names) return
        this.appInventory.nameHere(some.map((path, index) => [path, names[index] ?? ''] as const))
      }
    })().catch(() => undefined).finally(() => (this.naming = false))
  }

  async playing(ignore: readonly number[]): Promise<boolean | null> {
    return this.axClient?.available ? this.axClient.playing(ignore) : null
  }

  /** Freedive paused what plays: macOS goes on saying "plays" for some ten seconds, so the pause is remembered here. */
  private paused: { at: number; silent: boolean } | undefined
  /** Freedive's own processes: its voice is not "what plays". */
  private ownVoice: readonly number[] = [process.pid]

  async soundNow(ignore?: readonly number[]): Promise<SoundNow | null> {
    if (!this.axClient?.available) return null
    if (ignore) this.ownVoice = ignore
    const now = await this.axClient.sound('state', this.ownVoice)
    if (!now.ok) return null
    if (this.paused && !now.playing) this.paused.silent = true
    // Sound after the silence, or long after the pause: somebody pressed play.
    else if (this.paused && (this.paused.silent || Date.now() - this.paused.at > PAUSE_LINGERS_MS)) this.paused = undefined
    const { volume, muted, playing } = now
    return {
      ...(playing === undefined ? {} : { playing: playing && !this.paused }),
      ...(volume === undefined ? {} : { volume }),
      ...(muted === undefined ? {} : { muted }),
      ...(this.paused ? { paused: true } : {})
    }
  }

  /** Louder, mute, next song: the computer's own keys, whichever app is in front. */
  private async pressSystemKey(key: SystemKey, amount?: number): Promise<DispatchResult> {
    if (!this.axClient?.available) return { ok: false, detail: 'the keys for sound and light need the accessibility helper' }
    if (key === 'pause' && this.paused && !this.paused.silent) return { ok: true }
    const done = await this.axClient.sound(key, this.ownVoice, key === 'play' && this.paused ? 1 : amount)
    if (done.ok && key === 'pause' && !done.already) this.paused = { at: Date.now(), silent: false }
    if (done.ok && key === 'play') this.paused = undefined
    if (done.ok) return { ok: true }
    return {
      ok: false,
      detail: done.error === 'no-volume' || done.error === 'no-mute' ? 'these speakers have no volume the Mac can set (a monitor): use the volume of the app that plays' : `the key did nothing (${done.error ?? 'unknown'})`
    }
  }

  async windowsAt(points: ReadonlyArray<{ x: number; y: number }>, ignore: readonly number[] = []): Promise<WindowAt[][] | null> {
    return this.axClient?.available ? this.axClient.windowsAt(points, ignore) : null
  }

  async activateApp(appName: string): Promise<boolean> {
    if (!this.axClient?.available) return false
    return this.axClient.activate(appName)
  }

  private async post(event: unknown, tap = 0): Promise<void> {
    if (!this.native || !event) return
    if (this.target) this.native.CGEventPostToPid(this.target.pid, event)
    else this.native.CGEventPost(tap, event)
    this.native.CFRelease(event)
  }

  /** Background mode (Freefall): lock the window in front now; later input goes only to it. */
  async lockTarget(on: boolean): Promise<void> {
    this.target = on ? await findFrontWindow() : null
    this.menuCache = null
    this.targetPoint = null
  }

  backgroundTarget(): BackgroundTarget | null {
    return this.target
  }

  private async postMouse(
    type: number,
    point: { x: number; y: number },
    button = 0,
    flags = 0,
    clicks = 1
  ): Promise<void> {
    const native = this.native
    if (!native) return
    const event = native.CGEventCreateMouseEvent(
      native.source,
      type,
      { x: point.x, y: point.y },
      button
    )
    if (!event) return
    // Always set: with none given, the keys held right now would ride along (⌘ turns a click into ⌘-click).
    native.CGEventSetFlags(event, flags)
    if (clicks > 1) native.CGEventSetIntegerValueField(event, 1, clicks)
    if (this.target) {
      // Posted to a process, an event skips the window server's hit test: name the window.
      native.CGEventSetIntegerValueField(event, WINDOW_UNDER_POINTER, this.target.windowId)
      native.CGEventSetIntegerValueField(event, WINDOW_THAT_CAN_HANDLE, this.target.windowId)
      this.targetPoint = point
    }
    await this.post(event)
  }

  private async postKey(keycode: number, down: boolean, flags = 0): Promise<void> {
    const native = this.native
    if (!native) return
    const event = native.CGEventCreateKeyboardEvent(native.source, keycode, down)
    if (!event) return
    // Always set: with none given, the keys held right now would ride along (⌘ + Return sends).
    native.CGEventSetFlags(event, flags)
    await this.post(event)
  }

  private flagsFor(modifiers: string[]): number {
    return modifiers.reduce((acc, modifier) => acc | (FLAGS[modifier] ?? 0), 0)
  }

  private async typeUnicode(text: string, signal: AbortSignal): Promise<void> {
    const native = this.native
    if (!native) return
    // Post Unicode key events to kCGSessionEventTap (1) instead of kCGHIDEventTap (0)
    // so Freedive's own typing never increments the hardware HID key-down counter (Opensky).
    const SESSION_TAP = 1
    // Send in grapheme-safe UTF-16 code unit chunks; layout independent on every keyboard.
    for (const chunk of planUnicodeTyping(text)) {
      if (signal.aborted) break
      if (chunk.kind === 'enter') {
        await this.postKey(36, true)
        await this.postKey(36, false)
      } else {
        const buffer = Buffer.from(new Uint16Array(chunk.codeUnits).buffer)
        for (const isDown of [true, false]) {
          const event = native.CGEventCreateKeyboardEvent(native.source, 0, isDown)
          if (!event) continue
          // The source carries the keys held right now: a ⌘ still down would make this ⌘A (Opensky).
          native.CGEventSetFlags(event, 0)
          native.CGEventKeyboardSetUnicodeString(event, chunk.codeUnits.length, buffer)
          await this.post(event, SESSION_TAP)
        }
      }
      await delay(4, signal)
    }
  }

  /**
   * Clicks made with ⌘ or ⇧ held: the keys go down before and up after, like a hand's. With the flag on the click alone macOS
   * kept ⌘ as held, and the next step waited 3 s and stopped as "held by user" (choosing several files, TASK-72).
   */
  private async holding(modifiers: readonly string[] | undefined, run: () => Promise<boolean>): Promise<boolean> {
    const held = MODIFIER_KEYCODES.filter((mod) => modifiers?.some((name) => (FLAGS[name] ?? 0) === FLAGS[mod.name]))
    if (held.length === 0) return run()
    let flags = 0
    for (const mod of held) await this.postKey(mod.keycode, true, (flags |= this.flagsFor([mod.name])))
    try {
      return await run()
    } finally {
      for (const mod of [...held].reverse()) await this.postKey(mod.keycode, false, (flags &= ~this.flagsFor([mod.name])))
    }
  }

  private async pressCombo(keys: readonly string[], signal: AbortSignal): Promise<void> {
    const combo = parseKeyCombo(keys)
    const keycode = KEYCODES[combo.key]
    const flags = this.flagsFor(combo.modifiers)
    // Modifier keys are held with explicit down/up events as well as flags.
    const held = MODIFIER_KEYCODES.filter((mod) => combo.modifiers.includes(mod.name))
    if (keycode === undefined) {
      // Fall back to unicode typing for printable keys without modifiers, which
      // keeps ISO layouts and Option punctuation working.
      if (combo.key.length === 1 && combo.modifiers.every((m) => m === 'shift')) {
        await this.typeUnicode(combo.key, signal)
        return
      }
      throw new Error(`Unsupported key: ${combo.key || keys.join('+')}`)
    }
    for (const mod of held) await this.postKey(mod.keycode, true, flags)
    await this.postKey(keycode, true, flags)
    await delay(12, signal)
    await this.postKey(keycode, false, flags)
    // A modifier goes up without its own flag: macOS reads up or down from the flags, not from the event. With ⌘ still in
    // them it stayed held for good (measured 2026-12-22): the next action waited 3 s and stopped as "held by user", and
    // the person's own next letter became a shortcut.
    let left = flags
    for (const mod of [...held].reverse()) {
      left &= ~this.flagsFor([mod.name])
      await this.postKey(mod.keycode, false, left)
    }
  }

  private async moveSmooth(
    from: { x: number; y: number } | null,
    to: { x: number; y: number },
    durationMs: number,
    signal: AbortSignal,
    eventType: number = EVENT_TYPES.mouseMoved
  ): Promise<void> {
    // Like a hand: fast out, slowing into the target, on a slight bow (pointer-path.ts).
    for (const step of pointerPath(from ?? to, to, durationMs)) {
      if (signal.aborted) return
      await this.postMouse(eventType, step)
      if (step.waitMs > 0) await delay(step.waitMs, signal)
    }
  }

  /** Move to a click target (gliding when asked); false when Stop came first. */
  private async glideTo(point: { x: number; y: number }, ctx: DispatchContext): Promise<boolean> {
    if (ctx.glideMs && !this.target) await this.moveSmooth(this.pointerPosition(), point, ctx.glideMs, ctx.signal)
    else await this.postMouse(EVENT_TYPES.mouseMoved, point)
    await delay(10, ctx.signal)
    return !ctx.signal.aborted
  }

  async execute(action: Action, ctx: DispatchContext): Promise<DispatchResult> {
    const native = this.native
    if (!native) return { ok: false, detail: this.unavailableReason ?? 'Native APIs unavailable' }
    const display = ctx.display
    if (ctx.dryRun) {
      return { ok: true, detail: 'Dry run: input not injected' }
    }
    try {
      switch (action.type) {
        case 'move': {
          const to = normalizedToDip(action.x, action.y, display)
          const from = this.pointerPosition()
          if (action.durationMs && action.durationMs > 0) {
            await this.moveSmooth(from, to, action.durationMs, ctx.signal)
          } else {
            await this.postMouse(EVENT_TYPES.mouseMoved, to)
          }
          ctx.onAnchor(this.pointerPosition())
          return { ok: true }
        }
        case 'click':
        case 'double-click':
        case 'triple-click': {
          const point = normalizedToDip(action.x, action.y, display)
          const modFlags = action.modifiers?.length ? this.flagsFor(action.modifiers) : 0
          const runClick = async (): Promise<boolean> => {
            if (!(await this.glideTo(point, ctx))) return false
            if (action.type === 'triple-click') {
              for (let n = 1; n <= 3; n += 1) {
                await this.postMouse(EVENT_TYPES.leftMouseDown, point, 0, modFlags, n)
                await this.postMouse(EVENT_TYPES.leftMouseUp, point, 0, modFlags, n)
                if (n < 3) await delay(35, ctx.signal)
              }
            } else if (action.type === 'double-click') {
              await this.postMouse(EVENT_TYPES.leftMouseDown, point, 0, modFlags, 1)
              await this.postMouse(EVENT_TYPES.leftMouseUp, point, 0, modFlags, 1)
              await delay(40, ctx.signal)
              await this.postMouse(EVENT_TYPES.leftMouseDown, point, 0, modFlags, 2)
              await this.postMouse(EVENT_TYPES.leftMouseUp, point, 0, modFlags, 2)
            } else {
              await this.postMouse(EVENT_TYPES.leftMouseDown, point, 0, modFlags)
              await delay(20, ctx.signal)
              await this.postMouse(EVENT_TYPES.leftMouseUp, point, 0, modFlags)
            }
            return true
          }
          const completed =
            this.borrowCursor && !ctx.glideMs && !this.target
              ? await withBorrowedCursor(
                  point,
                  display.bounds,
                  {
                    readPosition: () => this.pointerPosition(),
                    moveTo: async (pt) => this.postMouse(EVENT_TYPES.mouseMoved, pt)
                  },
                  () => this.holding(action.modifiers, runClick)
                )
              : await this.holding(action.modifiers, runClick)
          if (!completed) return { ok: false, detail: 'Stopped' }
          ctx.onAnchor(this.borrowCursor && !ctx.glideMs ? (this.pointerPosition() ?? point) : point)
          this.invalidateElements()
          return { ok: true }
        }
        case 'right-click': {
          const point = normalizedToDip(action.x, action.y, display)
          const modFlags = action.modifiers?.length ? this.flagsFor(action.modifiers) : 0
          const runRightClick = async (): Promise<boolean> => {
            if (!(await this.glideTo(point, ctx))) return false
            await this.postMouse(EVENT_TYPES.rightMouseDown, point, 1, modFlags)
            await delay(20, ctx.signal)
            await this.postMouse(EVENT_TYPES.rightMouseUp, point, 1, modFlags)
            return true
          }
          const completed =
            this.borrowCursor && !ctx.glideMs && !this.target
              ? await withBorrowedCursor(
                  point,
                  display.bounds,
                  {
                    readPosition: () => this.pointerPosition(),
                    moveTo: async (pt) => this.postMouse(EVENT_TYPES.mouseMoved, pt)
                  },
                  () => this.holding(action.modifiers, runRightClick)
                )
              : await this.holding(action.modifiers, runRightClick)
          if (!completed) return { ok: false, detail: 'Stopped' }
          ctx.onAnchor(this.borrowCursor && !ctx.glideMs ? (this.pointerPosition() ?? point) : point)
          this.invalidateElements()
          return { ok: true }
        }
        case 'drag': {
          const from = normalizedToDip(action.from.x, action.from.y, display)
          const to = normalizedToDip(action.to.x, action.to.y, display)
          // Nine files took 5 s at 350 ms each, however near the folder was (12-24): by distance, with a short rest over the
          // target, where a list or a page first has to notice what is held above it.
          const duration = action.durationMs ?? glideDuration(Math.hypot(to.x - from.x, to.y - from.y), DRAG_BUDGET_MS)
          await this.postMouse(EVENT_TYPES.mouseMoved, from)
          await delay(15, ctx.signal)
          if (ctx.signal.aborted) return { ok: false, detail: 'Stopped' }
          await this.postMouse(EVENT_TYPES.leftMouseDown, from)
          await this.moveSmooth(from, to, duration, ctx.signal, EVENT_TYPES.leftMouseDragged)
          if (action.durationMs === undefined && !ctx.signal.aborted) {
            await this.postMouse(EVENT_TYPES.leftMouseDragged, to)
            await delay(DROP_REST_MS, ctx.signal)
          }
          if (ctx.signal.aborted) {
            // Stopped with something in hand: put it back where it was, never drop it at the target.
            await this.postMouse(EVENT_TYPES.leftMouseDragged, from)
            await this.postMouse(EVENT_TYPES.leftMouseUp, from)
            this.invalidateElements()
            return { ok: false, detail: 'Stopped' }
          }
          await this.postMouse(EVENT_TYPES.leftMouseUp, to)
          ctx.onAnchor(to)
          this.invalidateElements()
          return { ok: true }
        }
        case 'scroll': {
          if (action.x !== undefined && action.y !== undefined) {
            await this.postMouse(
              EVENT_TYPES.mouseMoved,
              normalizedToDip(action.x, action.y, display)
            )
          }
          // In pixels: a "line" is 10 points in a Mac list and 40 in Chrome, so "a page" was a third of one here and more there.
          const amount = Math.max(1, Math.round(action.amount * SCROLL_STEP))
          const vertical = action.direction === 'up' ? amount : action.direction === 'down' ? -amount : 0
          const horizontal =
            action.direction === 'right' ? -amount : action.direction === 'left' ? amount : 0
          const event =
            horizontal !== 0
              ? native.CGEventCreateScrollWheelEvent2(native.source, SCROLL_UNIT_PIXEL, 2, vertical, horizontal, 0)
              : native.CGEventCreateScrollWheelEvent2(native.source, SCROLL_UNIT_PIXEL, 1, vertical, 0, 0)
          // ⌘ held now would turn the scroll into a zoom.
          if (event) native.CGEventSetFlags(event, 0)
          // In the background the real pointer is elsewhere: scroll where Freedive last pointed.
          if (event && this.target && this.targetPoint) native.CGEventSetLocation(event, this.targetPoint)
          await this.post(event)
          this.invalidateElements()
          return { ok: true }
        }
        case 'type': {
          // Typing takes 40 ms for 21 characters, a paste 180 ms whatever the length (measured 2026-12-23), and a paste
          // borrows the person's clipboard: only for long texts, and only when it can be put back as it was.
          let pasted = false
          const whole = goesInWhole(action.text)
          if (whole || (!this.target && shouldUseClipboardPaste(action.text, { minLength: PASTE_FROM }))) {
            const deps = createMacOsClipboardDeps(
              () => this.pressCombo(['cmd', 'v'], ctx.signal),
              delay
            )
            pasted = await pastePreservingClipboard(action.text, deps, { signal: ctx.signal, ...(whole ? { settleMs: WHOLE_SETTLE_MS } : {}) })
          }
          if (!pasted && isDrawing(action.text)) return { ok: false, detail: 'the clipboard holds something that cannot be put back, so the drawing was not pasted' }
          if (!pasted) {
            await this.typeUnicode(action.text, ctx.signal)
          }
          ctx.onAnchor(this.pointerPosition())
          this.invalidateElements()
          return { ok: true }
        }
        case 'key': {
          const system = systemKeyOf(action.keys)
          if (system) return await this.pressSystemKey(system.key, system.amount)
          await this.pressCombo(action.keys, ctx.signal)
          this.invalidateElements()
          return { ok: true }
        }
        case 'open-app': {
          const trimmed = action.app.trim()
          const isUrl = /^https?:\/\//i.test(trimmed)
          const folder = standardFolder(trimmed, 'darwin')
          let args: string[]
          if (isUrl || folder) {
            // "사파리 열고 날씨 검색해줘": the page opens in the browser that was named or is in front,
            // not whichever one is the default. An unknown browser falls back to the default.
            const browser = isUrl && action.browser ? await this.resolveApp(action.browser) : undefined
            const withApp = browser?.ok ? ['-a', browser.app.path ?? browser.app.name] : []
            args = this.target ? ['-g', ...withApp, folder ?? trimmed] : [...withApp, folder ?? trimmed]
          } else {
            const resolution = await this.resolveApp(action.app)
            if (!resolution.ok) {
              return { ok: false, detail: appResolutionFailureDetail(action.app, resolution) }
            }
            // Fast path: activating an already-running app via NSRunningApplication (~5ms)
            // avoids spawning /usr/bin/open and its 100-400ms launch overhead.
            if (!this.target && this.axClient?.available) {
              const activated = await this.axClient.activate(resolution.app.name).catch(() => false)
              if (activated) {
                this.invalidateElements()
                return { ok: true, detail: `Activated: ${resolution.app.name}` }
              }
            }
            const target = resolution.app.path ?? action.app
            const baseArgs =
              target.endsWith('.app') || /^[a-z][a-z0-9+.-]*:/i.test(target)
                ? [target]
                : ['-a', target]
            args = this.target ? ['-g', ...baseArgs] : baseArgs
          }
          return await new Promise<DispatchResult>((resolve) => {
            let settled = false
            const done = (res: DispatchResult): void => {
              if (settled) return
              settled = true
              clearTimeout(timer)
              resolve(res)
            }
            const child = spawn('/usr/bin/open', args, { stdio: 'ignore' })
            const timer = setTimeout(() => {
              child.unref()
              done({ ok: true, detail: `Open requested: ${action.app}` })
            }, 1500)
            child.once('error', (err) => done({ ok: false, detail: err.message }))
            child.once('exit', (code) => {
              if (code === 0 || code === null) {
                done({ ok: true, detail: `Opened: ${action.app}` })
              } else {
                done({ ok: false, detail: `Could not open ${action.app} (exit ${code})` })
              }
            })
          })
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
          return { ok: false, detail: `Unsupported action` }
      }
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : String(error) }
    }
  }

  async releaseKeys(): Promise<void> {
    if (!this.native) return
    for (const mod of MODIFIER_KEYCODES) {
      await this.postKey(mod.keycode, false, 0)
    }
  }

  async resolveApp(query: string, askRunning = false): Promise<AppResolution> {
    try {
      const resolution = this.appInventory.resolve(query)
      if (resolution.ok && askRunning) return { ...resolution, running: runningIn(await processPaths())(resolution.app) }
      if (resolution.ok || resolution.reason !== 'ambiguous') return resolution
      // Two copies share the name: take the one already open, if only one is.
      return this.appInventory.resolve(query, runningIn(await processPaths()))
    } catch {
      return { ok: true, app: { id: query, name: query, path: query, aliases: [] } }
    }
  }

  pointerPosition(): { x: number; y: number } | null {
    const native = this.native
    if (!native) return null
    try {
      const event = native.CGEventCreate(null)
      if (!event) return null
      const location = native.CGEventGetLocation(event)
      native.CFRelease(event)
      return { x: location.x, y: location.y }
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
        ['cmd', 55],
        ['shift', 56],
        ['alt', 58],
        ['ctrl', 59],
        ['space', 49],
        ['enter', 36],
        ['escape', 53]
      ]
      for (const [name, keycode] of watch) {
        if (native.CGEventSourceKeyState(1, keycode)) pressed.push(name)
      }
      if (native.CGEventSourceButtonState(1, 0)) pressed.push('mouse-left')
      if (native.CGEventSourceButtonState(1, 1)) pressed.push('mouse-right')
      // Detect ANY hardware letter/number key press via kCGEventKeyDown (10) on HID state (1),
      // so typing takeover is caught even when none of the 7 modifier/special keys is held.
      const hidKeyDown = native.CGEventSourceCounterForEventType(1, 10)
      if (this.lastHidKeyDownCount !== null && hidKeyDown !== this.lastHidKeyDownCount) {
        pressed.push('key-activity')
      }
      this.lastHidKeyDownCount = hidKeyDown
    } catch {
      return []
    }
    return pressed
  }

  isSecureFieldFocused(): boolean {
    const native = this.native
    if (!native) return false
    try {
      // In the background, ask the target app what it has focused, not the app in front.
      const systemWide = this.target ? native.AXUIElementCreateApplication(this.target.pid) : native.AXUIElementCreateSystemWide()
      if (!systemWide) return false
      const focusedAttr = native.CFStringCreateWithCString(null, 'AXFocusedUIElement', UTF8_ENCODING)
      const subroleAttr = native.CFStringCreateWithCString(null, 'AXSubrole', UTF8_ENCODING)
      try {
        if (!focusedAttr || !subroleAttr) return false
        const focused: unknown[] = [null]
        const err = native.AXUIElementCopyAttributeValue(systemWide, focusedAttr, focused)
        if (err !== 0 || !focused[0]) return false
        const element = focused[0]
        try {
          const subrole: unknown[] = [null]
          const subErr = native.AXUIElementCopyAttributeValue(element, subroleAttr, subrole)
          if (subErr !== 0 || !subrole[0]) return false
          try {
            const buffer = Buffer.alloc(128)
            if (!native.CFStringGetCString(subrole[0], buffer, 128, UTF8_ENCODING)) return false
            const value = buffer.toString('utf8').replace(/\0.*$/, '')
            return value === SECURE_SUBROLE
          } finally {
            native.CFRelease(subrole[0])
          }
        } finally {
          native.CFRelease(element)
        }
      } finally {
        if (subroleAttr) native.CFRelease(subroleAttr)
        if (focusedAttr) native.CFRelease(focusedAttr)
        native.CFRelease(systemWide)
      }
    } catch {
      return false
    }
  }

  private updateAppFromAx(info: AxAppInfo | null): void {
    // While it is developed Freedive is called "Electron", like any other Electron app then: its process tells it apart.
    const appName = info?.pid === process.pid ? 'Freedive' : (info?.name?.trim() ?? '')
    const title = info?.title?.trim() ?? ''
    if (!/^freedive$/i.test(appName)) {
      if (appName) this.behindApp = appName
      this.frontBounds =
        info?.bounds && info.bounds.width > 0 && info.bounds.height > 0 ? info.bounds : null
    }
    const value = appName ? { name: appName, ...(title ? { title } : {}), ...(info?.file && appName !== 'Freedive' ? { file: info.file } : {}) } : null
    this.activeAppCache = { value, at: Date.now() }
  }

  private refreshActiveAppAsync(): void {
    // From the start on, so that the first "연락처 열어 줘" is known.
    if (!this.activeAppCache) this.nameApps()
    if (this.activeAppRefreshing) return
    this.activeAppRefreshing = true
    if (this.axClient?.available) {
      const req = this.axClient.active(undefined, { excludePid: process.pid })
      // If spawning `freedive-ax` failed synchronously, fall straight through to osascript.
      if (this.axClient.available) {
        void req.then((res) => {
          if (res) {
            this.updateAppFromAx(res.app)
            this.lastFocused = res.focused ?? null
            this.activeAppRefreshing = false
            return
          }
          this.refreshActiveAppViaOsascript()
        })
        return
      }
    }
    this.refreshActiveAppViaOsascript()
  }

  private refreshActiveAppViaOsascript(): void {
    const script = [
      'tell application "System Events"',
      'set frontProcess to first application process whose frontmost is true',
      'set appName to name of frontProcess',
      'set windowTitle to ""',
      'set windowBox to ""',
      'try',
      'set windowTitle to name of front window of frontProcess',
      'set {wx, wy} to position of front window of frontProcess',
      'set {ww, wh} to size of front window of frontProcess',
      'set windowBox to (wx as text) & "," & (wy as text) & "," & (ww as text) & "," & (wh as text)',
      'end try',
      'return appName & linefeed & windowBox & linefeed & windowTitle',
      'end tell'
    ].join('\n')
    execFile(
      '/usr/bin/osascript',
      ['-e', script],
      { timeout: 1000, encoding: 'utf8' },
      (error, stdout) => {
        this.activeAppRefreshing = false
        if (error) return
        const output = (stdout ?? '').trim()
        const [name = '', box = '', ...titleParts] = output.split(/\r?\n/)
        // No process number here: "Electron" is taken for Freedive, so nothing is done to it.
        const appName = /^electron$/i.test(name.trim()) ? 'Freedive' : name.trim()
        const title = titleParts.join(' ').normalize('NFC').trim()
        const [x = 0, y = 0, width = 0, height = 0] = box.split(',').map(Number)
        // Typing in the panel makes Freedive frontmost; keep the app behind it.
        // Another app with no window clears the rect, so masking fails closed
        // instead of showing where the previous window used to be.
        if (!/^freedive$/i.test(appName)) {
          if (appName) this.behindApp = appName
          this.frontBounds = width > 0 && height > 0 ? { x, y, width, height } : null
        }
        const value = appName ? (title ? { name: appName, title } : { name: appName }) : null
        this.activeAppCache = { value, at: Date.now() }
      }
    )
  }

  /** The last app in front other than Freedive: where keyboard input belongs. */
  appBehindFreedive(): string | null {
    if (this.target) return this.target.name
    this.activeApp()
    return this.behindApp
  }

  frontWindowBounds(): { x: number; y: number; width: number; height: number } | null {
    if (this.target) return this.target.bounds
    this.activeApp()
    return this.frontBounds
  }

  activeApp(): { name: string; title?: string } | null {
    if (this.target) return this.target.title ? { name: this.target.name, title: this.target.title } : { name: this.target.name }
    const now = Date.now()
    // With native `freedive-ax` (<5ms), refresh more frequently (500ms) so app switches never leak stale context.
    const ttl = this.axClient?.available ? 500 : 1500
    if (!this.activeAppCache || now - this.activeAppCache.at > ttl) {
      this.refreshActiveAppAsync()
    }
    return this.activeAppCache?.value ?? null
  }

  /** Live active-app probe via resident `freedive-ax` (<5ms) to eliminate TOCTOU on security checks. */
  async refreshActiveApp(): Promise<{ name: string; title?: string } | null> {
    if (this.target) {
      return this.target.title ? { name: this.target.name, title: this.target.title } : { name: this.target.name }
    }
    if (this.axClient?.available) {
      const res = await this.axClient.active(undefined, { excludePid: process.pid }).catch(() => null)
      if (res) {
        this.updateAppFromAx(res.app)
        this.lastFocused = res.focused ?? null
        return this.activeAppCache?.value ?? null
      }
    }
    return this.activeApp()
  }

  private queryElementsViaJxa(bounds: { x: number; y: number; width: number; height: number }): Promise<UiElementHint[] | null> {
    // Fallback JXA accessibility probe when `freedive-ax` is unavailable.
    // Raised bounds (60 controls / 300 nodes / 32 kids per container); skips password fields.
    const jxa = `
      const se = Application('System Events');
      const proc = se.applicationProcesses.whose({ frontmost: true })[0];
      const out = [];
      if (proc && proc.windows.length > 0) {
        const win = proc.windows[0];
        const queue = [];
        try { for (const el of proc.uiElements()) { if (String(el.role()) === 'AXMenu') queue.push(el); } } catch {}
        try { queue.push(...win.sheets()); } catch {}
        try { queue.push(...win.uiElements()); } catch {}
        let visited = 0;
        while (queue.length > 0 && out.length < 60 && visited < 300) {
          const el = queue.shift();
          visited++;
          try {
            const role = String(el.role() || '');
            if (role === 'AXSecureTextField') continue;
            if (/Button|TextField|TextArea|SearchField|ComboBox|Link|MenuItem|CheckBox|RadioButton|Tab|PopUpButton/.test(role)) {
              let title = String(el.title() || el.description() || el.name() || el.help() || '').trim();
              if (!title && /Text|Search/.test(role)) { try { title = String(el.attributes.byName('AXPlaceholderValue').value() || '').trim(); } catch {} }
              const pos = el.position();
              const sz = el.size();
              if (title && pos && sz && sz[0] > 4 && sz[1] > 4) {
                out.push({ role: role.replace(/^AX/, ''), label: title.slice(0, 60), cx: pos[0] + sz[0] / 2, cy: pos[1] + sz[1] / 2 });
              }
            }
            if (queue.length < 200) {
              const kids = el.uiElements();
              if (kids && kids.length > 0) queue.push(...kids.slice(0, 32));
            }
          } catch {}
        }
      }
      JSON.stringify(out);
    `
    return new Promise((resolve) => {
      execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', jxa], { timeout: 800, encoding: 'utf8' }, (error, stdout) => {
        if (error) return resolve(null)
        try {
          const parsed = JSON.parse((stdout ?? '').trim()) as Array<{ role: string; label: string; cx: number; cy: number }>
          if (!Array.isArray(parsed)) return resolve(null)
          const w = Math.max(1, bounds.width)
          const h = Math.max(1, bounds.height)
          const mapped: UiElementHint[] = []
          const seen = new Set<string>()
          for (const item of parsed) {
            const nx = Math.round(((item.cx - bounds.x) / w) * 1000)
            const ny = Math.round(((item.cy - bounds.y) / h) * 1000)
            if (nx < 0 || nx > 1000 || ny < 0 || ny > 1000) continue
            const dedupKey = `${item.role}:${item.label}:${Math.round(nx / 10)}:${Math.round(ny / 10)}`
            if (seen.has(dedupKey)) continue
            seen.add(dedupKey)
            mapped.push({ role: item.role, label: item.label, x: nx, y: ny })
          }
          resolve(mapped)
        } catch {
          resolve(null)
        }
      })
    })
  }

  /**
   * Fresh live AX query (parallelizable with screen capture).
   * Uses resident `freedive-ax` (~10–15ms, 150 controls, Chrome/Electron DOM via AXManualAccessibility)
   * and falls back to JXA only if the native helper is unavailable.
   */
  async refreshElements(displayBounds?: { x: number; y: number; width: number; height: number }): Promise<UiElementHint[] | null> {
    if (!displayBounds || displayBounds.width <= 0 || displayBounds.height <= 0) return null
    const display = displayKey(displayBounds)
    if (this.isSecureFieldFocused()) {
      this.elementsCache = { value: [], at: Date.now(), display }
      return null
    }
    const inflight = this.elementsRefreshInflight
    if (inflight) {
      if (this.elementsInflightGeneration === this.elementsGeneration && this.elementsInflightDisplay === display) return inflight
      // That read began before the last click or key, or is for another display. Ask again once it ends.
      await inflight.catch(() => null)
      return this.refreshElements(displayBounds)
    }
    this.elementsRefreshing = true
    const generation = this.elementsGeneration
    this.elementsInflightGeneration = generation
    this.elementsInflightDisplay = display
    // Input landed while this read ran: it must not fill the cache, or the next step gets the old list as new.
    const current = () => generation === this.elementsGeneration
    const targetPid = this.target?.pid
    const task = (async (): Promise<UiElementHint[] | null> => {
      try {
        if (this.axClient?.available) {
          const res = await this.axClient.query(
            displayBounds,
            targetPid ? { pid: targetPid } : { excludePid: process.pid }
          )
          if (res) {
            if (!current()) return res.secure ? null : res.elements.length > 0 ? res.elements : null
            if (!targetPid) this.updateAppFromAx(res.app)
            this.lastFocused = res.focused ?? null
            if (res.secure) {
              this.elementsCache = { value: [], at: Date.now(), display }
              return null
            }
            this.elementsCache = { value: res.elements, at: Date.now(), display }
            return res.elements.length > 0 ? res.elements : null
          }
        }
        if (this.target) return null
        const jxaElements = await this.queryElementsViaJxa(displayBounds)
        if (jxaElements) {
          if (current()) this.elementsCache = { value: jxaElements, at: Date.now(), display }
          return jxaElements.length > 0 ? jxaElements : null
        }
        return this.elementsCache?.display === display && this.elementsCache.value.length ? this.elementsCache.value : null
      } finally {
        this.elementsRefreshing = false
        this.elementsRefreshInflight = null
      }
    })()
    this.elementsRefreshInflight = task
    return task
  }

  visibleElements(displayBounds?: { x: number; y: number; width: number; height: number }): UiElementHint[] | null {
    if (!displayBounds || displayBounds.width <= 0 || displayBounds.height <= 0) return null
    // Without native AX helper, background target cannot be queried via frontmost JXA.
    if (this.target && !this.axClient?.available) return null
    const now = Date.now()
    const ttl = this.axClient?.available ? 1000 : 1500
    const cached = this.elementsCache?.display === displayKey(displayBounds) ? this.elementsCache : null
    if (!cached || now - cached.at > ttl) {
      if (!this.elementsRefreshing) void this.refreshElements(displayBounds)
    }
    return cached?.value.length ? cached.value : null
  }
}
