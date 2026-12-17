import {
  IconAlertTriangle,
  IconCircleCheck,
  IconCircleDashed,
  IconCircleX,
  IconCopy,
  IconExternalLink,
  IconRefresh,
  IconSettings,
  IconStethoscope
} from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import type { DoctorCheckV2 } from '@shared/bridge'
import type { PermissionKind } from '@shared/bridge'
import { Badge, Button, EmptyState, Spinner, cx, type Tone } from '../components/ui'
import { useT } from '../i18n'
import { providerLabel } from '../lib/provider-ui'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'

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

function providerIdForCheck(check: DoctorCheckV2): string | undefined {
  if (check.group !== 'provider' || !check.id.startsWith('provider-')) return undefined
  return check.id.slice('provider-'.length)
}

function localizedProviderName(check: DoctorCheckV2, t: ReturnType<typeof useT>): string | undefined {
  const providerId = providerIdForCheck(check)
  if (!providerId) return undefined
  const label = providerLabel({ id: providerId }, t as never)
  if (label && !label.startsWith('providers.')) return label
  const param = check.detailParams?.provider
  return typeof param === 'string' && param ? param : providerId
}

function checkLabel(check: DoctorCheckV2, t: ReturnType<typeof useT>): string {
  if (providerIdForCheck(check)) return localizedProviderName(check, t) ?? check.labelKey
  const translated = translateKey(check.labelKey, t, check.detailParams)
  if (translated !== check.labelKey) return translated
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
    const providerName = localizedProviderName(check, t)
    const params = providerName ? { ...check.detailParams, provider: providerName } : check.detailParams
    const translated = translateKey(check.detailKey, t, params)
    if (translated !== check.detailKey) return translated
  }
  return check.detail ?? ''
}

