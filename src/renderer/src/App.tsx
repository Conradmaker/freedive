import {
  IconAdjustments,
  IconAlertTriangle,
  IconCheck,
  IconInfoCircle,
  IconPlugConnected,
  IconSparkles,
  IconStethoscope
} from '@tabler/icons-react'
import type { ThemeMode } from '@shared/bridge'
import { useEffect, useRef } from 'react'
import { CloseButton, cx, Kbd, StatusDot, VoiceOrbLoader } from './components/shell'
import { useT } from './i18n'
import { PHASE_LABEL_KEY, hotkeyParts } from './lib/format'
import { detailTextFor } from './lib/provider-ui'
import {
  STUDIO_SCENARIOS,
  navigateStudioScenario,
  resetStudioState,
  simulateStudioPermissions
} from './lib/studio-tools'
import { ReadinessBar } from './components/ReadinessBar'
import { currentRoute } from './router'
import { DoctorScreen } from './screens/DoctorScreen'
import { OnboardingScreen } from './screens/OnboardingScreen'
import { ProvidersScreen } from './screens/ProvidersScreen'
import { SessionScreen } from './screens/SessionScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { useAppStore, type ScreenName } from './store/app-store'
import { useSetupStore } from './store/setup-store'

const NAV: Array<{ id: ScreenName; labelKey: 'session' | 'providers' | 'settings' | 'doctor'; icon: React.JSX.Element }> = [
  { id: 'session', labelKey: 'session', icon: <IconSparkles size={17} stroke={1.7} aria-hidden="true" /> },
  { id: 'providers', labelKey: 'providers', icon: <IconPlugConnected size={17} stroke={1.7} aria-hidden="true" /> },
  { id: 'settings', labelKey: 'settings', icon: <IconAdjustments size={17} stroke={1.7} aria-hidden="true" /> },
  { id: 'doctor', labelKey: 'doctor', icon: <IconStethoscope size={17} stroke={1.7} aria-hidden="true" /> }
]

const ACTIVE_PHASES = new Set(['listening', 'thinking', 'acting', 'awaiting_approval', 'speaking'])

function applyTheme(theme: ThemeMode): void {
  if (typeof document === 'undefined') return
  const prefersDark =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  const resolved = theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme
  document.documentElement.dataset['theme'] = resolved
  document.documentElement.classList.toggle('dark', resolved === 'dark')
}

function BrandMark(): React.JSX.Element {
  return (
    <svg viewBox="0 0 28 28" width="24" height="24" aria-hidden="true" className="brand-mark">
      <defs>
        <linearGradient id="fd-mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4cabff" />
          <stop offset="1" stopColor="#0190fe" />
        </linearGradient>
      </defs>
      <circle cx="14" cy="14" r="12" fill="url(#fd-mark)" opacity="0.14" />
      <circle cx="14" cy="5" r="1.9" fill="#0190fe" />
      <circle cx="22" cy="9" r="1.6" fill="#0190fe" opacity="0.85" />
      <circle cx="22.5" cy="18" r="1.9" fill="#0190fe" />
      <circle cx="15.5" cy="23" r="1.6" fill="#0190fe" opacity="0.8" />
      <circle cx="7" cy="20" r="1.9" fill="#0190fe" opacity="0.9" />
      <circle cx="5.5" cy="11.5" r="1.6" fill="#0190fe" opacity="0.8" />
      <circle cx="14" cy="14" r="2.6" fill="#0190fe" />
    </svg>
  )
}

