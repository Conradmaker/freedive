import type { OperationProgress } from '@shared/bridge'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { operationMarker, WindowsOperations } from '../../src/main/app/windows-operations'

it('positions the crosshair relative to the working area without scaling in the taskbar', () => {
  const bounds = { x: 0, y: 0, width: 1920, height: 1080 }
  const display = { bounds, scaleFactor: 1, workArea: { ...bounds, height: 1032 } }
  expect(operationMarker({ x: 500, y: 500 }, display)).toEqual({ x: 960, y: 540 })
  expect(operationMarker({ x: 500, y: 500 }, {
    ...display, workArea: { x: 40, y: 28, width: 1880, height: 1052 }, scaleFactor: 1.5
  })).toEqual({ x: 920, y: 512 })
  expect(() => operationMarker({ x: 500, y: 975 }, display)).toThrow(/work area/i)
  expect(operationMarker({ x: 1000, y: 500 }, display)).toEqual({ x: 1919, y: 540 })
})

const step = { source: 'mcp', action: 'scroll', mode: 'drive', step: 1, total: 3 } as const
function setup(busy?: string) {
  const keys = new Map<string, () => void>()
  const current = vi.fn(() => true)
  const capture = vi.fn((): (() => boolean) | null => current)
  const abort = new AbortController()
  const stop = vi.fn(() => abort.abort())
  const shown: (OperationProgress | undefined)[] = []
  const visible = vi.fn(() => true)
  const controls = new WindowsOperations({
    shortcuts: {
      register(key, handler) {
        if (busy === key || keys.has(key)) return false
        keys.set(key, handler)
        return true
      },
      unregister(key) { keys.delete(key) },
      isRegistered(key) { return keys.has(key) }
    },
    stop, visible, capture,
    show: progress => shown.push(progress)
  })
  controls.setActive(true)
  const ack = () => controls.ready(shown.at(-1)!.id)
  return { keys, controls, signal: abort.signal, stop, visible, capture, current, shown, ack }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

it.each(['type', 'scroll', 'click', 'move', 'drag', 'key'] as const)('protects a regular Drive %s with F8', async action => {
  const h = setup()
  const wait = h.controls.beforeStep({ ...step, source: 'freedive', action }, h.signal)
  expect(h.shown.at(-1)?.stage).toBe('target')
  h.ack()
  await vi.advanceTimersByTimeAsync(0)
  h.keys.get('F8')!()
  await vi.advanceTimersByTimeAsync(0)
  h.ack()
  expect((await wait)?.()).toBe(true)
  h.controls.setActive(false)
})

it('shows the target first, requires F8, then waits for the new running title to render', async () => {
  const h = setup()
  const wait = h.controls.beforeStep(step, h.signal)
  expect(h.shown.at(-1)).toMatchObject({ ...step, stage: 'target' })
  expect(h.keys.has('F8')).toBe(false)
  h.ack()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.capture).not.toHaveBeenCalled()
  h.controls.ready(-1)
  await vi.advanceTimersByTimeAsync(0)
  expect(h.shown).toHaveLength(1)
  h.keys.get('F8')!()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.capture).toHaveBeenCalledTimes(1)
  expect(h.keys.has('F8')).toBe(false)
  expect(h.shown.at(-1)).toMatchObject({ stage: 'running' })
  expect(h.shown[0]!.id).not.toBe(h.shown[1]!.id)
  h.ack()
  const target = await wait
  expect(target?.()).toBe(true)
  const next = h.controls.beforeStep({ ...step, step: 2, action: 'wait' }, h.signal)
  expect(h.shown.at(-1)).toMatchObject({ stage: 'running', step: 2 })
  h.ack()
  expect(await next).toBe(target)
  const click = h.controls.beforeStep({ ...step, step: 3, action: 'click', point: { x: 400, y: 500 } }, h.signal)
  expect(h.shown.at(-1)).toMatchObject({ stage: 'target', step: 3, point: { x: 400, y: 500 } })
  h.ack()
  await vi.advanceTimersByTimeAsync(0)
  h.keys.get('F8')!()
  await vi.advanceTimersByTimeAsync(0)
  h.ack()
  await click
  expect(h.capture).toHaveBeenCalledTimes(1)
  h.controls.setActive(false)
  expect(h.keys.size).toBe(0)
  expect(h.shown.at(-1)).toBeUndefined()
  expect(vi.getTimerCount()).toBe(0)
})

