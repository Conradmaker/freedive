import {
  IconAlertTriangle,
  IconCheck,
  IconCircleCheck,
  IconCopy,
  IconDeviceDesktop,
  IconExternalLink,
  IconEye,
  IconKeyboard,
  IconRefresh,
  IconSettings,
  IconStethoscope,
  IconX
} from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import type { DoctorCheckV2 } from '@shared/bridge'
import type { PermissionKind } from '@shared/bridge'
import { Button, cx } from '../components/ui'
import { useT } from '../i18n'
import { providerLabel } from '../lib/provider-ui'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import { openSettings } from './SettingsScreen'

const GROUP_ORDER = ['platform', 'input', 'capture', 'permission', 'provider', 'audio', 'storage'] as const

const STATE_ICON = {
  ok: <IconCheck size={12} strokeWidth={2.4} />,
  warn: <IconAlertTriangle size={12} strokeWidth={2.2} />,
  error: <IconX size={12} strokeWidth={2.4} />
}

const SEVERITY = { ok: 0, warn: 1, error: 2 } as const
const worst = (checks: DoctorCheckV2[]): number => Math.max(0, ...checks.map((check) => SEVERITY[check.status]))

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
): { kind: 'voice' | 'providers' | 'openSettings'; permissionKind?: PermissionKind } | undefined {
  if (check.id.startsWith('permission-')) {
    const kind = check.id.slice('permission-'.length) as PermissionKind
    if (kind === 'screen' || kind === 'accessibility' || kind === 'microphone') {
      return { kind: 'openSettings', permissionKind: kind }
    }
  }
  if (check.group === 'provider' && check.status !== 'ok') return { kind: 'providers' }
  // Voice and speech problems are fixed in Settings › Voice; storage ones have nothing in Settings to change.
  if (check.group === 'audio') return { kind: 'voice' }
  return undefined
}

