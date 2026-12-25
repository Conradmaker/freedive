// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DoctorReportV2, PermissionStatus, SettingsView } from '@shared/bridge'
import type { MemoryFact } from '@shared/facts'
import type { ProviderDescriptor } from '@shared/provider'
import type { ProviderStatusV2 } from '@shared/provider-status'
import { PLAN_DESCRIPTORS } from '@shared/plan-providers'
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
    expect(screen.getByTestId('onboarding-provider-summary')).toHaveTextContent('Using the demo')
    expect(screen.getByTestId('onboarding-provider-summary')).not.toHaveClass('is-done')
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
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

  it('Settings › Advanced updates in place where it can, and links to the release where it cannot', async () => {
    const invoke = vi.fn(async (channel: string) => (channel === 'updates.state' ? { canInstall: true } : undefined))
    __setBridgeForTests({ kind: 'electron', invoke, onEvent: () => () => undefined } as never)
    useAppStore.setState({ settings: settingsV1, permissions: granted, screen: 'settings', update: undefined })
    useSetupStore.setState({ settingsV2: { ...DEFAULT_SETTINGS_V2, updateCheckDaily: true, providers: {}, model: undefined }, settingsV2Hydrated: true, refreshSettingsV2: vi.fn(async () => undefined) } as never)
    render(wrap(<SettingsPage />))
    fireEvent.click(screen.getByRole('button', { name: /^Advanced$/ }))
    expect(await screen.findByRole('switch', { name: /Install new versions by itself/ })).toBeTruthy()

    const found = { version: '0.4.0', url: 'https://github.com/Conradmaker/freedive/releases/tag/v0.4.0' }
    act(() => useAppStore.setState({ update: { status: 'available', ...found, installable: true } }))
    fireEvent.click(screen.getByRole('button', { name: 'Update' }))
    expect(invoke).toHaveBeenCalledWith('updates.download')
    act(() => useAppStore.setState({ update: { status: 'downloading', ...found, percent: 41 } }))
    expect(screen.getByText('Downloading 41%')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Update|Check for updates/ })).toBeNull()
    act(() => useAppStore.setState({ update: { status: 'ready', ...found } }))
    fireEvent.click(screen.getByRole('button', { name: 'Restart now' }))
    expect(invoke).toHaveBeenCalledWith('updates.restart')
    expect(screen.getByRole('link', { name: 'What’s new' }).getAttribute('href')).toBe(found.url)

    act(() => useAppStore.setState({ canInstallUpdate: false, update: { status: 'available', ...found } }))
    expect(screen.getByRole('link', { name: 'Download' }).getAttribute('href')).toBe(found.url)
    expect(screen.queryByRole('switch', { name: /Install new versions/ })).toBeNull()
    act(() => useAppStore.setState({ update: undefined }))
  })

  it('Settings "Set up again" reopens the wizard, and finishing it closes back to session (TASK-17 regression)', async () => {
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
        if (channel === 'updates.state') return { canInstall: false }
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
    fireEvent.click(screen.getByRole('button', { name: /Set up again/ }))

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
    // One card names what is missing and holds the one button that clears it.
    expect(bar).toHaveTextContent('Permission needed')
    expect(screen.getByTestId('readiness-permission-summary')).toHaveTextContent('Screen Recording · Accessibility')
    expect(screen.getAllByRole('button', { name: /Open System Settings/ })).toHaveLength(1)
    expect(screen.getByTestId('readiness-model')).toHaveTextContent('Demo')
    expect(bar).toHaveTextContent('Rehearsal')

    // Nothing in the way: the row alone, and it opens Models.
    act(() => useAppStore.setState({ permissions: deniedScreen.map((permission) => ({ ...permission, status: 'granted' as const })) }))
    expect(screen.queryByTestId('readiness-permission-summary')).toBeNull()
    fireEvent.click(screen.getByTestId('readiness-model'))
    expect(useAppStore.getState().screen).toBe('providers')
    useAppStore.setState({ screen: 'session' })
  })
})

