import { IconAlertTriangle, IconChevronRight, IconCircleCheck, IconRefresh, IconSettings } from '@tabler/icons-react'
import type { PermissionKind } from '@shared/bridge'
import { effectiveMode } from '@shared/settings-v2'
import { useEffect } from 'react'
import { translate, useT } from '../i18n'
import { hotkeyParts } from '../lib/format'
import { summarizePermissions } from '../lib/permissions'
import { providerLabel } from '../lib/provider-ui'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import { Button, Kbd, StatusDot, cx } from './ui'

const HEALTH_KEY: Record<string, string> = {
  ready: 'ready',
  unauthenticated: 'unauthenticated',
  unreachable: 'unreachable',
  unverified: 'unverified',
  error: 'checkFailed',
  unknown: 'layerUnknown'
}

/**
 * Always-visible readiness (ux-gap §5.1-2), as affectUI AI Chat's sidebar foot card: the brain and its state on
 * top (opens Providers), its state, the mode and the hotkey under it, then permissions. Denied permissions get
 * Open-settings / recheck actions. Refreshes on window focus; never fails silently.
 */
export function ReadinessBar(): React.JSX.Element {
  const t = useT()
  const permissions = useAppStore((state) => state.permissions)
  const refreshPermissions = useAppStore((state) => state.refreshPermissions)
  const settings = useAppStore((state) => state.settings)
  const providers = useAppStore((state) => state.providers)
  const setScreen = useAppStore((state) => state.setScreen)
  const statusesV2 = useSetupStore((state) => state.statusesV2)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const openPermissionSettings = useSetupStore((state) => state.openPermissionSettings)

  useEffect(() => {
    const onFocus = (): void => {
      void refreshPermissions()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refreshPermissions])

  const summary = summarizePermissions(permissions)
  const denied = summary.attention
  const notDetermined = summary.notDetermined
  const needsAttention = denied.length > 0 || notDetermined.length > 0
  const activeProviderId = settingsV2?.providerId ?? settings?.providerId
  const activeProvider = providers.find((provider) => provider.id === activeProviderId)
  const activeStatus = activeProviderId ? statusesV2[activeProviderId] : undefined
  const providerReady = activeStatus?.health === 'ready' || activeProviderId === 'demo'
  const allGranted = permissions.length > 0 && !needsAttention
  const mode = effectiveMode({ providerId: activeProviderId, mode: settingsV2?.mode ?? settings?.mode ?? 'dry-run' })
  const providerName =
    activeProviderId === 'demo'
      ? t('onboarding', 'providerDemo')
      : activeProvider
        ? providerLabel(activeProvider, t as never)
        : (activeProviderId ?? t('providers', 'title'))
  const providerState = t('providers', (HEALTH_KEY[activeStatus?.health ?? ''] ?? 'notConfigured') as never)

  const handleOpenSettings = (kind: PermissionKind): void => {
    void openPermissionSettings(kind).then(() => refreshPermissions())
  }

  return (
    <div className={cx('readiness', needsAttention && 'is-warn')} role="status" aria-live="polite" data-testid="readiness-bar">
      <button type="button" className="readiness-head" onClick={() => setScreen('providers')}>
        <StatusDot tone={providerReady ? 'success' : 'warning'} />
        <span className="readiness-name">{providerName}</span>
        <IconChevronRight size={13} aria-hidden="true" />
      </button>
      <span className="readiness-sub">
        {/* Wraps only between the two parts, never inside a word. */}
        <span className="readiness-state">
          <span>{providerState} ·</span> <span>{mode === 'drive' ? t('session', 'drive') : t('session', 'dryRun')}</span>
        </span>
        {settings && (
          <span className="readiness-keys">
            {hotkeyParts(settings.hotkey).map((part, index) => (
              <Kbd key={`${part}-${index}`}>{part}</Kbd>
            ))}
          </span>
        )}
      </span>
      <span className="readiness-perms">
        {allGranted ? <IconCircleCheck size={14} aria-hidden="true" /> : <IconAlertTriangle size={14} aria-hidden="true" />}
        <span className="readiness-perms-text">{allGranted ? t('onboarding', 'allGranted') : t('onboarding', 'someDenied')}</span>
      </span>
      {needsAttention && (
        <span className="readiness-fix">
          <span data-testid="readiness-permission-summary">
            {denied.length > 0 && t('onboarding', 'deniedCount', { count: denied.length })}
            {denied.length > 0 && notDetermined.length > 0 && ' · '}
            {notDetermined.length > 0 && (
              <span data-testid="readiness-not-asked">{t('onboarding', 'notDeterminedCount', { count: notDetermined.length })}</span>
            )}
          </span>
          {[...denied, ...notDetermined].map((permission) => (
            <span key={permission.kind} className="sr-only">
              {permission.kind === 'screen'
                ? t('onboarding', 'screenRecording')
                : permission.kind === 'accessibility'
                  ? t('onboarding', 'accessibility')
                  : t('onboarding', 'microphone')}
            </span>
          ))}
          {denied.slice(0, 1).map((permission) => (
            <Button key={permission.kind} size="sm" variant="ghost" icon={<IconSettings size={12} aria-hidden="true" />} onClick={() => handleOpenSettings(permission.kind)}>
              {t('onboarding', 'openSettings')}
            </Button>
          ))}
          <Button size="sm" variant="ghost" icon={<IconRefresh size={12} aria-hidden="true" />} aria-label={t('onboarding', 'recheck')} onClick={() => void refreshPermissions()} />
        </span>
      )}
    </div>
  )
}

/**
 * Drive-switch preflight: returns the human reasons a Drive session would
 * fail right now (denied screen/accessibility, no ready provider) so callers
 * can show them in a modal instead of failing silently.
 */
export function drivePreflightIssues(
  input: {
    permissions: Array<{ kind: PermissionKind; status: string }>
    providerHealth?: string
    providerId?: string
  },
  tr?: (key: string, params?: Record<string, string | number>) => string
): string[] {
  const t = tr ?? ((key: string, params?: Record<string, string | number>) => translate('en', 'common', key, params ?? {}))
  const issues: string[] = []
  for (const permission of input.permissions) {
    const notAsked = permission.status === 'not-determined'
    if (permission.kind === 'screen' && permission.status !== 'granted') {
      issues.push(t(notAsked ? 'drivePreflightScreenNotAsked' : 'drivePreflightScreen'))
    }
    if (permission.kind === 'accessibility' && permission.status !== 'granted') {
      issues.push(t(notAsked ? 'drivePreflightAccessibilityNotAsked' : 'drivePreflightAccessibility'))
    }
  }
  if (input.providerId && input.providerId !== 'demo' && input.providerHealth && input.providerHealth !== 'ready') {
    const healthKey =
      input.providerHealth === 'unauthenticated'
        ? 'unauthenticated'
        : input.providerHealth === 'unreachable'
          ? 'unreachable'
          : input.providerHealth === 'unverified'
            ? 'unverified'
            : input.providerHealth === 'error'
              ? 'checkFailed'
              : input.providerHealth === 'unknown'
                ? 'layerUnknown'
                : 'notConfigured'
    const locale = typeof document !== 'undefined' ? document.documentElement.lang : 'en'
    const localizedHealth = translate(
      locale === 'ko' || locale === 'zh' || locale === 'ja' || locale === 'hi' ? locale : 'en',
      'providers',
      healthKey
    )
    issues.push(t('drivePreflightProvider', { provider: input.providerId, health: localizedHealth }))
  }
  return issues
}
