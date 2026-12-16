import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DispatchContext } from '../../src/main/core/orchestrator'
import { WindowsDriver } from '../../src/main/platform/windows'

type Input = {
  u: { mi?: { dwFlags: number; dx: number; dy: number }; ki?: { wVk: number; dwFlags: number } }
}

function fixture(failAt?: number) {
  const inputs: Input[] = []
  const metrics: Record<number, number> = { 76: -1000, 77: 0, 78: 2001, 79: 720 }
  const desktop = {
    foreground: 100,
    desktopWindow: 1,
    shellWindow: 2,
    pid: process.pid + 1,
    className: 'TestWindow',
    hit: 101,
    heldKey: 0,
    rejectReleases: false,
    cursor: { x: 500, y: 360 } as { x: number; y: number } | null
  }
  const driver = new WindowsDriver({
    SendInput: (_count: number, events: Input[]) => {
      inputs.push(...events)
      const { ki, mi } = events[0]!.u
      const release = ki ? (ki.dwFlags & 0x02) !== 0 : mi?.dwFlags === 0x04 || mi?.dwFlags === 0x10
      if (desktop.rejectReleases && release) return 0
      return inputs.length === failAt ? 0 : events.length
    },
    GetCursorPos: () => false,
    GetForegroundWindow: () => desktop.foreground,
    GetDesktopWindow: () => desktop.desktopWindow,
    GetShellWindow: () => desktop.shellWindow,
    GetAncestor: (hwnd, flag) => flag !== 2 ? 0 : hwnd === 101 ? 100 : hwnd,
    GetWindowThreadProcessId: (_hwnd, out) => {
      out[0] = desktop.pid
      return desktop.pid ? 3 : 0
    },
    GetClassNameW: (_hwnd, out) => out.write(desktop.className, 'utf16le') / 2,
    GetPhysicalCursorPos: (out) => {
      out[0] = desktop.cursor
      return desktop.cursor ? 1 : 0
    },
    WindowFromPhysicalPoint: (point) =>
      point.x === desktop.cursor?.x && point.y === desktop.cursor?.y ? desktop.hit : 200,
    GetSystemMetrics: (index) => metrics[index] ?? 0,
    GetAsyncKeyState: (vk) => desktop.heldKey === vk ? -32768 : 0,
    inputSize: 40
  })
  const abort = new AbortController()
  const bounds = { x: 0, y: 0, width: 1000, height: 720 }
  const ctx: DispatchContext = {
    display: { id: 1, bounds, workArea: bounds, scaleFactor: 1, primary: true },
    dryRun: false,
    signal: abort.signal,
    onAnchor: vi.fn()
  }
  return { driver, ctx, inputs, abort, metrics, desktop }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

it('uses virtual desktop coordinates when a monitor is left of primary', async () => {
  const { driver, ctx, inputs } = fixture()
  const result = await driver.execute({ type: 'move', x: 0, y: 0 }, ctx)
  expect(result.ok).toBe(true)
  expect(inputs[0]?.u.mi).toMatchObject({ dx: 32768, dy: 0, dwFlags: 0xc001 })
})

it.each([1, 1.5])('keeps the far edge of a click on the target display at %sx scaling', async (scale) => {
  const { driver, ctx, inputs, metrics } = fixture()
  const width = ctx.display.bounds.width * scale
  const height = ctx.display.bounds.height * scale
  ctx.display.scaleFactor = scale
  Object.assign(metrics, { 76: 0, 78: width * 2, 79: height * 2 })
  const pending = driver.execute({ type: 'click', x: 1000, y: 1000 }, ctx)
  await vi.runAllTimersAsync()
  expect((await pending).ok).toBe(true)
  const point = inputs[0]!.u.mi!
  expect(Math.floor(point.dx * (width * 2) / 65536)).toBe(width - 1)
  expect(Math.floor(point.dy * (height * 2) / 65536)).toBe(height - 1)
  expect(ctx.onAnchor).toHaveBeenCalledWith({ x: width - 1, y: height - 1 })
})

it('does not send input during a dry run', async () => {
  const { driver, ctx, inputs } = fixture()
  const result = await driver.execute({ type: 'move', x: 0, y: 0 }, { ...ctx, dryRun: true })
  expect(result.ok).toBe(true)
  expect(inputs).toHaveLength(0)
  expect(ctx.onAnchor).not.toHaveBeenCalled()
})

it('sends a complete right click before reporting the new anchor', async () => {
  const { driver, ctx, inputs } = fixture()
  const pending = driver.execute({ type: 'right-click', x: 500, y: 500 }, ctx)
  await vi.runAllTimersAsync()
  expect((await pending).ok).toBe(true)
  expect(inputs.map((input) => input.u.mi?.dwFlags)).toEqual([0xc001, 0x08, 0x10])
  expect(ctx.onAnchor).toHaveBeenCalledTimes(1)
})

it('does not click at the previous location when Windows rejects the move', async () => {
  const { driver, ctx, inputs } = fixture(1)
  const pending = driver.execute({ type: 'click', x: 300, y: 300 }, ctx)
  await vi.runAllTimersAsync()
  expect(await pending).toMatchObject({ ok: false, detail: expect.stringContaining('SendInput') })
  expect(inputs).toHaveLength(1)
  expect(ctx.onAnchor).not.toHaveBeenCalled()
})

it('sends no input after cancellation, including during the pre-click delay', async () => {
  const { driver, ctx, inputs, abort } = fixture()
  const pending = driver.execute({ type: 'right-click', x: 500, y: 500 }, ctx)
  abort.abort()
  expect((await pending).ok).toBe(false)
  expect((await driver.execute({ type: 'key', keys: ['enter'] }, ctx)).ok).toBe(false)
  expect(inputs).toHaveLength(1)
})

it('releases the pressed button and skips the second click when stopped', async () => {
  const { driver, ctx, inputs, abort } = fixture()
  const pending = driver.execute({ type: 'double-click', x: 300, y: 400 }, ctx)
  await vi.advanceTimersByTimeAsync(10)
  abort.abort()
  expect((await pending).ok).toBe(false)
  expect(inputs.slice(1).map((input) => input.u.mi?.dwFlags)).toEqual([0x02, 0x04])
  expect(ctx.onAnchor).not.toHaveBeenCalled()
})

it('releases the left button even when a drag move fails', async () => {
  const { driver, ctx, inputs } = fixture(3)
  const pending = driver.execute({ type: 'drag', from: { x: 0, y: 0 }, to: { x: 500, y: 500 } }, ctx)
  await vi.runAllTimersAsync()
  expect((await pending).ok).toBe(false)
  expect(inputs).toHaveLength(4)
  expect(inputs.at(-1)?.u.mi?.dwFlags).toBe(0x04)
  expect(ctx.onAnchor).not.toHaveBeenCalled()
})

it('releases a held modifier when Windows rejects the next key', async () => {
  const { driver, ctx, inputs } = fixture(2)
  const pending = driver.execute({ type: 'key', keys: ['ctrl', 'a'] }, ctx)
  await vi.runAllTimersAsync()
  expect((await pending).ok).toBe(false)
  expect(inputs.at(-1)?.u.ki).toMatchObject({ wVk: 0x11, dwFlags: 0x02 })
  await driver.releaseKeys()
  expect(inputs).toHaveLength(3)
})

it('releases a cancelled shortcut in reverse order', async () => {
  const { driver, ctx, inputs, abort } = fixture()
  const pending = driver.execute({ type: 'key', keys: ['ctrl', 'shift', 'a'] }, ctx)
  abort.abort()
  expect((await pending).ok).toBe(false)
  expect(inputs.slice(3).map((input) => input.u.ki)).toMatchObject([
    { wVk: 0x41, dwFlags: 0x02 },
    { wVk: 0x10, dwFlags: 0x02 },
    { wVk: 0x11, dwFlags: 0x02 }
  ])
})

it('never releases user keys while idle or after a dry run', async () => {
  const { driver, ctx, inputs, desktop } = fixture()
  desktop.heldKey = 0x11
  await driver.releaseKeys()
  expect(inputs).toHaveLength(0)
  await driver.execute({ type: 'key', keys: ['ctrl', 'a'] }, { ...ctx, dryRun: true })
  await driver.releaseKeys()
  expect(inputs).toHaveLength(0)
})

it('releases all owned keys on stop and retries only failed releases', async () => {
  const { driver, ctx, inputs, abort } = fixture(8)
  const pending = driver.execute({ type: 'key', keys: ['alt', 'ctrl', 'shift', 'cmd', 'left'] }, ctx)
  await expect(driver.releaseKeys()).rejects.toThrow('SendInput')
  expect(inputs.slice(5).map((input) => input.u.ki)).toMatchObject([
    { wVk: 0x25, dwFlags: 0x03 },
    { wVk: 0x5b, dwFlags: 0x02 },
    { wVk: 0x10, dwFlags: 0x02 },
    { wVk: 0x11, dwFlags: 0x02 },
    { wVk: 0x12, dwFlags: 0x02 }
  ])
  await driver.releaseKeys()
  expect(inputs.at(-1)?.u.ki).toMatchObject({ wVk: 0x10, dwFlags: 0x02 })
  abort.abort()
  expect((await pending).ok).toBe(false)
  await driver.releaseKeys()
  expect(inputs).toHaveLength(11)
})

it('retries a failed Unicode key-up with the original scan code exactly once', async () => {
  const { driver, ctx, inputs } = fixture(2)
  const pending = driver.execute({ type: 'type', text: '字' }, ctx)
  await vi.runAllTimersAsync()
  expect(await pending).toMatchObject({ ok: false, detail: expect.stringContaining('SendInput') })
  expect(inputs).toHaveLength(3)
  await driver.releaseKeys()
  await driver.releaseKeys()
  expect(inputs).toHaveLength(3)
  expect(inputs[2]?.u.ki).toMatchObject({ wVk: 0, wScan: 0x5b57, dwFlags: 0x06 })
})

it('immediately retries only the failed modifier even without a separate stop', async () => {
  const { driver, ctx, inputs } = fixture(5)
  const pending = driver.execute({ type: 'key', keys: ['ctrl', 'shift', 'left'] }, ctx)
  await vi.runAllTimersAsync()
  expect(await pending).toMatchObject({ ok: false, detail: expect.stringContaining('SendInput') })
  expect(inputs.slice(3).map((input) => input.u.ki)).toMatchObject([
    { wVk: 0x25, dwFlags: 0x03 },
    { wVk: 0x10, dwFlags: 0x02 },
    { wVk: 0x11, dwFlags: 0x02 },
    { wVk: 0x10, dwFlags: 0x02 }
  ])
  await driver.releaseKeys()
  expect(inputs).toHaveLength(7)
})

it.each(['right-click', 'double-click'] as const)('retries a failed button-up without repeating a %s', async (type) => {
  const { driver, ctx, inputs } = fixture(3)
  const pending = driver.execute({ type, x: 500, y: 500 }, ctx)
  await vi.runAllTimersAsync()
  expect(await pending).toMatchObject({ ok: false, detail: expect.stringContaining('SendInput') })
  expect(inputs.map((input) => input.u.mi?.dwFlags)).toEqual(
    type === 'right-click' ? [0xc001, 0x08, 0x10, 0x10] : [0xc001, 0x02, 0x04, 0x04]
  )
  expect(ctx.onAnchor).not.toHaveBeenCalled()
})

it('retries a rejected button release on a cancelled drag', async () => {
  const { driver, ctx, inputs, abort } = fixture(4)
  const pending = driver.execute({ type: 'drag', from: { x: 1, y: 2 }, to: { x: 3, y: 4 } }, ctx)
  await vi.advanceTimersByTimeAsync(15)
  abort.abort()
  expect((await pending).ok).toBe(false)
  expect(inputs.map((input) => input.u.mi?.dwFlags)).toEqual([0xc001, 0x02, 0xc001, 0x04, 0x04])
})

it('never releases a rejected button press', async () => {
  const { driver, ctx, inputs } = fixture(2)
  const pending = driver.execute({ type: 'click', x: 500, y: 500 }, ctx)
  await vi.runAllTimersAsync()
  expect((await pending).ok).toBe(false)
  await driver.releaseKeys()
  expect(inputs.map((input) => input.u.mi?.dwFlags)).toEqual([0xc001, 0x02])
})

it('does not release the same mouse button twice when stop races with cancellation', async () => {
  const { driver, ctx, inputs, abort } = fixture()
  const pending = driver.execute({ type: 'right-click', x: 500, y: 500 }, ctx)
  await vi.advanceTimersByTimeAsync(10)
  abort.abort()
  await driver.releaseKeys()
  expect((await pending).ok).toBe(false)
  expect(inputs.map((input) => input.u.mi?.dwFlags)).toEqual([0xc001, 0x08, 0x10])
})

it.each(['mouse', 'keyboard'])('blocks further input until a stuck %s release succeeds', async (kind) => {
  const { driver, ctx, inputs, desktop } = fixture()
  desktop.rejectReleases = true
  const pending = kind === 'mouse'
    ? driver.execute({ type: 'click', x: 500, y: 500 }, ctx)
    : driver.execute({ type: 'type', text: 'a' }, ctx)
  await vi.runAllTimersAsync()
  expect(await pending).toMatchObject({ ok: false, detail: expect.stringMatching(/still pressed/i) })
  const count = kind === 'mouse' ? 4 : 3
  expect(inputs).toHaveLength(count)
  const move = { type: 'move', x: 500, y: 500 } as const
  expect((await driver.execute(move, ctx)).ok).toBe(false)
  expect(inputs).toHaveLength(count)
  await expect(driver.releaseKeys()).rejects.toThrow('SendInput')
  desktop.rejectReleases = false
  await driver.releaseKeys()
  await driver.releaseKeys()
  expect(inputs).toHaveLength(count + 2)
  expect((await driver.execute(move, ctx)).ok).toBe(true)
})

it.each([
  { foreground: 0 }, { foreground: 1 }, { foreground: 2 }, { pid: 0 }, { pid: process.pid },
  { desktopWindow: 0 }, { shellWindow: 0 },
  { className: '' }, { className: 'Progman' }, { className: 'WorkerW' },
  { className: 'Shell_TrayWnd' }, { className: 'Shell_SecondaryTrayWnd' }
])('refuses to bind an unavailable, own or shell window %j', (state) => {
  const { driver, desktop } = fixture()
  Object.assign(desktop, state)
  expect(driver.captureTarget()).toBeNull()
})

it('binds to the root window and its process, not just one or the other', () => {
  const { driver, desktop } = fixture()
  const active = driver.captureTarget()!
  expect(active()).toBe(true)
  desktop.foreground = 200
  expect(active()).toBe(false)
  desktop.foreground = 100
  desktop.pid++
  expect(active()).toBe(false)
})

it('accepts a child of the selected window using physical coordinates at 150% scale', async () => {
  const { driver, ctx, inputs } = fixture()
  ctx.display.scaleFactor = 1.5
  ctx.targetActive = driver.captureTarget()!
  const pending = driver.execute({ type: 'click', x: 333, y: 333 }, ctx)
  await vi.runAllTimersAsync()
  expect((await pending).ok).toBe(true)
  expect(inputs.map((input) => input.u.mi?.dwFlags)).toEqual([0xc001, 0x02, 0x04])
})

it.each([
  { foreground: 200 }, { hit: 200 }, { hit: 0 }, { cursor: null }, { cursor: { x: 501, y: 360 } }
])('does not press after losing the target during a move %j', async (change) => {
  const { driver, ctx, desktop, inputs } = fixture()
  ctx.targetActive = driver.captureTarget()!
  const pending = driver.execute({ type: 'right-click', x: 500, y: 500 }, ctx)
  Object.assign(desktop, change)
  await vi.runAllTimersAsync()
  expect((await pending).ok).toBe(false)
  expect(inputs).toHaveLength(1)
  expect(ctx.onAnchor).not.toHaveBeenCalled()
})

it.each([{ cursor: { x: 505, y: 360 } }, { cursor: null }, { heldKey: 0x41 }])(
  'stops a bound typing action when the user takes over or the pointer is lost %j', async change => {
    const { driver, ctx, desktop, inputs } = fixture()
    ctx.targetActive = driver.captureTarget()!
    const pending = driver.execute({ type: 'type', text: 'abc' }, ctx)
    Object.assign(desktop, change)
    await vi.runAllTimersAsync()
    expect(await pending).toMatchObject({ ok: false })
    expect(inputs.map((input) => input.u.ki?.dwFlags)).toEqual([0x04, 0x06])
  }
)

it('stops typing after the first character when the selected window loses focus', async () => {
  const { driver, ctx, desktop, inputs } = fixture()
  ctx.targetActive = () => desktop.foreground === 100
  const pending = driver.execute({ type: 'type', text: 'ab' }, ctx)
  desktop.foreground = 200
  await vi.runAllTimersAsync()
  expect((await pending).ok).toBe(false)
  expect(inputs.map((input) => input.u.ki?.dwFlags)).toEqual([0x04, 0x06])
})

it('allows button release on focus loss but prevents the second click', async () => {
  const { driver, ctx, desktop, inputs } = fixture()
  ctx.targetActive = () => desktop.foreground === 100
  const pending = driver.execute({ type: 'double-click', x: 500, y: 500 }, ctx)
  await vi.advanceTimersByTimeAsync(10)
  desktop.foreground = 200
  await vi.runAllTimersAsync()
  expect((await pending).ok).toBe(false)
  expect(inputs.map((input) => input.u.mi?.dwFlags)).toEqual([0xc001, 0x02, 0x04])
})

it.each([{}, { x: 500, y: 500 }])('does not scroll over another window %j', async (point) => {
  const { driver, ctx, desktop, inputs } = fixture()
  ctx.targetActive = () => true
  desktop.hit = 200
  const pending = driver.execute({ type: 'scroll', direction: 'down', amount: 1, ...point }, ctx)
  await vi.runAllTimersAsync()
  expect((await pending).ok).toBe(false)
  expect(inputs).toHaveLength(0)
})

it('rejects a shortcut before any modifier is sent when focus has changed', async () => {
  const { driver, ctx, inputs } = fixture()
  ctx.targetActive = () => false
  const pending = driver.execute({ type: 'key', keys: ['ctrl', 'a'] }, ctx)
  await vi.runAllTimersAsync()
  expect((await pending).ok).toBe(false)
  expect(inputs).toHaveLength(0)
})

it('releases a modifier if focus changes before the main key', async () => {
  const { driver, ctx, inputs } = fixture()
  ctx.targetActive = () => inputs.length === 0
  const pending = driver.execute({ type: 'key', keys: ['ctrl', 'a'] }, ctx)
  await vi.runAllTimersAsync()
  expect((await pending).ok).toBe(false)
  expect(inputs.map((input) => input.u.ki)).toMatchObject([
    { wVk: 0x11, dwFlags: 0 },
    { wVk: 0x11, dwFlags: 0x02 }
  ])
})

it('keeps a guarded move on the exact physical pixel near the left edge', async () => {
  const { driver, ctx, desktop, metrics, inputs } = fixture()
  ctx.targetActive = driver.captureTarget()!
  Object.assign(metrics, { 76: 0, 78: 1000 })
  desktop.cursor = { x: 2, y: 0 }
  const result = await driver.execute({ type: 'move', x: 2, y: 0 }, ctx)
  expect(result.ok).toBe(true)
  expect(Math.floor(inputs[0]!.u.mi!.dx * 1000 / 65536)).toBe(2)
})

it('refuses a move when the virtual desktop size is unavailable', async () => {
  const { driver, ctx, metrics, inputs } = fixture()
  ctx.targetActive = driver.captureTarget()!
  metrics[78] = 0
  expect((await driver.execute({ type: 'move', x: 500, y: 500 }, ctx)).ok).toBe(false)
  expect(inputs).toHaveLength(0)
})

it('allows a wheel event over the selected window without moving the pointer', async () => {
  const { driver, ctx, inputs } = fixture()
  ctx.targetActive = driver.captureTarget()!
  const result = await driver.execute({ type: 'scroll', direction: 'down', amount: 1 }, ctx)
  expect(result.ok).toBe(true)
  expect(inputs.map((input) => input.u.mi?.dwFlags)).toEqual([0x0800])
})

it('pins repeated wheel events to the first physical position until a new selection', async () => {
  const { driver, ctx, desktop, inputs } = fixture()
  const wheel = { type: 'scroll', direction: 'down', amount: 1 } as const
  ctx.targetActive = driver.captureTarget()!
  expect((await driver.execute(wheel, ctx)).ok).toBe(true)
  expect((await driver.execute(wheel, { ...ctx })).ok).toBe(true)
  desktop.cursor = { x: 501, y: 360 }
  expect((await driver.execute(wheel, ctx)).ok).toBe(false)
  expect(inputs).toHaveLength(2)
  ctx.targetActive = driver.captureTarget()!
  expect((await driver.execute(wheel, ctx)).ok).toBe(true)
})

it('does not move the pointer back to a scroll location after manual drift', async () => {
  const { driver, ctx, desktop, inputs } = fixture()
  const wheel = { type: 'scroll', direction: 'down', amount: 1, x: 500, y: 500 } as const
  ctx.targetActive = driver.captureTarget()!
  const first = driver.execute(wheel, ctx)
  await vi.runAllTimersAsync()
  expect((await first).ok).toBe(true)
  desktop.cursor = { x: 510, y: 360 }
  const next = driver.execute({ ...wheel, x: 510 }, ctx)
  await vi.runAllTimersAsync()
  expect((await next).ok).toBe(false)
  expect(inputs.map((input) => input.u.mi?.dwFlags)).toEqual([0xc001, 0x0800])
})

it.each([0x01, 0x02, 0x04, 0x05, 0x06, 0x10, 0x11, 0x12, 0x5b, 0x5c])(
  'blocks a wheel event while a mouse button or modifier is held (VK %i)',
  async (vk) => {
    const { driver, ctx, desktop, inputs } = fixture()
    ctx.targetActive = driver.captureTarget()!
    desktop.heldKey = vk
    const result = await driver.execute({ type: 'scroll', direction: 'up', amount: 1 }, ctx)
    expect(result.ok).toBe(false)
    expect(inputs).toHaveLength(0)
  }
)

it('does not press if a mouse button is held after moving', async () => {
  const { driver, ctx, desktop, inputs } = fixture()
  ctx.targetActive = driver.captureTarget()!
  const pending = driver.execute({ type: 'click', x: 500, y: 500 }, ctx)
  desktop.heldKey = 0x02
  await vi.runAllTimersAsync()
  expect((await pending).ok).toBe(false)
  expect(inputs.map((input) => input.u.mi?.dwFlags)).toEqual([0xc001])
})

it('accepts F8 but stops between characters if Ctrl is pressed', async () => {
  const { driver, ctx, desktop, inputs } = fixture()
  ctx.targetActive = driver.captureTarget()!
  desktop.heldKey = 0x77
  const pending = driver.execute({ type: 'type', text: 'ab' }, ctx)
  desktop.heldKey = 0x11
  await vi.runAllTimersAsync()
  expect((await pending).ok).toBe(false)
  expect(inputs.map((input) => input.u.ki?.dwFlags)).toEqual([0x04, 0x06])
})

it('does not pin a wheel event that Windows rejected', async () => {
  const { driver, ctx, desktop } = fixture(1)
  const wheel = { type: 'scroll', direction: 'up', amount: 1 } as const
  ctx.targetActive = driver.captureTarget()!
  expect((await driver.execute(wheel, ctx)).ok).toBe(false)
  desktop.cursor = { x: 600, y: 100 }
  expect((await driver.execute(wheel, ctx)).ok).toBe(true)
})

it('allows the held drag button but releases it when the user presses Alt', async () => {
  const { driver, ctx, desktop, inputs } = fixture()
  ctx.targetActive = driver.captureTarget()!
  const point = { x: 500, y: 500 }
  const pending = driver.execute({ type: 'drag', from: point, to: point, durationMs: 45 }, ctx)
  await vi.advanceTimersByTimeAsync(15)
  desktop.heldKey = 0x01
  await vi.advanceTimersByTimeAsync(15)
  desktop.heldKey = 0x12
  await vi.runAllTimersAsync()
  expect((await pending).ok).toBe(false)
  expect(inputs.map((input) => input.u.mi?.dwFlags)).toEqual([0xc001, 0x02, 0xc001, 0xc001, 0x04])
})
