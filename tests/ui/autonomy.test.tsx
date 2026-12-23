// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Action } from '../../src/shared/actions'
import { evaluateAction, type PolicyContext } from '../../src/main/core/safety-policy'
import { AutonomyDial } from '../../src/renderer/src/components/AutonomyDial'
import { I18nProvider } from '../../src/renderer/src/i18n'
import '../../src/renderer/src/i18n/locales'
import { asksFirst, AUTONOMY } from '../../src/renderer/src/lib/autonomy'

const click = (label: string): Action => ({ type: 'click', x: 1, y: 1, label })
const key = (keys: string): Action => ({ type: 'key', keys: [keys] })
/** What each row stands for, as the engine meets it. */
const MEANS: Record<(typeof AUTONOMY)[number]['id'], ReadonlyArray<readonly [Action, Partial<PolicyContext>?]>> = {
  click: [[click('Inbox')], [{ type: 'scroll', direction: 'down', amount: 3 }]],
  write: [[{ type: 'type', text: 'hello there' }, { writingField: true }], [key('delete'), { writingField: true }]],
  open: [[{ type: 'open-app', app: 'Calendar' }]],
  send: [[click('Send')], [key('enter'), { appKind: 'messenger' }]],
  terminal: [[{ type: 'type', text: 'ls -la', submit: true }, { appKind: 'terminal' }]],
  close: [[key('cmd+q')], [key('cmd+w')]],
  delete: [[click('Delete')], [click('Empty Trash')]],
  pay: [[click('Pay now')], [click('Place order')], [click('Sign document')]]
}
const ctx = (change: Partial<PolicyContext>): PolicyContext => ({
  approvalMode: 'risky-only', executionMode: 'drive', approved: new Set(), sessionApps: new Set(), sessionDomains: new Set(),
  secureFieldFocused: false, promptInjectionGuard: true, opensApps: true, appKind: 'other', ...change
})
const dial = (mode: 'ask' | 'risky-only' | 'full-access', onChange = vi.fn()) => {
  render(
    <I18nProvider initialLocale="en">
      <AutonomyDial mode={mode} onChange={onChange} />
    </I18nProvider>
  )
  return onChange
}

afterEach(cleanup)

describe('the list under When to ask', () => {
  it.each(AUTONOMY.map((row) => [row.id, row] as const))('says of "%s" what the engine does', (id, row) => {
    for (const approvalMode of ['ask', 'risky-only', 'full-access'] as const) {
      for (const [action, change] of MEANS[id]) {
        expect([approvalMode, evaluateAction(action, ctx({ ...change, approvalMode })).effect]).toEqual([approvalMode, asksFirst(row.asks, approvalMode) ? 'ask' : 'allow'])
      }
    }
  })

  it('moves rows between the two groups and locks what always asks', () => {
    dial('full-access')
    expect(within(screen.getByTestId('autonomyOwn')).getAllByRole('listitem')).toHaveLength(6)
    const asks = screen.getByTestId('autonomyAsks')
    expect(within(asks).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['Delete', 'Pay and sign'])
    expect(within(asks).getAllByLabelText('Always asks')).toHaveLength(2)
    cleanup()
    dial('ask')
    expect(screen.queryByTestId('autonomyOwn')).toBeNull()
  })

  it('changes with a click and with the arrow keys', () => {
    const onChange = dial('risky-only')
    fireEvent.click(screen.getByRole('radio', { name: 'Full access' }))
    expect(onChange).toHaveBeenLastCalledWith('full-access')
    fireEvent.keyDown(screen.getByRole('radiogroup'), { key: 'ArrowLeft' })
    expect(onChange).toHaveBeenLastCalledWith('ask')
  })
})
