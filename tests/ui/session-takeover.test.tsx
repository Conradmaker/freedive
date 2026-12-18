// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __setBridgeForTests } from '../../src/renderer/src/bridge'
import { I18nProvider } from '../../src/renderer/src/i18n'
import { SessionScreen } from '../../src/renderer/src/screens/SessionScreen'
import { useAppStore } from '../../src/renderer/src/store/app-store'

const invoke = vi.fn(async () => undefined)

beforeEach(() => {
  invoke.mockClear()
  __setBridgeForTests({ kind: 'electron', invoke, onEvent: () => () => undefined } as never)
  useAppStore.setState({ initialized: true, phase: 'acting', timeline: [], pendingApproval: undefined, settings: { mode: 'drive', hotkey: 'Control+Space' } as never })
})

afterEach(() => {
  cleanup()
  __setBridgeForTests(undefined)
  useAppStore.setState({ phase: 'idle' })
})

const renderSession = () =>
  render(
    <I18nProvider initialLocale="en">
      <SessionScreen />
    </I18nProvider>
  )

describe('session header take over', () => {
  it('pauses while working and hands back once paused, with Stop beside it', () => {
    renderSession()
    fireEvent.click(screen.getByRole('button', { name: 'Take over' }))
    expect(invoke).toHaveBeenCalledWith('session.pause')

    act(() => useAppStore.setState({ phase: 'paused' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hand back' }))
    expect(invoke).toHaveBeenCalledWith('session.resume')
    expect(screen.getByTestId('stop-button')).toBeInTheDocument()
  })
})

describe('session header crumbs (affectUI AI Chat bar)', () => {
  it('reads "Session / the first request" once a task starts', () => {
    useAppStore.setState({
      timeline: [
        { kind: 'user', id: 'u1', text: 'Send the email', at: 1 },
        { kind: 'user', id: 'u2', text: 'Actually, just draft it', at: 2 }
      ]
    })
    const { container } = renderSession()
    expect(container.querySelector('.session-header')).toHaveTextContent(/^Session\/Send the email/)
    expect(container.querySelector('.session-task')).toHaveAttribute('title', 'Send the email')
  })
})

