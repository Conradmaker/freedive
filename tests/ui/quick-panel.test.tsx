// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApprovalRequest } from '@shared/events'
import { __setBridgeForTests } from '../../src/renderer/src/bridge'
import { I18nProvider } from '../../src/renderer/src/i18n'
import { QuickPanel } from '../../src/renderer/src/screens/QuickPanel'
import { useAppStore } from '../../src/renderer/src/store/app-store'

const invoke = vi.fn(async () => undefined)
const sendText = vi.fn(async () => true)
const startListening = vi.fn(async () => undefined)
const stopListening = vi.fn(async () => undefined)
const stopSession = vi.fn(async () => undefined)

const pendingApproval: ApprovalRequest = {
  id: 'req-panel-1',
  sessionId: 's1',
  action: { type: 'type', text: 'Thanks' },
  risk: 'risky',
  reason: 'Typing changes the content of the focused field',
  preview: ['Types 6 characters in Mail'],
  scopes: ['once', 'session'],
  createdAt: Date.now(),
  expiresAt: Date.now() + 20_000,
  countdownMs: 20_000
}

function renderPanel() {
  return render(
    <I18nProvider initialLocale="en">
      <QuickPanel />
    </I18nProvider>
  )
}

beforeEach(() => {
  invoke.mockClear()
  sendText.mockReset().mockResolvedValue(true)
  startListening.mockClear()
  stopListening.mockClear()
  stopSession.mockClear()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  __setBridgeForTests({
    kind: 'electron',
    invoke,
    onEvent: () => () => undefined
  } as never)
  useAppStore.setState({
    initialized: true,
    phase: 'idle',
    settings: { mode: 'dry-run' } as never,
    pendingApproval: undefined,
    partialTranscript: undefined,
    lastSummary: undefined,
    sendText,
    startListening,
    stopListening,
    stopSession
  })
})

afterEach(() => {
  cleanup()
  __setBridgeForTests(undefined)
  vi.restoreAllMocks()
})

describe('QuickPanel (D7)', () => {
  it('sends on Enter, clears the input, and hides on Escape', async () => {
    renderPanel()
    expect(screen.getByTestId('quick-panel-status')).toHaveTextContent('Idle')
    const input = screen.getByRole('textbox')
    const send = screen.getByRole('button', { name: 'Send' })
    expect(send).toBeDisabled()
    expect(screen.getByRole('button', { name: 'End' })).toBeDisabled()

    fireEvent.change(input, { target: { value: 'Send the email' } })
    expect(send).not.toBeDisabled()
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(sendText).toHaveBeenCalledWith('Send the email'))
    expect(input).toHaveValue('')

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(invoke).toHaveBeenCalledWith('panel.hide')
  })

  it('shows sending and error states with retry', async () => {
    let resolveSend: (value: boolean) => void = () => undefined
    sendText.mockReturnValueOnce(new Promise<boolean>((resolve) => (resolveSend = resolve)))
    renderPanel()
    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: 'Open Mail' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByText('Sending…')).toBeInTheDocument()
    resolveSend(true)
    await waitFor(() => expect(screen.getByTestId('quick-panel-status')).toHaveTextContent('Idle'))

    sendText.mockResolvedValueOnce(false)
    fireEvent.change(input, { target: { value: 'Retry me' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not send — try again')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(sendText).toHaveBeenCalledTimes(3))
  })

  it('mirrors the settings theme on the document root', () => {
    useAppStore.setState({ settings: { mode: 'dry-run', theme: 'dark' } as never })
    renderPanel()
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement).toHaveClass('dark')
  })

  it('shows the listening state on the orb and Talk button', () => {
    useAppStore.setState({ phase: 'listening' })
    renderPanel()
    expect(screen.getByTestId('quick-panel-status')).toHaveTextContent('Listening')
    const talk = screen.getByRole('button', { name: 'Stop' })
    expect(talk).toHaveAttribute('aria-pressed', 'true')
    expect(document.querySelector('.quick-panel-orb')).toHaveClass('is-listening')
    expect(screen.getByText('Listening — speak now')).toBeInTheDocument()
    fireEvent.click(talk)
    expect(stopListening).toHaveBeenCalled()
  })

  it('shows an approval badge with Open and disables Talk while waiting', () => {
    useAppStore.setState({ phase: 'awaiting_approval', pendingApproval })
    renderPanel()
    const pill = screen.getByTestId('quick-panel-status')
    expect(pill).toHaveTextContent('Approval waiting · 1')
    expect(pill).toHaveClass('is-warning')
    const open = screen.getByRole('button', { name: 'Open' })
    fireEvent.click(open)
    expect(invoke).toHaveBeenCalledWith('window.showMain')
    expect(screen.getByText('Waiting for your approval')).toBeInTheDocument()
    expect(screen.getByRole('textbox')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Talk' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'End' })).not.toBeDisabled()
  })
})
