import {
  IconAlertTriangle,
  IconCircleCheck,
  IconPlugConnected,
  IconRefresh,
  IconSettings,
  IconShieldCheck
} from '@tabler/icons-react'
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

/**
 * Persistent readiness strip for the main shell (ux-gap §5.1-2): permissions,
 * active provider, mode and hotkey are always visible. Denied permissions get
 * Open-settings / recheck actions. Refreshes on window focus and after
 * permission requests; never fails silently.
 */
export function ReadinessBar({ compact = false }: { compact?: boolean }): React.JSX.Element {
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
  const activeProviderId = settingsV2?.providerId ?? settings?.providerId
  const activeProvider = providers.find((provider) => provider.id === activeProviderId)
  const activeStatus = activeProviderId ? statusesV2[activeProviderId] : undefined
  const providerReady = activeStatus?.health === 'ready' || activeProviderId === 'demo'
  const allGranted = permissions.length > 0 && denied.length === 0 && notDetermined.length === 0
  const mode = effectiveMode({ providerId: activeProviderId, mode: settingsV2?.mode ?? settings?.mode ?? 'dry-run' })

  const handleOpenSettings = (kind: PermissionKind): void => {
    void openPermissionSettings(kind).then(() => refreshPermissions())
  }

  return (
    <div className={cx('readiness-bar', allGranted && 'is-ok', (denied.length > 0 || notDetermined.length > 0) && 'is-warn')} role="status" aria-live="polite" data-testid="readiness-bar">
      <span className="readiness-item">
        {allGranted ? (
          <IconCircleCheck size={14} aria-hidden="true" />
        ) : (
          <IconAlertTriangle size={14} aria-hidden="true" />
        )}
        <strong>
          {allGranted ? t('onboarding', 'allGranted') : t('onboarding', 'someDenied')}
        </strong>
        {(denied.length > 0 || notDetermined.length > 0) && (
          <>
            <span className="readiness-summary" data-testid="readiness-permission-summary">
              {denied.length > 0 && <span>{t('onboarding', 'deniedCount', { count: denied.length })}</span>}
              {denied.length > 0 && notDetermined.length > 0 && <span> · </span>}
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
            <span className="readiness-view-perms">
              {denied.slice(0, 1).map((permission) => (
                <Button key={permission.kind} size="sm" variant="ghost" icon={<IconSettings size={12} aria-hidden="true" />} onClick={() => handleOpenSettings(permission.kind)}>
                  {t('onboarding', 'openSettings')}
                </Button>
              ))}
              <Button size="sm" variant="ghost" icon={<IconRefresh size={12} aria-hidden="true" />} aria-label={t('onboarding', 'recheck')} onClick={() => void refreshPermissions()} />
            </span>
          </>
        )}
      </span>
      {!compact && (
        <>
          <span className="readiness-sep" aria-hidden="true" />
          <button type="button" className="readiness-provider" onClick={() => setScreen('providers')}>
            <StatusDot tone={providerReady ? 'success' : 'warning'} />
            <IconPlugConnected size={14} aria-hidden="true" />
            <span>{activeProviderId === 'demo' ? t('onboarding', 'providerDemo') : activeProvider ? providerLabel(activeProvider, t as never) : (activeProviderId ?? t('providers', 'title'))}</span>
            <span className="readiness-provider-state">
              {activeStatus?.health === 'ready'
                ? t('providers', 'ready')
                : activeStatus?.health === 'unauthenticated'
                  ? t('providers', 'unauthenticated')
                  : activeStatus?.health === 'unreachable'
                    ? t('providers', 'unreachable')
                    : activeStatus?.health === 'unverified'
                      ? t('providers', 'unverified')
                      : activeStatus?.health === 'error'
                        ? t('providers', 'checkFailed')
                        : activeStatus?.health === 'unknown'
                          ? t('providers', 'layerUnknown')
                          : t('providers', 'notConfigured')}
            </span>
          </button>
          <span className="readiness-sep" aria-hidden="true" />
          <span className="readiness-item">
            <IconShieldCheck size={14} aria-hidden="true" />
            <span>{mode === 'drive' ? t('session', 'drive') : t('session', 'dryRun')}</span>
          </span>
          {settings && (
            <span className="readiness-item">
              {hotkeyParts(settings.hotkey).map((part, index) => (
                <Kbd key={`${part}-${index}`}>{part}</Kbd>
              ))}
            </span>
          )}
        </>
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
