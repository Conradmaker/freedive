// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DoctorReportV2, PermissionStatus, SettingsView } from '@shared/bridge'
import type { ProviderDescriptor } from '@shared/provider'
import type { ProviderStatusV2 } from '@shared/provider-status'
import { DEFAULT_SETTINGS_V2, type SettingsViewV2 } from '@shared/settings-v2'
import { __setBridgeForTests } from '../../src/renderer/src/bridge'
import { parseLocalCommand } from '../../src/main/core/local-commands'
import { I18nProvider, translate } from '../../src/renderer/src/i18n'
import '../../src/renderer/src/i18n/locales'
import { ReadinessBar } from '../../src/renderer/src/components/ReadinessBar'
import { DoctorScreen } from '../../src/renderer/src/screens/DoctorScreen'
import { OnboardingScreen } from '../../src/renderer/src/screens/OnboardingScreen'
import { ProvidersScreen } from '../../src/renderer/src/screens/ProvidersScreen'
import { SettingsNav, SettingsScreen } from '../../src/renderer/src/screens/SettingsScreen'
import { useAppStore } from '../../src/renderer/src/store/app-store'
import { useSetupStore } from '../../src/renderer/src/store/setup-store'

/** Settings as the app shows it: the sidebar nav beside the page. */
function SettingsPage(): React.JSX.Element {
  return (
    <>
      <SettingsNav />
      <SettingsScreen />
    </>
  )
}

const settingsV1: SettingsView = {
  theme: 'system',
  reducedMotion: 'system',
  locale: 'auto',
  providerId: 'demo',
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
  onboardingComplete: false,
  localCommands: true,
  promptInjectionGuard: true,
  excludedApps: ['Freedive'],
  sessionBudgetMinutes: 30,
  warnAtPercent: 80,
  hasApiKey: false
}

const providers: ProviderDescriptor[] = [
  {
    id: 'demo',
    label: 'Demo',
    kind: 'demo',
    transport: 'offline',
    description: 'Scripted offline demo',
    capabilities: { requiresApiKey: false, requiresCli: false, vision: false, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: false, tools: false }
  },
  {
    id: 'openai',
    label: 'OpenAI',
    kind: 'turn',
    transport: 'http',
    description: 'OpenAI API',
    defaultModel: 'gpt-test',
    models: ['gpt-test', 'gpt-other'],
    capabilities: { requiresApiKey: true, requiresCli: false, vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false }
  },
  {
    id: 'openai-compatible',
    label: 'OpenAI-compatible',
    kind: 'turn',
    transport: 'http',
    description: 'Local endpoint',
    capabilities: { requiresApiKey: false, requiresCli: false, vision: true, streaming: true, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false }
  },
  {
    id: 'cli-codex',
    label: 'Codex CLI',
    kind: 'cli',
    transport: 'cli',
    description: 'ChatGPT subscription CLI',
    capabilities: { requiresApiKey: false, requiresCli: true, vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false }
  }
]

const granted: PermissionStatus[] = [
  { kind: 'screen', status: 'granted', canRequest: false },
  { kind: 'accessibility', status: 'granted', canRequest: false },
  { kind: 'microphone', status: 'granted', canRequest: false }
]

const deniedScreen: PermissionStatus[] = [
  { kind: 'screen', status: 'denied', canRequest: true, settingsHint: 'System Settings → Privacy → Screen Recording' },
  { kind: 'accessibility', status: 'not-determined', canRequest: true },
  { kind: 'microphone', status: 'granted', canRequest: false }
]

function statusV2(providerId: string, overrides: Partial<ProviderStatusV2> = {}): ProviderStatusV2 {
  return {
    providerId,
    health: 'ready',
    layers: { configured: true, connected: true, authenticated: true },
    checkedAt: 1_700_000_000_000,
    ...overrides
  }
}

function wrap(node: React.ReactNode): React.JSX.Element {
  return <I18nProvider initialLocale="en">{node}</I18nProvider>
}

function wrapKo(node: React.ReactNode): React.JSX.Element {
  return <I18nProvider initialLocale="ko">{node}</I18nProvider>
}

// Capture the real setup-store actions once; individual tests swap them via
// setState, so beforeEach restores them to keep tests order-independent.
const realSetupActions = { ...useSetupStore.getState() }
const realAppActions = { ...useAppStore.getState() }

beforeEach(() => {
  __setBridgeForTests(undefined)
  useSetupStore.setState(realSetupActions)
  useAppStore.setState({
    settings: settingsV1,
    providers,
    statuses: {},
    permissions: granted,
    screen: 'session',
    bridgeKind: 'electron',
    providerFocusId: undefined,
    toasts: [],
    state: undefined,
    setScreen: realAppActions.setScreen,
    dismissOnboarding: realAppActions.dismissOnboarding
  })
  useSetupStore.setState({
    settingsV2: { ...DEFAULT_SETTINGS_V2, providers: {}, model: undefined },
    statusesV2: {},
    doctorV2: undefined,
    doctorV2Running: false,
    settingsWarnings: []
  })
})

afterEach(() => {
  cleanup()
  __setBridgeForTests(undefined)
})

