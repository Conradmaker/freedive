import {
  IconAlertTriangle,
  IconCircleCheck,
  IconCircleX,
  IconExternalLink,
  IconRefresh,
  IconSettings,
  IconStethoscope
} from '@tabler/icons-react'
import { useEffect } from 'react'
import { Badge, Button, Card, cx, Spinner, type Tone } from '../components/ui'
import { useT } from '../i18n'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import type { DoctorCheckV2 } from '@shared/bridge'
import type { PermissionKind } from '@shared/bridge'

const GROUP_ORDER = ['platform', 'input', 'capture', 'permission', 'provider', 'audio', 'storage'] as const

function checkTone(status: 'ok' | 'warn' | 'error'): Tone {
  return status === 'ok' ? 'success' : status === 'warn' ? 'warning' : 'danger'
}

function translateKey(key: string, t: ReturnType<typeof useT>, params?: Record<string, string | number>): string {
  const [ns, ...rest] = key.split('.')
  const leaf = rest.join('.')
  if (ns === 'doctor' || ns === 'errors' || ns === 'providers' || ns === 'settings' || ns === 'onboarding' || ns === 'common') {
    const translated = t(ns as 'doctor', leaf as never, params)
    if (translated && translated !== `${ns}.${leaf}`) return translated
  }
  return key
}

function checkLabel(check: DoctorCheckV2, t: ReturnType<typeof useT>): string {
  const translated = translateKey(check.labelKey, t, check.detailParams)
  if (translated !== check.labelKey) return translated
  if (check.id.startsWith('provider-')) {
    const providerId = check.id.slice('provider-'.length)
    return t('doctor', 'providerCheck', { provider: providerId })
  }
  if (check.id.startsWith('permission-')) {
    const kind = check.id.slice('permission-'.length)
    if (kind === 'screen') return t('doctor', 'permissionScreen')
    if (kind === 'accessibility') return t('doctor', 'permissionAccessibility')
    if (kind === 'microphone') return t('doctor', 'permissionMicrophone')
  }
  if (check.id === 'input-driver') return t('doctor', 'inputDriver')
  if (check.id === 'screen-capture') return t('doctor', 'screenCapture')
  if (check.id === 'settings-directory') return t('doctor', 'settingsDirectory')
  if (check.id === 'secure-storage') return t('doctor', 'secureStorage')
  if (check.id === 'tts') return t('doctor', 'tts')
  if (check.id === 'stt') return t('doctor', 'stt')
  return check.labelKey
}

function checkDetail(check: DoctorCheckV2, t: ReturnType<typeof useT>): string {
  if (check.detailKey) {
    const translated = translateKey(check.detailKey, t, check.detailParams)
    if (translated !== check.detailKey) return translated
  }
  return check.detail ?? ''
}

function actionForCheck(check: DoctorCheckV2): { kind: 'settings' | 'providers' | 'openSettings'; permissionKind?: PermissionKind } | undefined {
  if (check.id.startsWith('permission-')) {
    const kind = check.id.slice('permission-'.length) as PermissionKind
    if (kind === 'screen' || kind === 'accessibility' || kind === 'microphone') {
      return { kind: 'openSettings', permissionKind: kind }
    }
  }
  if (check.group === 'provider' && check.status !== 'ok') return { kind: 'providers' }
  if (check.group === 'storage' || check.group === 'audio') return { kind: 'settings' }
  return undefined
}

/**
 * Doctor with translated labels, severity summary (blocking/warn/ok),
 * structured groups and action links. Checks arrive pre-parallelized from
 * the main process; re-running is one click. Permission rows can open the
 * OS settings pane directly.
 */