it.each(['Escape', 'F8'])('refuses input when %s cannot be reserved', async key => {
  const h = setup(key)
  const pending = h.controls.beforeStep(step, h.signal)
  if (key === 'F8') h.ack()
  await expect(pending).rejects.toThrow(key)
  expect(h.capture).not.toHaveBeenCalled()
  h.controls.setActive(false)
  expect(h.keys.size).toBe(0)
})

it('cancels a target prompt with a single Escape and releases the keys', async () => {
  const h = setup()
  const pending = h.controls.beforeStep(step, h.signal)
  h.ack()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.keys.has('F8')).toBe(true)
  h.keys.get('Escape')!()
  await expect(pending).rejects.toThrow()
  expect(h.stop).toHaveBeenCalledTimes(1)
  expect(h.capture).not.toHaveBeenCalled()
  h.controls.setActive(false)
  expect(h.keys.size).toBe(0)
  expect(vi.getTimerCount()).toBe(0)
})

it('releases the confirmation shortcut if the overlay disappears before the first F8', async () => {
  const h = setup()
  const pending = h.controls.beforeStep(step, h.signal)
  const failed = expect(pending).rejects.toThrow()
  h.ack()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.keys.has('F8')).toBe(true)
  h.visible.mockReturnValue(false)
  await vi.advanceTimersByTimeAsync(200)
  expect(h.keys.size).toBe(0)
  await failed
  expect(h.stop).toHaveBeenCalledOnce()
})

it('does not arm F8 when the native cancel hit area could not be updated', async () => {
  const h = setup()
  const wait = h.controls.beforeStep(step, h.signal)
  expect(h.controls.ready(1, () => { throw new Error('Native window closed') })).toBe(false)
  await expect(wait).rejects.toThrow(/cancel button/i)
  expect(h.keys.has('F8')).toBe(false)
  h.controls.setActive(false)
})

it('ignores a stale renderer receipt and never arms F8 on timeout', async () => {
  const h = setup()
  const wait = h.controls.beforeStep(step, h.signal)
  const failed = expect(wait).rejects.toThrow(/overlay/i)
  h.controls.ready(h.shown[0]!.id - 1)
  await vi.advanceTimersByTimeAsync(6000)
  await failed
  h.ack()
  expect(h.keys.has('F8')).toBe(false)
  expect(h.capture).not.toHaveBeenCalled()
  h.controls.setActive(false)
})

it.each(['foreground', 'overlay'])('stops during a wait when the %s changes', async kind => {
  const h = setup()
  const wait = h.controls.beforeStep(step, h.signal)
  h.ack()
  await vi.advanceTimersByTimeAsync(0)
  h.keys.get('F8')!()
  await vi.advanceTimersByTimeAsync(0)
  h.ack()
  const target = await wait
  if (kind === 'foreground') h.current.mockReturnValue(false)
  else h.visible.mockReturnValue(false)
  expect(target?.()).toBe(false)
  await vi.advanceTimersByTimeAsync(200)
  expect(h.stop).toHaveBeenCalledTimes(1)
  h.controls.setActive(false)
})

it('keeps simulation local without acquiring a foreground target', async () => {
  const h = setup()
  const wait = h.controls.beforeStep({ ...step, mode: 'dry-run' }, h.signal)
  expect(h.shown.at(-1)).toMatchObject({ stage: 'running', mode: 'dry-run' })
  h.ack()
  expect(await wait).toBeUndefined()
  expect(h.capture).not.toHaveBeenCalled()
  h.controls.setActive(false)
  expect(h.keys.size).toBe(0)
})