describe('OnboardingScreen (Skydive-style first run)', () => {
  it('shows three rows with live status and Start finishes via dismissOnboarding', async () => {
    const dismiss = vi.fn(async () => undefined)
    useAppStore.setState({ dismissOnboarding: dismiss, refreshPermissions: vi.fn(async () => undefined) })
    render(wrap(<OnboardingScreen />))
    expect(screen.getByRole('heading', { name: 'Set up Freedive' })).toBeInTheDocument()
    expect(screen.getByTestId('onboarding-permission-summary')).toHaveClass('is-done')
    expect(screen.getByTestId('onboarding-provider-summary')).toHaveTextContent('Demo for now')
    expect(screen.getByTestId('onboarding-provider-summary')).not.toHaveClass('is-done')
    expect(screen.getByText('1/3')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('onboarding-start'))
    await waitFor(() => expect(dismiss).toHaveBeenCalled())
  })

  it('Connect opens Providers; a ready provider checks the brain row', async () => {
    useSetupStore.setState({
      settingsV2: { ...DEFAULT_SETTINGS_V2, providers: {}, model: undefined, providerId: 'cli-codex' },
      statusesV2: { 'cli-codex': statusV2('cli-codex', { health: 'ready' }) },
      refreshStatusesV2: vi.fn(async () => undefined)
    })
    useAppStore.setState({ refreshPermissions: vi.fn(async () => undefined) })
    render(wrap(<OnboardingScreen />))
    const row = screen.getByTestId('onboarding-provider-summary')
    expect(row).toHaveClass('is-done')
    expect(row).not.toHaveTextContent('cli-codex')
    fireEvent.click(screen.getByTestId('onboarding-choose-provider'))
    expect(useAppStore.getState().screen).toBe('providers')
  })

  it('missing permissions: names them, denied opens System Settings', () => {
    const openPermissionSettings = vi.fn(async () => undefined)
    useAppStore.setState({ permissions: deniedScreen, refreshPermissions: vi.fn(async () => undefined) })
    useSetupStore.setState({ openPermissionSettings, refreshStatusesV2: vi.fn(async () => undefined) })
    render(wrap(<OnboardingScreen />))
    const row = screen.getByTestId('onboarding-permission-summary')
    expect(row).not.toHaveClass('is-done')
    expect(row).toHaveTextContent('Still needed: Screen Recording, Accessibility')
    fireEvent.click(screen.getByTestId('onboarding-open-settings'))
    expect(openPermissionSettings).toHaveBeenCalledWith('screen')
  })

  it('Try it opens the panel and checks the shortcut row', () => {
    const invoke = vi.fn(async () => undefined)
    __setBridgeForTests({ kind: 'electron', invoke, onEvent: () => () => undefined } as never)
    useAppStore.setState({ refreshPermissions: vi.fn(async () => undefined) })
    useSetupStore.setState({ refreshStatusesV2: vi.fn(async () => undefined) })
    render(wrap(<OnboardingScreen />))
    fireEvent.click(screen.getByTestId('onboarding-try'))
    expect(invoke).toHaveBeenCalledWith('panel.show')
    expect(screen.getByTestId('onboarding-shortcut')).toHaveClass('is-done')
    // No brain yet: the demo rehearses a scroll so the loop shows with nothing at stake.
    expect(invoke).toHaveBeenCalledWith('session.start', { text: 'scroll down' })
    // In every language it is the instant scroll, with no model to wait for.
    for (const locale of ['en', 'ko', 'ja', 'zh', 'hi'] as const) {
      const request = translate(locale, 'onboarding', 'tryRequest')
      expect(parseLocalCommand(request, { platform: 'darwin' })?.actions[0], request).toMatchObject({ type: 'scroll', direction: 'down' })
    }
  })

  it('with a real brain connected, Try it only opens the panel: nothing runs on screen unasked', () => {
    const invoke = vi.fn(async () => undefined)
    __setBridgeForTests({ kind: 'electron', invoke, onEvent: () => () => undefined } as never)
    useAppStore.setState({ refreshPermissions: vi.fn(async () => undefined) })
    useSetupStore.setState({
      refreshStatusesV2: vi.fn(async () => undefined),
      settingsV2: { ...DEFAULT_SETTINGS_V2, providers: {}, model: undefined, providerId: 'cli-codex' },
      statusesV2: { 'cli-codex': statusV2('cli-codex', { health: 'ready' }) }
    })
    render(wrap(<OnboardingScreen />))
    fireEvent.click(screen.getByTestId('onboarding-try'))
    expect(invoke).toHaveBeenCalledWith('panel.show')
    expect(invoke).not.toHaveBeenCalledWith('session.start', expect.anything())
  })

  it('Settings "Show onboarding again" reopens the wizard, and finishing it closes back to session (TASK-17 regression)', async () => {
    // Start onboarded in both views, wired through the real stores against a
    // fake bridge so v1/v2 writes must stay consistent end to end.
    const persisted = { v1: { ...settingsV1, onboardingComplete: true }, v2OnboardingComplete: true }
    const fakeBridge = {
      kind: 'studio' as const,
      onEvent: () => () => undefined,
      invoke: async (channel: string, arg?: unknown) => {
        if (channel === 'settings.update') {
          const patch = (arg ?? {}) as { onboardingComplete?: boolean }
          if (typeof patch.onboardingComplete === 'boolean') {
            persisted.v1.onboardingComplete = patch.onboardingComplete
            persisted.v2OnboardingComplete = patch.onboardingComplete
          }
          return { ...persisted.v1 }
        }
        if (channel === 'settings.updateV2') {
          const patch = (arg ?? {}) as { onboardingComplete?: boolean }
          if (typeof patch.onboardingComplete === 'boolean') {
            persisted.v2OnboardingComplete = patch.onboardingComplete
            persisted.v1.onboardingComplete = patch.onboardingComplete
          }
          return { ...DEFAULT_SETTINGS_V2, providers: {}, model: undefined, onboardingComplete: persisted.v2OnboardingComplete }
        }
        return undefined
      }
    }
    __setBridgeForTests(fakeBridge as never)
    useAppStore.setState({
      settings: { ...settingsV1, onboardingComplete: true },
      permissions: granted,
      screen: 'settings',
      state: {
        version: 'test',
        platform: {
          os: 'macos',
          arch: 'arm64',
          release: 'test',
          inputDriver: 'test-driver',
          captureDriver: 'test-capture',
          displays: [],
          capabilities: { voice: true, localStt: true, tts: true, accessibility: true, passwordFieldDetection: false }
        },
        phase: 'idle',
        mode: 'dry-run',
        approvalMode: 'risky-only',
        providerId: 'demo',
        onboardingComplete: true,
        settings: { ...settingsV1, onboardingComplete: true }
      } as never
    })
    useSetupStore.setState({
      settingsV2: { ...DEFAULT_SETTINGS_V2, providers: {}, model: undefined, onboardingComplete: true },
      settingsV2Hydrated: true
    })

    render(wrap(<SettingsPage />))
    // The button lives on the Advanced section (default is General).
    fireEvent.click(screen.getByRole('button', { name: /^Advanced$/ }))
    fireEvent.click(screen.getByRole('button', { name: /Show onboarding again/ }))

    await waitFor(() => {
      expect(useSetupStore.getState().settingsV2?.onboardingComplete).toBe(false)
      expect(useAppStore.getState().settings?.onboardingComplete).toBe(false)
      expect(useAppStore.getState().screen).toBe('session')
    })

    // Finishing onboarding (real dismissOnboarding) must close the wizard:
    // both views flip back to complete so the App gate stays closed.
    // (Earlier tests replace dismissOnboarding with a vi.fn stub; restore the
    // real implementation captured before this file's store mutations.)
    useAppStore.setState({ dismissOnboarding: realAppActions.dismissOnboarding })
    await useAppStore.getState().dismissOnboarding()
    await waitFor(() => {
      expect(useSetupStore.getState().settingsV2?.onboardingComplete).toBe(true)
      expect(useAppStore.getState().settings?.onboardingComplete).toBe(true)
    })
  })
})

