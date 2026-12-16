import {
  IconAlertTriangle,
  IconArrowRight,
  IconCheck,
  IconPlugConnected,
  IconSettings,
  IconShieldCheck,
  IconShieldLock
} from '@tabler/icons-react'
import { motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { drivePreflightIssues } from '../components/ReadinessBar'
import { Badge, Button, Card, Select, StatusDot, cx, type Tone } from '../components/ui'
import { detectLocale, useI18n, useT } from '../i18n'
import { permissionSummaryText } from '../lib/permissions'
import { detailTextFor, healthLabel, providerLabel } from '../lib/provider-ui'
import { simulateStudioPermissions } from '../lib/studio-tools'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import type { PermissionStatus } from '@shared/bridge'
import type { SupportedLocale } from '@shared/locale'

const STEPS = ['mode', 'review'] as const

function platformHint(os: string | undefined, t: ReturnType<typeof useT>): string {
  if (os === 'macos') return t('onboarding', 'platformMacHint')
  if (os === 'windows') return t('onboarding', 'platformWindowsHint')
  return t('onboarding', 'platformLinuxHint')
}

/**
 * 2-step onboarding (TASK-33, design bible D1): Mode → Review/start.
 * Step 1 picks Dry run or Drive with an explicit disclosure link; step 2
 * summarizes Permissions, Provider, Language, Safety and Disclosure in one
 * responsive card grid. Provider connection delegates to Providers; the
 * wizard keeps its step in setup-store so a trip returns to the same step.
 */
export function OnboardingScreen(): React.JSX.Element {
  const t = useT()
  const { setLocale } = useI18n()
  const permissions = useAppStore((state) => state.permissions)
  const refreshPermissions = useAppStore((state) => state.refreshPermissions)
  const requestPermission = useAppStore((state) => state.requestPermission)
  const dismissOnboarding = useAppStore((state) => state.dismissOnboarding)
  const setMode = useAppStore((state) => state.setMode)
  const setScreen = useAppStore((state) => state.setScreen)
  const settings = useAppStore((state) => state.settings)
  const platform = useAppStore((state) => state.state?.platform)
  const updateSettingsV2 = useSetupStore((state) => state.updateSettingsV2)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const statusesV2 = useSetupStore((state) => state.statusesV2)
  const openPermissionSettings = useSetupStore((state) => state.openPermissionSettings)
  const refreshStatusesV2 = useSetupStore((state) => state.refreshStatusesV2)
  const step = useSetupStore((state) => state.onboardingStep)
  const setStep = useSetupStore((state) => state.setOnboardingStep)
  const bridgeKind = useAppStore((state) => state.bridgeKind)
  const providers = useAppStore((state) => state.providers)
  const [busy, setBusy] = useState(false)
  const [skipped, setSkipped] = useState(false)
  const [drivePreflightOpen, setDrivePreflightOpen] = useState(false)
  const [driveConfirmOpen, setDriveConfirmOpen] = useState(false)
  const [rechecking, setRechecking] = useState(false)
  const titleRef = useRef<HTMLHeadingElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const modalRef = useRef<HTMLDivElement | null>(null)
  const modalReturnRef = useRef<HTMLElement | null>(null)
  const disclosureRef = useRef<HTMLElement | null>(null)
  const driveModalOpen = drivePreflightOpen || driveConfirmOpen
  const lastStep = STEPS.length - 1

  useEffect(() => {
    void refreshStatusesV2()
    void refreshPermissions()
  }, [refreshStatusesV2, refreshPermissions])

  useEffect(() => {
    // Step changes must start at the top even if the previous screen was
    // scrolled; the action bar is fixed, so Continue/Skip stay reachable.
    const node = scrollRef.current
    if (!node) return
    if (typeof node.scrollTo === 'function') node.scrollTo({ top: 0 })
    else node.scrollTop = 0
  }, [step])

  useEffect(() => {
    // Focus the step 1 title and the final primary action so keyboard users
    // never land on <body> after a step transition (audit §6.4).
    if (step === lastStep) {
      const start = document.querySelector<HTMLElement>('[data-testid="onboarding-start"]')
      start?.focus()
    } else titleRef.current?.focus()
  }, [step, lastStep])

  const mode = settingsV2?.mode ?? settings?.mode ?? 'dry-run'
  const providerId = settingsV2?.providerId ?? settings?.providerId ?? 'demo'
  const activeProvider = providers.find((provider) => provider.id === providerId)
  const activeStatus = statusesV2[providerId]
  const activeHealth = activeStatus?.health
  const activeDetail = detailTextFor(activeStatus, (ns, key, params) =>
    t(ns as never, key as never, params)
  )
  const activeProviderName =
    providerId === 'demo'
      ? t('onboarding', 'providerDemo')
      : activeProvider
        ? providerLabel(activeProvider, t as never)
        : t('common', 'unknown')
  const permissionText = permissionSummaryText(permissions, (ns, key, params) =>
    t(ns as never, key as never, params)
  )
  const savedApiProviders = providers.filter(
    (provider) =>
      settingsV2?.apiKeyStored?.[provider.id] === true ||
      settingsV2?.providerKeySource?.[provider.id]?.active === 'stored'
  )
  const driveIssues = drivePreflightIssues(
    { permissions, providerId, providerHealth: activeHealth },
    (key, params) => t('common', key as never, params)
  )
  const driveBlocked = mode === 'drive' && driveIssues.length > 0
  const alwaysOn = settingsV2?.autoListen === true || settingsV2?.streamingIntent?.enabled === true
  const missingPermissions = permissions.filter((permission) => permission.status !== 'granted')
  const firstMissing = missingPermissions[0]
  const permissionName = (kind: PermissionStatus['kind']): string =>
    kind === 'screen'
      ? t('onboarding', 'screenRecording')
      : kind === 'accessibility'
        ? t('onboarding', 'accessibility')
        : t('onboarding', 'microphone')
  const permissionTone = (status: PermissionStatus['status']): Tone =>
    status === 'granted' ? 'success' : status === 'denied' || status === 'restricted' ? 'warning' : 'neutral'
  const permissionStatus = (status: PermissionStatus['status']): string =>
    status === 'granted'
      ? t('onboarding', 'granted')
      : status === 'denied' || status === 'restricted'
        ? t('onboarding', 'denied')
        : t('onboarding', 'notDetermined')

  const finishNow = async (): Promise<void> => {
    setBusy(true)
    try {
      await dismissOnboarding()
      setStep(0)
      setScreen('session')
    } finally {
      setBusy(false)
    }
  }

  const finish = async (): Promise<void> => {
    if (mode === 'drive') {
      if (driveIssues.length > 0) {
        setDrivePreflightOpen(true)
        return
      }
      setDriveConfirmOpen(true)
      return
    }
    await finishNow()
  }

  const skipToDryRun = async (): Promise<void> => {
    setSkipped(true)
    if (mode !== 'dry-run') await setMode('dry-run')
    setStep(lastStep)
  }

  const stayInDryRun = async (): Promise<void> => {
    setDrivePreflightOpen(false)
    setDriveConfirmOpen(false)
    await setMode('dry-run')
  }

  // Drive preflight/confirm dialogs in onboarding: trap focus, Esc = stay in
  // Dry run, and restore focus to the Start button when closed.
  useEffect(() => {
    if (!driveModalOpen) {
      const saved = modalReturnRef.current
      modalReturnRef.current = null
      if (saved && document.contains(saved)) saved.focus()
      return
    }
    if (!modalReturnRef.current) {
      modalReturnRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
    }
    const dialog = modalRef.current
    const focusables = (): HTMLElement[] =>
      dialog
        ? Array.from(
            dialog.querySelectorAll<HTMLElement>(
              'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )
          )
        : []
    ;(focusables()[0] ?? dialog)?.focus()
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        void stayInDryRun()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusables()
      if (items.length === 0) {
        event.preventDefault()
        dialog?.focus()
        return
      }
      const active = document.activeElement as HTMLElement | null
      const index = active ? items.indexOf(active) : -1
      if (event.shiftKey) {
        if (index <= 0) {
          event.preventDefault()
          items[items.length - 1]!.focus()
        }
      } else if (index === -1 || index === items.length - 1) {
        event.preventDefault()
        items[0]!.focus()
      }
      event.stopPropagation()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [driveModalOpen])

  const recheckDrive = async (): Promise<void> => {
    setRechecking(true)
    try {
      await Promise.all([refreshPermissions(), refreshStatusesV2()])
      const freshPermissions = useAppStore.getState().permissions
      const freshStatus = useSetupStore.getState().statusesV2[providerId]
      const issues = drivePreflightIssues(
        { permissions: freshPermissions, providerId, providerHealth: freshStatus?.health },
        (key, params) => t('common', key as never, params)
      )
      if (issues.length === 0) {
        setDrivePreflightOpen(false)
        setDriveConfirmOpen(true)
      }
    } finally {
      setRechecking(false)
    }
  }

  const whyFor = (kind: string, detail?: string): string => {
    if (kind === 'screen') return t('onboarding', 'whyScreen')
    if (kind === 'accessibility') return t('onboarding', 'whyAccessibility')
    if (kind === 'microphone') return t('onboarding', 'whyMicrophone')
    return detail ?? ''
  }

  const stepLabel = step === 0 ? t('onboarding', 'stepMode') : t('onboarding', 'stepReview')

  return (
    <div className="onboarding" ref={scrollRef}>
      <div className={cx('onboarding-inner', step === lastStep && 'onboarding-inner--wide')}>
        <div className="onboarding-hero">
          <div className="onboarding-progress-row">
            <p className="onboarding-step-of" aria-live="polite">
              <span>{t('onboarding', 'stepOf', { current: step + 1, total: STEPS.length })}</span>
              <span className="onboarding-step-label"> · {stepLabel}</span>
            </p>
            <span className="onboarding-progress" aria-hidden="true">
              <span
                className="onboarding-progress-fill"
                style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
              />
            </span>
            {bridgeKind === 'studio' && (
              <Badge size="sm" tone="warning" className="studio-mock-badge">
                {t('providers', 'studioMock')}
              </Badge>
            )}
          </div>
          <h1 className="onboarding-title" ref={titleRef} tabIndex={-1}>
            {t('onboarding', 'heroTitle')}
          </h1>
          <p className="onboarding-subtitle">{t('onboarding', 'heroSubtitle')}</p>
        </div>

        <motion.div
          key={step}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          {step === 0 && (
            <section className="onboarding-mode" aria-labelledby="onboarding-mode-title">
              <h2 id="onboarding-mode-title" className="onboarding-section-title">
                {t('onboarding', 'modeStepTitle')}
              </h2>
              <p className="onboarding-section-sub">{t('onboarding', 'modeStepSubtitle')}</p>
              <div className="mode-options" role="radiogroup" aria-label={t('onboarding', 'modeRowTitle')}>
                {(
                  [
                    {
                      value: 'dry-run' as const,
                      title: t('onboarding', 'modeDryRun'),
                      desc: t('onboarding', 'modeDryRunBody')
                    },
                    {
                      value: 'drive' as const,
                      title: t('onboarding', 'modeDrive'),
                      desc: t('onboarding', 'modeDriveBody')
                    }
                  ] as const
                ).map((option) => {
                  const selected = mode === option.value
                  return (
                    <label
                      key={option.value}
                      className={cx('mode-option', selected && 'is-selected')}
                      data-testid={`onboarding-mode-${option.value}`}
                    >
                      <input
                        type="radio"
                        name="onboarding-mode"
                        value={option.value}
                        checked={selected}
                        onChange={() => void setMode(option.value)}
                      />
                      <span className="mode-option-text">
                        <span className="mode-option-title">{option.title}</span>
                        <span className="mode-option-desc">{option.desc}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
              {driveIssues.length > 0 && (
                <div className="onboarding-drive-blocked" data-testid="onboarding-drive-blocked" role="status">
                  <p>{t('onboarding', 'modeDriveUnavailable')}</p>
                  <ul>
                    {driveIssues.map((issue) => (
                      <li key={issue}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}
              <button
                type="button"
                className="onboarding-disclosure-link"
                data-testid="onboarding-disclosure-link"
                onClick={() => {
                  setStep(lastStep)
                  window.setTimeout(() => disclosureRef.current?.focus(), 0)
                }}
              >
                {t('onboarding', 'disclosureLink')}
                <IconArrowRight size={14} aria-hidden="true" />
              </button>
            </section>
          )}

          {step === lastStep && (
            <section className="onboarding-review" aria-labelledby="onboarding-review-title">
              <div className="onboarding-review-head">
                <div>
                  <h2 id="onboarding-review-title" className="onboarding-section-title">
                    {t('onboarding', 'readyTitle')}
                  </h2>
                  <p className="onboarding-section-sub">{t('onboarding', 'reviewSubtitle')}</p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setStep(0)}
                  data-testid="onboarding-change-mode"
                >
                  {t('onboarding', 'changeMode')}
                </Button>
              </div>
              {skipped && <p className="onboarding-skipped-note">{t('onboarding', 'skippedNote')}</p>}
              <p className="onboarding-mode-summary" data-testid="onboarding-mode-summary">
                <span>{t('onboarding', 'selectedMode')}</span>
                <strong>
                  {mode === 'drive' ? t('onboarding', 'modeDrive') : t('onboarding', 'modeDryRun')}
                </strong>
              </p>
              <div className="onboarding-grid">
                <Card
                  className="onboarding-summary-card onboarding-summary-permissions"
                  title={t('onboarding', 'permissions')}
                  subtitle={t('onboarding', 'permissionsCardSubtitle')}
                  actions={
                    <Button size="sm" variant="ghost" onClick={() => void refreshPermissions()}>
                      {t('onboarding', 'refresh')}
                    </Button>
                  }
                >
                  <p className="onboarding-permission-summary" data-testid="onboarding-permission-summary">
                    {permissionText}
                  </p>
                  <ul className="onboarding-permission-list" data-testid="onboarding-ready-permission-summary">
                    {permissions.length === 0 && (
                      <li className="onboarding-empty">{t('onboarding', 'noPermissionData')}</li>
                    )}
                    {permissions.map((permission) => (
                      <li
                        key={permission.kind}
                        className="onboarding-permission-item"
                        data-testid={`permission-${permission.kind}`}
                        title={whyFor(permission.kind, permission.detail)}
                      >
                        <span className="onboarding-permission-name">{permissionName(permission.kind)}</span>
                        <Badge size="sm" tone={permissionTone(permission.status)} dot>
                          {permissionStatus(permission.status)}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                  <p className="onboarding-platform-hint">{platformHint(platform?.os, t)}</p>
                  {firstMissing && (
                    <div className="onboarding-permission-actions">
                      {firstMissing.status === 'denied' || firstMissing.status === 'restricted' ? (
                        <Button
                          size="md"
                          variant="secondary"
                          icon={<IconSettings size={14} aria-hidden="true" />}
                          data-testid="onboarding-open-settings"
                          onClick={() =>
                            void openPermissionSettings(firstMissing.kind).then(() => refreshPermissions())
                          }
                        >
                          {t('onboarding', 'openSettings')}
                        </Button>
                      ) : firstMissing.canRequest ? (
                        <Button
                          size="md"
                          variant="secondary"
                          data-testid="onboarding-request-permission"
                          onClick={() => void requestPermission(firstMissing.kind).then(() => refreshPermissions())}
                        >
                          {t('onboarding', 'request')}
                        </Button>
                      ) : null}
                      {platform?.os === 'macos' &&
                        (firstMissing.kind === 'screen' || firstMissing.kind === 'accessibility') && (
                          <p className="onboarding-tcc-note">
                            <IconAlertTriangle size={14} aria-hidden="true" /> {t('onboarding', 'tccRestartNote')}
                          </p>
                        )}
                    </div>
                  )}
                  {bridgeKind === 'studio' && (
                    <div className="onboarding-simulation" data-testid="onboarding-permission-simulation">
                      <span className="onboarding-simulation-label">{t('onboarding', 'simulateTitle')}</span>
                      <div className="onboarding-simulation-actions">
                        <Button
                          size="sm"
                          variant="ghost"
                          data-testid="simulate-allow-all"
                          onClick={() => void simulateStudioPermissions('allow-all').then(() => refreshPermissions())}
                        >
                          {t('onboarding', 'simulateAllowAll')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          data-testid="simulate-deny-all"
                          onClick={() => void simulateStudioPermissions('deny-all').then(() => refreshPermissions())}
                        >
                          {t('onboarding', 'simulateDenyAll')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          data-testid="simulate-needed"
                          onClick={() => void simulateStudioPermissions('needed').then(() => refreshPermissions())}
                        >
                          {t('onboarding', 'simulateNeeded')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          data-testid="simulate-default"
                          onClick={() => void simulateStudioPermissions('default').then(() => refreshPermissions())}
                        >
                          {t('onboarding', 'simulateDefault')}
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>

                <Card
                  className="onboarding-summary-card"
                  title={t('onboarding', 'providerSummaryTitle')}
                  subtitle={t('onboarding', 'providerCardSubtitle')}
                >
                  <div className="onboarding-provider-summary" data-testid="onboarding-provider-summary">
                    <div className="onboarding-provider-active">
                      <StatusDot tone={activeHealth === 'ready' || providerId === 'demo' ? 'success' : 'warning'} />
                      <strong>{activeProviderName}</strong>
                      <Badge size="sm" tone="neutral">
                        {t('onboarding', 'providerActive')}
                      </Badge>
                      <span className="onboarding-provider-state">
                        {activeDetail ||
                          healthLabel(activeHealth, (ns, key, params) => t(ns, key as never, params))}
                      </span>
                    </div>
                    {savedApiProviders.length > 0 && (
                      <div className="onboarding-saved-providers" data-testid="onboarding-saved-providers">
                        <span>{t('onboarding', 'savedProvidersLabel')}</span>
                        {savedApiProviders.map((provider) => (
                          <Badge key={provider.id} size="sm" tone="neutral">
                            {providerLabel(provider, t as never)}
                          </Badge>
                        ))}
                      </div>
                    )}
                    <p className="onboarding-provider-hint">{t('onboarding', 'chooseProviderHint')}</p>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<IconPlugConnected size={14} aria-hidden="true" />}
                      iconRight={<IconArrowRight size={14} aria-hidden="true" />}
                      onClick={() => setScreen('providers')}
                      data-testid="onboarding-choose-provider"
                    >
                      {t('onboarding', 'chooseProvider')}
                    </Button>
                  </div>
                </Card>

                <Card
                  className="onboarding-summary-card onboarding-summary-safety"
                  title={t('onboarding', 'safety')}
                  subtitle={t('onboarding', 'safetySubtitle')}
                >
                  <ul className="onboarding-safety">
                    <li>
                      <IconShieldCheck size={16} aria-hidden="true" />
                      <span>
                        <strong>{t('onboarding', 'safetyDryRunTitle')}</strong>{' '}
                        {t('onboarding', 'safetyDryRunBody')}
                      </span>
                    </li>
                    <li>
                      <IconShieldLock size={16} aria-hidden="true" />
                      <span>
                        <strong>{t('onboarding', 'safetyRiskyTitle')}</strong>{' '}
                        {t('onboarding', 'safetyRiskyBody')}
                      </span>
                    </li>
                    <li>
                      <IconAlertTriangle size={16} aria-hidden="true" />
                      <span>
                        <strong>{t('onboarding', 'safetyPasswordTitle')}</strong>{' '}
                        {t('onboarding', 'safetyPasswordBody')}
                      </span>
                    </li>
                  </ul>
                </Card>

                <Card
                  className="onboarding-summary-card"
                  title={t('onboarding', 'disclosureTitle')}
                  data-testid="onboarding-disclosure-card"
                >
                  <ul
                    className="onboarding-disclosure"
                    data-testid="onboarding-disclosure"
                    tabIndex={-1}
                    ref={(node) => {
                      disclosureRef.current = node
                    }}
                  >
                    <li>{t('onboarding', 'disclosureFrames')}</li>
                    <li>{t('onboarding', 'disclosureAudio')}</li>
                    <li>{t('onboarding', 'disclosureControls')}</li>
                    {alwaysOn && (
                      <li className="onboarding-disclosure-always">{t('onboarding', 'disclosureAlwaysOn')}</li>
                    )}
                  </ul>
                </Card>

                <Card
                  className="onboarding-summary-card onboarding-summary-lang"
                  title={t('onboarding', 'languageTitle')}
                  subtitle={t('onboarding', 'languageSubtitle')}
                >
                  <Select
                    aria-label={t('onboarding', 'languageTitle')}
                    value={settingsV2?.locale ?? 'auto'}
                    onChange={(value) => {
                      const next = value as 'auto' | SupportedLocale
                      setLocale(next === 'auto' ? detectLocale('auto') : next)
                      void updateSettingsV2({ locale: next })
                    }}
                    options={[
                      { value: 'auto', label: t('common', 'languageAuto') },
                      { value: 'en', label: t('common', 'languageEn') },
                      { value: 'ko', label: t('common', 'languageKo') },
                      { value: 'zh', label: t('common', 'languageZh') },
                      { value: 'ja', label: t('common', 'languageJa') },
                      { value: 'hi', label: t('common', 'languageHi') }
                    ]}
                  />
                </Card>
              </div>
            </section>
          )}
        </motion.div>
      </div>

      <div className="onboarding-actions">
        <div className={cx('onboarding-actions-inner', step === lastStep && 'onboarding-actions-inner--wide')}>
          {step > 0 && (
            <Button
              variant="ghost"
              size="lg"
              onClick={() => setStep(Math.max(0, step - 1))}
              data-testid="onboarding-back"
            >
              {t('onboarding', 'back')}
            </Button>
          )}
          {step === 0 && (
            <>
              <Button variant="ghost" size="lg" onClick={() => void skipToDryRun()}>
                {t('onboarding', 'skipToDryRun')}
              </Button>
              <Button
                variant="primary"
                size="lg"
                iconRight={<IconArrowRight size={16} aria-hidden="true" />}
                onClick={() => setStep(Math.min(lastStep, step + 1))}
                data-testid="onboarding-continue"
              >
                {t('onboarding', 'continueStep')}
              </Button>
            </>
          )}
          {step === lastStep && (
            <>
              <Button variant="ghost" size="lg" onClick={() => setScreen('doctor')}>
                {t('onboarding', 'runDiagnostics')}
              </Button>
              <Button
                variant="primary"
                size="lg"
                icon={<IconCheck size={16} aria-hidden="true" />}
                loading={busy}
                onClick={() => void finish()}
                data-testid="onboarding-start"
                title={driveBlocked ? t('onboarding', 'driveBlockedInline') : t('onboarding', 'startInDryRunHint')}
              >
                {mode === 'drive' ? t('onboarding', 'startInDrive') : t('onboarding', 'startInDryRun')}
              </Button>
            </>
          )}
        </div>
      </div>

      {(drivePreflightOpen || driveConfirmOpen) && (
        <div className="drive-confirm-backdrop">
          {drivePreflightOpen ? (
            <div
              ref={modalRef}
              tabIndex={-1}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="onboarding-drive-blocked-title"
              className="drive-confirm drive-blocked"
              data-testid="onboarding-drive-preflight"
            >
              <h2 id="onboarding-drive-blocked-title">{t('session', 'driveBlockedTitle')}</h2>
              <p>{t('session', 'driveBlockedBody')}</p>
              <ul className="drive-blocked-list">
                {driveIssues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
              <div className="drive-confirm-actions">
                <Button variant="secondary" size="sm" onClick={() => void stayInDryRun()}>
                  {t('session', 'driveBlockedStayDry')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const first = permissions.find(
                      (permission) =>
                        (permission.kind === 'screen' || permission.kind === 'accessibility') &&
                        permission.status !== 'granted'
                    )
                    if (first) void openPermissionSettings(first.kind).then(() => refreshPermissions())
                    else void refreshStatusesV2()
                  }}
                >
                  {t('session', 'driveOpenSettings')}
                </Button>
                <Button variant="primary" size="sm" loading={rechecking} onClick={() => void recheckDrive()}>
                  {t('session', 'driveRecheck')}
                </Button>
              </div>
            </div>
          ) : (
            <div
              ref={modalRef}
              tabIndex={-1}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="onboarding-drive-confirm-title"
              className="drive-confirm"
              data-testid="onboarding-drive-confirm"
            >
              <h2 id="onboarding-drive-confirm-title">{t('session', 'driveConfirmTitle')}</h2>
              <p>{t('session', 'driveConfirmBody')}</p>
              <div className="drive-confirm-actions">
                <Button variant="secondary" size="sm" onClick={() => void stayInDryRun()}>
                  {t('common', 'cancel')}
                </Button>
                <Button variant="primary" size="sm" onClick={() => void finishNow()}>
                  {t('session', 'driveConfirmSwitch')}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

