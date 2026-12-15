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
import { useState } from 'react'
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
 * One permission row (TASK-19 §3.1): status, short why copy, ONE primary
 * action (Open System Settings when denied, Request when not yet asked),
 * an icon-only recheck button whose accessible name stays
 * t('onboarding','recheck'), and the OS path behind a details disclosure
 * so the repeated restart/path copy leaves the row. The shared TCC note
 * lives once in the onboarding card header. Reused by onboarding only.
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
  const [showPath, setShowPath] = useState(false)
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
        {!granted && permission.settingsHint && (
          <div className="permission-path">
            <button
              type="button"
              className="permission-path-toggle"
              aria-expanded={showPath}
              onClick={() => setShowPath((open) => !open)}
            >
              {t('onboarding', 'showPath')}
            </button>
            {showPath && <p className="onboarding-hint">{permission.settingsHint}</p>}
          </div>
        )}
        {!granted && requiresRestart(permission.kind) && (
          <p className="permission-restart-note">
            <IconAlertTriangle size={13} stroke={1.9} aria-hidden="true" /> {t('onboarding', 'restartRequired')}
          </p>
        )}
      </div>
      <div className="permission-row-actions">
        {!granted && (permission.status === 'denied' || permission.status === 'restricted') && onOpenSettings ? (
          <Button variant="primary" icon={<IconSettings size={14} stroke={1.8} aria-hidden="true" />} onClick={() => onOpenSettings(permission.kind)}>
            {t('onboarding', 'openSettings')}
          </Button>
        ) : !granted && permission.canRequest && onRequest ? (
          <Button loading={busy} onClick={() => onRequest(permission.kind)}>
            {t('onboarding', 'request')}
          </Button>
        ) : null}
        {onRecheck && permission.canRequest !== undefined && (
          <Button
            size="sm"
            variant="ghost"
            icon={<IconRefresh size={13} stroke={1.9} aria-hidden="true" />}
            aria-label={t('onboarding', 'recheck')}
            onClick={() => onRecheck(permission.kind)}
          />
        )}
        {granted && <IconShieldCheck size={16} stroke={1.8} className="permission-ok" aria-hidden="true" />}
      </div>
    </li>
  )
}