describe('ReadinessBar + drive preflight', () => {
  it('renders denied permissions with actions and the active provider state', () => {
    useAppStore.setState({ permissions: deniedScreen })
    useSetupStore.setState({
      statusesV2: {
        demo: statusV2('demo', {
          health: 'not-configured',
          layers: { configured: false, connected: null, authenticated: null }
        })
      }
    })
    render(wrap(<ReadinessBar />))
    const bar = screen.getByTestId('readiness-bar')
    expect(screen.getByText('Some permissions still need attention')).toBeInTheDocument()
    // One denied permission reads in the singular, not "permission(s)".
    expect(screen.getByTestId('readiness-permission-summary')).toHaveTextContent(/^1 permission needs attention/)
    expect(bar).toHaveTextContent('Screen Recording')
    expect(screen.getAllByRole('button', { name: /Open System Settings/ }).length).toBeGreaterThan(0)
    expect(bar).toHaveTextContent('Rehearsal')
    expect(bar).toHaveTextContent('Ctrl')
  })
})

describe('ProvidersScreen', () => {
  it('groups providers, shows 3-layer pills and saves a key write-only with honest feedback', async () => {
    const updateSettingsV2 = vi.fn(async () => ({ warnings: [] as string[] }))
    const checkProviderV2 = vi.fn(async (id: string) => statusV2(id))
    render(wrap(<ProvidersScreen />))
    expect(screen.getAllByText('Demo').length).toBeGreaterThan(0)
    expect(screen.getByRole('radio', { name: 'API keys' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'API keys' })).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('provider-openai').querySelector('.provider-select')!)
    useSetupStore.setState({ updateSettingsV2, checkProviderV2 })
    expect(screen.getByTestId('api-key-input')).toBeInTheDocument()
    fireEvent.change(screen.getByTestId('api-key-input'), { target: { value: 'sk-new' } })
    fireEvent.click(screen.getByRole('button', { name: /Save key/ }))
    await waitFor(() => expect(updateSettingsV2).toHaveBeenCalled())
    const call = (updateSettingsV2.mock.calls.at(-1) as unknown[] | undefined)?.[0] as {
      apiKey?: string
      providerId?: string
      provider?: { providerId?: string }
    }
    expect(call.apiKey).toBe('sk-new')
    expect(call.provider?.providerId).toBe('openai')
    expect(call.providerId).toBeUndefined()
    await waitFor(() => expect(useAppStore.getState().toasts.some((t) => t.tone === 'success')).toBe(true))
  })

  it('names the brain in use and its model above the list', () => {
    render(wrap(<ProvidersScreen />))
    const inUse = screen.getByTestId('provider-in-use')
    expect(inUse).toHaveTextContent('In use')
    expect(inUse).toHaveTextContent('Demo')
    expect(inUse).toHaveTextContent('Not set up')
  })

  it('unknown health shows "Not checked yet", not "Not set up"', () => {
    useAppStore.setState({ settings: { ...settingsV1, providerId: 'openai' } })
    useSetupStore.setState({
      settingsV2: undefined,
      statusesV2: {
        openai: statusV2('openai', {
          health: 'unknown',
          layers: { configured: true, connected: null, authenticated: null }
        })
      }
    })
    render(wrap(<ReadinessBar />))
    const bar = screen.getByTestId('readiness-bar')
    expect(bar).toHaveTextContent('Not checked yet')
    expect(bar).not.toHaveTextContent('Not set up')

    cleanup()
    render(wrap(<ProvidersScreen />))
    expect(screen.getAllByText('Not checked yet').length).toBeGreaterThan(0)
  })

  it('a shortcut another app holds is one click from the shortcut field (Opensky HOME-3, FIX-1)', () => {
    const settings = useAppStore.getState().settings
    useAppStore.setState({ screen: 'session', settings: { ...settings!, hotkeyTaken: true } })
    render(wrap(<ReadinessBar />))
    expect(screen.getByTestId('readiness-bar')).not.toHaveTextContent('Ctrl')
    fireEvent.click(screen.getByRole('button', { name: 'Shortcut used by another app. Change it in Settings.' }))
    expect(useAppStore.getState().screen).toBe('settings')
    useAppStore.setState({ settings })
  })

  it('summary counts real problems, not providers that are simply not set up', () => {
    useSetupStore.setState({
      statusesV2: {
        'cli-codex': statusV2('cli-codex', { health: 'ready' }),
        openai: statusV2('openai', { health: 'not-configured' })
      }
    })
    render(wrap(<ProvidersScreen />))
    expect(screen.getByTestId('providers-summary')).toHaveTextContent('1 ready')
    expect(screen.getByTestId('providers-summary')).not.toHaveTextContent('attention')
  })

  it('compatible provider exposes required baseUrl; CLI provider exposes path + browse', async () => {
    useSetupStore.setState({ statusesV2: { 'cli-codex': statusV2('cli-codex') } })
    render(wrap(<ProvidersScreen />))

    fireEvent.click(screen.getByTestId('provider-openai-compatible').querySelector('.provider-select')!)
    expect(screen.getByTestId('base-url-input')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('provider-cli-codex').querySelector('.provider-select')!)
    expect(screen.getByTestId('cli-path-input')).toBeInTheDocument()
  })

  it('goal cards recommend a brain: a ready subscription CLI, local, or live', () => {
    useSetupStore.setState({ statusesV2: { 'cli-claude': statusV2('cli-claude', { health: 'ready' }) } })
    render(wrap(<ProvidersScreen />))
    expect(screen.getByTestId('provider-goal-Plan')).toHaveTextContent('cli-claude')
    fireEvent.click(screen.getByTestId('provider-goal-Local'))
    expect(screen.getByTestId('base-url-input')).toBeInTheDocument()
    fireEvent.change(screen.getByTestId('provider-search-input'), { target: { value: 'gem' } })
    expect(screen.queryByTestId('provider-goals')).toBeNull()
  })
})

