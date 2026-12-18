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
    expect(container.querySelector('.hud-pointer-beacon.is-rehearsal')).not.toBeNull()
    expect(container.querySelector('.hud-pointer-pill')).toHaveTextContent('Rehearsal')
    expect(invoke).toHaveBeenCalledWith('overlay.setVisible', true)
  })

  it('the overlay pointer glides to a click as long as the real pointer does', () => {
    __setBridgeForTests(fakeBridge('electron'))
    setPhase('acting', { pointer: { x: 500, y: 500, kind: 'click', click: true, glideMs: 320, at: 1 } })
    const { container } = renderHud()
    expect(container.querySelector<HTMLElement>('.hud-pointer-beacon')?.style.transitionDuration).toBe('320ms')
  })

  it('hides the window again once the pointer fades, so an idle overlay is never left shown', () => {
    vi.useFakeTimers()
    try {
      __setBridgeForTests(fakeBridge('electron'))
      setPhase('acting', { pointer: { x: 500, y: 500, kind: 'click', click: true, at: 1 } })
      const { container } = renderHud()
      expect(invoke).toHaveBeenLastCalledWith('overlay.setVisible', true)
      act(() => {
        vi.advanceTimersByTime(1600)
      })
      expect(container.querySelector('.hud-pointer-beacon')).toBeNull()
      expect(invoke).toHaveBeenLastCalledWith('overlay.setVisible', false)
    } finally {
      vi.useRealTimers()
    }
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
