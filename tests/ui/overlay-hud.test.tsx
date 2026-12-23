// @vitest-environment jsdom
/**
 * TASK-18 regression: fullscreen HUD overlay must never intercept clicks.
 * - Electron path: renders only when the agent shows something on screen
 *   (annotations, cursor). Status/approvals live in the top panel.
 * - Interactivity only via mousemove rect hit-test (transition-only IPC).
 * - Studio bridge always renders (preview/e2e surface).
 */
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __setBridgeForTests } from '../../src/renderer/src/bridge'
import { I18nProvider } from '../../src/renderer/src/i18n'
import { arrived, glideStep, type Glide } from '../../src/renderer/src/lib/spring'
import { isPointerOverHud, OverlayHud } from '../../src/renderer/src/screens/OverlayHud'
import { useAppStore } from '../../src/renderer/src/store/app-store'

const invoke = vi.fn(async () => undefined)

function fakeBridge(kind: 'electron' | 'studio') {
  return {
    kind,
    invoke,
    subscribe: () => () => undefined
  } as never
}

function renderHud() {
  return render(
    <I18nProvider initialLocale="en">
      <OverlayHud />
    </I18nProvider>
  )
}

function setPhase(phase: string, extra: Record<string, unknown> = {}) {
  useAppStore.setState({ phase: phase as never, pendingApproval: undefined, annotations: [], ...extra } as never)
}

const circle = { kind: 'circle', x: 500, y: 500, radius: 40 }

function mockRects() {
  const target = { left: 400, top: 600, right: 700, bottom: 660 }
  const close = { left: 391, top: 591, right: 409, bottom: 609 }
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const classes = (this as Element).classList
    const r = classes?.contains('hud-annotation-dismiss')
      ? close
      : classes?.contains('hud-annotation-circle')
        ? target
        : { left: 0, top: 0, right: 0, bottom: 0 }
    return {
      ...r,
      x: r.left,
      y: r.top,
      width: r.right - r.left,
      height: r.bottom - r.top,
      toJSON: () => r
    } as DOMRect
  })
  return { target }
}

beforeEach(() => {
  invoke.mockClear()
  useAppStore.setState({ initialized: true, phase: 'idle', pendingApproval: undefined, annotations: [], pointer: undefined } as never)
})

afterEach(() => {
  cleanup()
  __setBridgeForTests(undefined)
  vi.restoreAllMocks()
})