describe('ProvidersScreen search and drawer', () => {
  it('filters by query and category, and clears an empty result back to all providers', () => {
    render(wrap(<ProvidersScreen />))
    expect(screen.getByTestId('provider-demo')).toBeInTheDocument()
    expect(screen.getByTestId('provider-openai')).toBeInTheDocument()

    const search = screen.getByTestId('provider-search-input')
    fireEvent.change(search, { target: { value: 'codex' } })
    expect(screen.getByTestId('provider-cli-codex')).toBeInTheDocument()
    expect(screen.queryByTestId('provider-demo')).toBeNull()

    fireEvent.click(screen.getByRole('radio', { name: 'API keys' }))
    expect(screen.getByTestId('providers-empty')).toHaveTextContent('No providers match')
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(screen.getByTestId('provider-demo')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'API keys' }))
    expect(screen.getByTestId('provider-openai')).toBeInTheDocument()
    expect(screen.getByTestId('provider-openai-compatible')).toBeInTheDocument()
    expect(screen.queryByTestId('provider-demo')).toBeNull()
    expect(screen.queryByTestId('provider-cli-codex')).toBeNull()
  })

  it('opens the detail drawer below 1440px, traps focus, and returns focus on Escape', async () => {
    const originalMatchMedia = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false)
    })) as typeof window.matchMedia
    try {
      render(wrap(<ProvidersScreen />))
      expect(document.querySelector('.provider-detail-wrap')).toBeNull()
      const opener = screen.getByTestId('provider-openai').querySelector<HTMLButtonElement>('.provider-select')!
      fireEvent.click(opener)
      const drawer = await screen.findByRole('dialog', { name: 'OpenAI (API key)' })
      expect(drawer).toHaveClass('provider-detail-wrap', 'is-drawer')
      expect(document.querySelector('.provider-drawer-scrim')).not.toBeNull()
      await waitFor(() => expect(document.activeElement).toBe(drawer.querySelector('.provider-detail-close')))

      fireEvent.keyDown(window, { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(document.activeElement).toBe(opener)
    } finally {
      window.matchMedia = originalMatchMedia
    }
  })
})

