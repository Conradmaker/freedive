// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS_V2 } from '@shared/settings-v2'
import type { PermissionStatus, SettingsView } from '@shared/bridge'
import { I18nProvider } from '../../src/renderer/src/i18n'
import { SessionScreen } from '../../src/renderer/src/screens/SessionScreen'
import { useAppStore } from '../../src/renderer/src/store/app-store'
import { useSetupStore } from '../../src/renderer/src/store/setup-store'

const settings: SettingsView = {
  theme: 'light',
  providerId: 'demo',
  model: 'scripted-v1',
  mode: 'dry-run',
  approvalMode: 'risky-only',
  actionSpeed: 'balanced',
  hotkey: 'Control+Space',
  pushToTalk: true,
  autoListen: false,
  captureFps: 2,
  captureMaxEdge: 1280,
  approvalCountdownSec: 20,
  ttsEnabled: true,
  onboardingComplete: true,
  localCommands: true,
  promptInjectionGuard: true,
  excludedApps: [],
  sessionBudgetMinutes: 30,
  warnAtPercent: 80,
  hasApiKey: false
}

function perm(kind: PermissionStatus['kind'], status: PermissionStatus['status']): PermissionStatus {
  return { kind, status, canRequest: status !== 'granted' }
}

function seed(granted: boolean): void {
  useAppStore.setState({
    phase: 'idle',
    timeline: [],
    pendingApproval: undefined,
    settings,
    micLevel: 0,
    initialized: true,
    ready: true,
    permissions: granted
      ? [perm('screen', 'granted'), perm('accessibility', 'granted'), perm('microphone', 'granted')]
      : [perm('screen', 'denied'), perm('accessibility', 'denied'), perm('microphone', 'granted')],
    screen: 'session'
  })
  useSetupStore.setState({ statusesV2: {}, settingsV2: undefined })
}

// jsdom lacks layout APIs the session screen touches on mount.
Element.prototype.scrollTo = vi.fn()
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: vi.fn(),
  removeListener: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  dispatchEvent: vi.fn(() => false)
})) as typeof window.matchMedia
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderScreen(): void {
  render(
    <I18nProvider initialLocale="en">
      <SessionScreen />
    </I18nProvider>
  )
}