function actionForCheck(
  check: DoctorCheckV2
): { kind: 'settings' | 'providers' | 'openSettings'; permissionKind?: PermissionKind } | undefined {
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
 * Doctor (TASK-33, design bible D5): one centered 880px column — soft
 * summary bar with recheck/settings actions, muted platform meta row, flat
 * grouped check rows with hairline separators and Fix actions only on
 * warnings/errors. Checks arrive pre-parallelized from the main process;
 * re-running is one click and flashes changed rows.
 */
export function DoctorScreen(): React.JSX.Element {
  const t = useT()
  const doctor = useSetupStore((state) => state.doctorV2)
  const running = useSetupStore((state) => state.doctorV2Running)
  const runDoctorV2 = useSetupStore((state) => state.runDoctorV2)
  const openPermissionSettings = useSetupStore((state) => state.openPermissionSettings)
  const refreshPermissions = useAppStore((state) => state.refreshPermissions)
  const setScreen = useAppStore((state) => state.setScreen)
  const appPlatform = useAppStore((state) => state.state?.platform)
  const platform = doctor?.platform ?? appPlatform
  const [flashChanged, setFlashChanged] = useState(false)
  const [copiedMeta, setCopiedMeta] = useState(false)
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!doctor && !running) void runDoctorV2()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    return () => {
      if (flashTimer.current) clearTimeout(flashTimer.current)
      if (copyTimer.current) clearTimeout(copyTimer.current)
    }
  }, [])

  const runChecks = async (): Promise<void> => {
    if (flashTimer.current) clearTimeout(flashTimer.current)
    setFlashChanged(false)
    await runDoctorV2()
    setFlashChanged(true)
    flashTimer.current = setTimeout(() => setFlashChanged(false), 650)
  }

  const groups = GROUP_ORDER.map((group) => {
    const all = (doctor?.checks ?? []).filter((check) => check.group === group)
    const checks = all.filter((check) => !check.unconfigured)
    const idle = all.filter((check) => check.unconfigured)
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
    return { id: group, label, checks, idle }
  }).filter((group) => group.checks.length + group.idle.length > 0)

  const summary = doctor?.summary
  const blocked = (summary?.blocking ?? 0) > 0 || (summary?.error ?? 0) > 0
  const metaText = platform
    ? [
        t('doctor', 'metaOs', { os: platform.os, arch: platform.arch, release: platform.release }),
        `${t('doctor', 'metaInput', { driver: platform.inputDriver })} · ${t('doctor', 'metaInputNoInject')}`,
        `${t('doctor', 'metaCapture', { driver: platform.captureDriver })} · ${t('doctor', 'displayCount', {
          count: platform.displays.length
        })}`
      ].join(' · ')
    : ''

  const copyMeta = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(metaText)
      setCopiedMeta(true)
      if (copyTimer.current) clearTimeout(copyTimer.current)
      copyTimer.current = setTimeout(() => setCopiedMeta(false), 1400)
    } catch {
      // Clipboard can be unavailable (permissions); leave the button quiet.
    }
  }

  return (
    <div className="screen">
      <div className="screen-body doctor-layout">
        <header className="doctor-head">
          <h1 className="screen-title">{t('doctor', 'title')}</h1>
          <p className="screen-subtitle">{t('doctor', 'subtitle')}</p>
        </header>

        <div
          className={cx('doctor-summary', doctor ? (blocked ? 'is-error' : 'is-ok') : 'is-neutral')}
          data-testid="doctor-summary"
          role="status"
          aria-live="polite"
        >
          <span className="doctor-summary-text">
            {blocked ? (
              <IconAlertTriangle size={16} aria-hidden="true" />
            ) : (
              <IconCircleCheck size={16} aria-hidden="true" />
            )}
            <span>
              {!doctor
                ? running
                  ? t('doctor', 'running')
                  : t('doctor', 'summaryLabel')
                : blocked
                  ? `${t('doctor', 'summaryBlocked')} · ${t('doctor', 'summary', { ok: summary!.ok, warn: summary!.warn, error: summary!.error })}`
                  : t('doctor', 'summaryOk', { ok: summary!.ok, count: summary!.ok })}
            </span>
          </span>
          {summary && summary.blocking > 0 && (
            <Badge size="sm" tone="danger">
              {t('doctor', 'blocking')} · {summary.blocking}
            </Badge>
          )}
          <span className="doctor-summary-actions">
            <Button
              size="md"
              variant="secondary"
              icon={<IconRefresh size={14} aria-hidden="true" />}
              loading={running}
              onClick={() => void runChecks()}
              data-testid="doctor-run"
            >
              {doctor ? t('doctor', 'runAgain') : t('doctor', 'runChecks')}
            </Button>
            <Button
              size="md"
              variant="ghost"
              icon={<IconSettings size={14} aria-hidden="true" />}
              onClick={() => setScreen('settings')}
              data-testid="doctor-settings"
              aria-label={t('common', 'settings')}
            >
              {t('common', 'settings')}
            </Button>
          </span>
        </div>

        {platform && (
          <div className="doctor-meta" data-testid="doctor-meta">
            <span className="doctor-meta-text">{metaText}</span>
            <button
              type="button"
              className="doctor-meta-copy"
              aria-label={copiedMeta ? t('common', 'copied') : t('common', 'copy')}
              title={copiedMeta ? t('common', 'copied') : t('common', 'copy')}
              onClick={() => void copyMeta()}
              data-testid="doctor-meta-copy"
            >
              {copiedMeta ? (
                <IconCircleCheck size={14} aria-hidden="true" />
              ) : (
                <IconCopy size={14} aria-hidden="true" />
              )}
            </button>
          </div>
        )}

        {!doctor && running && <EmptyState bare icon={<Spinner size={18} />} title={t('doctor', 'running')} />}

        {doctor &&
          groups.map((group) => (
            <section key={group.id} className="doctor-group" aria-label={group.label}>
              <div className="doctor-group-head">
                <h2>{group.label}</h2>
                <span>{t('doctor', 'checksCount', { count: group.checks.length })}</span>
              </div>
              <ul className="doctor-list">
                {group.checks.map((check) => {
                  const action = actionForCheck(check)
                  const showAction = action && check.status !== 'ok'
                  return (
                    <li
                      key={check.id}
                      className={cx(
                        'doctor-row',
                        `doctor-${check.status}`,
                        flashChanged && 'is-changed'
                      )}
                      data-testid={`doctor-check-${check.id}`}
                    >
                      <span className={cx('doctor-icon', `tone-${checkTone(check.status)}`)}>
                        {check.status === 'ok' ? (
                          <IconCircleCheck size={16} aria-hidden="true" />
                        ) : check.status === 'warn' ? (
                          <IconAlertTriangle size={16} aria-hidden="true" />
                        ) : (
                          <IconCircleX size={16} aria-hidden="true" />
                        )}
                      </span>
                      <div className="doctor-text">
                        <div className="doctor-title-row">
                          <strong>{checkLabel(check, t)}</strong>
                          {check.status !== 'ok' && (
                            <Badge size="sm" tone={checkTone(check.status)}>
                              {check.status === 'warn' ? t('doctor', 'statusWarn') : t('doctor', 'statusError')}
                            </Badge>
                          )}
                          {check.blocking && (
                            <Badge size="sm" tone="danger">
                              {t('doctor', 'blocking')}
                            </Badge>
                          )}
                        </div>
                        <p>{checkDetail(check, t)}</p>
                      </div>
                      {showAction && action && (
                        <div className="doctor-action">
                          {action.kind === 'openSettings' && action.permissionKind && (
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={<IconExternalLink size={14} aria-hidden="true" />}
                              onClick={() =>
                                void openPermissionSettings(action.permissionKind!).then(() =>
                                  refreshPermissions()
                                )
                              }
                            >
                              {t('onboarding', 'openSettings')}
                            </Button>
                          )}
                          {action.kind === 'providers' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={<IconSettings size={14} aria-hidden="true" />}
                              onClick={() => setScreen('providers')}
                            >
                              {t('doctor', 'reviewProvidersAction')}
                            </Button>
                          )}
                          {action.kind === 'settings' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={<IconSettings size={14} aria-hidden="true" />}
                              onClick={() => setScreen('settings')}
                            >
                              {t('doctor', 'fix')}
                            </Button>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
                {group.idle.length > 0 && (
                  <li className="doctor-row doctor-idle" data-testid="doctor-idle">
                    <span className="doctor-icon">
                      <IconCircleDashed size={16} aria-hidden="true" />
                    </span>
                    <div className="doctor-text">
                      <strong>{t('doctor', 'notSetUp')}</strong>
                      <p>{group.idle.map((check) => checkLabel(check, t)).join(', ')}</p>
                    </div>
                    <div className="doctor-action">
                      <Button size="sm" variant="ghost" onClick={() => setScreen('providers')}>
                        {t('doctor', 'reviewProvidersAction')}
                      </Button>
                    </div>
                  </li>
                )}
              </ul>
            </section>
          ))}

        <div className="doctor-footnote">
          <span className="doctor-footnote-icon">
            <IconStethoscope size={14} aria-hidden="true" />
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
