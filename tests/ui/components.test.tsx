// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ApprovalDecision, ApprovalRequest } from '@shared/events'
import { APPROVE_ARM_MS, ApprovalCard } from '../../src/renderer/src/components/ApprovalCard'
import { Timeline } from '../../src/renderer/src/components/Timeline'
import { Badge, Button, Kbd, Segmented, Switch } from '../../src/renderer/src/components/ui'
import type { TimelineEntry } from '../../src/renderer/src/store/reducer'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/** A clock the test moves past the approval card's arming time. */
function fakeClock(): { advance: (ms: number) => void } {
  let now = 1_000_000
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  return { advance: (ms) => (now += ms) }
}

function makeRequest(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  const now = Date.now()
  return {
    id: 'req-1',
    sessionId: 's1',
    action: { type: 'type', text: 'Hello there' },
    risk: 'risky',
    reason: 'Typing in an app outside this session',
    preview: ['Click the message field', 'Types 11 characters'],
    scopes: ['once', 'session'],
    createdAt: now,
    expiresAt: now + 20_000,
    countdownMs: 20_000,
    ...overrides
  }
}

describe('ApprovalCard', () => {
  it('renders the action, reason, preview rows and a remember checkbox', () => {
    const onRespond = vi.fn<(decision: ApprovalDecision) => void>()
    render(<ApprovalCard request={makeRequest()} onRespond={onRespond} />)
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent('Approval needed')
    // A card comes up only for what is risky: a badge that says so on each one says nothing.
    expect(dialog).not.toHaveTextContent('Risky')
    expect(dialog).toHaveTextContent('Typing in an app outside this session')
    expect(dialog).toHaveTextContent('Click the message field')
    expect(dialog).toHaveTextContent('Types 11 characters')
    expect(screen.getByRole('button', { name: 'Deny' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Allow' })).toBeInTheDocument()
    // affectUI Approval Card: one checkbox remembers the choice instead of a button per scope.
    expect(screen.getByRole('checkbox', { name: 'Allow for session' })).not.toBeChecked()
  })

  it('reports the chosen decision and scope', () => {
    const clock = fakeClock()
    const onRespond = vi.fn<(decision: ApprovalDecision) => void>()
    render(<ApprovalCard request={makeRequest()} onRespond={onRespond} />)
    // A click as the card appears was meant for what was there before (Opensky ASK-9); Deny works at once.
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }))
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
    clock.advance(APPROVE_ARM_MS)
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Allow for session' }))
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }))
    expect(onRespond.mock.calls.map(([decision]) => decision)).toEqual([
      { requestId: 'req-1', allow: false, scope: undefined },
      { requestId: 'req-1', allow: true, scope: 'once' },
      { requestId: 'req-1', allow: true, scope: 'session' }
    ])
  })

  it('pins destructive actions to once and hides remembered scopes', () => {
    const clock = fakeClock()
    const onRespond = vi.fn<(decision: ApprovalDecision) => void>()
    render(
      <ApprovalCard
        request={makeRequest({ risk: 'destructive', scopes: ['once'], reason: 'Deletes text' })}
        onRespond={onRespond}
      />
    )
    expect(screen.getByText('Can’t undo')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByText('Asks every time')).toBeInTheDocument()
    clock.advance(APPROVE_ARM_MS)
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }))
    expect(onRespond).toHaveBeenCalledWith({ requestId: 'req-1', allow: true, scope: 'once' })
  })

  it('says on the button what happens, only in Freedive’s own words', () => {
    const named = (over: Partial<ApprovalRequest>): string | null => {
      const { container, unmount } = render(<ApprovalCard request={makeRequest(over)} onRespond={vi.fn()} />)
      const said = [...container.querySelectorAll('.approval-btn.allow span')].at(-1)?.textContent ?? null
      unmount()
      return said
    }
    expect(named({ reasonKey: 'hud.reasonClickDeletes', risk: 'destructive' })).toBe('Delete')
    expect(named({ action: { type: 'open-app', app: 'Calculator' } })).toBe('Open')
    // A page can name its button anything, and what a click may do is not known: both stay "Allow".
    expect(named({ reasonKey: 'hud.reasonClickSends', action: { type: 'click', x: 1, y: 1, label: 'Deny' } })).toBe('Allow')
    expect(named({ reasonKey: 'hud.reasonQuitClose' })).toBe('Allow')
  })

  it('uses the compact layout variant for the overlay HUD', () => {
    const { container } = render(
      <ApprovalCard request={makeRequest({ scopes: ['once', 'session'] })} onRespond={vi.fn()} compact />
    )
    expect(container.querySelector('.approval-card.approval-compact')).not.toBeNull()
    expect(screen.getByRole('checkbox', { name: 'Allow for session' })).toBeInTheDocument()
  })
})

