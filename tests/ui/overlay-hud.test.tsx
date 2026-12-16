// @vitest-environment jsdom
/**
 * TASK-18 regression: fullscreen HUD overlay must never intercept clicks.
 * - Electron path: idle => no render + overlay.setVisible(false),
 *   active/approval => render + setVisible(true).
 * - Interactivity only via mousemove rect hit-test (transition-only IPC).
 * - Studio bridge always renders (preview/e2e surface).
 */
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import type { OperationProgress } from '../../src/shared/bridge'
import type { SupportedLocale } from '../../src/shared/locale'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __setBridgeForTests } from '../../src/renderer/src/bridge'
import { I18nProvider } from '../../src/renderer/src/i18n'
import '../../src/renderer/src/i18n/locales'
import { chineseForDevice } from '../../src/renderer/src/i18n/locales/zh'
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

function renderHud(locale: SupportedLocale = 'en') {
  return render(
    <I18nProvider initialLocale={locale}>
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
  useAppStore.setState({ initialized: true, phase: 'idle', pendingApproval: undefined, annotations: [], operation: undefined })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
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

  it.each([false, true])('shows approval even when the prior step is still visible (%s)', (previousStep) => {
    __setBridgeForTests(fakeBridge('electron'))
    setPhase('awaiting_approval', {
      operation: previousStep
        ? { id: 12, source: 'freedive', mode: 'drive', step: 1, total: 2, action: 'scroll', stage: 'running' }
        : undefined,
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

describe('Windows operation controls', () => {
  const task: OperationProgress = {
    id: 42, source: 'mcp', mode: 'drive', step: 2, total: 3, action: 'scroll', stage: 'running'
  }

  beforeEach(() => {
    __setBridgeForTests(fakeBridge('electron'))
    vi.useFakeTimers()
  })

  it('shows the active step and stops the session from the visible Cancel button', () => {
    setPhase('acting', { operation: task })
    const view = renderHud()
    expect(view.getByTestId('operation-hud')).toHaveTextContent(/Freedive.*Scroll.*2\/3/)
    const cancel = view.getByRole('button', { name: /Esc.*cancel/i })
    expect(cancel).toHaveAttribute('aria-keyshortcuts', 'Escape')
    fireEvent.click(cancel)
    expect(invoke).toHaveBeenCalledWith('session.stop', { reason: 'user' })
  })

  it('keeps the controlling app, action and escape affordance separate from internal mode names', () => {
    setPhase('acting', { operation: { ...task, action: 'wait', waitMs: 14000 } })
    const view = renderHud()
    const hud = view.getByTestId('operation-hud')
    expect(hud).toHaveAttribute('data-source', 'mcp')
    expect(hud).toHaveAttribute('data-mode', 'drive')
    expect(view.getByRole('status')).toHaveTextContent('Freedive is using your computer')
    expect(hud).toHaveTextContent('Wait 14 s')
    expect(hud).not.toHaveTextContent(/MCP|Drive|14000/)
    expect(hud.querySelector('button kbd')).toHaveTextContent('Esc')
    expect(view.getByTestId('operation-edge')).toHaveAttribute('aria-hidden', 'true')
    act(() => useAppStore.setState({ operation: { ...task, step: 1, total: 1, mode: 'dry-run' } }))
    expect(view.queryByTestId('operation-edge')).toBeNull()
    expect(hud).not.toHaveTextContent(/using your computer|1\/1/)
    expect(hud).toHaveTextContent('Dry run')
  })

  it('shows the target instruction before input and clears it without replacing the stop button', () => {
    setPhase('acting', { operation: { ...task, stage: 'target' } })
    const view = renderHud()
    const button = view.getByTestId('operation-cancel')
    expect(view.getByRole('status')).toHaveTextContent(/F8.*Scroll/)
    expect(view.getByRole('status')).not.toHaveTextContent('using your computer')
    act(() => useAppStore.setState({ operation: { ...task, id: 43 } }))
    expect(view.getByTestId('operation-cancel')).toBe(button)
    expect(view.getByRole('status')).not.toHaveTextContent('F8')
  })

  it('marks the click target without making that spot interactive', () => {
    mockRects()
    const target = { ...task, stage: 'target', action: 'click', point: { x: 250, y: 800 } } as const
    setPhase('acting', { operation: target })
    const view = renderHud()
    const hud = view.getByTestId('operation-hud')
    expect(hud).toHaveTextContent('250, 800')
    expect(hud).toHaveTextContent('F8')
    expect(view.getByTestId('operation-target')).toHaveStyle({ left: '25%', top: '80%' })
    fireEvent.mouseMove(window, { clientX: 250, clientY: 800 })
    expect(invoke).not.toHaveBeenCalledWith('overlay.setInteractive', true)
    fireEvent.mouseMove(window, { clientX: 500, clientY: 630 })
    expect(invoke).toHaveBeenCalledWith('overlay.setInteractive', true)
    act(() => useAppStore.setState({ operation: { ...target, id: 43, stage: 'running' } }))
    expect(view.queryByTestId('operation-target')).toBeNull()
    expect(hud).not.toHaveTextContent('F8')
  })

  it('positions a native crosshair in work-area pixels and keeps the normalized label', () => {
    setPhase('acting', { operation: {
      ...task, stage: 'target', action: 'click', point: { x: 500, y: 500 }, marker: { x: 960, y: 540 }
    } })
    const view = renderHud()
    expect(view.getByTestId('operation-target')).toHaveStyle({ left: '960px', top: '540px' })
    expect(view.getByTestId('operation-hud')).toHaveTextContent('500, 500')
  })

  it('displays the scroll direction, amount and wait time without leaking text', () => {
    setPhase('acting', { operation: { ...task, scroll: { direction: 'down', amount: 3 } } })
    const hud = renderHud().getByTestId('operation-hud')
    expect(hud).toHaveTextContent('Scroll ↓ ×3')
    act(() => useAppStore.setState({ operation: { ...task, id: 43, action: 'wait', waitMs: 250 } }))
    expect(hud).toHaveTextContent('Wait 250 ms')
  })

  it('uses translated generic labels for simulated input', () => {
    setPhase('acting', { operation: { ...task, source: 'freedive', mode: 'dry-run', action: 'type' } })
    const hud = renderHud('zh').getByTestId('operation-hud')
    expect(hud).toHaveTextContent(/Freedive.*试运行.*输入.*Esc.*取消/)
  })

  it('localizes the operation and review controls for Traditional Chinese desktops', () => {
    for (const language of ['zh-TW', 'zh-Hant', 'zh-HK', 'zh-MO']) {
      const { hud, session } = chineseForDevice(language)
      expect(hud.operationLive).toContain('正在操作你的電腦')
      expect(hud.operationTarget).toContain('視窗')
      expect(session.mcpTarget).toContain('按 Esc')
      expect(session.actionClick).toContain('點選')
      expect(session.actionType).toContain('輸入')
      expect(session.previewTypesIntoField).toContain('欄位')
      expect(hud.riskRisky).toContain('風險')
      expect(hud.resolvedDenied).toContain('拒絕')
      expect(hud.approvalTitle).toContain('核准')
      expect(hud.previewType_other).toContain('個字元')
      expect(hud.previewTypePlain_one).toContain('輸入')
      expect(hud.previewClicksScreenSimple).toContain('點選')
      expect(hud.previewScrollsDirection).toContain('捲動')
      expect(hud.reasonProposedText).toContain('核准')
      expect(session.approvalModeRisky).toContain('風險')
      expect(session.modeDriveTitle).toContain('滑鼠')
    }
    for (const language of ['zh', 'zh-CN', 'zh-Hans', 'en']) {
      expect(chineseForDevice(language).hud.operationLive).toContain('正在操作你的电脑')
    }
  })

  it('acknowledges only the displayed step and cancels pending frames when removed', () => {
    const { capsule } = mockRects()
    setPhase('acting', { operation: task })
    const view = renderHud()
    vi.advanceTimersByTime(16)
    expect(invoke).not.toHaveBeenCalledWith('overlay.operationReady', task.id, capsule)
    act(() => useAppStore.setState({ operation: { ...task, id: 43 } }))
    vi.advanceTimersByTime(80)
    expect(invoke).not.toHaveBeenCalledWith('overlay.operationReady', task.id, capsule)
    expect(invoke).toHaveBeenCalledWith('overlay.operationReady', 43, capsule)
    act(() => useAppStore.setState({ operation: { ...task, id: 44 } }))
    view.unmount()
    vi.advanceTimersByTime(80)
    expect(invoke).not.toHaveBeenCalledWith('overlay.operationReady', 44, capsule)
  })

  it('waits for visibility and does not replay a readiness signal on a second show', () => {
    const { capsule } = mockRects()
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    setPhase('acting', { operation: task })
    renderHud()
    vi.advanceTimersByTime(80)
    expect(invoke).not.toHaveBeenCalledWith('overlay.operationReady', task.id, capsule)
    hidden.mockReturnValue(false)
    fireEvent(document, new Event('visibilitychange'))
    vi.advanceTimersByTime(80)
    expect(invoke).toHaveBeenCalledWith('overlay.operationReady', task.id, capsule)
    invoke.mockClear()
    fireEvent(document, new Event('visibilitychange'))
    vi.advanceTimersByTime(80)
    expect(invoke).not.toHaveBeenCalledWith('overlay.operationReady', task.id, capsule)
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
