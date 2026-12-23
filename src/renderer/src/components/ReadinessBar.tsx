import type { PermissionKind } from '@shared/bridge'
import { effectiveMode } from '@shared/settings-v2'
import { IconAlertTriangle } from '@tabler/icons-react'
import { useEffect } from 'react'
import { useT } from '../i18n'
import { summarizePermissions } from '../lib/permissions'
import { openSettings } from '../store/settings-section'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import { useCurrentModel } from './ModelSwitcher'
import { ProviderLogo } from './ProviderLogo'
import { Button, StatusDot, cx } from './ui'

const HEALTH_KEY: Record<string, string> = {
  ready: 'ready',
  unauthenticated: 'unauthenticated',
  unreachable: 'unreachable',
  unverified: 'unverified',
  error: 'checkFailed',
  unknown: 'layerUnknown'
}

const PERMISSION_KEY: Record<PermissionKind, 'screenRecording' | 'accessibility' | 'microphone'> = {
  screen: 'screenRecording',
  accessibility: 'accessibility',
  microphone: 'microphone'
}

/**
 * The foot of the sidebar (ux-gap §5.1-2). One row says which model works and how it stands, like affectUI AI Chat's
 * account row; it opens Models. A card shows above it only when something is in the way, with the one button that
 * clears it. Permissions are read again whenever the window gets the focus back.
 */
export function ReadinessBar({ folded = false }: { folded?: boolean }): React.JSX.Element {
  const t = useT()
  const permissions = useAppStore((state) => state.permissions)
  const refreshPermissions = useAppStore((state) => state.refreshPermissions)
  const requestPermission = useAppStore((state) => state.requestPermission)
  const settings = useAppStore((state) => state.settings)
  const setScreen = useAppStore((state) => state.setScreen)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const openPermissionSettings = useSetupStore((state) => state.openPermissionSettings)
  const current = useCurrentModel()
  const health = useSetupStore((state) => state.statusesV2[current.id]?.health)

  useEffect(() => {
    const onFocus = (): void => {
      void refreshPermissions()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refreshPermissions])

  const summary = summarizePermissions(permissions)
  const missing = [...summary.attention, ...summary.notDetermined]
  const first = missing[0]
  const ready = health === 'ready' || current.id === 'demo'
  const rehearsal = effectiveMode({ providerId: current.id, mode: settingsV2?.mode ?? settings?.mode ?? 'dry-run' }) !== 'drive'
  const state = ready ? t('providers', 'ready') : t('providers', (HEALTH_KEY[health ?? ''] ?? 'notConfigured') as never)

  const fix = (): void => {
    if (!first) return
    // One never asked for still gets macOS's own question; a refused one can only be changed in its settings.
    if (first.status === 'not-determined') void requestPermission(first.kind)
    else void openPermissionSettings(first.kind).then(() => refreshPermissions())
  }

  if (folded) {
    // The rail keeps both: what is in the way as one amber button, and which model works.
    const blocked = first
      ? `${t('onboarding', 'permissionMissing')}: ${missing.map((permission) => t('onboarding', PERMISSION_KEY[permission.kind])).join(' · ')}`
      : settings?.hotkeyTaken
        ? t('session', 'hotkeyTaken')
        : undefined
    const model = `${current.model || current.provider} · ${ready && rehearsal ? t('session', 'dryRun') : state}`
    return (
      <div className="readiness is-folded" role="status" aria-live="polite" data-testid="readiness-bar">
        {blocked && (
          <button type="button" className="readiness-alert" aria-label={blocked} title={blocked} onClick={first ? fix : () => openSettings('shortcuts')} data-testid="readiness-alert">
            <IconAlertTriangle size={16} aria-hidden="true" />
          </button>
        )}
        <button type="button" className="readiness-row" aria-label={model} title={model} onClick={() => setScreen('providers')} data-testid="readiness-model">
          <ProviderLogo id={current.id} label={current.provider} model={current.model} size={16} bare />
          <StatusDot tone={ready ? 'success' : 'warning'} />
        </button>
      </div>
    )
  }

  return (
    <div className="readiness" role="status" aria-live="polite" data-testid="readiness-bar">
      {first && (
        <div className="readiness-card">
          <strong>{t('onboarding', 'permissionMissing')}</strong>
          <p data-testid="readiness-permission-summary">
            {missing.map((permission) => t('onboarding', PERMISSION_KEY[permission.kind])).join(' · ')}
          </p>
          <Button size="sm" variant="secondary" onClick={fix}>
            {first.status === 'not-determined'
              ? t('onboarding', 'allowName', { name: t('onboarding', PERMISSION_KEY[first.kind]) })
              : t('onboarding', 'openSettings')}
          </Button>
        </div>
      )}
      {settings?.hotkeyTaken && (
        // The way out comes first (Opensky FIX-1): one click to the shortcut field.
        <button type="button" className="readiness-card is-link" onClick={() => openSettings('shortcuts')}>
          {t('session', 'hotkeyTaken')}
        </button>
      )}
      <button type="button" className="readiness-row" onClick={() => setScreen('providers')} data-testid="readiness-model">
        <ProviderLogo id={current.id} label={current.provider} model={current.model} size={16} bare />
        <span className="readiness-name">{current.model || current.provider}</span>
        <span className={cx('readiness-state', !ready && 'is-warn')}>
          {ready && rehearsal ? t('session', 'dryRun') : ready ? <span className="sr-only">{state}</span> : state}
        </span>
        <StatusDot tone={ready ? 'success' : 'warning'} />
      </button>
    </div>
  )
}