describe('Timeline', () => {
  const entries: TimelineEntry[] = [
    { kind: 'user', id: 'u1', text: 'Send the email', at: 1 },
    { kind: 'assistant', id: 'a1', text: 'Drafting it now.', at: 2 },
    {
      kind: 'action',
      id: 'action-1',
      actionId: 'action-1',
      action: { type: 'click', x: 400, y: 300 },
      status: 'done',
      risk: 'safe',
      mode: 'dry-run',
      detail: 'Dry run: input not injected',
      at: 3
    },
    {
      kind: 'action',
      id: 'action-2',
      actionId: 'action-2',
      action: { type: 'key', keys: ['cmd', 'enter'] },
      status: 'awaiting-approval',
      risk: 'risky',
      mode: 'drive',
      at: 4
    },
    {
      kind: 'annotation',
      id: 'annotation-1',
      annotation: { kind: 'point', x: 1, y: 2, label: 'hidden' }
    },
    { kind: 'error', id: 'e1', text: 'Model timed out', at: 5, code: 'provider-error', recoverable: true },
    { kind: 'note', id: 'summary-6', text: 'Task finished.', at: 6 }
  ]

  it('renders every entry kind except annotations', () => {
    render(<Timeline entries={entries} />)
    expect(screen.getByTestId('timeline-user')).toHaveTextContent('Send the email')
    expect(screen.getByTestId('timeline-assistant')).toHaveTextContent('Drafting it now.')
    const cards = screen.getAllByTestId('action-card')
    expect(cards).toHaveLength(2)
    expect(cards[0]).toHaveAttribute('data-status', 'done')
    expect(cards[0]).toHaveAttribute('data-action-type', 'click')
    expect(cards[0]).toHaveTextContent('Rehearsal')
    expect(cards[0]).toHaveTextContent('Rehearsal: no input sent')
    expect(cards[0]).not.toHaveTextContent('Done')
    expect(cards[1]).toHaveAttribute('data-status', 'awaiting-approval')
    // The line above the steps and the card below say what it waits for; the row itself only marks it.
    expect(cards[1]).not.toHaveTextContent('Awaiting approval')
    expect(cards[1]).not.toHaveTextContent('Risky')
    expect(screen.getByTestId('timeline-error')).toHaveTextContent('Model timed out')
    expect(screen.getByText('Task finished.')).toBeInTheDocument()
    expect(screen.queryByText('hidden')).toBeNull()
  })

  it('offers to remember a mid-task correction, once', () => {
    const onRemember = vi.fn()
    const steered: TimelineEntry[] = [
      { kind: 'user', id: 'u1', text: 'Send the email', at: 1 },
      { kind: 'user', id: 'u2', text: 'Use my work account', at: 2 },
      { kind: 'note', id: 'summary-3', text: 'Sent.', at: 3 },
      { kind: 'user', id: 'u3', text: 'Scroll down', at: 4 },
      { kind: 'note', id: 'summary-4', text: 'Scrolled.', at: 5 }
    ]
    render(<Timeline entries={steered} onRemember={onRemember} />)
    const rows = screen.getAllByTestId('done-remember')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('Use my work account')
    fireEvent.click(screen.getByRole('button', { name: 'Remember for next time' }))
    expect(onRemember).toHaveBeenCalledWith('Use my work account')
    expect(screen.getByRole('button', { name: 'Saved to memory' })).toBeDisabled()
  })

  it('shows a reply once when the done card repeats it as the summary', () => {
    render(
      <Timeline
        entries={[
          { kind: 'user', id: 'u1', text: 'Archive it', at: 1 },
          { kind: 'assistant', id: 'a1', text: 'Archived the thread.', at: 2 },
          { kind: 'note', id: 'summary-3', text: 'Archived the thread.', at: 3 },
          { kind: 'user', id: 'u2', text: 'Star it', at: 4 },
          { kind: 'assistant', id: 'a2', text: 'Starring it now.', at: 5 },
          { kind: 'note', id: 'summary-6', text: 'Starred the thread.', at: 6 }
        ]}
      />
    )
    expect(screen.getAllByText('Archived the thread.')).toHaveLength(1)
    expect(screen.getByText('Starring it now.')).toBeInTheDocument()
    expect(screen.getByText('Starred the thread.')).toBeInTheDocument()
  })

  it('times each answer from its own request, not by the session clock', () => {
    const { container } = render(
      <Timeline
        entries={[
          { kind: 'user', id: 'u1', text: 'Archive it', at: 1_000 },
          { kind: 'note', id: 'summary-8000', text: 'Archived the thread.', at: 8_000 },
          { kind: 'user', id: 'u2', text: 'Star it', at: 20_000 },
          { kind: 'note', id: 'summary-22000', text: 'Starred the thread.', at: 22_000 }
        ]}
      />
    )
    expect([...container.querySelectorAll('.done-elapsed')].map((el) => el.textContent)).toEqual(['0:07', '0:02'])
  })

  it('gives a turn with steps its time once, on the steps line', () => {
    const { container } = render(
      <Timeline
        entries={[
          { kind: 'user', id: 'u1', text: 'Archive it', at: 1_000 },
          {
            kind: 'action',
            id: 'action-1',
            actionId: 'action-1',
            action: { type: 'click', x: 400, y: 300 },
            status: 'done',
            risk: 'safe',
            mode: 'drive',
            at: 7_000
          },
          { kind: 'note', id: 'summary-8000', text: 'Archived the thread.', at: 8_000 },
          { kind: 'user', id: 'u2', text: 'What is open?', at: 20_000 },
          { kind: 'note', id: 'summary-22000', text: 'Mail is open.', at: 22_000 }
        ]}
      />
    )
    expect(container.querySelectorAll('.think-time')).toHaveLength(1)
    expect([...container.querySelectorAll('.done-elapsed')].map((el) => el.textContent)).toEqual(['0:02'])
  })

  it('gives each answer Copy and Run again, and leaves out details already open', () => {
    render(
      <Timeline
        entries={[
          { kind: 'user', id: 'u1', text: 'scroll down', at: 1 },
          { kind: 'note', id: 'summary-2', text: 'Done.', at: 2 }
        ]}
      />
    )
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Run again' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /details/i })).toBeNull()
  })

  it('renders an empty log without crashing', () => {
    render(<Timeline entries={[]} />)
    expect(screen.getByRole('log')).toBeEmptyDOMElement()
  })
})

