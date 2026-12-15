// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DoctorReportV2, PermissionStatus, SettingsView } from '@shared/bridge'
import type { ProviderDescriptor } from '@shared/provider'
import type { ProviderStatusV2 } from '@shared/provider-status'
import { DEFAULT_SETTINGS_V2, type SettingsViewV2 } from '@shared/settings-v2'
import { __setBridgeForTests } from '../../src/renderer/src/bridge'
import { I18nProvider } from '../../src/renderer/src/i18n'
import { ReadinessBar, drivePreflightIssues } from '../../src/renderer/src/components/ReadinessBar'
import { DoctorScreen } from '../../src/renderer/src/screens/DoctorScreen'
import { OnboardingScreen } from '../../src/renderer/src/screens/OnboardingScreen'
import { ProvidersScreen } from '../../src/renderer/src/screens/ProvidersScreen'
import { SettingsScreen } from '../../src/renderer/src/screens/SettingsScreen'
import { useAppStore } from '../../src/renderer/src/store/app-store'
import { useSetupStore } from '../../src/renderer/src/store/setup-store'

const settingsV1: SettingsView = {
  theme: 'system',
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
    toasts: [],
    state: undefined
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

describe('OnboardingScreen wizard', () => {
  it('walks Permissions → Provider → Safety/Mode → Ready and finishes via dismissOnboarding', async () => {
    useAppStore.setState({
      permissions: granted,
      state: {
        version: 'test',
        platform: {
          os: 'macos',
          arch: 'arm64',
          release: 'test',
          inputDriver: 'test-driver',
          captureDriver: 'test-capture',
          displays: [],
          capabilities: {
            voice: true,
            localStt: true,
            tts: true,
            accessibility: true,
            passwordFieldDetection: false
          }
        },
        phase: 'idle',
        mode: 'dry-run',
        approvalMode: 'risky-only',
        providerId: 'demo',
        onboardingComplete: false,
        settings: settingsV1
      }
    } as never)
    const dismiss = vi.fn(async () => undefined)
    const refreshPermissions = vi.fn(async () => undefined)
    useAppStore.setState({ dismissOnboarding: dismiss, refreshPermissions })

    render(wrap(<OnboardingScreen />))
    expect(screen.getByText('Step 1 of 4')).toBeInTheDocument()
    expect(screen.getByText('Screen Recording')).toBeInTheDocument()
    expect(screen.getByTestId('permission-screen')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
    await waitFor(() => expect(screen.getByText('Demo (offline)')).toBeInTheDocument())
    expect(screen.getByText('Step 2 of 4')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
    await waitFor(() => expect(screen.getByText('Dry run by default.')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
    await waitFor(() => expect(screen.getByText('Ready when you are')).toBeInTheDocument())
    fireEvent.click(screen.getByTestId('onboarding-start'))
    await waitFor(() => expect(dismiss).toHaveBeenCalledTimes(1))
  })

  it('shows macOS TCC restart note and permission actions for denied rows; skip lists remaining tasks', async () => {
    useAppStore.setState({ permissions: deniedScreen })
    const openSettings = vi.fn(async () => undefined)
    const requestPermission = vi.fn(async () => undefined)
    const refreshPermissions = vi.fn(async () => undefined)
    useSetupStore.setState({ openPermissionSettings: openSettings })
    useAppStore.setState({ requestPermission, refreshPermissions })

    render(wrap(<OnboardingScreen />))
    expect(screen.getAllByText('Restart Freedive after granting this permission').length).toBeGreaterThan(0)
    fireEvent.click(screen.getAllByRole('button', { name: /Open System Settings/ })[0]!)
    expect(openSettings).toHaveBeenCalledWith('screen')

    fireEvent.click(screen.getByRole('button', { name: /Skip — start in Dry run/ }))
    await waitFor(() => expect(screen.getByText(/still need attention/)).toBeInTheDocument())
    expect(screen.getByText('Remaining tasks')).toBeInTheDocument()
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

    render(wrap(<SettingsScreen />))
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
    expect(bar).toHaveTextContent('Screen Recording')
    expect(screen.getAllByRole('button', { name: /Open System Settings/ }).length).toBeGreaterThan(0)
    expect(bar).toHaveTextContent('Dry run')
    expect(bar).toHaveTextContent('Ctrl')
  })

  it('drivePreflightIssues names blockers instead of failing silently', () => {
    expect(
      drivePreflightIssues({
        permissions: [
          { kind: 'screen', status: 'denied' },
          { kind: 'accessibility', status: 'granted' },
          { kind: 'microphone', status: 'granted' }
        ],
        providerId: 'openai',
        providerHealth: 'unauthenticated'
      })
    ).toEqual([
      'Screen Recording is not granted — Drive cannot see your screen.',
      'Provider “openai” is unauthenticated — check it in Providers before driving.'
    ])
    expect(
      drivePreflightIssues({
        permissions: granted,
        providerId: 'demo'
      })
    ).toEqual([])
  })
})

describe('ProvidersScreen', () => {
  it('groups providers, shows 3-layer pills and saves a key write-only with honest feedback', async () => {
    const updateSettingsV2 = vi.fn(async () => ({ warnings: [] as string[] }))
    const checkProviderV2 = vi.fn(async (id: string) => statusV2(id))
    render(wrap(<ProvidersScreen />))
    expect(screen.getAllByText('Demo').length).toBeGreaterThan(0)
    expect(screen.getByText('API keys')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^OpenAIHTTP$/ }))
    useSetupStore.setState({ updateSettingsV2, checkProviderV2 })
    expect(screen.getByTestId('api-key-input')).toBeInTheDocument()
    fireEvent.change(screen.getByTestId('api-key-input'), { target: { value: 'sk-new' } })
    fireEvent.click(screen.getByRole('button', { name: /Save key/ }))
    await waitFor(() => expect(updateSettingsV2).toHaveBeenCalled())
    const call = (updateSettingsV2.mock.calls.at(-1) as unknown[] | undefined)?.[0] as { apiKey?: string }
    expect(call.apiKey).toBe('sk-new')
    await waitFor(() => expect(useAppStore.getState().toasts.some((t) => t.tone === 'success')).toBe(true))
  })

  it('unknown health shows "Not checked yet", not "Not set up"', () => {
    useAppStore.setState({ settings: { ...settingsV1, providerId: 'openai' } })
    useSetupStore.setState({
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

  it('compatible provider exposes required baseUrl; CLI provider exposes path + browse', async () => {
    useSetupStore.setState({ statusesV2: { 'cli-codex': statusV2('cli-codex') } })
    render(wrap(<ProvidersScreen />))

    fireEvent.click(screen.getByRole('button', { name: /OpenAI-compatible/ }))
    expect(screen.getByTestId('base-url-input')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Codex CLI/ }))
    expect(screen.getByTestId('cli-path-input')).toBeInTheDocument()
  })
})

describe('SettingsScreen', () => {
  it('renders sections, switches locale immediately and saves hotkey with rollback toast on warning', async () => {
    const updateSettingsV2 = vi.fn(async (input: { hotkey?: string }) => ({
      warnings: input.hotkey ? ['hotkey could not be registered; keeping the previous shortcut'] : []
    }))
    useSetupStore.setState({ updateSettingsV2 })
    render(wrap(<SettingsScreen />))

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
        detailKey: 'errors.providerUnauthenticated',
        detailParams: { provider: 'OpenAI' },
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
    expect(screen.getByText('Screen Recording permission')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Open System Settings/ }).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /Review providers/ })).toBeInTheDocument()
    expect(screen.getByTestId('doctor-run')).toBeInTheDocument()
  })

  it('runs checks on mount when no report exists', async () => {
    const runDoctorV2 = vi.fn(async () => undefined)
    useSetupStore.setState({ doctorV2: undefined, runDoctorV2 })
    render(wrap(<DoctorScreen />))
    await waitFor(() => expect(runDoctorV2).toHaveBeenCalled())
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
