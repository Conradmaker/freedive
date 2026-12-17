// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ActionGroup } from '../../src/renderer/src/components/session/ActionGroup'
import { I18nProvider } from '../../src/renderer/src/i18n'

const steps = (count: number, lastStatus: string) =>
  Array.from({ length: count }, (_, i) => ({
    kind: 'action',
    id: `a${i}`,
    actionId: `a${i}`,
    action: { type: 'key', keys: [`F${i + 1}`] },
    status: i === count - 1 ? lastStatus : 'done',
    at: i
  })) as never

const group = (items: never) =>
  render(
    <I18nProvider initialLocale="en">
      <ActionGroup items={items} />
    </I18nProvider>
  )

afterEach(cleanup)

describe('action group while running', () => {
  it('keeps the latest three steps in view and folds the rest', () => {
    group(steps(7, 'executing'))
    expect(screen.getAllByTestId('action-card')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: '4 earlier steps' }))
    expect(screen.getAllByTestId('action-card')).toHaveLength(7)
  })

  it('shows every step once the turn is over', () => {
    group(steps(7, 'done'))
    expect(screen.queryByText(/earlier steps/)).toBeNull()
    expect(screen.getAllByTestId('action-card')).toHaveLength(7)
  })
})
