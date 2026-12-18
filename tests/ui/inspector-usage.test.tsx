// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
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
