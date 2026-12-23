import {
  IconAlertTriangle,
  IconCheck,
  IconChevronDown,
  IconCircleCheck,
  IconCopy,
  IconRefresh,
  IconStethoscope,
  IconX
} from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import type { DoctorCheckV2 } from '@shared/bridge'
import type { PermissionKind } from '@shared/bridge'
import { Page, PageGroup } from '../components/Page'
import { Button, IconButton, cx } from '../components/ui'
import { useT } from '../i18n'
import { providerLabel } from '../lib/provider-ui'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import { openSettings } from '../store/settings-section'

const GROUP_ORDER = ['platform', 'input', 'capture', 'permission', 'provider', 'audio', 'storage'] as const

const STATE_ICON = {
  ok: <IconCheck size={12} strokeWidth={2.4} />,
  warn: <IconAlertTriangle size={12} strokeWidth={2.2} />,
  error: <IconX size={12} strokeWidth={2.4} />
}

const SEVERITY = { ok: 0, warn: 1, error: 2 } as const

const GROUP_LABEL = {
  platform: 'groupPlatform',
  input: 'groupInput',
  capture: 'groupCapture',
  permission: 'groupPermissions',
  provider: 'groupProviders',
  audio: 'groupAudio',
  storage: 'groupStorage'
} as const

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
 * Doctor: what is wrong comes first, each line with the one button that fixes it (affectUI AI Chat / Fix Connection
 * checks). What works is one line per area and opens on demand, so thirty passes never hide the one failure.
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
  const [openGroup, setOpenGroup] = useState<string>()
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

  // A model nobody set up is not a finding: Models lists what can be added.
  const checks = GROUP_ORDER.flatMap((group) => (doctor?.checks ?? []).filter((check) => check.group === group && !check.unconfigured))
  const problems = checks.filter((check) => check.status !== 'ok').sort((a, b) => SEVERITY[b.status] - SEVERITY[a.status])
  const passed = GROUP_ORDER.map((id) => ({ id, checks: checks.filter((check) => check.group === id && check.status === 'ok') })).filter(
    (group) => group.checks.length > 0
  )

  const summary = doctor?.summary
  const blocked = (summary?.blocking ?? 0) > 0 || (summary?.error ?? 0) > 0
  const facts = platform
    ? [
        { id: 'os', label: t('doctor', 'platformOs'), value: t('doctor', 'metaOs', { os: platform.os, arch: platform.arch, release: platform.release }) },
        { id: 'input', label: t('doctor', 'platformInputDriver'), value: platform.inputDriver },
        {
          id: 'capture',
          label: t('doctor', 'platformCapture'),
          value: `${platform.captureDriver} · ${t('doctor', 'displayCount', { count: platform.displays.length })}`
        }
      ]
    : []

  const copyMeta = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(facts.map((fact) => `${fact.label}: ${fact.value}`).join('\n'))
      setCopiedMeta(true)
      if (copyTimer.current) clearTimeout(copyTimer.current)
      copyTimer.current = setTimeout(() => setCopiedMeta(false), 1400)
    } catch {
      // Clipboard can be unavailable (permissions); leave the button quiet.
    }
  }

  const fixButton = (check: DoctorCheckV2): React.JSX.Element | null => {
    const action = actionForCheck(check)
    if (!action) return null
    const [label, run] =
      action.kind === 'openSettings'
        ? [t('onboarding', 'openSettings'), () => void openPermissionSettings(action.permissionKind!).then(() => refreshPermissions())]
        : action.kind === 'providers'
          ? [t('doctor', 'reviewProvidersAction'), () => setScreen('providers')]
          : [t('doctor', 'fix'), () => openSettings('voice')]
    return (
      <Button size="sm" variant="secondary" aria-describedby={`doctor-${check.id}-label`} onClick={run}>
        {label}
      </Button>
    )
  }

  return (
    <Page title={t('doctor', 'title')} subtitle={t('doctor', 'subtitle')}>
      <div className="page-card">
        <div className="doctor-result">
          <span className={cx('doctor-tile', doctor && (blocked ? 'is-warn' : 'is-ok'))} aria-hidden="true">
            {!doctor ? <IconStethoscope /> : blocked ? <IconAlertTriangle /> : <IconCircleCheck />}
          </span>
          <span className="doctor-result-text" data-testid="doctor-summary" role="status" aria-live="polite">
            <h2>
              {doctor ? t('doctor', blocked ? 'blockedTitle' : 'readyTitle') : t('doctor', running ? 'running' : 'summaryLabel')}
            </h2>
            {summary && (
              <small>
                {t('doctor', 'summary', {
                  // Counted from what is listed below, so the line and the list never disagree.
                  ok: checks.length - problems.length,
                  warn: t('doctor', 'summaryWarn', { count: problems.filter((check) => check.status === 'warn').length }),
                  error: t('doctor', 'summaryError', { count: problems.filter((check) => check.status === 'error').length })
                })}
              </small>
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
            {t('doctor', doctor ? 'runAgain' : 'runChecks')}
          </Button>
        </div>
      </div>

      {problems.length > 0 && (
        <PageGroup title={t('doctor', 'toFix')} testId="doctor-problems">
          <ol className="page-card">
            {problems.map((check) => {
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
                    {detail && <small>{detail}</small>}
                    <span className="sr-only">
                      {t('doctor', check.status === 'warn' ? 'statusWarn' : 'statusError')}
                      {check.blocking && ` · ${t('doctor', 'blocking')}`}
                    </span>
                  </span>
                  {fixButton(check)}
                </li>
              )
            })}
          </ol>
        </PageGroup>
      )}

      {passed.length > 0 && (
        <PageGroup title={t('doctor', 'working')} testId="doctor-passed">
          <ul className="page-card">
            {passed.map((group) => {
              const open = openGroup === group.id
              return (
                <li key={group.id} className={cx('doctor-group', flashChanged && 'is-changed')}>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenGroup(open ? undefined : group.id)}
                    data-testid={`doctor-group-${group.id}`}
                  >
                    <IconCheck size={14} aria-hidden="true" />
                    <span>{t('doctor', GROUP_LABEL[group.id])}</span>
                    <small>{group.checks.length}</small>
                    <IconChevronDown size={14} aria-hidden="true" />
                  </button>
                  {open && (
                    <dl>
                      {group.checks.map((check) => (
                        <div key={check.id} data-testid={`doctor-check-${check.id}`}>
                          <dt>{checkLabel(check, t)}</dt>
                          <dd>{checkDetail(check, t)}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </li>
              )
            })}
          </ul>
        </PageGroup>
      )}

      {platform && (
        <PageGroup
          title={t('doctor', 'thisComputer')}
          aside={
            <IconButton size="sm" label={t('common', copiedMeta ? 'copied' : 'copy')} onClick={() => void copyMeta()} data-testid="doctor-meta-copy">
              {copiedMeta ? <IconCheck size={14} aria-hidden="true" /> : <IconCopy size={14} aria-hidden="true" />}
            </IconButton>
          }
        >
          <dl className="doctor-fields" data-testid="doctor-meta">
            {facts.map((fact) => (
              <div key={fact.id}>
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
          <p className="doctor-footnote">
            {t('doctor', 'footnoteCli')} <code>freedive --cli doctor</code>
          </p>
        </PageGroup>
      )}
    </Page>
  )
}
