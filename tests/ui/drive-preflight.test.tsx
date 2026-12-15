// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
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
  useSetupStore.setState({ statusesV2: {} })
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

describe('Drive preflight', () => {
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
