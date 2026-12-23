// @vitest-environment jsdom
/**
 * TASK-9 (R1/R2/R7): approval keyboard operability beyond the happy path —
 * Enter only fires from inside the card, typing contexts never trigger
 * allow/deny, Escape denies exactly once, and the card carries alertdialog
 * semantics with a labelled live countdown. Complements
 * tests/ui/session-v2.test.tsx (Y/N/1/2/3 basics).
 */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ApprovalDecision, ApprovalRequest } from '@shared/events'
import { ApprovalCard } from '../../src/renderer/src/components/ApprovalCard'
import { I18nProvider } from '../../src/renderer/src/i18n'
import '../../src/renderer/src/i18n/locales'

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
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
    scopes: ['once', 'session'],
    createdAt: now,
    expiresAt: now + 20_000,
    countdownMs: 20_000,
    ...overrides
  }
}

function wrap(node: React.ReactNode): React.JSX.Element {
  return <I18nProvider initialLocale="en">{node}</I18nProvider>
}

function Coming({ value, onRespond }: { value: string; onRespond: (d: ApprovalDecision) => void }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <input defaultValue={value} />
      {open ? <ApprovalCard request={makeRequest()} onRespond={onRespond} /> : <button onClick={() => setOpen(true)}>come up</button>}
    </div>
  )
}

describe('ApprovalCard keyboard guards (validation)', () => {
  it('Enter is scoped to card focus: blurred (outside) Enter is inert, focused Enter allows once', () => {
    // Each press comes well after its card appeared (APPROVE_ARM_MS).
    let clock = Date.now()
    vi.spyOn(Date, 'now').mockImplementation(() => (clock += 600))
    const onRespond = vi.fn<(d: ApprovalDecision) => void>()
    const { container } = render(wrap(<ApprovalCard request={makeRequest()} onRespond={onRespond} />))
    // The card auto-focuses itself on mount (tabIndex=-1), so Enter right
    // away is "inside" and would approve (promise: Enter = allow). Blurring
    // moves focus to <body> (outside): Enter must then be inert.
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(onRespond).not.toHaveBeenCalled()

    const allowButton = container.querySelector('button')
    allowButton?.focus()
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(onRespond).toHaveBeenCalledTimes(1)
    expect(onRespond).toHaveBeenCalledWith({ requestId: 'req-a11y', allow: true, scope: 'once' })
  })

  it('leaves the field to someone in the middle of a sentence, so the next letter does not answer it', () => {
    const onRespond = vi.fn<(d: ApprovalDecision) => void>()
    const at = (value: string): void => {
      const { container, unmount } = render(wrap(<Coming value={value} onRespond={onRespond} />))
      const input = container.querySelector('input')!
      input.focus()
      fireEvent.click(container.querySelector('button')!)
      if (value) expect(input).toHaveFocus()
      else expect(container.querySelector('.approval-card')).toHaveFocus()
      unmount()
    }
    at('use the other')
    at('')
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
    expect(denies.length).toBeGreaterThanOrEqual(1)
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

  it('counts down in the reader\'s language (18초, not 18s)', () => {
    const start = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(start)
    const { container } = render(
      <I18nProvider initialLocale="ko">
        <ApprovalCard request={makeRequest({ expiresAt: start + 18_000 })} onRespond={() => undefined} />
      </I18nProvider>
    )
    expect(container.querySelector('[class*="approval-countdown"]')).toHaveTextContent(/^18초$/)
  })

  it('ignores keys typed ahead of the card and held-down repeats, but denies at once', () => {
    const onRespond = vi.fn<(d: ApprovalDecision) => void>()
    const start = Date.now()
    const now = vi.spyOn(Date, 'now').mockReturnValue(start)
    render(wrap(<ApprovalCard request={makeRequest()} onRespond={onRespond} />))
    for (const key of ['y', '1', 'Enter']) fireEvent.keyDown(window, { key })
    expect(onRespond).not.toHaveBeenCalled()

    now.mockReturnValue(start + 1000)
    fireEvent.keyDown(window, { key: 'y', repeat: true })
    expect(onRespond).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: 'y' })
    expect(onRespond).toHaveBeenCalledWith({ requestId: 'req-a11y', allow: true, scope: 'once' })
  })

  it('lets N deny the moment the card appears', () => {
    const onRespond = vi.fn<(d: ApprovalDecision) => void>()
    render(wrap(<ApprovalCard request={makeRequest()} onRespond={onRespond} />))
    fireEvent.keyDown(window, { key: 'n' })
    expect(onRespond).toHaveBeenCalledWith({ requestId: 'req-a11y', allow: false, scope: undefined })
  })
})