describe('ui primitives', () => {
  it('Segmented marks the active option and reports changes', () => {
    const onChange = vi.fn()
    render(
      <Segmented
        ariaLabel="Mode"
        value="dry-run"
        onChange={onChange}
        options={[
          { value: 'dry-run', label: 'Dry run' },
          { value: 'drive', label: 'Drive' }
        ]}
      />
    )
    const radios = screen.getAllByRole('radio')
    expect(radios[0]).toHaveAttribute('aria-checked', 'true')
    expect(radios[1]).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(radios[1]!)
    expect(onChange).toHaveBeenCalledWith('drive')
  })

  it('Switch toggles via keyboard-accessible button semantics', () => {
    const onChange = vi.fn()
    render(<Switch checked={false} onChange={onChange} label="Push to talk" description="Hold to speak" />)
    const control = screen.getByRole('switch', { name: 'Push to talk' })
    expect(control).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(control)
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('renders buttons, badges and keyboard hints', () => {
    const onClick = vi.fn()
    render(
      <div>
        <Button onClick={onClick}>Send</Button>
        <Badge tone="danger">Risky</Badge>
        <Kbd>⌘K</Kbd>
      </div>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Risky')).toBeInTheDocument()
    expect(screen.getByText('⌘K')).toBeInTheDocument()
  })
})