describe('MCP drafts', () => {
  afterEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true)
  })

  it('distinguishes the microphone hold gesture from the listening shortcut', () => {
    seed(true)
    useAppStore.setState({ state: { platform: { os: 'windows' } } as never })
    renderScreen()
    expect(document.getElementById('composer-hint')).toHaveTextContent(/toggle listening/i)
    expect(screen.getByTestId('mic-button')).toHaveAccessibleName(/hold.*button.*Control\+Space.*toggle/i)
    expect(screen.getByRole('radio', { name: 'Ask each time' })).toHaveAttribute(
      'title', expect.stringMatching(/risky actions.*safe navigation/i)
    )
  })

  it('keeps a new message separate while a Windows action is active', () => {
    seed(true)
    const steer = vi.fn()
    const sendText = vi.fn()
    useAppStore.setState({ phase: 'acting', steer, sendText, state: { platform: { os: 'windows' } } as never })
    renderScreen()
    const box = screen.getByRole('textbox')
    fireEvent.change(box, { target: { value: 'message for later' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(steer).not.toHaveBeenCalled()
    expect(sendText).not.toHaveBeenCalled()
    expect(box).toHaveValue('message for later')
    expect(screen.getByText(/Press Esc to stop before sending/)).toBeInTheDocument()
    act(() => useAppStore.setState({ phase: 'done' }))
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(sendText).toHaveBeenCalledWith('message for later')
  })

  it('keeps the local draft while busy, after a mode change and after rejection', async () => {
    seed(true)
    const steer = vi.fn()
    const sendText = vi.fn()
    const sendProposal = vi.fn().mockResolvedValue(false)
    useAppStore.setState({ proposal: 'wait 100 ms', sessionId: 'one', steer, sendText, sendProposal })
    renderScreen()
    const box = screen.getByRole('textbox')
    fireEvent.click(screen.getByTestId('mcp-insert'))
    const enter = () => fireEvent.keyDown(box, { key: 'Enter' })
    act(() => useAppStore.setState({ phase: 'acting' }))
    enter()
    act(() => useAppStore.setState({ phase: 'listening' }))
    enter()
    act(() => useAppStore.setState({ phase: 'idle', settings: { ...settings, mode: 'drive' } }))
    enter()
    act(() => useAppStore.setState({ settings, sessionId: 'two' }))
    enter()
    expect(sendProposal).not.toHaveBeenCalled()
    expect(steer).not.toHaveBeenCalled()
    expect(box).toHaveValue('wait 100 ms')
    act(() => useAppStore.setState({ sessionId: 'one' }))
    fireEvent.change(box, { target: { value: 'ask a model' } })
    enter()
    await waitFor(() => expect(screen.getByTestId('mcp-local')).toHaveTextContent('Not sent'))
    expect(sendProposal).toHaveBeenCalledTimes(1)
    expect(sendText).not.toHaveBeenCalled()
    expect(box).toHaveValue('ask a model')
    fireEvent.change(box, { target: { value: '' } })
    fireEvent.change(box, { target: { value: 'my message' } })
    enter()
    expect(sendText).toHaveBeenCalledWith('my message')
  })

  it('lists every step and runs the reviewed sequence locally without replacing a typed draft', async () => {
    seed(true)
    const proposal = ['scroll up 1', 'wait 100 ms', 'scroll down 1']
    const sendProposal = vi.fn().mockResolvedValue(true)
    const sendText = vi.fn()
    useAppStore.setState({ proposal, sessionId: 'one', sendProposal, sendText })
    renderScreen()
    const box = screen.getByRole('textbox')
    fireEvent.change(box, { target: { value: 'save this' } })
    expect(screen.getAllByRole('listitem').map(item => item.textContent)).toEqual(proposal)
    expect(sendProposal).not.toHaveBeenCalled()
    act(() => useAppStore.setState({ phase: 'acting' }))
    expect(screen.getByTestId('mcp-run')).toBeDisabled()
    act(() => useAppStore.setState({ phase: 'done' }))
    fireEvent.click(screen.getByTestId('mcp-run'))
    await waitFor(() => expect(screen.queryByTestId('mcp-proposal')).toBeNull())
    expect(sendProposal).toHaveBeenCalledExactlyOnceWith(proposal, {
      sessionId: 'one', mode: 'dry-run', approvalMode: 'risky-only'
    })
    expect(box).toHaveValue('save this')
    expect(sendText).not.toHaveBeenCalled()
  })

  it('drops a pending proposal when starting a new session', async () => {
    seed(true)
    useAppStore.setState({ proposal: 'scroll up', sessionId: 'previous' })
    await useAppStore.getState().newSession()
    expect(useAppStore.getState().proposal).toBeUndefined()
    expect(useAppStore.getState().sessionId).toBeUndefined()
  })
})

describe('Drive preflight', () => {
  it('checks the active v2 provider even when the session still shows Demo', async () => {
    seed(true)
    const refreshPermissions = vi.fn(async () => undefined)
    useAppStore.setState({ refreshPermissions })
    useSetupStore.setState({
      settingsV2: { ...DEFAULT_SETTINGS_V2, providerId: 'cli-codex', providers: {} },
      statusesV2: {
        'cli-codex': { providerId: 'cli-codex', health: 'unauthenticated',
          checkedAt: 1, layers: { configured: true, connected: true, authenticated: false } }
      }
    })
    renderScreen()
    fireEvent.click(screen.getByRole('radio', { name: 'Drive' }))
    expect(await screen.findByTestId('drive-preflight')).toHaveTextContent('cli-codex')
    fireEvent.click(screen.getByRole('button', { name: /Check again/ }))
    await waitFor(() => expect(refreshPermissions).toHaveBeenCalled())
    expect(screen.getByTestId('drive-preflight')).toHaveTextContent('cli-codex')
    expect(screen.queryByText('Switch to Drive mode?')).toBeNull()
  })

  it('blocked: denied permissions show the blocker modal and Drive is not enabled', async () => {
    const setMode = vi.fn(async () => undefined)
    seed(false)
    useAppStore.setState({ setMode })
    renderScreen()
    fireEvent.click(screen.getByRole('radio', { name: 'Drive' }))
    const dialog = await screen.findByTestId('drive-preflight')
    expect(dialog).toHaveTextContent('Screen Recording is not granted')
    expect(dialog).toHaveTextContent('Accessibility is not granted')
    expect(screen.getByRole('button', { name: /Stay in Dry run/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Open System Settings/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Check again/ })).toBeInTheDocument()
    expect(setMode).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Stay in Dry run/ }))
    await waitFor(() => expect(screen.queryByTestId('drive-preflight')).toBeNull())
    expect(setMode).not.toHaveBeenCalled()
  })

  it('allowed: granted permissions show the existing confirm dialog', async () => {
    const setMode = vi.fn(async () => undefined)
    seed(true)
    useAppStore.setState({ setMode })
    renderScreen()
    fireEvent.click(screen.getByRole('radio', { name: 'Drive' }))
    expect(await screen.findByText('Switch to Drive mode?')).toBeInTheDocument()
    expect(screen.queryByTestId('drive-preflight')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Drive' }))
    expect(setMode).toHaveBeenCalledWith('drive')
  })
})