describe('TASK-18 OverlayHud visibility (electron path)', () => {
  it('idle: renders nothing and hides the overlay window', () => {
    __setBridgeForTests(fakeBridge('electron'))
    setPhase('idle')
    const { container } = renderHud()
    expect(container.querySelector('.hud-root')).toBeNull()
    expect(invoke).toHaveBeenCalledWith('overlay.setVisible', false)
    expect(invoke).not.toHaveBeenCalledWith('overlay.setInteractive', true)
  })

  it('done/error phases also stay hidden on the electron path', () => {
    __setBridgeForTests(fakeBridge('electron'))
    setPhase('done')
    const a = renderHud()
    expect(a.container.querySelector('.hud-root')).toBeNull()
    a.unmount()
    invoke.mockClear()
    setPhase('error')
    const b = renderHud()
    expect(b.container.querySelector('.hud-root')).toBeNull()
    expect(invoke).toHaveBeenCalledWith('overlay.setVisible', false)
  })

  it('active session without annotations stays hidden (panel is the control surface)', () => {
    __setBridgeForTests(fakeBridge('electron'))
    setPhase('acting')
    const { container } = renderHud()
    expect(container.querySelector('.hud-root')).toBeNull()
    expect(invoke).toHaveBeenCalledWith('overlay.setVisible', false)
  })

  it('draws a freehand line in the color the user asked for (Skydive drawing, style changes)', () => {
    __setBridgeForTests(fakeBridge('electron'))
    const path = { kind: 'path', points: [{ x: 100, y: 500 }, { x: 300, y: 520 }, { x: 500, y: 500 }], color: '#e5484d' }
    const label = { kind: 'label', x: 600, y: 380, text: 'Done', background: '#1f6f43' }
    setPhase('acting', { annotations: [path, label] })
    const { container } = renderHud()
    const mark = container.querySelector('.hud-annotation-path') as HTMLElement
    expect(mark.style.getPropertyValue('--fd-hud-annotation')).toBe('#e5484d')
    expect(mark.querySelector('polyline')?.getAttribute('points')).toBe('100,500 300,520 500,500')
    expect((container.querySelector('.hud-annotation-label') as HTMLElement).style.getPropertyValue('--fd-mark-bg')).toBe('#1f6f43')
  })

  it('annotations render and show the window', () => {
    __setBridgeForTests(fakeBridge('electron'))
    setPhase('acting', { annotations: [circle] })
    const { container } = renderHud()
    expect(container.querySelector('.hud-annotation-circle')).not.toBeNull()
    expect(invoke).toHaveBeenCalledWith('overlay.setVisible', true)
  })

  it('a mark goes away when its time is up, without restarting the others (Opensky MARK-2)', () => {
    vi.useFakeTimers()
    try {
      __setBridgeForTests(fakeBridge('electron'))
      const short = { kind: 'point', x: 100, y: 100, label: 'Here', ttlMs: 2000 }
      const long = { kind: 'point', x: 900, y: 900, label: 'There', ttlMs: 5000 }
      setPhase('done', { annotations: [short, long] })
      renderHud()
      act(() => void vi.advanceTimersByTime(2000))
      expect(useAppStore.getState().annotations).toEqual([long])
      // The other mark kept its own clock: 3 s more, not 5.
      act(() => void vi.advanceTimersByTime(3000))
      expect(useAppStore.getState().annotations).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a rehearsal pointer shows the window and says it is a rehearsal', () => {
    __setBridgeForTests(fakeBridge('electron'))
    setPhase('acting', { pointer: { x: 500, y: 500, kind: 'click', click: true, rehearsal: true, at: 1 } })
    const { container } = renderHud()
    expect(container.querySelector('.hud-pointer.is-rehearsal')).not.toBeNull()
    expect(container.querySelector('.hud-pointer-pill')).toHaveTextContent('Rehearsal')
    expect(invoke).toHaveBeenCalledWith('overlay.setVisible', true)
  })

  it('the pointer stays from the first step to the end of the task, then the idle overlay is hidden', () => {
    vi.useFakeTimers()
    try {
      __setBridgeForTests(fakeBridge('electron'))
      setPhase('acting', { pointer: { x: 500, y: 500, kind: 'click', click: true, at: 1 } })
      const { container } = renderHud()
      const pointer = (): Element | null => container.querySelector('.hud-pointer')
      const first = pointer()
      expect(invoke).toHaveBeenLastCalledWith('overlay.setVisible', true)
      // A long think between two steps: it rests where it was, name and all.
      act(() => useAppStore.setState({ phase: 'thinking' }))
      act(() => void vi.advanceTimersByTime(20_000))
      expect(pointer()).toBe(first)
      expect(container.querySelector('.hud-pointer-pill')).toHaveTextContent('Freedive')
      // The next step moves the same pointer; it does not come up anew.
      act(() => useAppStore.setState({ phase: 'acting', pointer: { x: 100, y: 200, kind: 'click', click: true, at: 2 } }))
      expect(pointer()).toBe(first)
      const shows = (invoke.mock.calls as unknown[][]).filter((call) => call[0] === 'overlay.setVisible' && call[1] === true)
      expect(shows).toHaveLength(1)
      act(() => useAppStore.setState({ phase: 'done' }))
      act(() => void vi.advanceTimersByTime(1000))
      expect(pointer()).toBeNull()
      expect(invoke).toHaveBeenLastCalledWith('overlay.setVisible', false)
      // The next task starts without the last one's pointer.
      act(() => useAppStore.setState({ phase: 'thinking' }))
      expect(pointer()).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('at the edge of the screen its name hangs on the side with room', () => {
    __setBridgeForTests(fakeBridge('electron'))
    setPhase('acting', { pointer: { x: 500, y: 500, kind: 'click', click: true, at: 1 } })
    const { container } = renderHud()
    const name = (): Element => container.querySelector('.hud-pointer-pill')!
    expect(name().className).toBe('hud-pointer-pill')
    act(() => useAppStore.setState({ pointer: { x: 990, y: 990, kind: 'click', click: true, at: 2 } }))
    expect(name()).toHaveClass('is-left', 'is-above')
    act(() => useAppStore.setState({ pointer: { x: 990, y: 20, kind: 'click', click: true, at: 3 } }))
    expect(name()).toHaveClass('is-left')
    expect(name()).not.toHaveClass('is-above')
  })

  it('taking the mouse yourself sends the pointer away; handing back brings it at its next step', () => {
    vi.useFakeTimers()
    try {
      __setBridgeForTests(fakeBridge('electron'))
      setPhase('acting', { pointer: { x: 500, y: 500, kind: 'click', click: true, at: 1 } })
      const { container } = renderHud()
      act(() => useAppStore.setState({ phase: 'paused' }))
      act(() => void vi.advanceTimersByTime(1000))
      expect(container.querySelector('.hud-pointer')).toBeNull()
      act(() => useAppStore.setState({ phase: 'acting', pointer: { x: 300, y: 500, kind: 'click', click: true, at: 2 } }))
      expect(container.querySelector('.hud-pointer')).not.toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('glides without a jump: a new target on the way bends the path, and it settles without a wobble', () => {
    let now: Glide = { at: { x: 0, y: 0 }, speed: { x: 0, y: 0 } }
    let to = { x: 800, y: 300 }
    let far = 0
    let fastest = 0
    let turns = 0
    for (let frame = 0; frame < 120; frame += 1) {
      if (frame === 8) to = { x: 400, y: 600 }
      const next = glideStep(now, to, 1 / 60)
      const move = Math.hypot(next.at.x - now.at.x, next.at.y - now.at.y)
      // No frame differs much from the one before it: nothing jumps.
      expect(Math.abs(move - far)).toBeLessThan(40)
      far = move
      fastest = Math.max(fastest, move)
      if (frame > 8 && next.at.x < 392) turns += 1
      now = next
      if (arrived(now, to)) break
    }
    expect(arrived(now, to)).toBe(true)
    expect(fastest).toBeLessThan(110)
    expect(turns).toBe(0)
  })

  it('studio bridge always renders even when idle (preview regression guard)', () => {
    __setBridgeForTests(fakeBridge('studio'))
    setPhase('idle')
    const { container } = renderHud()
    expect(container.querySelector('.hud-root')).not.toBeNull()
    expect(invoke).not.toHaveBeenCalledWith('overlay.setVisible', expect.anything())
  })
})

describe('TASK-18 mousemove hit-test interactivity', () => {
  it('pure helper: inside capsule/slot rects (with margin), outside otherwise', () => {
    const capsule = { left: 400, top: 600, right: 700, bottom: 660 }
    const slot = { left: 410, top: 200, right: 690, bottom: 420 }
    expect(isPointerOverHud(500, 630, [capsule, null])).toBe(true)
    expect(isPointerOverHud(500, 300, [capsule, slot])).toBe(true)
    expect(isPointerOverHud(10, 10, [capsule, slot])).toBe(false)
    // 6px margin tolerance
    expect(isPointerOverHud(395, 630, [capsule])).toBe(true)
    expect(isPointerOverHud(390, 630, [capsule])).toBe(false)
    expect(isPointerOverHud(500, 630, [null, undefined])).toBe(false)
  })

  it('only a mark’s close button takes the mouse; the mark itself lets clicks through (Opensky MARK-1)', () => {
    __setBridgeForTests(fakeBridge('electron'))
    mockRects()
    setPhase('acting', { annotations: [circle] })
    renderHud()
    invoke.mockClear()

    fireEvent.mouseMove(window, { clientX: 10, clientY: 10 })
    expect(invoke).not.toHaveBeenCalledWith('overlay.setInteractive', expect.anything())

    // Over the middle of the mark, where the button it points at is: still click-through.
    fireEvent.mouseMove(window, { clientX: 550, clientY: 630 })
    expect(invoke).not.toHaveBeenCalledWith('overlay.setInteractive', expect.anything())

    fireEvent.mouseMove(window, { clientX: 400, clientY: 600 })
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(invoke).toHaveBeenCalledWith('overlay.setInteractive', true)

    fireEvent.mouseMove(window, { clientX: 402, clientY: 602 })
    expect(invoke).toHaveBeenCalledTimes(1)

    fireEvent.mouseMove(window, { clientX: 10, clientY: 10 })
    expect(invoke).toHaveBeenCalledTimes(2)
    expect(invoke).toHaveBeenLastCalledWith('overlay.setInteractive', false)
  })
})
