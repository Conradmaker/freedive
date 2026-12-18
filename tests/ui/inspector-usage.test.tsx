// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Inspector } from '../../src/renderer/src/components/Inspector'
import { I18nProvider } from '../../src/renderer/src/i18n'
import { useAppStore } from '../../src/renderer/src/store/app-store'

afterEach(() => {
  cleanup()
  useAppStore.setState({ timeline: [], phase: 'idle', settings: undefined, budget: undefined, egress: undefined })
})

describe('Inspector usage meter (affectUI Usage Meter)', () => {
  it('shows the time against the session limit, then what was sent', () => {
    useAppStore.setState({
      phase: 'acting',
      settings: { sessionBudgetMinutes: 30 } as never,
      budget: { level: 'warn', stats: { elapsedMs: 24 * 60_000, frames: 12, requests: 8 } } as never,
      egress: { totalTokens: 14_200 } as never
    })
    render(
      <I18nProvider initialLocale="en">
        <Inspector />
      </I18nProvider>
    )
    const meter = within(screen.getByTestId('inspector-usage'))
    expect(meter.getByText('of 30 min')).toBeInTheDocument()
    expect(meter.getByText('Screens sent').nextSibling).toHaveTextContent('12')
    expect(meter.getByText('Model requests').nextSibling).toHaveTextContent('8')
    expect(meter.getByText('Tokens').nextSibling).toHaveTextContent('14.2K')
  })
})

describe('Inspector steps', () => {
  it('lists the steps of each request under its words, and retries a failed step with the request it belongs to', () => {
    const sendText = vi.fn(async () => true)
    const step = (id: string, status: 'done' | 'error', at: number) =>
      ({ kind: 'action', id, actionId: id, action: { type: 'click', x: 1, y: 2 }, status, mode: 'drive', at }) as const
    useAppStore.setState({
      phase: 'done',
      sendText,
      timeline: [
        { kind: 'user', id: 'u1', text: 'open calculator', at: 1 },
        step('a1', 'error', 2),
        { kind: 'user', id: 'u2', text: 'scroll down', at: 3 },
        step('a2', 'done', 4)
      ]
    } as never)
    render(
      <I18nProvider initialLocale="en">
        <Inspector />
      </I18nProvider>
    )
    fireEvent.click(screen.getByRole('tab', { name: 'Steps' }))
    expect(screen.getByRole('list', { name: 'open calculator' })).toBeInTheDocument()
    const later = screen.getByRole('list', { name: 'scroll down' })
    expect(within(later).getAllByRole('listitem')).toHaveLength(1)

    fireEvent.click(within(screen.getByRole('list', { name: 'open calculator' })).getByRole('button'))
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(sendText).toHaveBeenCalledWith('open calculator')
  })
})
