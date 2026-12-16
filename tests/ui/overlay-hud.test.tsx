// @vitest-environment jsdom
/**
 * TASK-18 regression: fullscreen HUD overlay must never intercept clicks.
 * - Electron path: idle => no render + overlay.setVisible(false),
 *   active/approval => render + setVisible(true).
 * - Interactivity only via mousemove rect hit-test (transition-only IPC).
 * - Studio bridge always renders (preview/e2e surface).
 */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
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

function mockRects() {
  const capsule = { left: 400, top: 600, right: 700, bottom: 660 }
  const slot = { left: 410, top: 200, right: 690, bottom: 420 }
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const r =
      (this as Element).classList?.contains('hud-capsule')
        ? capsule
        : (this as Element).classList?.contains('hud-approval-slot')
          ? slot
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
  return { capsule, slot }
}

beforeEach(() => {
  invoke.mockClear()
  useAppStore.setState({ initialized: true, phase: 'idle', pendingApproval: undefined, annotations: [] } as never)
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

  it('active phase: renders capsule and shows the window', () => {
    __setBridgeForTests(fakeBridge('electron'))
    setPhase('thinking')
    const { container } = renderHud()
    expect(container.querySelector('.hud-capsule')).not.toBeNull()
    expect(invoke).toHaveBeenCalledWith('overlay.setVisible', true)
  })

  it('pending approval: renders approval slot and shows the window', () => {
    __setBridgeForTests(fakeBridge('electron'))
    setPhase('awaiting_approval', {
      pendingApproval: {
        id: 'req-hud-1',
        sessionId: 's1',
        action: { type: 'click', x: 10, y: 20 },
        risk: 'risky',
        reason: 'Needs review',
        preview: ['Clicks the screen'],
        scopes: ['once'],
        createdAt: Date.now(),
        expiresAt: Date.now() + 20_000,
        countdownMs: 20_000
      }
    })
    const { container } = renderHud()
    expect(container.querySelector('.hud-approval-slot')).not.toBeNull()
    expect(invoke).toHaveBeenCalledWith('overlay.setVisible', true)
  })

  it('studio bridge always renders even when idle (preview regression guard)', () => {
    __setBridgeForTests(fakeBridge('studio'))
    setPhase('idle')
    const { container } = renderHud()
    expect(container.querySelector('.hud-root')).not.toBeNull()
    expect(container.querySelector('.hud-capsule')).not.toBeNull()
    expect(invoke).not.toHaveBeenCalledWith('overlay.setVisible', expect.anything())
  })
})

describe('TASK-38 HUD take over / hand back', () => {
  it('pauses with the user reason while active and resumes from the paused phase', async () => {
    __setBridgeForTests(fakeBridge('electron'))
    setPhase('thinking')
    const first = renderHud()
    invoke.mockClear()
    fireEvent.click(first.getByRole('button', { name: 'Take over' }))
    expect(invoke).toHaveBeenCalledWith('session.pause', { reason: 'user' })
    first.unmount()

    setPhase('paused')
    const second = renderHud()
    expect(second.container.querySelector('.hud-capsule')).toHaveClass('is-taken-over')
    expect(second.container.querySelector('.hud-headline')).toHaveTextContent('You have control')
    invoke.mockClear()
    fireEvent.click(second.getByRole('button', { name: 'Hand back' }))
    expect(invoke).toHaveBeenCalledWith('session.resume')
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

  it('mousemove inside capsule turns interactive on; leaving turns it off; transitions only', () => {
    __setBridgeForTests(fakeBridge('electron'))
    mockRects()
    setPhase('thinking')
    renderHud()
    invoke.mockClear()

    fireEvent.mouseMove(window, { clientX: 10, clientY: 10 })
    expect(invoke).not.toHaveBeenCalledWith('overlay.setInteractive', expect.anything())

    fireEvent.mouseMove(window, { clientX: 500, clientY: 630 })
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(invoke).toHaveBeenCalledWith('overlay.setInteractive', true)

    // Still inside: no duplicate IPC.
    fireEvent.mouseMove(window, { clientX: 520, clientY: 640 })
    expect(invoke).toHaveBeenCalledTimes(1)

    fireEvent.mouseMove(window, { clientX: 10, clientY: 10 })
    expect(invoke).toHaveBeenCalledTimes(2)
    expect(invoke).toHaveBeenLastCalledWith('overlay.setInteractive', false)
  })

  it('mousemove over the approval slot also turns interactive on', () => {
    __setBridgeForTests(fakeBridge('electron'))
    mockRects()
    setPhase('awaiting_approval', {
      pendingApproval: {
        id: 'req-hud-2',
        sessionId: 's1',
        action: { type: 'click', x: 10, y: 20 },
        risk: 'risky',
        reason: 'Needs review',
        preview: ['Clicks the screen'],
        scopes: ['once'],
        createdAt: Date.now(),
        expiresAt: Date.now() + 20_000,
        countdownMs: 20_000
      }
    })
    renderHud()
    invoke.mockClear()
    fireEvent.mouseMove(window, { clientX: 500, clientY: 300 })
    expect(invoke).toHaveBeenCalledWith('overlay.setInteractive', true)
  })
})