describe('ProvidersScreen', () => {
  it('groups what can be added and saves a key write-only with honest feedback', async () => {
    const updateSettingsV2 = vi.fn(async () => ({ warnings: [] as string[] }))
    const checkProviderV2 = vi.fn(async (id: string) => statusV2(id))
    render(wrap(<ProvidersScreen />))
    // In use, so it is with the connected ones and not among those to add.
    expect(within(screen.getByTestId('providers-connected')).getByTestId('provider-demo')).toHaveTextContent('In use')
    expect(screen.getByRole('heading', { name: 'API keys' })).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('provider-openai').querySelector('.provider-select')!)
    useSetupStore.setState({ updateSettingsV2, checkProviderV2 })
    expect(screen.getByTestId('api-key-input')).toBeInTheDocument()
    fireEvent.change(screen.getByTestId('api-key-input'), { target: { value: 'sk-new' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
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

  it('a subscription with its own key: region, key page and terms, and no way round through OpenCode', async () => {
    const updateSettingsV2 = vi.fn(async () => ({ warnings: [] as string[] }))
    useAppStore.setState({ providers: [...providers, ...PLAN_DESCRIPTORS] })
    useSetupStore.setState({
      updateSettingsV2,
      checkProviderV2: vi.fn(async (id: string) => statusV2(id)),
      statusesV2: { 'cli-opencode': statusV2('cli-opencode', { models: [{ id: 'alibaba-token-plan/qwen3.8-flash' }] }) }
    })
    render(wrap(<ProvidersScreen />))
    expect(screen.getByRole('heading', { name: 'Subscriptions' })).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('provider-plan-minimax').querySelector('.provider-select')!)
    expect(screen.getByTestId('plan-key-page')).toHaveAttribute('href', 'https://platform.minimax.io/console/plan')
    expect(screen.queryByTestId('plan-interactive-only')).toBeNull()
    expect(screen.queryByText(/Advanced/)).toBeNull()
    // No key yet: it asks for that alone, and offers nothing that cannot work.
    expect(document.activeElement).toBe(screen.getByTestId('api-key-input'))
    expect(screen.queryByTestId('provider-models')).toBeNull()
    expect(screen.queryByTestId('connect-check-plan-minimax')).toBeNull()
    fireEvent.keyDown(window, { key: 'Escape' })

    fireEvent.click(screen.getByTestId('provider-plan-alibaba').querySelector('.provider-select')!)
    expect(screen.getByTestId('plan-interactive-only')).toHaveTextContent('Alibaba')
    // Signed in to in OpenCode as well: the key is still what connects it, and nothing switches to `cli-opencode`.
    expect(document.querySelector('.detail-panel, main, body')!.textContent).not.toMatch(/OpenCode sign-in|through OpenCode/)
    expect(updateSettingsV2).not.toHaveBeenCalled()
  })

  it('names the three choices above the list, and says that the demo only rehearses', () => {
    render(wrap(<ProvidersScreen />))
    const inUse = screen.getByTestId('provider-in-use')
    expect(within(inUse).getByTestId('model-picker')).toHaveTextContent('Demo')
    expect(within(inUse).getByTestId('quick-picker')).toHaveAccessibleName(/^Quick click: /)
    expect(within(inUse).getByTestId('side-picker')).toHaveAccessibleName('Background: Automatic')
    expect(inUse).toHaveTextContent('The demo only rehearses')
  })

  it('the brain in use has a problem: it is said above the list, one click from its settings', async () => {
    useAppStore.setState({ settings: { ...settingsV1, providerId: 'openai' } })
    useSetupStore.setState({
      settingsV2: { ...DEFAULT_SETTINGS_V2, providerId: 'openai', providers: {}, providerKeySource: { openai: { stored: true, active: 'stored' } } },
      statusesV2: { openai: statusV2('openai', { health: 'unauthenticated', detailKey: 'errors.keyInvalid' }) },
      refreshStatusesV2: vi.fn(async () => undefined),
      refreshSettingsV2: vi.fn(async () => undefined)
    })
    render(wrap(<ProvidersScreen />))
    const problem = screen.getByTestId('provider-in-use-problem')
    fireEvent.click(within(problem).getByRole('button', { name: 'Fix' }))
    expect(await screen.findByRole('dialog', { name: 'OpenAI (API key)' })).toBeInTheDocument()
    // Refused, so the field for a new one is open.
    expect(screen.getByTestId('api-key-input')).toBeInTheDocument()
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

  it('tells what is connected from what is not: a broken one stays with its fix, a missing one is only to add', () => {
    useSetupStore.setState({
      settingsV2: { ...DEFAULT_SETTINGS_V2, providerId: 'demo', providers: {}, providerKeySource: { openai: { stored: true, active: 'stored' } } },
      statusesV2: {
        'cli-codex': statusV2('cli-codex', { health: 'ready' }),
        openai: statusV2('openai', { health: 'unauthenticated' }),
        'openai-compatible': statusV2('openai-compatible', { health: 'not-configured' })
      },
      refreshStatusesV2: vi.fn(async () => undefined),
      refreshSettingsV2: vi.fn(async () => undefined)
    })
    render(wrap(<ProvidersScreen />))
    const connected = within(screen.getByTestId('providers-connected'))
    expect(connected.getByTestId('provider-cli-codex')).toBeInTheDocument()
    expect(connected.getByTestId('provider-openai')).toHaveTextContent('Sign-in needed')
    expect(connected.queryByTestId('provider-openai-compatible')).toBeNull()
    expect(screen.getByTestId('provider-openai-compatible')).not.toHaveTextContent('Not set up')
  })

  it('compatible provider exposes required baseUrl; CLI provider exposes path + browse', async () => {
    useSetupStore.setState({ statusesV2: { 'cli-codex': statusV2('cli-codex') } })
    render(wrap(<ProvidersScreen />))

    fireEvent.click(screen.getByTestId('provider-openai-compatible').querySelector('.provider-select')!)
    expect(screen.getByTestId('base-url-input')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })

    // It works, so its path waits under Advanced.
    fireEvent.click(screen.getByTestId('provider-cli-codex').querySelector('.provider-select')!)
    expect(screen.queryByTestId('cli-path-input')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Advanced' }))
    expect(screen.getByTestId('cli-path-input')).toBeInTheDocument()
  })
})

describe('ProvidersScreen search and dialog', () => {
  it('filters by name and by what it is, and clears an empty result back to all', () => {
    render(wrap(<ProvidersScreen />))
    expect(screen.getByTestId('provider-demo')).toBeInTheDocument()
    expect(screen.getByTestId('provider-openai')).toBeInTheDocument()

    const search = screen.getByTestId('provider-search-input')
    fireEvent.change(search, { target: { value: 'codex' } })
    expect(screen.getByTestId('provider-cli-codex')).toBeInTheDocument()
    expect(screen.queryByTestId('provider-demo')).toBeNull()
    fireEvent.change(search, { target: { value: 'chatgpt' } })
    expect(screen.getByTestId('provider-cli-codex')).toBeInTheDocument()

    fireEvent.change(search, { target: { value: 'nothing like it' } })
    expect(screen.getByTestId('providers-empty')).toHaveTextContent('Nothing found')
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(screen.getByTestId('provider-demo')).toBeInTheDocument()
  })

  it('opens one provider in a dialog, keeps the focus in it, and gives it back on Escape', async () => {
    render(wrap(<ProvidersScreen />))
    const opener = screen.getByTestId('provider-openai').querySelector<HTMLButtonElement>('.provider-select')!
    fireEvent.click(opener)
    const dialog = await screen.findByRole('dialog', { name: 'OpenAI (API key)' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(document.activeElement).toBe(screen.getByTestId('api-key-input'))

    const stops = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input'))
    stops.at(-1)!.focus()
    fireEvent.keyDown(stops.at(-1)!, { key: 'Tab' })
    expect(document.activeElement).toBe(stops[0])
    fireEvent.keyDown(stops[0]!, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(stops.at(-1))

    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(opener)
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
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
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
    // A key that is in place is one line; its field opens to replace it.
    fireEvent.click(await screen.findByTestId('key-replace'))
    const input = screen.getByTestId('api-key-input')
    expect(input).toHaveAttribute('placeholder', expect.stringContaining('키 교체'))
    fireEvent.click(screen.getByRole('button', { name: '키 표시' }))
    expect(screen.getByRole('button', { name: '키 숨기기' })).toBeInTheDocument()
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
    useAppStore.setState({ providerFocusId: 'openai' })
    render(wrap(<ProvidersScreen />))
    expect(screen.getByText('Using OPENAI_API_KEY from environment')).toBeInTheDocument()

    cleanup()
    useSetupStore.setState({
      settingsV2: {
        ...DEFAULT_SETTINGS_V2,
        providerId: 'openai',
        providers: {},
        providerKeySource: { openai: { stored: true, envVar: 'OPENAI_API_KEY', active: 'stored' } },
        apiKeyStored: { openai: true }
      },
      statusesV2: { openai: statusV2('openai') }
    })
    render(wrap(<ProvidersScreen />))
    expect(screen.getByText('In your keychain')).toBeInTheDocument()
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
    expect(screen.getByRole('alertdialog')).toHaveTextContent(/Use it without checking/)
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
      checkProviderV2,
      refreshStatusesV2: vi.fn(async () => undefined),
      refreshSettingsV2: vi.fn(async () => undefined)
    })
    render(wrap(<ProvidersScreen />))
    fireEvent.click(screen.getByTestId('provider-openai-compatible').querySelector('.provider-select')!)
    useSetupStore.setState({ updateSettingsV2 })
    expect(screen.getAllByText(/llava isn’t on this server/).length).toBeGreaterThan(0)
    expect(screen.queryByTestId('custom-model-input')).toBeNull()
    fireEvent.click(screen.getByTestId('custom-model-toggle'))
    const custom = screen.getByTestId('custom-model-input')
    fireEvent.change(custom, { target: { value: 'llama3.2' } })
    fireEvent.blur(custom)
    await waitFor(() => expect(checkProviderV2).toHaveBeenCalledWith('openai-compatible'))
    fireEvent.click(screen.getByRole('option', { name: 'llama3.2:latest' }))
    await waitFor(() =>
      expect(updateSettingsV2).toHaveBeenLastCalledWith({ provider: { providerId: 'openai-compatible', model: 'llama3.2:latest' } })
    )
  })

  it('a CLI lists its models, saves the picked or typed one without switching to it, and can be refreshed', async () => {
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
    expect(screen.getByTestId('models-refresh')).toHaveAccessibleName(/^Refresh · updated /)
    fireEvent.click(screen.getByTestId('models-refresh'))
    await waitFor(() => expect(refreshModelsV2).toHaveBeenCalledWith('cli-codex'))

    fireEvent.click(screen.getByRole('option', { name: /GPT-5\.4 Codex gpt-5\.4-codex$|GPT-5\.4 CodexRecommended/ }))
    await waitFor(() =>
      expect(updateSettingsV2).toHaveBeenCalledWith({ provider: { providerId: 'cli-codex', model: 'gpt-5.4-codex' } })
    )

    fireEvent.click(screen.getByTestId('custom-model-toggle'))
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
    // What to do comes first; how it looked for the app waits behind one button.
    expect(screen.queryByText('Login-shell PATH additions')).toBeNull()
    fireEvent.click(screen.getByTestId('provider-details-toggle-cli-codex'))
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
    expect(screen.getByTestId('provider-in-use-problem')).toHaveTextContent(/gives no model list/)
  })
})

describe('SettingsScreen', () => {
  it('keeps to the chosen model until the person lets another one take over, and says where the screen goes', async () => {
    const updateSettingsV2 = vi.fn(async (patch: object) => {
      useSetupStore.setState((state) => ({ settingsV2: { ...state.settingsV2!, ...patch } }))
      return { warnings: [] as string[] }
    })
    useSetupStore.setState({
      updateSettingsV2: updateSettingsV2 as never,
      refreshSettingsV2: vi.fn(async () => undefined),
      settingsV2: { ...DEFAULT_SETTINGS_V2, providers: {}, model: undefined }
    })
    render(wrap(<SettingsPage />))
    fireEvent.click(screen.getByTestId('settings-nav-speed'))
    const field = screen.getByTestId('settings-brain-routing')
    expect(screen.getByText(/Requests go only to the model you chose/)).toBeInTheDocument()
    fireEvent.click(within(field).getByRole('combobox'))
    fireEvent.click(screen.getByText('Hand over to another', { selector: '.ui-selc__option-label' }))
    await waitFor(() => expect(updateSettingsV2).toHaveBeenLastCalledWith({ brainRouting: 'backup' }))
    expect(await screen.findByText(/then sent to that company/)).toBeInTheDocument()
  })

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

  it('lists, edits, forgets and resets what Freedive picked up by itself, and stops picking up (Memory Panel)', async () => {
    const updateSettingsV2 = vi.fn(async (patch: object) => {
      useSetupStore.setState((state) => ({ settingsV2: { ...state.settingsV2!, ...patch } }))
      return { warnings: [] as string[] }
    })
    const netflix: MemoryFact = { id: 'a', text: 'I subscribe to Netflix', cues: ['movie'], does: { what: 'watch', where: 'netflix' }, from: 'said', at: 1 }
    const maps: MemoryFact = { id: 'b', text: 'Looks up places in Naver Map', cues: ['map'], from: 'habit', at: 2 }
    useSetupStore.setState({
      updateSettingsV2: updateSettingsV2 as never,
      refreshSettingsV2: vi.fn(async () => undefined),
      settingsV2: { ...DEFAULT_SETTINGS_V2, providers: {}, model: undefined, memory: ['Use Apple Mail'], facts: [netflix, maps] }
    })
    render(wrap(<SettingsPage />))
    fireEvent.click(screen.getByTestId('settings-nav-general'))
    const panel = within(screen.getByTestId('settings-memory'))
    const learned = within(panel.getByRole('list', { name: 'Picked up from what you say' }))
    const rows = learned.getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]!).queryByText('Habit')).toBeNull()
    expect(within(rows[1]!).getByText('Habit')).toBeInTheDocument()
    // The count is of notes alone.
    expect(panel.getByText('1 of 10')).toBeInTheDocument()

    fireEvent.click(learned.getByRole('button', { name: 'Edit “I subscribe to Netflix”' }))
    expect(learned.getByRole('textbox')).toHaveAttribute('maxlength', '160')
    fireEvent.change(learned.getByRole('textbox'), { target: { value: ' I share a Netflix plan ' } })
    fireEvent.keyDown(learned.getByRole('textbox'), { key: 'Enter' })
    const shared = { ...netflix, text: 'I share a Netflix plan' }
    await waitFor(() => expect(updateSettingsV2).toHaveBeenLastCalledWith({ facts: [shared, maps] }))
    expect(learned.getByRole('button', { name: 'Edit “I share a Netflix plan”' })).toHaveFocus()

    fireEvent.click(learned.getByRole('button', { name: 'Forget “I share a Netflix plan”' }))
    await waitFor(() => expect(updateSettingsV2).toHaveBeenLastCalledWith({ facts: [maps] }))
    expect(panel.getByText('I share a Netflix plan', { selector: 'b' })).toBeInTheDocument()
    expect(panel.getByRole('button', { name: 'Undo' })).toHaveFocus()
    // Learned in the background meanwhile: Undo keeps it.
    const age: MemoryFact = { id: 'c', text: "I'm 32", cues: [], from: 'said', at: 3 }
    act(() => useSetupStore.setState((state) => ({ settingsV2: { ...state.settingsV2!, facts: [maps, age] } })))
    fireEvent.click(panel.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(updateSettingsV2).toHaveBeenLastCalledWith({ facts: [shared, maps, age] }))

    fireEvent.click(panel.getByRole('button', { name: 'Reset memory' }))
    await waitFor(() => expect(updateSettingsV2).toHaveBeenLastCalledWith({ memory: [], facts: [] }))
    expect(panel.queryByText('Picked up from what you say')).toBeNull()
    expect(panel.getByText('Forgot 4 notes')).toBeInTheDocument()
    fireEvent.click(panel.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(updateSettingsV2).toHaveBeenLastCalledWith({ memory: ['Use Apple Mail'], facts: [shared, maps, age] }))

    const learn = panel.getByRole('switch', { name: 'Remember from what I say' })
    expect(learn).toBeChecked()
    fireEvent.click(learn)
    await waitFor(() => expect(updateSettingsV2).toHaveBeenLastCalledWith({ learnFacts: false }))
  })

  it('persists barge-in mode and local speech model consent through settings v2', async () => {
    const updateSettingsV2 = vi.fn(async () => ({ warnings: [] as string[] }))
    const updateSettings = vi.fn(async () => undefined)
    useAppStore.setState({ updateSettings })
    useSetupStore.setState({ updateSettingsV2 })
    render(wrap(<SettingsPage />))

    fireEvent.click(screen.getByTestId('settings-nav-voice'))
    fireEvent.click(within(screen.getByTestId('settings-barge-in')).getByRole('combobox'))
    fireEvent.click(screen.getByText('Stop at any sound', { selector: '.ui-selc__option-label' }))
    await waitFor(() => expect(updateSettingsV2).toHaveBeenCalledWith({ bargeInMode: 'always' }))

    fireEvent.click(screen.getByRole('switch', { name: 'Download the speech model' }))
    await waitFor(() => expect(updateSettingsV2).toHaveBeenCalledWith({ sttConsent: true }))
  })

  it('renders sections, switches locale immediately and saves hotkey with rollback toast on warning', async () => {
    const updateSettingsV2 = vi.fn(async (input: { hotkey?: string }) => ({
      warnings: input.hotkey ? ['hotkey could not be registered; keeping the previous shortcut'] : []
    }))
    useSetupStore.setState({ updateSettingsV2 })
    render(wrap(<SettingsPage />))

    fireEvent.click(screen.getByTestId('settings-nav-general'))
    const locale = screen.getByTestId('settings-locale')
    fireEvent.click(within(locale).getByRole('combobox'))
    fireEvent.click(screen.getByText('한국어', { selector: '.ui-selc__option-label' }))
    await waitFor(() =>
      expect(updateSettingsV2).toHaveBeenCalledWith(expect.objectContaining({ locale: 'ko' }))
    )

    fireEvent.click(screen.getByTestId('settings-nav-shortcuts'))
    const hotkey = screen.getByTestId('settings-hotkey')
    fireEvent.click(hotkey)
    fireEvent.keyDown(hotkey, { code: 'KeyK' })
    expect(updateSettingsV2).not.toHaveBeenCalledWith(expect.objectContaining({ hotkey: expect.anything() }))
    fireEvent.keyDown(hotkey, { code: 'Space', altKey: true })
    await waitFor(() => expect(updateSettingsV2).toHaveBeenCalledWith(expect.objectContaining({ hotkey: 'Alt+Space' })))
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
    expect(screen.getByTestId('doctor-summary')).toHaveTextContent('Something needs fixing')
    // One of each reads in the singular, in Hindi too (not "1 warnings").
    expect(screen.getByTestId('doctor-summary')).toHaveTextContent('1 passed · 1 warning · 1 error')
    expect(screen.getByText('Screen Recording')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Open System Settings/ }).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /Open Models/ })).toBeInTheDocument()
    expect(screen.getByTestId('doctor-run')).toBeInTheDocument()
    cleanup()
    render(<I18nProvider initialLocale="hi"><DoctorScreen /></I18nProvider>)
    expect(screen.getByTestId('doctor-summary')).toHaveTextContent('1 पास · 1 चेतावनी · 1 त्रुटि')
  })

  it('leaves out models nobody set up, in the list and in the count', () => {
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
    expect(screen.queryByTestId('doctor-group-provider')).toBeNull()
    expect(screen.getByTestId('doctor-summary')).toHaveTextContent('1 passed')
  })

  it('runs checks on mount when no report exists', async () => {
    const runDoctorV2 = vi.fn(async () => undefined)
    useSetupStore.setState({ doctorV2: undefined, runDoctorV2 })
    render(wrap(<DoctorScreen />))
    await waitFor(() => expect(runDoctorV2).toHaveBeenCalled())
  })

  it('lists what needs fixing first, errors before warnings, and folds what works', () => {
    useSetupStore.setState({ doctorV2: report })
    render(wrap(<DoctorScreen />))
    const ids = screen.getAllByTestId(/^doctor-check-/).map((row) => row.dataset.testid)
    expect(ids).toEqual(['doctor-check-permission-screen', 'doctor-check-provider-openai'])
    const group = screen.getByTestId('doctor-group-input')
    expect(group).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(group)
    expect(screen.getByTestId('doctor-check-input-driver')).toHaveTextContent('fake driver ok')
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
    expect(provider).toHaveTextContent('The key was not accepted (HTTP 401). Enter another one.')
    expect(screen.getByTestId('doctor-check-stt')).toHaveTextContent(
      'The speech model Xenova/whisper-base isn’t downloaded. Allow it in Settings.'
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
