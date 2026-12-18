// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatComposer } from '../../src/renderer/src/components/session/ChatComposer'
import { I18nProvider } from '../../src/renderer/src/i18n'
import { useAppStore } from '../../src/renderer/src/store/app-store'

const setApprovalMode = vi.fn(async () => undefined)

beforeEach(() => {
  setApprovalMode.mockClear()
  useAppStore.setState({
    phase: 'idle',
    timeline: [],
    pendingApproval: undefined,
    settings: { approvalMode: 'risky-only', hotkey: 'Control+Space', providerId: 'demo' } as never,
    setApprovalMode
  })
})

afterEach(() => cleanup())

const renderComposer = () =>
  render(
    <I18nProvider initialLocale="en">
      <ChatComposer />
    </I18nProvider>
  )

describe('ChatComposer (affectUI Chat Composer)', () => {
  it('picks when to ask from the toolbar', () => {
    renderComposer()
    const picker = screen.getByRole('combobox', { name: 'When to ask' })
    expect(picker).toHaveTextContent('Ask if risky')
    fireEvent.click(picker)
    fireEvent.click(screen.getByRole('option', { name: /Always ask/, hidden: true }))
    expect(setApprovalMode).toHaveBeenCalledWith('ask')
  })

  it('does not offer Enter while a card holds the field', () => {
    useAppStore.setState({ phase: 'awaiting_approval' })
    const { container } = renderComposer()
    expect(screen.getByTestId('composer-input')).toBeDisabled()
    expect(screen.getByTestId('composer-input')).toHaveAttribute('placeholder', 'Waiting for your approval…')
    // The placeholder says why; no second note under the field.
    expect(container.querySelector('.composer-status')).toBeNull()
  })
})