describe('ProvidersScreen connection state', () => {
  it('shows structured key-save failures inline without claiming success', async () => {
    const updateSettingsV2 = vi.fn(async () => ({
      warnings: [{ code: 'key-storage-unsafe' as const, messageKey: 'providers.keyStorageUnsafe' }],
      apiKey: { saved: false, reason: 'secure-storage-unavailable' as const }
    }))
    useSetupStore.setState({ refreshStatusesV2: vi.fn(async () => undefined), refreshSettingsV2: vi.fn(async () => undefined) })
    render(wrap(<ProvidersScreen />))
    fireEvent.click(screen.getByTestId('provider-openai').querySelector('.provider-select')!)
    useSetupStore.setState({ updateSettingsV2 })
    fireEvent.change(screen.getByTestId('api-key-input'), { target: { value: 'sk-new' } })
    fireEvent.click(screen.getByRole('button', { name: /Save key/ }))
    await waitFor(() => expect(screen.getByTestId('key-save-error')).toBeInTheDocument())
    expect(screen.getByTestId('key-save-error')).toHaveTextContent(/secure storage/i)
    expect(screen.getByTestId('key-warnings')).toHaveTextContent(/refused to store the key/i)
    expect(useAppStore.getState().toasts.some((toast) => toast.tone === 'success')).toBe(false)
  })

  it('localizes the password reveal control and replace-key placeholder in Korean', async () => {
    useSetupStore.setState({
      settingsV2: {
        ...DEFAULT_SETTINGS_V2,
        providerId: 'openai',
        providers: {},
        apiKeyStored: { openai: true }
      },
      refreshSettingsV2: vi.fn(async () => undefined),
      refreshStatusesV2: vi.fn(async () => undefined)
    })
    useAppStore.setState({ providerFocusId: 'openai' })
    render(wrapKo(<ProvidersScreen />))
    const input = await screen.findByTestId('api-key-input')
    expect(input).toHaveAttribute('placeholder', expect.stringContaining('키 교체'))
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 표시' }))
    expect(screen.getByRole('button', { name: '비밀번호 숨기기' })).toBeInTheDocument()
  })

  it('shows env key source and stored-over-env hints', () => {
    useAppStore.setState({ settings: { ...settingsV1, providerId: 'openai' } })
    useSetupStore.setState({
      settingsV2: {
        ...DEFAULT_SETTINGS_V2,
        providerId: 'openai',
        providers: {},
        providerKeySource: { openai: { stored: false, envVar: 'OPENAI_API_KEY', active: 'env' } }
      },
      statusesV2: { openai: statusV2('openai', { health: 'unauthenticated', layers: { configured: true, connected: true, authenticated: false } }) }
    })
    useSetupStore.setState({ refreshStatusesV2: vi.fn(async () => undefined), refreshSettingsV2: vi.fn(async () => undefined) })
    render(wrap(<ProvidersScreen />))
    expect(screen.getAllByText('Using OPENAI_API_KEY from environment').length).toBeGreaterThan(0)
    expect(screen.getByText(/Environment fallback: OPENAI_API_KEY/)).toBeInTheDocument()

    cleanup()
    useSetupStore.setState({
      settingsV2: {
        ...DEFAULT_SETTINGS_V2,
        providerId: 'openai',
        providers: {},
        providerKeySource: { openai: { stored: true, active: 'stored' } },
        apiKeyStored: { openai: true }
      }
    })
    render(wrap(<ProvidersScreen />))
    expect(screen.getAllByText('Stored in OS keychain').length).toBeGreaterThan(0)
    expect(screen.getByText(/The saved key is used instead of the environment variable/)).toBeInTheDocument()
  })

  it('unverified CLI requires confirmation before activation', async () => {
    const updateSettingsV2 = vi.fn(async () => ({ warnings: [] }))
    useSetupStore.setState({
      settingsV2: { ...DEFAULT_SETTINGS_V2, providerId: 'demo', providers: {} },
      statusesV2: {
        'cli-codex': statusV2('cli-codex', {
          health: 'unverified',
          layers: { configured: true, connected: true, authenticated: null },
          detailKey: 'errors.cliAuthUnverified',
          version: '0.172.0',
          resolvedPath: '/usr/local/bin/codex'
        })
      }
    })
    useSetupStore.setState({ refreshStatusesV2: vi.fn(async () => undefined), refreshSettingsV2: vi.fn(async () => undefined) })
    render(wrap(<ProvidersScreen />))
    fireEvent.click(screen.getByTestId('provider-cli-codex').querySelector('button')!)
    useSetupStore.setState({ updateSettingsV2 })
    const useAnyway = await screen.findByTestId('connect-use-cli-codex')
    expect(useAnyway).toHaveTextContent(/Use anyway/)
    fireEvent.click(useAnyway)
    expect(updateSettingsV2).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog')).toHaveTextContent(/Use an unverified provider/)
    fireEvent.click(screen.getByTestId('connect-use-anyway-confirm-cli-codex'))
    await waitFor(() =>
      expect(updateSettingsV2).toHaveBeenCalledWith({
        providerId: 'cli-codex',
        provider: { providerId: 'cli-codex' }
      })
    )
    expect(screen.queryByText('Step 2 of 4')).toBeNull()
  })

  it('a compatible server missing the chosen model shows its list and re-checks after a pick', async () => {
    const updateSettingsV2 = vi.fn(async () => ({ warnings: [] }))
    const checkProviderV2 = vi.fn(async (id: string) => statusV2(id))
    useSetupStore.setState({
      statusesV2: {
        'openai-compatible': statusV2('openai-compatible', {
          health: 'not-configured',
          detailKey: 'errors.compatibleModelMissing',
          detailParams: { model: 'llava' },
          models: [{ id: 'llama3.2:latest' }],
          modelsSource: 'probe'
        })
      },
      checkProviderV2
    })
    render(wrap(<ProvidersScreen />))
    fireEvent.click(screen.getByTestId('provider-openai-compatible').querySelector('.provider-select')!)
    useSetupStore.setState({ updateSettingsV2 })
    expect(screen.getAllByText(/llava isn’t on this server/).length).toBeGreaterThan(0)
    const custom = screen.getByTestId('custom-model-input')
    fireEvent.change(custom, { target: { value: 'llama3.2' } })
    fireEvent.blur(custom)
    await waitFor(() => expect(checkProviderV2).toHaveBeenCalledWith('openai-compatible'))
  })

  it('CLI model picker exposes catalog, saved model patch and manual refresh', async () => {
    const updateSettingsV2 = vi.fn(async () => ({ warnings: [] }))
    const refreshModelsV2 = vi.fn(async (providerId: string) =>
      statusV2(providerId, {
        models: [{ id: 'gpt-5.4-codex', label: 'GPT-5.4 Codex', tested: true }],
        modelsSource: 'cli',
        modelsFetchedAt: 1_700_000_000_000
      })
    )
    useSetupStore.setState({
      settingsV2: { ...DEFAULT_SETTINGS_V2, providerId: 'demo', providers: {} },
      statusesV2: {
        'cli-codex': statusV2('cli-codex', {
          models: [
            { id: 'gpt-5.4-codex', label: 'GPT-5.4 Codex', tested: true },
            { id: 'gpt-5.4-codex-mini', label: 'GPT-5.4 Codex mini' }
          ],
          modelsSource: 'cli',
          modelsFetchedAt: 1_700_000_000_000,
          version: '0.172.0'
        })
      },
      refreshModelsV2
    })
    useSetupStore.setState({ refreshStatusesV2: vi.fn(async () => undefined), refreshSettingsV2: vi.fn(async () => undefined) })
    render(wrap(<ProvidersScreen />))
    fireEvent.click(screen.getByTestId('provider-cli-codex').querySelector('button')!)
    useSetupStore.setState({ updateSettingsV2 })
    expect(screen.getByText('Models from this CLI (0.172.0)')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('models-refresh'))
    await waitFor(() => expect(refreshModelsV2).toHaveBeenCalledWith('cli-codex'))

    const custom = screen.getByTestId('custom-model-input')
    fireEvent.change(custom, { target: { value: 'my-codex-model' } })
    fireEvent.blur(custom)
    await waitFor(() =>
      expect(updateSettingsV2).toHaveBeenCalledWith({
        provider: { providerId: 'cli-codex', model: 'my-codex-model' }
      })
    )
  })

  it('shows install command, login-shell suggestion and diagnostics details for CLI providers', () => {
    useSetupStore.setState({
      settingsV2: { ...DEFAULT_SETTINGS_V2, providerId: 'demo', providers: {} },
      statusesV2: {
        'cli-codex': statusV2('cli-codex', {
          health: 'unreachable',
          layers: { configured: false, connected: false, authenticated: false },
          detailKey: 'errors.cliMissing',
          resolvedPath: undefined,
          diagnostics: {
            source: 'path',
            searchedDirs: ['/usr/local/bin', '/opt/homebrew/bin'],
            candidates: [{ path: '/usr/local/bin/codex', ok: false, error: 'ENOENT' }],
            loginShellPathDirs: ['/Users/test/.local/bin'],
            loginShellEnvOk: true,
            suggestedPath: '/Users/test/.local/bin/codex',
            suggestedVersion: '0.172.0',
            authCommand: 'codex login status'
          }
        })
      }
    })
    useSetupStore.setState({ refreshStatusesV2: vi.fn(async () => undefined), refreshSettingsV2: vi.fn(async () => undefined) })
    render(wrap(<ProvidersScreen />))
    fireEvent.click(screen.getByTestId('provider-cli-codex').querySelector('button')!)
    expect(screen.getByTestId('connect-command-cli-codex')).toHaveTextContent('npm install -g @openai/codex')
    expect(screen.getByTestId('connect-use-path-cli-codex')).toBeInTheDocument()
    expect(screen.getByTestId('provider-diagnostics-cli-codex')).toBeInTheDocument()
    expect(screen.getByText('Login-shell PATH additions')).toBeInTheDocument()
    expect(screen.getByText('/Users/test/.local/bin')).toBeInTheDocument()
    expect(screen.getByTestId('provider-copy-report-cli-codex')).toBeInTheDocument()
  })

  it('warns a week before a CLI sign-in ends and shows the command to sign in again', () => {
    const inDays = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
    const signedIn = (expiresAt: string) => ({
      'cli-codex': statusV2('cli-codex', { auth: { state: 'authenticated' as const, account: 'chatgpt' as const, method: 'ChatGPT', expiresAt } })
    })
    useSetupStore.setState({
      settingsV2: { ...DEFAULT_SETTINGS_V2, providerId: 'demo', providers: {} },
      statusesV2: signedIn(inDays(3)),
      refreshStatusesV2: vi.fn(async () => undefined),
      refreshSettingsV2: vi.fn(async () => undefined)
    })
    render(wrap(<ProvidersScreen />))
    fireEvent.click(screen.getByTestId('provider-cli-codex').querySelector('button')!)
    expect(screen.getByTestId('connect-signin-ends-cli-codex')).toHaveTextContent(/Your sign-in ends .+\. Sign in again/)
    expect(screen.getByTestId('connect-command-cli-codex')).toHaveTextContent('codex login')
    act(() => useSetupStore.setState({ statusesV2: signedIn(inDays(30)) }))
    expect(screen.queryByTestId('connect-signin-ends-cli-codex')).toBeNull()
  })

  it('marks studio mock providers and warns when compatible model list is unsupported', () => {
    useAppStore.setState({ bridgeKind: 'studio' })
    useSetupStore.setState({
      settingsV2: { ...DEFAULT_SETTINGS_V2, providerId: 'openai-compatible', providers: {} },
      statusesV2: {
        'openai-compatible': statusV2('openai-compatible', {
          health: 'unverified',
          layers: { configured: true, connected: true, authenticated: null },
          detailKey: 'errors.providerModelsUnsupported',
          detailParams: { provider: 'OpenAI-compatible' }
        })
      }
    })
    useSetupStore.setState({ refreshStatusesV2: vi.fn(async () => undefined), refreshSettingsV2: vi.fn(async () => undefined) })
    render(wrap(<ProvidersScreen />))
    expect(screen.getByText('Studio mock')).toBeInTheDocument()
    expect(screen.getByText(/No model list returned/)).toBeInTheDocument()
  })
})

