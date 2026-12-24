import {
  IconAdjustments,
  IconAlertTriangle,
  IconBrain,
  IconCheck,
  IconInfoCircle,
  IconLayoutSidebar,
  IconListCheck,
  IconMessageCircle,
  IconSparkles,
  IconStethoscope
} from '@tabler/icons-react'
import { useEffect, useRef } from 'react'
import { BrandTile, BrandWordmark } from './components/brand/BrandMark'
import { CloseButton, cx } from './components/shell'
import { useT } from './i18n'
import { isMac } from './lib/format'
import { reuseRequest, useRecentRequests } from './lib/recall'
import { useSidebarFold } from './lib/sidebar'
import { useMotion, useTheme } from './lib/theme'
import { useDailyUpdateCheck } from './lib/update-check'
import {
  STUDIO_SCENARIOS,
  navigateStudioScenario,
  resetStudioState,
  simulateStudioPermissions
} from './lib/studio-tools'
import { ReadinessBar } from './components/ReadinessBar'
import { SessionDot } from './components/SessionDot'
import { currentRoute } from './router'
import { ActivityScreen } from './screens/ActivityScreen'
import { DoctorScreen } from './screens/DoctorScreen'
import { OnboardingScreen } from './screens/OnboardingScreen'
import { ProvidersScreen } from './screens/ProvidersScreen'
import { RecommendedScreen } from './screens/RecommendedScreen'
import { SessionScreen } from './screens/SessionScreen'
import { SettingsNav, SettingsScreen } from './screens/SettingsScreen'
import { useAppStore, type ScreenName } from './store/app-store'
import { useSetupStore } from './store/setup-store'

type NavItem = { id: ScreenName; icon: React.JSX.Element }

// Where the work happens on top, what keeps it running at the foot (affectUI Platform Sidebar).
const NAV_TOP: NavItem[] = [
  { id: 'session', icon: <IconMessageCircle size={16} aria-hidden="true" /> },
  { id: 'activity', icon: <IconListCheck size={16} aria-hidden="true" /> },
  { id: 'providers', icon: <IconBrain size={16} aria-hidden="true" /> },
  { id: 'recommended', icon: <IconSparkles size={16} aria-hidden="true" /> }
]
const NAV_FOOT: NavItem[] = [
  { id: 'settings', icon: <IconAdjustments size={16} aria-hidden="true" /> },
  { id: 'doctor', icon: <IconStethoscope size={16} aria-hidden="true" /> }
]

const ACTIVE_PHASES = new Set(['listening', 'thinking', 'acting', 'awaiting_approval', 'speaking'])

function NavList({ items, className, folded }: { items: NavItem[]; className?: string; folded: boolean }): React.JSX.Element {
  const t = useT()
  const screen = useAppStore((state) => state.screen)
  const setScreen = useAppStore((state) => state.setScreen)
  return (
    <div className={cx('nav', className)}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className={cx('nav-item', screen === item.id && 'is-active')}
          aria-current={screen === item.id ? 'page' : undefined}
          onClick={() => setScreen(item.id)}
          title={folded ? t('common', item.id) : undefined}
          data-testid={`nav-${item.id}`}
        >
          {item.icon}
          <span className={folded ? 'sr-only' : undefined}>{t('common', item.id)}</span>
          {item.id === 'session' && <SessionDot />}
        </button>
      ))}
    </div>
  )
}

/** affectUI AI Chat's "Chats": what was asked last, one press from the box again. */
function RecentRequests(): React.JSX.Element | null {
  const t = useT()
  const recent = useRecentRequests().slice(0, 6)
  const setScreen = useAppStore((state) => state.setScreen)
  if (recent.length === 0) return null
  return (
    <section className="nav nav-recent" aria-label={t('common', 'recent')} data-testid="recent-requests">
      <h2 className="nav-label">{t('common', 'recent')}</h2>
      {recent.map((text) => (
        <button
          key={text}
          type="button"
          className="nav-item"
          title={text}
          onClick={() => {
            setScreen('session')
            reuseRequest(text)
          }}
        >
          <span>{text}</span>
        </button>
      ))}
    </section>
  )
}

