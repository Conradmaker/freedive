// @vitest-environment jsdom
/**
 * TASK-9 (R1/R2/R7): approval keyboard operability beyond the happy path —
 * Enter only fires from inside the card, typing contexts never trigger
 * allow/deny, Escape denies exactly once, and the card carries alertdialog
 * semantics with a labelled live countdown. Complements
 * tests/ui/session-v2.test.tsx (Y/N/1/2/3 basics).
 */
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ApprovalDecision, ApprovalRequest } from '@shared/events'
import { ApprovalCard } from '../../src/renderer/src/components/ApprovalCard'
import { I18nProvider } from '../../src/renderer/src/i18n'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function makeRequest(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  const now = Date.now()
  return {
    id: 'req-a11y',
    sessionId: 's1',
    action: { type: 'type', text: 'Hello' },
    risk: 'risky',
    reason: 'Typing outside session',
    preview: ['Types 5 characters'],
    scopes: ['once', 'session', 'always'],
    createdAt: now,
    expiresAt: now + 20_000,
    countdownMs: 20_000,
    ...overrides
  }
}

function wrap(node: React.ReactNode): React.JSX.Element {
  return <I18nProvider initialLocale="en">{node}</I18nProvider>
}

describe('ApprovalCard keyboard guards (validation)', () => {
  it('tracks the real approval deadline even while focused or hovered', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    const onRespond = vi.fn()
    const { getByRole, container } = render(wrap(<ApprovalCard request={makeRequest()} onRespond={onRespond} />))
    const dialog = getByRole('alertdialog')
    expect(dialog).toHaveFocus()
    fireEvent.mouseEnter(dialog)
    const timer = container.querySelector('.approval-countdown')
    act(() => { vi.advanceTimersByTime(12_000) })
    expect(timer).toHaveTextContent('8s')
    fireEvent.mouseLeave(dialog)
    act(() => { vi.advanceTimersByTime(8_160) })
    expect(timer).toHaveTextContent('0s')
    fireEvent.keyDown(window, { key: 'y' })
    expect(onRespond).not.toHaveBeenCalled()
  })

  it('keeps a replacement request open when the previous response timer expires', () => {
    const onRespond = vi.fn()
    const { rerender, container } = render(wrap(<ApprovalCard request={makeRequest()} onRespond={onRespond} />))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    fireEvent.keyDown(window, { key: 'y' })
    rerender(wrap(<ApprovalCard request={makeRequest({ id: 'next' })} onRespond={onRespond} />))
    act(() => { vi.advanceTimersByTime(1300) })
    expect(container.querySelector('[role="alertdialog"]')).toBeInTheDocument()
    expect(onRespond).toHaveBeenCalledTimes(1)
  })

  it('cancels pending response timers when the card unmounts', () => {
    const { unmount } = render(wrap(<ApprovalCard request={makeRequest()} onRespond={vi.fn()} />))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.keyDown(window, { key: 'Escape' })
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('Enter is scoped to card focus: blurred (outside) Enter is inert, focused Enter allows once', () => {
    const onRespond = vi.fn<(d: ApprovalDecision) => void>()
    const { container } = render(wrap(<ApprovalCard request={makeRequest()} onRespond={onRespond} />))
    // The card auto-focuses itself on mount (tabIndex=-1), so Enter right
    // away is "inside" and would approve (promise: Enter = allow). Blurring
    // moves focus to <body> (outside): Enter must then be inert.
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(onRespond).not.toHaveBeenCalled()

    container.querySelector<HTMLElement>('[role="alertdialog"]')!.focus()
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(onRespond).toHaveBeenCalledTimes(1)
    expect(onRespond).toHaveBeenCalledWith({ requestId: 'req-a11y', allow: true, scope: 'once' })
  })

  it('honors the focused Deny button when the user presses Tab and Enter', async () => {
    const user = userEvent.setup()
    const onRespond = vi.fn()
    const { container } = render(wrap(<ApprovalCard request={makeRequest()} onRespond={onRespond} />))
    await user.tab()
    expect(container.querySelector('button.deny')).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(onRespond).toHaveBeenCalledTimes(1)
    expect(onRespond).toHaveBeenCalledWith(expect.objectContaining({ requestId: 'req-a11y', allow: false }))
  })

  it.each(['ctrlKey', 'metaKey'])('keeps %s + Shift + Enter from approving a proposal or overriding Deny', modifier => {
    const onRespond = vi.fn()
    const chord = { key: 'Enter', [modifier]: true, shiftKey: true }
    const { container, rerender } = render(wrap(<ApprovalCard request={makeRequest()} onRespond={onRespond} />))
    const deny = container.querySelector<HTMLButtonElement>('button.deny')!
    deny.focus()
    fireEvent.keyDown(deny, chord)
    expect(onRespond).not.toHaveBeenCalled()
    const request = makeRequest({ id: 'proposed', mcpProposal: true, scopes: ['once'] })
    rerender(wrap(<ApprovalCard request={request} onRespond={onRespond} />))
    fireEvent.keyDown(window, chord)
    fireEvent.keyDown(window, { key: 'y', ctrlKey: true })
    expect(onRespond).not.toHaveBeenCalled()
  })

  it('limits proposal shortcuts to the focused review card', () => {
    const onRespond = vi.fn()
    const request = makeRequest({ mcpProposal: true, scopes: ['once'] })
    const { container, getByRole } = render(wrap(<ApprovalCard request={request} onRespond={onRespond} />))
    const card = getByRole('alertdialog')
    expect(card).toHaveTextContent(/completed actions remain/i)
    card.blur()
    fireEvent.keyDown(window, { key: 'y' })
    expect(onRespond).not.toHaveBeenCalled()
    expect(container.querySelector('button.allow')).toHaveAttribute('aria-keyshortcuts', 'y')
    card.focus()
    fireEvent.keyDown(card, { key: 'y' })
    expect(onRespond).toHaveBeenCalledExactlyOnceWith({ requestId: request.id, allow: true, scope: 'once' })
  })

  it('Y/N/1/2/3 are ignored while typing in an input (no accidental approval)', () => {
    const onRespond = vi.fn<(d: ApprovalDecision) => void>()
    render(
      wrap(
        <div>
          <input data-testid="composer" />
          <ApprovalCard request={makeRequest()} onRespond={onRespond} />
        </div>
      )
    )
    const input = document.querySelector('[data-testid="composer"]') as HTMLInputElement
    input.focus()
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true, shiftKey: true })
    for (const key of ['y', 'n', '1', '2', '3', 'Enter', 'Escape']) {
      fireEvent.keyDown(input, { key })
    }
    expect(onRespond).not.toHaveBeenCalled()
  })

  it('Escape denies, and repeated Escape does not double-respond', () => {
    const onRespond = vi.fn<(d: ApprovalDecision) => void>()
    render(wrap(<ApprovalCard request={makeRequest()} onRespond={onRespond} />))
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.keyDown(window, { key: 'Escape' })
    const denies = onRespond.mock.calls.filter(([d]) => d.allow === false)
    expect(denies).toHaveLength(1)
    expect(denies[0]![0]).toMatchObject({ requestId: 'req-a11y' })
  })

  it('destructive requests never expose session/always via buttons or keys 2/3', () => {
    const onRespond = vi.fn<(d: ApprovalDecision) => void>()
    const { container } = render(
      wrap(<ApprovalCard request={makeRequest({ risk: 'destructive', scopes: ['once'] })} onRespond={onRespond} />)
    )
    const labels = [...container.querySelectorAll('button')].map((b) => b.textContent ?? '')
    expect(labels.some((t) => /session/i.test(t))).toBe(false)
    expect(labels.some((t) => /always/i.test(t))).toBe(false)
    fireEvent.keyDown(window, { key: '2' })
    fireEvent.keyDown(window, { key: '3' })
    expect(onRespond).not.toHaveBeenCalled()
  })

  it('renders alertdialog semantics with labelled title/reason (non-modal inline card)', () => {
    const onRespond = vi.fn<(d: ApprovalDecision) => void>()
    const { container } = render(wrap(<ApprovalCard request={makeRequest()} onRespond={onRespond} />))
    const dialog = container.querySelector('[role="alertdialog"]')
    expect(dialog).not.toBeNull()
    // Inline (non-modal) approval surface: aria-modal="false" is correct —
    // the page behind stays interactive. The defect class to guard is a
    // MISSING dialog role/labels, not modality.
    expect(dialog).toHaveAttribute('aria-modal', 'false')
    expect(dialog).toHaveAttribute('aria-labelledby', 'approval-title-req-a11y')
    expect(dialog).toHaveAttribute('aria-describedby', 'approval-reason-req-a11y')
    // Countdown exposes an aria-label so it is announced without a live region.
    const countdown = container.querySelector('[class*="approval-countdown"]')
    expect(countdown?.getAttribute('aria-label')).toBeTruthy()
  })
})