/**
 * Doctor (TASK-33), laid out as affectUI AI Chat / Fix Connection: a 640px column with the result and a recheck
 * button, the platform as a field card, then each group as a card of checks (22px state badge, name, one line,
 * a Fix action only on warnings/errors). Checks arrive pre-parallelized from the main process; re-running is one
 * click and flashes the rows.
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
  })
    .filter((group) => group.checks.length + group.idle.length > 0)
    // What needs fixing comes first, errors before warnings, so it shows without scrolling past the passes.
    .sort((a, b) => worst(b.checks) - worst(a.checks))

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

        <div className="doctor-result">
          <span className={cx('doctor-tile', doctor && (blocked ? 'is-warn' : 'is-ok'))} aria-hidden="true">
            {!doctor ? <IconStethoscope /> : blocked ? <IconAlertTriangle /> : <IconCircleCheck />}
          </span>
          <span className="doctor-result-text" data-testid="doctor-summary" role="status" aria-live="polite">
            <h2>
              {!doctor
                ? running
                  ? t('doctor', 'running')
                  : t('doctor', 'summaryLabel')
                : blocked
                  ? t('doctor', 'blockedTitle')
                  : t('doctor', 'readyTitle')}
            </h2>
            {summary && (
              <small>{t('doctor', 'summary', {
                  ok: summary.ok,
                  warn: t('doctor', 'summaryWarn', { count: summary.warn }),
                  error: t('doctor', 'summaryError', { count: summary.error })
                })}</small>
            )}
          </span>
          <Button
            size="sm"
            variant="secondary"
            icon={<IconRefresh size={14} aria-hidden="true" />}
            loading={running}
            onClick={() => void runChecks()}
            data-testid="doctor-run"
          >
            {doctor ? t('doctor', 'runAgain') : t('doctor', 'runChecks')}
          </Button>
        </div>

        {platform && (
          <section className="doctor-sec" aria-labelledby="doctor-platform">
            <div className="doctor-sec-head">
              <h3 id="doctor-platform">{t('doctor', 'groupPlatform')}</h3>
              <button
                type="button"
                className="doctor-copy"
                aria-label={copiedMeta ? t('common', 'copied') : t('common', 'copy')}
                title={copiedMeta ? t('common', 'copied') : t('common', 'copy')}
                onClick={() => void copyMeta()}
                data-testid="doctor-meta-copy"
              >
                {copiedMeta ? <IconCheck size={14} aria-hidden="true" /> : <IconCopy size={14} aria-hidden="true" />}
              </button>
            </div>
            <dl className="doctor-fields" data-testid="doctor-meta">
              <div>
                <dt>
                  <IconDeviceDesktop size={14} aria-hidden="true" />
                  {t('doctor', 'platformOs')}
                </dt>
                <dd>{t('doctor', 'metaOs', { os: platform.os, arch: platform.arch, release: platform.release })}</dd>
              </div>
              <div>
                <dt>
                  <IconKeyboard size={14} aria-hidden="true" />
                  {t('doctor', 'platformInputDriver')}
                </dt>
                <dd>
                  <code>{platform.inputDriver}</code> {t('doctor', 'metaInputNoInject')}
                </dd>
              </div>
              <div>
                <dt>
                  <IconEye size={14} aria-hidden="true" />
                  {t('doctor', 'platformCapture')}
                </dt>
                <dd>
                  <code>{platform.captureDriver}</code> {t('doctor', 'displayCount', { count: platform.displays.length })}
                </dd>
              </div>
            </dl>
          </section>
        )}

        {doctor &&
          groups.map((group) => (
            <section key={group.id} className="doctor-sec" aria-labelledby={`doctor-${group.id}`}>
              <div className="doctor-sec-head">
                <h3 id={`doctor-${group.id}`}>{group.label}</h3>
                {group.checks.length > 0 && (
                  <small>
                    {t('doctor', 'passedOf', {
                      ok: group.checks.filter((check) => check.status === 'ok').length,
                      count: group.checks.length
                    })}
                  </small>
                )}
              </div>
              <ol className="doctor-checks">
                {group.checks.map((check) => {
                  const action = check.status === 'ok' ? undefined : actionForCheck(check)
                  const detail = checkDetail(check, t)
                  return (
                    <li
                      key={check.id}
                      className={cx('doctor-check', flashChanged && 'is-changed')}
                      data-state={check.status}
                      data-blocking={check.blocking || undefined}
                      data-testid={`doctor-check-${check.id}`}
                    >
                      <span className="doctor-badge" aria-hidden="true">
                        {STATE_ICON[check.status]}
                      </span>
                      <span className="doctor-check-text">
                        <b id={`doctor-${check.id}-label`}>{checkLabel(check, t)}</b>
                        {detail && <small title={detail}>{detail}</small>}
                        {check.status !== 'ok' && (
                          <span className="sr-only">
                            {check.status === 'warn' ? t('doctor', 'statusWarn') : t('doctor', 'statusError')}
                            {check.blocking && ` · ${t('doctor', 'blocking')}`}
                          </span>
                        )}
                      </span>
                      {action?.kind === 'openSettings' && action.permissionKind && (
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<IconExternalLink size={14} aria-hidden="true" />}
                          aria-describedby={`doctor-${check.id}-label`}
                          onClick={() =>
                            void openPermissionSettings(action.permissionKind!).then(() => refreshPermissions())
                          }
                        >
                          {t('onboarding', 'openSettings')}
                        </Button>
                      )}
                      {action?.kind === 'providers' && (
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-describedby={`doctor-${check.id}-label`}
                          onClick={() => setScreen('providers')}
                        >
                          {t('doctor', 'reviewProvidersAction')}
                        </Button>
                      )}
                      {action?.kind === 'voice' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<IconSettings size={14} aria-hidden="true" />}
                          aria-describedby={`doctor-${check.id}-label`}
                          onClick={() => openSettings('voice')}
                        >
                          {t('doctor', 'fix')}
                        </Button>
                      )}
                    </li>
                  )
                })}
                {group.idle.length > 0 && (
                  <li className="doctor-check" data-state="idle" data-testid="doctor-idle">
                    <span className="doctor-badge" aria-hidden="true" />
                    <span className="doctor-check-text">
                      <b>{t('doctor', 'notSetUp')}</b>
                      <small>{group.idle.map((check) => checkLabel(check, t)).join(', ')}</small>
                    </span>
                    <Button size="sm" variant="ghost" onClick={() => setScreen('providers')}>
                      {t('doctor', 'reviewProvidersAction')}
                    </Button>
                  </li>
                )}
              </ol>
            </section>
          ))}

        <p className="doctor-footnote">
          <IconStethoscope size={14} aria-hidden="true" />
          <span>
            {t('doctor', 'footnoteCli')}
            <code>freedive --cli doctor</code>
            {t('doctor', 'footnoteOr')}
            <code>self-test</code>
            {t('doctor', 'footnoteOr')}
            <code>bench</code>
            {t('doctor', 'footnoteFromTerminal')}
          </span>
        </p>
      </div>
    </div>
  )
}