function Sidebar({ folded, onFold }: { folded: boolean; onFold: () => void }): React.JSX.Element {
  const t = useT()
  const screen = useAppStore((state) => state.screen)
  const foldLabel = t('common', folded ? 'unfoldSidebar' : 'foldSidebar')

  return (
    <aside className={cx('sidebar', folded && 'is-folded')}>
      <div className="sidebar-drag" />
      {screen === 'settings' ? (
        <>
          <SettingsNav />
          <div className="sidebar-spacer" />
          <ReadinessBar />
        </>
      ) : (
        <>
          {/* affectUI app shell: an 18px tile and the name as plain text. The version lives in Settings › About. */}
          <div className="brand">
            {!folded && (
              <>
                <BrandTile size={18} />
                <span className="brand-name">Freedive</span>
              </>
            )}
            {/* Folded, the tile itself opens it again and shows so under the pointer (Lightbound). */}
            <button
              type="button"
              className="brand-fold"
              aria-label={foldLabel}
              aria-expanded={!folded}
              aria-keyshortcuts="Meta+Backslash Control+Backslash"
              title={`${foldLabel} (${isMac() ? '⌘\\' : 'Ctrl+\\'})`}
              onClick={onFold}
              data-testid="sidebar-fold"
            >
              {folded && <BrandTile size={18} />}
              <IconLayoutSidebar size={16} aria-hidden="true" />
            </button>
          </div>
          <nav className="sidebar-nav" aria-label={t('common', 'primaryNav')}>
            <NavList items={NAV_TOP} folded={folded} />
            {!folded && <RecentRequests />}
            <div className="sidebar-spacer" />
            <NavList items={NAV_FOOT} className="nav-foot" folded={folded} />
          </nav>
          <ReadinessBar folded={folded} />
        </>
      )}
      {!folded && <StudioControls />}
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
                {t('onboarding', option.labelKey)}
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

export function Toasts(): React.JSX.Element {
  const t = useT()
  const toasts = useAppStore((state) => state.toasts)
  const dismissToast = useAppStore((state) => state.dismissToast)
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((toast) => (
        // An error interrupts; anything else waits its turn.
        <div key={toast.id} className={cx('toast', `toast-${toast.tone}`, toast.leaving && 'is-leaving')} role={toast.tone === 'error' ? 'alert' : 'status'}>
          {toast.tone === 'error' ? (
            <IconAlertTriangle size={16} aria-hidden="true" />
          ) : toast.tone === 'success' ? (
            <IconCheck size={16} aria-hidden="true" />
          ) : (
            <IconInfoCircle size={16} aria-hidden="true" />
          )}
          <span className="toast-text">{toast.message}</span>
          {/* Named after its own message, so two close buttons never sound the same. */}
          <CloseButton
            onClick={() => dismissToast(toast.id)}
            label={t('common', 'dismissNamed', { name: toast.message })}
            title={t('common', 'dismiss')}
          />
        </div>
      ))}
    </div>
  )
}

export function App(): React.JSX.Element {
  const t = useT()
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
  const [wantsFold, toggleFold] = useSidebarFold()
  // Settings puts its own list of pages there, which needs its words.
  const folded = wantsFold && screen !== 'settings'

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

  useTheme(settings?.theme)

  useDailyUpdateCheck(settingsV2?.updateCheckDaily === true, settingsV2?.updateInstall === true)

  // Reduced motion: the v2 view answers first in this window; the v1 mirror is what the panel and overlay see.
  useMotion(settingsV2?.reducedMotion ?? settings?.reducedMotion)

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
        <div className="fd-boot-brand" aria-hidden="true">
          <BrandTile size={56} />
          <BrandWordmark height={18} />
        </div>
        <span className="boot-label">{t('common', 'starting')}</span>
      </div>
    )
  }

  // Onboarding gate reads the canonical v2 onboarding flag once hydration
  // has settled; the v1 settings view is only a fallback for bridges without
  // v2. Gating on v1 alone let a late v2 fetch disagree after the shell had
  // already painted Settings, mounting the wizard over it (TASK-17).
  const onboardingComplete = settingsV2 ? settingsV2.onboardingComplete : settings?.onboardingComplete
  const showOnboarding =
    settings && onboardingComplete === false && screen !== 'providers' && screen !== 'recommended' && screen !== 'doctor'

  return (
    <div className={cx('app-shell', showOnboarding ? 'app-shell--onboarding' : folded && 'app-shell--folded')}>
      {!showOnboarding && <Sidebar folded={folded} onFold={toggleFold} />}
      {showOnboarding ? (
        <OnboardingScreen />
      ) : (
        <main className="main">
          {screen === 'session' && <SessionScreen />}
          {screen === 'activity' && <ActivityScreen />}
          {screen === 'providers' && <ProvidersScreen />}
          {screen === 'recommended' && <RecommendedScreen />}
          {screen === 'settings' && <SettingsScreen />}
          {screen === 'doctor' && <DoctorScreen />}
        </main>
      )}
      <Toasts />
    </div>
  )
}