describe('SettingsScreen', () => {
  it('edits, forgets with Undo, adds and resets what Freedive remembers (Memory Panel)', async () => {
    // Saves land in the store, as the real bridge's would.
    const updateSettingsV2 = vi.fn(async (patch: { memory?: string[] }) => {
      useSetupStore.setState((state) => ({ settingsV2: { ...state.settingsV2!, ...patch } }))
      return { warnings: [] as string[] }
    })
    useSetupStore.setState({
      updateSettingsV2: updateSettingsV2 as never,
      refreshSettingsV2: vi.fn(async () => undefined),
      settingsV2: { ...DEFAULT_SETTINGS_V2, providers: {}, model: undefined, memory: ['Use Apple Mail', 'Reply in English'] }
    })
    render(wrap(<SettingsPage />))
    fireEvent.click(screen.getByTestId('settings-nav-general'))
    const panel = within(screen.getByTestId('settings-memory'))
    expect(panel.getByText('2 of 10')).toBeInTheDocument()

    fireEvent.click(panel.getByRole('button', { name: 'Edit “Reply in English”' }))
    fireEvent.change(panel.getByRole('textbox'), { target: { value: 'Reply in Korean' } })
    fireEvent.click(panel.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(updateSettingsV2).toHaveBeenLastCalledWith({ memory: ['Use Apple Mail', 'Reply in Korean'] }))
    // Each change removes the control in focus; the keyboard lands where the next move is.
    expect(panel.getByRole('button', { name: 'Edit “Reply in Korean”' })).toHaveFocus()

    fireEvent.click(panel.getByRole('button', { name: 'Forget “Use Apple Mail”' }))
    await waitFor(() => expect(updateSettingsV2).toHaveBeenLastCalledWith({ memory: ['Reply in Korean'] }))
    expect(panel.getByText('Use Apple Mail', { selector: 'b' })).toBeInTheDocument()
    expect(panel.getByRole('button', { name: 'Undo' })).toHaveFocus()
    fireEvent.click(panel.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(updateSettingsV2).toHaveBeenLastCalledWith({ memory: ['Use Apple Mail', 'Reply in Korean'] }))
    expect(panel.getByRole('button', { name: 'Reset memory' })).toHaveFocus()

    fireEvent.click(panel.getByRole('button', { name: 'New memory' }))
    fireEvent.change(panel.getByRole('textbox'), { target: { value: 'Open links in Safari' } })
    fireEvent.keyDown(panel.getByRole('textbox'), { key: 'Enter' })
    await waitFor(() =>
      expect(updateSettingsV2).toHaveBeenLastCalledWith({ memory: ['Use Apple Mail', 'Reply in Korean', 'Open links in Safari'] })
    )
    expect(panel.getByRole('button', { name: 'New memory' })).toHaveFocus()

    fireEvent.click(panel.getByRole('button', { name: 'Reset memory' }))
    await waitFor(() => expect(updateSettingsV2).toHaveBeenLastCalledWith({ memory: [] }))
    expect(panel.getByText('Forgot 3 notes')).toBeInTheDocument()
    expect(panel.getByRole('button', { name: 'Undo' })).toHaveFocus()
  })

  it('persists barge-in mode and local speech model consent through settings v2', async () => {
    const updateSettingsV2 = vi.fn(async () => ({ warnings: [] as string[] }))
    const updateSettings = vi.fn(async () => undefined)
    useAppStore.setState({ updateSettings })
    useSetupStore.setState({ updateSettingsV2 })
    render(wrap(<SettingsPage />))

    fireEvent.click(screen.getByTestId('settings-nav-voice'))
    fireEvent.click(screen.getByRole('radio', { name: 'Stop at voice start' }))
    await waitFor(() => expect(updateSettingsV2).toHaveBeenCalledWith({ bargeInMode: 'always' }))

    fireEvent.click(screen.getByRole('switch', { name: 'Allow local speech model download' }))
    await waitFor(() => expect(updateSettingsV2).toHaveBeenCalledWith({ sttConsent: true }))
    expect(screen.getByTestId('settings-barge-in-hint')).toBeInTheDocument()
  })

  it('renders sections, switches locale immediately and saves hotkey with rollback toast on warning', async () => {
    const updateSettingsV2 = vi.fn(async (input: { hotkey?: string }) => ({
      warnings: input.hotkey ? ['hotkey could not be registered; keeping the previous shortcut'] : []
    }))
    useSetupStore.setState({ updateSettingsV2 })
    render(wrap(<SettingsPage />))

    fireEvent.click(screen.getByTestId('settings-nav-language'))
    const locale = screen.getByTestId('settings-locale')
    fireEvent.click(within(locale).getByRole('combobox'))
    fireEvent.click(screen.getByText('한국어', { selector: '.ui-selc__option-label' }))
    await waitFor(() =>
      expect(updateSettingsV2).toHaveBeenCalledWith(expect.objectContaining({ locale: 'ko' }))
    )

    fireEvent.click(screen.getByTestId('settings-nav-shortcuts'))
    const hotkey = screen.getByTestId('settings-hotkey')
    fireEvent.change(hotkey, { target: { value: 'Alt+Space' } })
    fireEvent.blur(hotkey)
    await waitFor(() => expect(useAppStore.getState().toasts.some((t) => t.tone === 'error')).toBe(true))
  })

  it('localizes excluded-app controls and time units in Korean', () => {
    const refreshSettingsV2 = vi.fn(async () => undefined)
    useSetupStore.setState({ refreshSettingsV2 })
    render(wrapKo(<SettingsPage />))
    fireEvent.click(screen.getByTestId('settings-nav-privacy'))
    expect(screen.getByRole('button', { name: 'Freedive 제거' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('더 추가…')).toBeInTheDocument()

    cleanup()
    render(wrapKo(<SettingsPage />))
    fireEvent.click(screen.getByTestId('settings-nav-safety'))
    expect(screen.getByText('초')).toBeInTheDocument()
    expect(screen.getByText('분')).toBeInTheDocument()
  })
})

describe('DoctorScreen', () => {
  const report: DoctorReportV2 = {
    summary: { ok: 3, warn: 1, error: 1, blocking: 1 },
    checks: [
      {
        id: 'permission-screen',
        group: 'permission',
        labelKey: 'doctor.permissionScreen',
        status: 'error',
        detailKey: 'doctor.permissionDenied',
        detail: 'denied',
        blocking: true
      },
      {
        id: 'provider-openai',
        group: 'provider',
        labelKey: 'doctor.providerCheck',
        status: 'warn',
        detailKey: 'errors.keyRejected',
        detailParams: { provider: 'OpenAI', status: 401 },
        detail: '401'
      },
      {
        id: 'input-driver',
        group: 'input',
        labelKey: 'doctor.inputDriver',
        status: 'ok',
        detail: 'fake driver ok'
      }
    ],
    platform: {
      os: 'macos',
      arch: 'arm64',
      release: 'test',
      inputDriver: 'fake-driver',
      captureDriver: 'fake-capture',
      displays: [],
      capabilities: {
        voice: true,
        localStt: true,
        tts: true,
        accessibility: true,
        passwordFieldDetection: false
      }
    }
  }

  it('shows severity summary, translated rows and action buttons', async () => {
    const openSettings = vi.fn(async () => undefined)
    useSetupStore.setState({ doctorV2: report, openPermissionSettings: openSettings })
    render(wrap(<DoctorScreen />))

    expect(screen.getByTestId('doctor-summary')).toBeInTheDocument()
    expect(screen.getByTestId('doctor-summary')).toHaveTextContent('Blocking issues found')
    // One of each reads in the singular, in Hindi too (not "1 warnings").
    expect(screen.getByTestId('doctor-summary')).toHaveTextContent('3 passed · 1 warning · 1 error')
    expect(screen.getByText('Screen Recording permission')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Open System Settings/ }).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /Review providers/ })).toBeInTheDocument()
    expect(screen.getByTestId('doctor-run')).toBeInTheDocument()
    cleanup()
    render(<I18nProvider initialLocale="hi"><DoctorScreen /></I18nProvider>)
    expect(screen.getByTestId('doctor-summary')).toHaveTextContent('3 पास · 1 चेतावनी · 1 त्रुटि')
  })

  it('folds optional providers that are not set up into one line', () => {
    useSetupStore.setState({
      doctorV2: {
        ...report,
        checks: [
          ...report.checks,
          {
            id: 'provider-anthropic',
            group: 'provider',
            labelKey: 'doctor.providerCheck',
            status: 'ok',
            detailParams: { provider: 'Anthropic' },
            detail: 'not-configured',
            unconfigured: true
          }
        ]
      }
    })
    render(wrap(<DoctorScreen />))
    expect(screen.queryByTestId('doctor-check-provider-anthropic')).toBeNull()
    expect(screen.getByTestId('doctor-idle')).toHaveTextContent('Not set up')
    expect(screen.getByTestId('doctor-idle')).toHaveTextContent('Anthropic')
  })

  it('runs checks on mount when no report exists', async () => {
    const runDoctorV2 = vi.fn(async () => undefined)
    useSetupStore.setState({ doctorV2: undefined, runDoctorV2 })
    render(wrap(<DoctorScreen />))
    await waitFor(() => expect(runDoctorV2).toHaveBeenCalled())
  })

  it('lists the groups that need fixing first, errors before warnings', () => {
    useSetupStore.setState({ doctorV2: report })
    render(wrap(<DoctorScreen />))
    const ids = screen.getAllByTestId(/^doctor-check-/).map((row) => row.dataset.testid)
    expect(ids).toEqual(['doctor-check-permission-screen', 'doctor-check-provider-openai', 'doctor-check-input-driver'])
  })

  it('localizes provider labels and STT detail keys, and copies the metadata row', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    useSetupStore.setState({
      doctorV2: {
        ...report,
        checks: [
          ...report.checks,
          {
            id: 'stt',
            group: 'audio',
            labelKey: 'doctor.stt',
            status: 'warn',
            detailKey: 'doctor.sttConsentRequired',
            detailParams: { model: 'Xenova/whisper-base' },
            detail: 'raw'
          }
        ]
      }
    })
    render(wrap(<DoctorScreen />))

    const provider = screen.getByTestId('doctor-check-provider-openai')
    expect(provider).toHaveTextContent('OpenAI (API key)')
    expect(provider).toHaveTextContent('API key rejected (HTTP 401) — replace key.')
    expect(screen.getByTestId('doctor-check-stt')).toHaveTextContent(
      'Speech model Xenova/whisper-base needs your OK to download.'
    )

    const meta = screen.getByTestId('doctor-meta')
    expect(meta).toHaveTextContent('macos · arm64 · test')
    expect(meta).toHaveTextContent('0 displays')
    fireEvent.click(screen.getByTestId('doctor-meta-copy'))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('macos · arm64 · test')))
    await waitFor(() => expect(screen.getByTestId('doctor-meta-copy')).toHaveAttribute('aria-label', 'Copied'))
  })

  it('opens Settings at Voice for a speech problem, and offers no fix where Settings has none', () => {
    useSetupStore.setState({
      doctorV2: {
        ...report,
        checks: [
          { id: 'stt', group: 'audio', labelKey: 'doctor.stt', status: 'warn', detailKey: 'doctor.sttConsentRequired', detailParams: { model: 'm' } },
          { id: 'secure-storage', group: 'storage', labelKey: 'doctor.secureStorage', status: 'warn', detailKey: 'doctor.secureStorageUnavailable' }
        ]
      }
    })
    render(wrap(<DoctorScreen />))
    expect(within(screen.getByTestId('doctor-check-secure-storage')).queryByRole('button')).toBeNull()
    const fix = within(screen.getByTestId('doctor-check-stt')).getByRole('button')
    expect(fix).toHaveAccessibleDescription(screen.getByTestId('doctor-check-stt').querySelector('b')!.textContent!)
    fireEvent.click(fix)
    expect(useAppStore.getState().screen).toBe('settings')
    cleanup()
    render(wrap(<SettingsNav />))
    expect(screen.getByTestId('settings-nav-voice')).toHaveAttribute('aria-current', 'page')
  })
})