export function DoctorScreen(): React.JSX.Element {
  const t = useT()
  const doctor = useSetupStore((state) => state.doctorV2)
  const running = useSetupStore((state) => state.doctorV2Running)
  const runDoctorV2 = useSetupStore((state) => state.runDoctorV2)
  const openPermissionSettings = useSetupStore((state) => state.openPermissionSettings)
  const refreshPermissions = useAppStore((state) => state.refreshPermissions)
  const setScreen = useAppStore((state) => state.setScreen)
  const platform = doctor?.platform ?? useAppStore.getState().state?.platform

  useEffect(() => {
    if (!doctor && !running) void runDoctorV2()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const groups = GROUP_ORDER.map((group) => {
    const checks = (doctor?.checks ?? []).filter((check) => check.group === group)
    const label =
      group === 'platform'
        ? t('doctor', 'groupPlatform')
        : group === 'permission'
          ? t('doctor', 'groupPermissions')
          : group === 'provider'
            ? t('doctor', 'groupProviders')
            : group === 'audio'
              ? t('doctor', 'groupAudio')
              : group === 'storage'
                ? t('doctor', 'groupStorage')
                : group === 'capture'
                  ? t('doctor', 'groupCapture')
                  : t('doctor', 'groupInput')
    return { id: group, label, checks }
  }).filter((group) => group.checks.length > 0)

  const summary = doctor?.summary
  const blocked = (summary?.blocking ?? 0) > 0 || (summary?.error ?? 0) > 0

  return (
    <div className="screen">
      <header className="screen-header">
        <div>
          <h1 className="screen-title">{t('doctor', 'title')}</h1>
          <p className="screen-subtitle">{t('doctor', 'subtitle')}</p>
        </div>
        <Button
          variant="primary"
          icon={running ? <Spinner size={14} /> : <IconRefresh size={15} stroke={2} aria-hidden="true" />}
          loading={running}
          onClick={() => void runDoctorV2()}
          data-testid="doctor-run"
        >
          {doctor ? t('doctor', 'runAgain') : t('doctor', 'runChecks')}
        </Button>
      </header>
      <div className="screen-body doctor-layout">
        {platform && (
          <div className="platform-cards">
            <div className="platform-card">
              <span className="platform-label">{t('doctor', 'platformOs')}</span>
              <span className="platform-value">
                {platform.os}
                {platform.os === 'windows' ? ' (alpha)' : ''} · {platform.arch}
              </span>
              <span className="platform-sub">{platform.release}</span>
            </div>
            <div className="platform-card">
              <span className="platform-label">{t('doctor', 'platformInputDriver')}</span>
              <span className="platform-value">{platform.inputDriver}</span>
              <span className="platform-sub">{t('doctor', 'inputSubDryRun')}</span>
            </div>
            <div className="platform-card">
              <span className="platform-label">{t('doctor', 'platformCapture')}</span>
              <span className="platform-value">{platform.captureDriver}</span>
              <span className="platform-sub">
                {t('doctor', 'displayCount', { count: platform.displays.length })}
              </span>
            </div>
          </div>
        )}

        {!doctor && running && (
          <Card>
            <div className="inspector-empty">
              <Spinner size={16} />
              <span>{t('doctor', 'running')}</span>
            </div>
          </Card>
        )}

        {doctor && summary && (
          <>
            <div className={cx('doctor-summary', blocked ? 'is-error' : 'is-ok')} data-testid="doctor-summary">
              {blocked ? (
                <IconAlertTriangle size={18} stroke={1.9} aria-hidden="true" />
              ) : (
                <IconCircleCheck size={18} stroke={1.9} aria-hidden="true" />
              )}
              <span>
                {blocked
                  ? `${t('doctor', 'summaryBlocked')} · ${t('doctor', 'summary', { ok: summary.ok, warn: summary.warn, error: summary.error })}`
                  : t('doctor', 'summaryOk', { ok: summary.ok })}
              </span>
              {summary.blocking > 0 && (
                <Badge tone="danger">
                  {t('doctor', 'blocking')} · {summary.blocking}
                </Badge>
              )}
            </div>
            {groups.map((group) => (
              <Card
                key={group.id}
                title={group.label}
                subtitle={t('doctor', 'checksCount', { count: group.checks.length })}
              >
                <ul className="doctor-list">
                  {group.checks.map((check) => {
                    const action = actionForCheck(check)
                    return (
                      <li key={check.id} className={cx('doctor-row', `doctor-${check.status}`)}>
                        <span className={cx('doctor-icon', `tone-${checkTone(check.status)}`)}>
                          {check.status === 'ok' ? (
                            <IconCircleCheck size={17} stroke={1.8} aria-hidden="true" />
                          ) : check.status === 'warn' ? (
                            <IconAlertTriangle size={17} stroke={1.8} aria-hidden="true" />
                          ) : (
                            <IconCircleX size={17} stroke={1.8} aria-hidden="true" />
                          )}
                        </span>
                        <div className="doctor-text">
                          <div className="doctor-title-row">
                            <strong>{checkLabel(check, t)}</strong>
                            <Badge tone={checkTone(check.status)}>
                              {check.status === 'ok'
                                ? t('doctor', 'statusOk')
                                : check.status === 'warn'
                                  ? t('doctor', 'statusWarn')
                                  : t('doctor', 'statusError')}
                            </Badge>
                            {check.blocking && <Badge tone="danger">{t('doctor', 'blocking')}</Badge>}
                          </div>
                          <p>{checkDetail(check, t)}</p>
                        </div>
                        {action && check.status !== 'ok' && (
                          <div className="doctor-action">
                            {action.kind === 'openSettings' && action.permissionKind && (
                              <Button
                                size="sm"
                                variant="secondary"
                                icon={<IconExternalLink size={13} stroke={1.9} aria-hidden="true" />}
                                onClick={() => void openPermissionSettings(action.permissionKind!).then(() => refreshPermissions())}
                              >
                                {t('onboarding', 'openSettings')}
                              </Button>
                            )}
                            {action.kind === 'providers' && (
                              <Button size="sm" variant="secondary" icon={<IconSettings size={13} stroke={1.9} aria-hidden="true" />} onClick={() => setScreen('providers')}>
                                {t('doctor', 'reviewProvidersAction')}
                              </Button>
                            )}
                            {action.kind === 'settings' && (
                              <Button size="sm" variant="ghost" icon={<IconSettings size={13} stroke={1.9} aria-hidden="true" />} onClick={() => setScreen('settings')}>
                                {t('common', 'settings')}
                              </Button>
                            )}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </Card>
            ))}
          </>
        )}
        <div className="doctor-footnote">
          <span className="doctor-footnote-icon">
            <IconStethoscope size={15} stroke={1.8} aria-hidden="true" />
          </span>
          <span>
            {t('doctor', 'footnoteCli')}
            <code>freedive --cli doctor</code>
            {t('doctor', 'footnoteOr')}
            <code>self-test</code>
            {t('doctor', 'footnoteOr')}
            <code>bench</code>
            {t('doctor', 'footnoteFromTerminal')}
          </span>
        </div>
      </div>
    </div>
  )
}
