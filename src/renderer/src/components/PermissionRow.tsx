import {
  IconAlertTriangle,
  IconCircleCheck,
  IconMicrophone,
  IconRefresh,
  IconRobot,
  IconScreenShare,
  IconSettings,
  IconShieldCheck
} from '@tabler/icons-react'
import type { PermissionKind, PermissionStatus } from '@shared/bridge'
import { useT } from '../i18n'
import { Badge, Button, type Tone } from './ui'

function permissionIcon(kind: PermissionKind): React.JSX.Element {
  if (kind === 'screen') return <IconScreenShare size={17} stroke={1.7} aria-hidden="true" />
  if (kind === 'accessibility') return <IconRobot size={17} stroke={1.7} aria-hidden="true" />
  return <IconMicrophone size={17} stroke={1.7} aria-hidden="true" />
}

function permissionTone(status: PermissionStatus['status']): Tone {
  if (status === 'granted') return 'success'
  if (status === 'denied' || status === 'restricted') return 'warning'
  return 'neutral'
}

function requiresRestart(kind: PermissionKind): boolean {
  return kind === 'screen' || kind === 'accessibility'
}

/**
 * One permission row with status, why-it-matters copy, the OS settings hint,
 * Open System Settings / Request / Check again actions and the macOS TCC
 * restart note. Reused by the onboarding wizard and the readiness bar.
 */
export function PermissionRow({
  permission,
  why,
  onOpenSettings,
  onRequest,
  onRecheck,
  busy = false
}: {
  permission: PermissionStatus
  why: string
  onOpenSettings?: (kind: PermissionKind) => void
  onRequest?: (kind: PermissionKind) => void
  onRecheck?: (kind: PermissionKind) => void
  busy?: boolean
}): React.JSX.Element {
  const t = useT()
  const granted = permission.status === 'granted'
  const statusLabel =
    permission.status === 'granted'
      ? t('onboarding', 'granted')
      : permission.status === 'denied' || permission.status === 'restricted'
        ? t('onboarding', 'denied')
        : t('onboarding', 'notDetermined')

  return (
    <li className="permission-row" data-testid={`permission-${permission.kind}`}>
      <span className="onboarding-icon">{permissionIcon(permission.kind)}</span>
      <div className="permission-row-text">
        <div className="onboarding-row-title">
          <strong>
            {permission.kind === 'screen'
              ? t('onboarding', 'screenRecording')
              : permission.kind === 'accessibility'
                ? t('onboarding', 'accessibility')
                : t('onboarding', 'microphone')}
          </strong>
          <Badge tone={permissionTone(permission.status)} dot>
            {granted ? <IconCircleCheck size={12} stroke={2.2} aria-hidden="true" /> : null}
            {statusLabel}
          </Badge>
        </div>
        <p>{why}</p>
        {!granted && permission.settingsHint && <p className="onboarding-hint">{permission.settingsHint}</p>}
        {!granted && requiresRestart(permission.kind) && (
          <p className="permission-restart-note">
            <IconAlertTriangle size={13} stroke={1.9} aria-hidden="true" /> {t('onboarding', 'restartRequired')}
          </p>
        )}
      </div>
      <div className="permission-row-actions">
        {!granted && permission.canRequest && onRequest && (
          <Button size="sm" loading={busy} onClick={() => onRequest(permission.kind)}>
            {t('onboarding', 'request')}
          </Button>
        )}
        {!granted && onOpenSettings && (
          <Button size="sm" variant="secondary" icon={<IconSettings size={14} stroke={1.8} aria-hidden="true" />} onClick={() => onOpenSettings(permission.kind)}>
            {t('onboarding', 'openSettings')}
          </Button>
        )}
        {onRecheck && (
          <Button size="sm" variant="ghost" icon={<IconRefresh size={13} stroke={1.9} aria-hidden="true" />} onClick={() => onRecheck(permission.kind)}>
            {t('onboarding', 'recheck')}
          </Button>
        )}
        {granted && <IconShieldCheck size={16} stroke={1.8} className="permission-ok" aria-hidden="true" />}
      </div>
    </li>
  )
}
