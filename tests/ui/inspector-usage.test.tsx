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

describe('Details: used in this session', () => {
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
    const usage = within(screen.getByTestId('details-usage'))
    const value = (name: string): Element | null | undefined => usage.getByText(name).closest('.details-row')?.querySelector('dd')
    expect(value('Time')).toHaveTextContent('of 30 min')
    expect(usage.getByText('Time').closest('.details-row')).toHaveAttribute('data-warn')
    expect(value('Screens sent')).toHaveTextContent('12')
    expect(value('Model requests')).toHaveTextContent('8')
    expect(value('Tokens')).toHaveTextContent('14.2K')
  })
})

describe('Details: steps', () => {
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
    expect(screen.getByRole('list', { name: 'open calculator' })).toBeInTheDocument()
    const later = screen.getByRole('list', { name: 'scroll down' })
    expect(within(later).getAllByRole('listitem')).toHaveLength(1)

    fireEvent.click(within(screen.getByRole('list', { name: 'open calculator' })).getByRole('button', { name: 'Retry' }))
    expect(sendText).toHaveBeenCalledWith('open calculator')
  })

  it('keeps the last steps in view, opens the earlier ones, and folds a section under its name', () => {
    useAppStore.setState({
      phase: 'acting',
      timeline: [
        { kind: 'user', id: 'u1', text: 'fill the form', at: 1 },
        ...Array.from({ length: 12 }, (_, i) => ({
          kind: 'action', id: `a${i}`, actionId: `a${i}`, action: { type: 'type', text: `field ${i}` }, status: 'done', mode: 'drive', at: i + 2
        }))
      ]
    } as never)
    render(
      <I18nProvider initialLocale="en">
        <Inspector />
      </I18nProvider>
    )
    const list = screen.getByRole('list', { name: 'Run steps' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(8)
    fireEvent.click(screen.getByRole('button', { name: '4 earlier steps' }))
    expect(within(list).getAllByRole('listitem')).toHaveLength(12)

    const head = within(screen.getByTestId('details-steps')).getByRole('button', { name: 'Steps' })
    expect(head).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(head)
    expect(head).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByTestId('details-steps').querySelector('.details-fold')).toHaveAttribute('inert')
    fireEvent.click(head)
  })
})