function Sidebar(): React.JSX.Element {
  const t = useT()
  const screen = useAppStore((state) => state.screen)
  const setScreen = useAppStore((state) => state.setScreen)
  const phase = useAppStore((state) => state.phase)
  const settings = useAppStore((state) => state.settings)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const statusesV2 = useSetupStore((state) => state.statusesV2)
  const providers = useAppStore((state) => state.providers)
  const version = useAppStore((state) => state.version)
  const activeProviderId = settingsV2?.providerId ?? settings?.providerId
  const provider = providers.find((candidate) => candidate.id === activeProviderId)
  const statusV2 = activeProviderId ? statusesV2[activeProviderId] : undefined
  const statusTone =
    statusV2?.health === 'ready' || activeProviderId === 'demo'
      ? 'success'
      : statusV2?.health === 'unauthenticated' || statusV2?.health === 'unreachable' || statusV2?.health === 'error'
        ? 'danger'
        : 'warning'
  const statusDetail = statusV2
    ? detailTextFor(statusV2, (ns, key, params) => t(ns as never, key as never, params))
    : undefined
  const mode = settingsV2?.mode ?? settings?.mode ?? 'dry-run'
  const active = ACTIVE_PHASES.has(phase)

  return (
    <aside className="sidebar">
      <div className="sidebar-drag" />
      <div className="brand">
        <BrandMark />
        <span className="brand-name">freedive</span>
        <span className="brand-version">v{version}</span>
      </div>
      <nav className="nav" aria-label={t('common', 'primaryNav')}>
        {NAV.map((item) => (
          <button
            key={item.id}
            type="button"
            className={cx('nav-item', screen === item.id && 'is-active')}
            aria-current={screen === item.id ? 'page' : undefined}
            onClick={() => setScreen(item.id)}
            data-testid={`nav-${item.id}`}
          >
            {item.icon}
            <span>{t('common', item.labelKey)}</span>
            {item.id === 'session' && active && <span className="nav-live" aria-hidden="true" />}
          </button>
        ))}
      </nav>
      <div className="sidebar-spacer" />
      <div className="sidebar-card">
        <div className="sidebar-status-row">
          <StatusDot tone={statusTone} />
          <span className="sidebar-status-label">{activeProviderId === 'demo' ? t('onboarding', 'providerDemo') : (provider?.label ?? activeProviderId ?? t('common', 'noProvider'))}</span>
        </div>
        <div className="sidebar-status-sub">
          {statusV2?.health === 'ready'
            ? statusV2.detailKey
              ? t('providers', 'ready')
              : (statusDetail ?? t('providers', 'ready'))
            : (statusDetail ?? (statusV2?.health === 'not-configured' || !statusV2 ? t('common', 'notConfigured') : statusV2.health))}
        </div>
        <div className="sidebar-divider" />
        <div className="sidebar-meta-row">
          <span>{active ? t('session', PHASE_LABEL_KEY[phase] as never) : mode === 'drive' ? t('common', 'driveMode') : t('session', 'dryRun')}</span>
          {settings && (
            <span className="sidebar-hotkey">
              {hotkeyParts(settings.hotkey).map((part, index) => (
                <Kbd key={`${part}-${index}`}>{part}</Kbd>
              ))}
            </span>
          )}
        </div>
      </div>
    </aside>
  )
}

function StudioControls(): React.JSX.Element | null {
  const t = useT()
  const bridgeKind = useAppStore((state) => state.bridgeKind)
  const refreshPermissions = useAppStore((state) => state.refreshPermissions)
  if (bridgeKind !== 'studio') return null
  const scenario =
    typeof location !== 'undefined' ? new URLSearchParams(location.search).get('scenario') ?? '' : ''
  return (
    <details className="studio-tools" data-testid="studio-tools">
      <summary>{t('onboarding', 'studioTools')}</summary>
      <div className="studio-tools-body">
        <label className="studio-tools-field">
          <span>{t('onboarding', 'studioScenarioLabel')}</span>
          <select
            aria-label={t('onboarding', 'studioScenarioLabel')}
            data-testid="studio-scenario-select"
            value={scenario}
            onChange={(event) => navigateStudioScenario(event.target.value)}
          >
            {STUDIO_SCENARIOS.map((option) => (
              <option key={option.id || 'default'} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <div className="studio-tools-row">
          <span>{t('onboarding', 'studioPermissionsLabel')}</span>
          <button
            type="button"
            data-testid="studio-permissions-allow"
            onClick={() => void simulateStudioPermissions('allow-all').then(() => refreshPermissions())}
          >
            {t('onboarding', 'simulateAllowAll')}
          </button>
          <button
            type="button"
            data-testid="studio-permissions-deny"
            onClick={() => void simulateStudioPermissions('deny-all').then(() => refreshPermissions())}
          >
            {t('onboarding', 'simulateDenyAll')}
          </button>
          <button
            type="button"
            data-testid="studio-permissions-needed"
            onClick={() => void simulateStudioPermissions('needed').then(() => refreshPermissions())}
          >
            {t('onboarding', 'simulateNeeded')}
          </button>
        </div>
        <button type="button" className="studio-tools-reset" data-testid="studio-reset" onClick={() => resetStudioState()}>
          {t('onboarding', 'studioReset')}
        </button>
      </div>
    </details>
  )
}

function Toasts(): React.JSX.Element {
  const t = useT()
  const toasts = useAppStore((state) => state.toasts)
  const dismissToast = useAppStore((state) => state.dismissToast)
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={cx('toast', `toast-${toast.tone}`)} role="status">
          {toast.tone === 'error' ? (
            <IconAlertTriangle size={15} stroke={1.9} aria-hidden="true" />
          ) : toast.tone === 'success' ? (
            <IconCheck size={15} stroke={2} aria-hidden="true" />
          ) : (
            <IconInfoCircle size={15} stroke={1.9} aria-hidden="true" />
          )}
          <span className="toast-text">{toast.message}</span>
          <CloseButton onClick={() => dismissToast(toast.id)} label={t('common', 'dismiss')} />
        </div>
      ))}
    </div>
  )
}

