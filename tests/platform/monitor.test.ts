import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { InputMonitor, type MonitorHandlers } from '../../src/main/platform/monitor'
import type { PlatformDriver } from '../../src/main/platform/types'

function makeDriver(overrides: Partial<PlatformDriver> = {}): PlatformDriver {
  return {
    id: 'fake-driver',
    platform: 'darwin',
    displayServer: 'test',
    execute: async () => ({ ok: true }),
    releaseKeys: async () => undefined,
    ...overrides
  } as PlatformDriver
}

describe('InputMonitor', () => {
  let handlers: {
    onPointer: ReturnType<typeof vi.fn<(point: { x: number; y: number; at: number }) => void>>
    onKeys: ReturnType<typeof vi.fn<(pressed: string[]) => void>>
  }

  beforeEach(() => {
    vi.useFakeTimers()
    handlers = {
      onPointer: vi.fn<(point: { x: number; y: number; at: number }) => void>(),
      onKeys: vi.fn<(pressed: string[]) => void>()
    }
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts, polls pointer movement and stops cleanly', () => {
    let pointer = { x: 10, y: 20 }
    const driver = makeDriver({ pointerPosition: () => pointer })
    const monitor = new InputMonitor(driver, handlers as unknown as MonitorHandlers, 50, () => 1234)
    expect(monitor.running).toBe(false)
    monitor.start()
    expect(monitor.running).toBe(true)
    monitor.start() // idempotent

    vi.advanceTimersByTime(50)
    expect(handlers.onPointer).toHaveBeenCalledTimes(1)
    expect(handlers.onPointer).toHaveBeenCalledWith({ x: 10, y: 20, at: 1234 })

    // Same position again is deduplicated.
    vi.advanceTimersByTime(50)
    expect(handlers.onPointer).toHaveBeenCalledTimes(1)

    pointer = { x: 11, y: 20 }
    vi.advanceTimersByTime(50)
    expect(handlers.onPointer).toHaveBeenCalledTimes(2)
    expect(handlers.onPointer).toHaveBeenLastCalledWith({ x: 11, y: 20, at: 1234 })

    monitor.stop()
    expect(monitor.running).toBe(false)
    vi.advanceTimersByTime(500)
    expect(handlers.onPointer).toHaveBeenCalledTimes(2)
  })

  it('reports held keys only when the set changes and forgets them after release', () => {
    let keys: string[] = []
    const driver = makeDriver({ pressedInputs: () => keys })
    const monitor = new InputMonitor(driver, handlers as unknown as MonitorHandlers, 50)
    monitor.start()

    keys = ['meta', 'k']
    vi.advanceTimersByTime(50)
    expect(handlers.onKeys).toHaveBeenCalledTimes(1)
    expect(handlers.onKeys).toHaveBeenCalledWith(['meta', 'k'])

    vi.advanceTimersByTime(50)
    expect(handlers.onKeys).toHaveBeenCalledTimes(1)

    keys = ['meta', 'k', 'c']
    vi.advanceTimersByTime(50)
    expect(handlers.onKeys).toHaveBeenCalledTimes(2)
    expect(handlers.onKeys).toHaveBeenLastCalledWith(['meta', 'k', 'c'])

    // Releasing all keys does not emit an empty press.
    keys = []
    vi.advanceTimersByTime(50)
    expect(handlers.onKeys).toHaveBeenCalledTimes(2)

    keys = ['k']
    vi.advanceTimersByTime(50)
    expect(handlers.onKeys).toHaveBeenCalledTimes(3)
  })

  it('ignores driver failures while polling', () => {
    const driver = makeDriver({
      pointerPosition: () => {
        throw new Error('tcc denied')
      },
      pressedInputs: () => ['a']
    })
    const monitor = new InputMonitor(driver, handlers as unknown as MonitorHandlers, 50)
    monitor.start()
    expect(() => vi.advanceTimersByTime(200)).not.toThrow()
    expect(handlers.onPointer).not.toHaveBeenCalled()
    expect(handlers.onKeys).not.toHaveBeenCalled()
    monitor.stop()
  })

  it('handles drivers without pointer or key capabilities', () => {
    const driver = makeDriver()
    const monitor = new InputMonitor(driver, handlers as unknown as MonitorHandlers, 25)
    monitor.start()
    vi.advanceTimersByTime(100)
    expect(handlers.onPointer).not.toHaveBeenCalled()
    expect(handlers.onKeys).not.toHaveBeenCalled()
    monitor.stop()
  })

  it('resets dedupe state on stop so a restart reports the current pointer', () => {
    const driver = makeDriver({ pointerPosition: () => ({ x: 5, y: 5 }) })
    const monitor = new InputMonitor(driver, handlers as unknown as MonitorHandlers, 50)
    monitor.start()
    vi.advanceTimersByTime(50)
    expect(handlers.onPointer).toHaveBeenCalledTimes(1)
    monitor.stop()
    monitor.start()
    vi.advanceTimersByTime(50)
    expect(handlers.onPointer).toHaveBeenCalledTimes(2)
    monitor.stop()
  })

  it('ignores own-window input while keeping dedupe state and input timestamps honest', () => {
    let now = 1000
    let ignore = true
    let pointer = { x: 10, y: 20 }
    let keys: string[] = []
    const driver = makeDriver({
      pointerPosition: () => pointer,
      pressedInputs: () => keys
    })
    const monitor = new InputMonitor(
      driver,
      {
        onPointer: (point) => handlers.onPointer(point),
        onKeys: (pressed) => handlers.onKeys(pressed),
        shouldIgnore: () => ignore
      },
      50,
      () => now
    )
    monitor.start()

    // Movement while Freedive's own window is focused is ignored and does not
    // count as user takeover activity, but dedupe tracks the new position.
    vi.advanceTimersByTime(50)
    expect(handlers.onPointer).not.toHaveBeenCalled()
    expect(monitor.lastInputAt).toBe(0)
    expect(monitor.isQuiet(100)).toBe(true)
    pointer = { x: 10, y: 20 }
    ignore = false
    vi.advanceTimersByTime(50)
    expect(handlers.onPointer).not.toHaveBeenCalled()

    pointer = { x: 12, y: 20 }
    now = 1200
    vi.advanceTimersByTime(50)
    expect(handlers.onPointer).toHaveBeenCalledTimes(1)
    expect(handlers.onPointer).toHaveBeenLastCalledWith({ x: 12, y: 20, at: 1200 })
    expect(monitor.lastInputAt).toBe(1200)
    expect(monitor.isQuiet(100, 1299)).toBe(false)
    expect(monitor.isQuiet(100, 1300)).toBe(true)

    // Keys pressed during own-window focus are ignored and remembered as held.
    ignore = true
    keys = ['a']
    now = 1400
    vi.advanceTimersByTime(50)
    expect(handlers.onKeys).not.toHaveBeenCalled()
    expect(monitor.lastInputAt).toBe(1200)

    keys = []
    vi.advanceTimersByTime(50)
    keys = ['b']
    ignore = false
    now = 1600
    vi.advanceTimersByTime(50)
    expect(handlers.onKeys).toHaveBeenCalledTimes(1)
    expect(handlers.onKeys).toHaveBeenCalledWith(['b'])
    expect(monitor.lastInputAt).toBe(1600)

    monitor.stop()
    expect(monitor.lastInputAt).toBe(0)
    expect(monitor.running).toBe(false)
  })

  it('looks four times a second at rest, and at once when work begins', () => {
    let pointer = { x: 10, y: 20 }
    const looks = vi.fn(() => pointer)
    const monitor = new InputMonitor(makeDriver({ pointerPosition: looks }), handlers as unknown as MonitorHandlers, 50)
    monitor.start()
    vi.advanceTimersByTime(1000)
    expect(looks).toHaveBeenCalledTimes(20)
    monitor.rest()
    vi.advanceTimersByTime(1000)
    expect(looks).toHaveBeenCalledTimes(24)
    expect(handlers.onPointer).toHaveBeenCalledTimes(1)

    // The hand moved the mouse just before: known before the first action.
    pointer = { x: 14, y: 20 }
    monitor.hurry()
    expect(handlers.onPointer).toHaveBeenCalledTimes(2)
    monitor.hurry()
    vi.advanceTimersByTime(1000)
    expect(looks).toHaveBeenCalledTimes(45)
    monitor.stop()
    monitor.rest()
    vi.advanceTimersByTime(1000)
    expect(looks).toHaveBeenCalledTimes(45)
  })
})
