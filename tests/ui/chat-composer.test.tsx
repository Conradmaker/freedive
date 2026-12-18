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
    micIdle: false,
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
  it('says the mic closed itself after a quiet while', () => {
    useAppStore.setState({ micIdle: true })
    renderComposer()
    expect(screen.getByPlaceholderText('Mic off after 2 quiet minutes. Type here, or turn it back on…')).toBeInTheDocument()
  })

  it('picks when to ask from the toolbar', () => {
    renderComposer()
    const picker = screen.getByRole('combobox', { name: 'When to ask' })
    expect(picker).toHaveTextContent('Ask if risky')
    fireEvent.click(picker)
    fireEvent.click(screen.getByRole('option', { name: /Always ask/, hidden: true }))
    expect(setApprovalMode).toHaveBeenCalledWith('ask')
  })

  it('while listening, shows what was heard in grey with ✕ discard and ✓ done (affectUI dictation)', () => {
    const stopListening = vi.fn(async () => undefined)
    useAppStore.setState({
      phase: 'listening',
      micOn: true,
      micLevel: 0.4,
      partialTranscript: { role: 'user', text: 'scroll down to the', at: 1 },
      stopListening
    })
    renderComposer()
    expect(screen.getByTestId('composer-partial')).toHaveTextContent('scroll down to the')
    expect(screen.getByTestId('voice-trace').children).toHaveLength(16)
    expect(screen.queryByTestId('send-button')).toBeNull()
    expect(screen.getByTestId('mic-button')).toHaveAccessibleName('Done talking')
    fireEvent.click(screen.getByRole('button', { name: 'Discard (Esc)' }))
    expect(stopListening).toHaveBeenLastCalledWith(true)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(stopListening).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByTestId('mic-button'))
    expect(stopListening).toHaveBeenLastCalledWith()
  })

  it('does not offer Enter while a card holds the field', () => {
    useAppStore.setState({ phase: 'awaiting_approval' })
    const { container } = renderComposer()
    expect(screen.getByTestId('composer-input')).toBeDisabled()
    expect(screen.getByTestId('composer-input')).toHaveAttribute('placeholder', 'Waiting for your approval…')
    // The placeholder says why; no second note under the field.
    expect(container.querySelector('.composer-status')).toBeNull()
  })

  it('says the shortcut is taken instead of showing keys that do nothing (Opensky HOME-3)', () => {
    useAppStore.setState({ settings: { approvalMode: 'risky-only', hotkey: 'Control+Space', providerId: 'demo', hotkeyTaken: true } as never })
    const { container } = renderComposer()
    expect(screen.getByText('Shortcut used by another app. Change it in Settings.')).toBeInTheDocument()
    expect(container.querySelector('.composer-hints kbd, .composer-hints .kbd')?.textContent).not.toMatch(/Space|⌃/)
  })
})