export function App(): React.JSX.Element {
  const initialized = useAppStore((state) => state.initialized)
  const ready = useAppStore((state) => state.ready)
  const init = useAppStore((state) => state.init)
  const screen = useAppStore((state) => state.screen)
  const settings = useAppStore((state) => state.settings)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const phase = useAppStore((state) => state.phase)
  const stopSession = useAppStore((state) => state.stopSession)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const settingsV2Hydrated = useSetupStore((state) => state.settingsV2Hydrated)
  const initSetup = useSetupStore((state) => state.init)
  const lastEscapeRef = useRef(0)

  useEffect(() => {
    if (!initialized) void init()
    void initSetup()
  }, [initialized, init, initSetup])

  // Initial screen from the URL (?screen=doctor / #providers) — studio/e2e entry points.
  useEffect(() => {
    const route = currentRoute().route
    if (route !== 'session' && route !== 'panel' && route !== 'overlay') {
      useAppStore.getState().setScreen(route)
    }
  }, [])

  useEffect(() => {
    if (typeof document !== 'undefined') document.body.classList.add('is-electron-shell')
    return () => {
      if (typeof document !== 'undefined') document.body.classList.remove('is-electron-shell')
    }
  }, [])

  useEffect(() => {
    const theme = settings?.theme ?? 'system'
    applyTheme(theme)
    if (theme !== 'system' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const listener = (): void => applyTheme('system')
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }, [settings?.theme])

  // Reduced motion: settings override ('full') wins over the OS media query.
  // Read the v2 view (canonical) with the v1 mirror as fallback so TASK-12's
  // shell and session CSS both see data-motion="reduced".
  useEffect(() => {
    const mode =
      settingsV2?.reducedMotion ??
      (settings as unknown as { reducedMotion?: string } | undefined)?.reducedMotion
    if (typeof document === 'undefined') return
    const html = document.documentElement
    const body = document.body
    const apply = (reduced: boolean): void => {
      html.dataset['motion'] = reduced ? 'reduced' : 'full'
      if (body) body.dataset['motion'] = reduced ? 'reduced' : 'full'
    }
    if (mode === 'full') {
      apply(true)
      return
    }
    if (mode === 'on') {
      apply(false)
      return
    }
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    apply(media.matches)
    const listener = (event: MediaQueryListEvent): void => apply(event.matches)
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }, [settings, settingsV2])

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      // ApprovalCard (TASK-12) owns Esc while an approval is pending and
      // calls preventDefault. Respect it so there is exactly one deny.
      if (pendingApproval) {
        const target = event.target as HTMLElement | null
        const typing =
          target &&
          (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
        if (typing) return
        // Let the card run first; only deny here as a fallback when the
        // card is not mounted (e.g. overlay HUD without a card).
        if ((event as KeyboardEvent & { defaultPrevented?: boolean }).defaultPrevented) return
        queueMicrotask(() => {
          if ((event as KeyboardEvent & { defaultPrevented?: boolean }).defaultPrevented) return
          if (useAppStore.getState().pendingApproval) {
            void useAppStore.getState().respondApproval({
              requestId: useAppStore.getState().pendingApproval!.id,
              allow: false
            })
          }
        })
        return
      }
      if (ACTIVE_PHASES.has(phase)) {
        const now = Date.now()
        if (now - lastEscapeRef.current < 900) {
          lastEscapeRef.current = 0
          void stopSession()
        } else {
          lastEscapeRef.current = now
        }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [pendingApproval, phase, stopSession])

  if (!ready || settingsV2Hydrated === false) {
    return (
      <div className="boot">
        <VoiceOrbLoader />
        <span className="boot-label">Starting Freedive…</span>
      </div>
    )
  }

  // Onboarding gate reads the canonical v2 onboarding flag once hydration
  // has settled; the v1 settings view is only a fallback for bridges without
  // v2. Gating on v1 alone let a late v2 fetch disagree after the shell had
  // already painted Settings, mounting the wizard over it (TASK-17).
  const onboardingComplete = settingsV2 ? settingsV2.onboardingComplete : settings?.onboardingComplete
  const showOnboarding =
    settings && onboardingComplete === false && screen !== 'providers' && screen !== 'doctor'

  return (
    <div className="app-shell">
      <Sidebar />
      {showOnboarding ? (
        <OnboardingScreen />
      ) : (
        <main className="main main-with-readiness">
          <ReadinessBar />
          {screen === 'session' && <SessionScreen />}
          {screen === 'providers' && <ProvidersScreen />}
          {screen === 'settings' && <SettingsScreen />}
          {screen === 'doctor' && <DoctorScreen />}
        </main>
      )}
      <StudioControls />
      <Toasts />
    </div>
  )
}