describe('setup-store unwrap', () => {
  it('updateSettingsV2 surfaces warnings from the wrapped bridge result', async () => {
    const invoke = vi.fn(async (channel: string) => {
      if (channel === 'settings.updateV2') {
        return { view: { ...DEFAULT_SETTINGS_V2 } satisfies SettingsViewV2, warnings: ['secure storage unavailable'] }
      }
      throw new Error(`unexpected ${channel}`)
    })
    __setBridgeForTests({ kind: 'electron', invoke } as never)
    try {
      const result = await useSetupStore.getState().updateSettingsV2({ locale: 'ko' })
      expect(invoke).toHaveBeenCalled()
      expect(result.warnings).toEqual(['secure storage unavailable'])
      expect(useSetupStore.getState().settingsWarnings).toEqual(['secure storage unavailable'])
    } finally {
      __setBridgeForTests(undefined)
    }
  })
})

describe('Loop 11 setup UX', () => {
  it('offers one-click local server setup when openai-compatible detects a local endpoint', async () => {
    const updateSettingsV2 = vi.fn(async () => ({ warnings: [] }))
    const checkProviderV2 = vi.fn(async () => undefined)
    useSetupStore.setState({
      statusesV2: {
        'openai-compatible': statusV2('openai-compatible', {
          health: 'not-configured',
          layers: { configured: false, connected: null, authenticated: null },
          diagnostics: { baseUrl: 'http://127.0.0.1:11434/v1' }
        })
      },
      refreshStatusesV2: vi.fn(async () => undefined),
      refreshSettingsV2: vi.fn(async () => undefined)
    })
    render(wrap(<ProvidersScreen />))

    fireEvent.click(screen.getByTestId('provider-openai-compatible').querySelector('.provider-select')!)
    useSetupStore.setState({ updateSettingsV2, checkProviderV2 })

    const banner = await screen.findByTestId('detected-local-server')
    expect(banner).toHaveTextContent('http://127.0.0.1:11434/v1')
    fireEvent.click(screen.getByTestId('use-detected-local-url'))

    await waitFor(() =>
      expect(updateSettingsV2).toHaveBeenCalledWith({
        provider: { providerId: 'openai-compatible', baseUrl: 'http://127.0.0.1:11434/v1' }
      })
    )
    await waitFor(() => expect(checkProviderV2).toHaveBeenCalledWith('openai-compatible'))
  })

  it('persists maxStepsPerTurn in Settings > Safety', async () => {
    const updateSettingsV2 = vi.fn(async () => ({ warnings: [] }))
    useSetupStore.setState({
      settingsV2: { ...DEFAULT_SETTINGS_V2, maxStepsPerTurn: 10 },
      refreshSettingsV2: vi.fn(async () => undefined),
      refreshStatusesV2: vi.fn(async () => undefined)
    })
    render(wrap(<SettingsPage />))

    fireEvent.click(screen.getByTestId('settings-nav-safety'))
    useSetupStore.setState({ updateSettingsV2 })

    const input = screen.getByLabelText('Steps per request')
    expect(input).toHaveValue(10)
    fireEvent.change(input, { target: { value: '15' } })
    fireEvent.blur(input)

    await waitFor(() => expect(updateSettingsV2).toHaveBeenCalledWith({ maxStepsPerTurn: 15 }))
  })

  it('sets when to ask in Settings > Safety, not in the composer', () => {
    const setApprovalMode = vi.fn(async () => undefined)
    useAppStore.setState({ setApprovalMode })
    render(wrap(<SettingsPage />))
    fireEvent.click(screen.getByTestId('settings-nav-safety'))
    fireEvent.click(screen.getByRole('radio', { name: 'Always ask' }))
    expect(setApprovalMode).toHaveBeenCalledWith('ask')
  })

  it('moves when to ask with the arrow keys, like a radio group (affectUI autonomy tiles)', () => {
    const setApprovalMode = vi.fn(async () => undefined)
    useAppStore.setState({ setApprovalMode })
    render(wrap(<SettingsPage />))
    fireEvent.click(screen.getByTestId('settings-nav-safety'))
    const group = screen.getByRole('radiogroup', { name: 'When to ask' })
    fireEvent.keyDown(group, { key: 'ArrowRight' })
    expect(setApprovalMode).toHaveBeenLastCalledWith('full-access')
    fireEvent.keyDown(group, { key: 'ArrowLeft' })
    expect(setApprovalMode).toHaveBeenLastCalledWith('ask')
  })
})
