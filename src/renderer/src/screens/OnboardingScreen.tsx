import {
  IconAlertTriangle,
  IconArrowRight,
  IconCheck,
  IconCircleCheck,
  IconLanguage,
  IconPlugConnected,
  IconShieldCheck,
  IconShieldLock
} from '@tabler/icons-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { PermissionRow } from '../components/PermissionRow'
import { BrandMark } from '../components/brand/BrandMark'
import { drivePreflightIssues } from '../components/ReadinessBar'
import { Stepper } from '../components/Stepper'
import { Badge, Button, Card, ProgressTracker, Segmented, Select, StatusDot, cx } from '../components/ui'
import { useI18n, useT } from '../i18n'
import { permissionSummaryText, summarizePermissions } from '../lib/permissions'
import { detailTextFor } from '../lib/provider-ui'
import { simulateStudioPermissions } from '../lib/studio-tools'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import type { SupportedLocale } from '@shared/locale'

const STEPS = ['permissions', 'ready'] as const

function platformHint(os: string | undefined, t: ReturnType<typeof useT>): string {
  if (os === 'macos') return t('onboarding', 'platformMacHint')
  if (os === 'windows') return t('onboarding', 'platformWindowsHint')
  if (os === 'linux') return t('onboarding', 'platformLinuxHint')
  return t('onboarding', 'platformLinuxHint')
}

/**
 * 2-step onboarding (FirstSuccess-231, TASK-27): Permissions → Ready/Mode.
 * Provider connection delegates to the TASK-25 Providers hub; the wizard
 * keeps its step in setup-store so a provider trip returns to the same step.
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
  const [selectedMode, setSelectedMode] = useState<'dry-run' | 'drive'>()
  const [modeSaveFailed, setModeSaveFailed] = useState(false)
  const [drivePreflightOpen, setDrivePreflightOpen] = useState(false)
  const [driveConfirmOpen, setDriveConfirmOpen] = useState(false)
  const [rechecking, setRechecking] = useState(false)
  const titleRef = useRef<HTMLHeadingElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const modalRef = useRef<HTMLDivElement | null>(null)
  const modalReturnRef = useRef<HTMLElement | null>(null)
  const driveModalOpen = drivePreflightOpen || driveConfirmOpen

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
    // Move focus to the screen title on step 1 and the primary action on the
    // final step so keyboard users never land on <body> (audit §6.4).
    if (step === STEPS.length - 1) {
      const start = document.querySelector<HTMLElement>('[data-testid="onboarding-start"]')
      start?.focus()
    } else titleRef.current?.focus()
  }, [step])

  const steps = useMemo(
    () =>
      STEPS.map((id) => ({
        id,
        label: id === 'permissions' ? t('onboarding', 'stepPermissions') : t('onboarding', 'stepReady')
      })),
    [t]
  )

  const mode = selectedMode ?? settingsV2?.mode ?? settings?.mode ?? 'dry-run'
  const summary = summarizePermissions(permissions)
  const providerId = settingsV2?.providerId ?? settings?.providerId ?? 'demo'
  const activeProvider = providers.find((provider) => provider.id === providerId)
  const activeStatus = statusesV2[providerId]
  const activeHealth = activeStatus?.health
  const activeDetail = detailTextFor(activeStatus, (ns, key, params) =>
    t(ns as never, key as never, params)
  )
  const permissionText = permissionSummaryText(permissions, (ns, key, params) =>
    t(ns as never, key as never, params)
  )
  const savedApiProviders = providers.filter(
    (provider) =>
      settingsV2?.apiKeyStored?.[provider.id] === true ||
      settingsV2?.providerKeySource?.[provider.id]?.active === 'stored'
  )
  const remaining: string[] = []
  if (summary.attention.length > 0) {
    remaining.push(t('onboarding', 'remainingPermissions', { count: summary.attention.length }))
  }
  if (summary.notDetermined.length > 0) {
    remaining.push(t('onboarding', 'remainingNotDetermined', { count: summary.notDetermined.length }))
  }
  if (providerId === 'demo') {
    remaining.push(t('onboarding', 'remainingProvider'))
  } else if (activeHealth !== 'ready') {
    remaining.push(
      t('onboarding', 'remainingProviderUnverified', { provider: activeProvider?.label ?? providerId })
    )
  }
  const driveIssues = drivePreflightIssues(
    { permissions, providerId, providerHealth: activeHealth },
    (key, params) => t('common', key as never, params)
  )
  const driveBlocked = mode === 'drive' && driveIssues.length > 0

  const saveMode = async (next: 'dry-run' | 'drive'): Promise<boolean> => {
    const matches = (): boolean => {
      const current = useSetupStore.getState().settingsV2?.mode
      const legacy = useAppStore.getState().settings?.mode
      return (current ?? legacy) === next && (legacy ?? current) === next
    }
    setModeSaveFailed(false)
    if (matches()) return true
    try {
      await setMode(next)
      if (matches()) return true
    } catch {
      // Keep setup open until both views agree on the saved mode.
    }
    setModeSaveFailed(true)
    return false
  }

  const finishNow = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    try {
      if (!await saveMode(mode)) return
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

  const stayInDryRun = async (skip = false): Promise<void> => {
    if (busy) return
    setBusy(true)
    try {
      if (!await saveMode('dry-run')) return
      setSelectedMode('dry-run')
      setDrivePreflightOpen(false)
      setDriveConfirmOpen(false)
      if (skip) {
        setSkipped(true)
        setStep(STEPS.length - 1)
      }
    } finally {
      setBusy(false)
    }
  }

  const saveError = modeSaveFailed && <p role="alert">{t('onboarding', 'modeSaveFailed')}</p>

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
  }, [driveModalOpen, busy])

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

  const alwaysOn = settingsV2?.autoListen === true || settingsV2?.streamingIntent?.enabled === true

  return (
    <div className="onboarding" ref={scrollRef}>
      <div className={cx('onboarding-inner', step === 1 && 'onboarding-inner--wide')}>
        <div className="onboarding-hero">
          <p className="hero-eyebrow">
            <BrandMark size={14} />
            {t('onboarding', 'title')}
          </p>
          <h1 className="onboarding-title" ref={titleRef} tabIndex={-1}>
            {t('onboarding', 'heroTitle')}
          </h1>
          <p className="onboarding-subtitle">{t('onboarding', 'heroSubtitle')}</p>
          <p className="onboarding-step-of" aria-live="polite">
            {t('onboarding', 'stepOf', { current: step + 1, total: steps.length })}
            {bridgeKind === 'studio' && (
              <Badge size="sm" tone="warning" className="studio-mock-badge">
                {t('providers', 'studioMock')}
              </Badge>
            )}
          </p>
        </div>

        <Stepper steps={steps} current={step} ariaLabel={t('onboarding', 'title')} />

        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {step === 0 && (
              <Card
                title={t('onboarding', 'permissions')}
                subtitle={t('onboarding', 'permissionsSubtitle')}
                actions={
                  <Button size="sm" variant="ghost" onClick={() => void refreshPermissions()}>
                    {t('onboarding', 'refresh')}
                  </Button>
                }
              >
                <p className="onboarding-platform-hint">{platformHint(platform?.os, t)}</p>
                <p className="onboarding-permission-summary" data-testid="onboarding-permission-summary">
                  {permissionText}
                </p>
                {bridgeKind === 'studio' && (
                  <div className="onboarding-simulation" data-testid="onboarding-permission-simulation">
                    <span>{t('onboarding', 'simulateTitle')}</span>
                    <div className="onboarding-simulation-actions">
                      <Button
                        size="sm"
                        variant="secondary"
                        data-testid="simulate-allow-all"
                        onClick={() => void simulateStudioPermissions('allow-all').then(() => refreshPermissions())}
                      >
                        {t('onboarding', 'simulateAllowAll')}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        data-testid="simulate-deny-all"
                        onClick={() => void simulateStudioPermissions('deny-all').then(() => refreshPermissions())}
                      >
                        {t('onboarding', 'simulateDenyAll')}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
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
                <ul className="onboarding-list">
                  {permissions.length === 0 && (
                    <li className="onboarding-empty">{t('onboarding', 'noPermissionData')}</li>
                  )}
                  {permissions.map((permission) => (
                    <PermissionRow
                      key={permission.kind}
                      permission={permission}
                      why={whyFor(permission.kind, permission.detail)}
                      onRequest={(kind) => {
                        void requestPermission(kind).then(() => refreshPermissions())
                      }}
                      onOpenSettings={(kind) => {
                        void openPermissionSettings(kind).then(() => refreshPermissions())
                      }}
                      onRecheck={() => void refreshPermissions()}
                    />
                  ))}
                </ul>
                {platform?.os === 'macos' && (
                  <p className="onboarding-tcc-note">
                    <IconAlertTriangle size={14} aria-hidden="true" /> {t('onboarding', 'tccRestartNote')}
                  </p>
                )}
              </Card>
            )}

            {step === 1 && (
              <div className="onboarding-grid">
                <Card title={t('onboarding', 'readyTitle')} subtitle={t('onboarding', 'readySubtitle')}>
                  {skipped && <p className="onboarding-skipped-note">{t('onboarding', 'skippedNote')}</p>}
                  <p className="onboarding-permission-summary" data-testid="onboarding-ready-permission-summary">
                    {permissionText}
                  </p>
                  {remaining.length === 0 ? (
                    <p className="onboarding-ready-ok">
                      <IconCircleCheck size={16} aria-hidden="true" /> {t('onboarding', 'remainingNone')}
                    </p>
                  ) : (
                    <ProgressTracker
                      title={t('onboarding', 'remainingTasks')}
                      steps={remaining.map((item, index) => ({ id: `remaining-${index}`, label: item }))}
                      className="onboarding-remaining"
                    />
                  )}
                </Card>

                <Card title={t('onboarding', 'modeTitle')}>
                  <Segmented
                    ariaLabel={t('onboarding', 'modeTitle')}
                    value={mode}
                    onChange={(nextMode) => {
                      if (busy) return
                      setSelectedMode(nextMode)
                      setSkipped(false)
                      setModeSaveFailed(false)
                    }}
                    options={[
                      { value: 'dry-run', label: t('onboarding', 'modeDryRun') },
                      { value: 'drive', label: t('onboarding', 'modeDrive') }
                    ]}
                  />
                  <p className="onboarding-mode-hint" data-testid="onboarding-mode-hint">
                    {mode === 'drive' ? t('onboarding', 'modeDriveBody') : t('onboarding', 'modeDryRunBody')}
                  </p>
                  {driveBlocked && (
                    <div className="onboarding-drive-blocked" data-testid="onboarding-drive-blocked">
                      <p>{t('onboarding', 'driveBlockedInline')}</p>
                      <ul>
                        {driveIssues.map((issue) => (
                          <li key={issue}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </Card>

                <Card title={t('onboarding', 'providerSummaryTitle')}>
                  <div className="onboarding-provider-summary" data-testid="onboarding-provider-summary">
                    <div className="onboarding-provider-active">
                      <StatusDot tone={activeHealth === 'ready' || providerId === 'demo' ? 'success' : 'warning'} />
                      <IconPlugConnected size={16} aria-hidden="true" />
                      <strong>{providerId === 'demo' ? t('onboarding', 'providerDemo') : (activeProvider?.label ?? providerId)}</strong>
                      <Badge size="sm" tone="neutral">
                        {t('onboarding', 'providerActive')}
                      </Badge>
                      <span className="onboarding-provider-state">
                        {activeDetail || (activeHealth === 'ready' ? t('providers', 'ready') : t('providers', 'layerUnknown'))}
                      </span>
                    </div>
                    {savedApiProviders.length > 0 && (
                      <div className="onboarding-saved-providers" data-testid="onboarding-saved-providers">
                        <span>{t('onboarding', 'savedProvidersLabel')}</span>
                        {savedApiProviders.map((provider) => (
                          <Badge key={provider.id} size="sm" tone="azure">
                            {provider.label}
                          </Badge>
                        ))}
                      </div>
                    )}
                    <p className="onboarding-provider-hint">{t('onboarding', 'chooseProviderHint')}</p>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<IconPlugConnected size={14} aria-hidden="true" />}
                      onClick={() => setScreen('providers')}
                      data-testid="onboarding-choose-provider"
                    >
                      {t('onboarding', 'chooseProvider')}
                      <IconArrowRight size={14} aria-hidden="true" />
                    </Button>
                  </div>
                </Card>

                <Card
                  title={
                    <span className="card-title-icon">
                      <IconLanguage size={16} aria-hidden="true" /> {t('onboarding', 'languageTitle')}
                    </span>
                  }
                  subtitle={t('onboarding', 'languageSubtitle')}
                >
                  <Select
                    aria-label={t('onboarding', 'languageTitle')}
                    value={settingsV2?.locale ?? 'auto'}
                    onChange={(value) => {
                      const next = value as 'auto' | SupportedLocale
                      setLocale(next === 'auto' ? 'en' : next)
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

                <Card title={t('onboarding', 'safety')} subtitle={t('onboarding', 'safetySubtitle')}>
                  <ul className="onboarding-safety">
                    <li>
                      <IconShieldCheck size={16} aria-hidden="true" />
                      <span>
                        <strong>{t('onboarding', 'safetyDryRunTitle')}</strong> {t('onboarding', 'safetyDryRunBody')}
                      </span>
                    </li>
                    <li>
                      <IconShieldLock size={16} aria-hidden="true" />
                      <span>
                        <strong>{t('onboarding', 'safetyRiskyTitle')}</strong> {t('onboarding', 'safetyRiskyBody')}
                      </span>
                    </li>
                    <li>
                      <IconAlertTriangle size={16} aria-hidden="true" />
                      <span>
                        <strong>{t('onboarding', 'safetyPasswordTitle')}</strong> {t('onboarding', 'safetyPasswordBody')}
                      </span>
                    </li>
                  </ul>
                </Card>

                <Card title={t('onboarding', 'disclosureTitle')}>
                  <ul className="onboarding-disclosure" data-testid="onboarding-disclosure">
                    <li>{t('onboarding', 'disclosureFrames')}</li>
                    <li>{t('onboarding', 'disclosureAudio')}</li>
                    <li>{t('onboarding', 'disclosureControls')}</li>
                    {alwaysOn && <li className="onboarding-disclosure-always">{t('onboarding', 'disclosureAlwaysOn')}</li>}
                  </ul>
                </Card>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {!driveModalOpen && saveError}
        <div className="onboarding-actions">
          {step > 0 && (
            <Button variant="ghost" size="lg" onClick={() => setStep(Math.max(0, step - 1))}>
              {t('onboarding', 'back')}
            </Button>
          )}
          {step < STEPS.length - 1 && (
            <>
              <Button variant="ghost" size="lg" loading={busy} data-testid="onboarding-skip" onClick={() => void stayInDryRun(true)}>
                {t('onboarding', 'skipToDryRun')}
              </Button>
              <Button variant="primary" size="lg" disabled={busy} onClick={() => setStep(Math.min(STEPS.length - 1, step + 1))}>
                {t('onboarding', 'continueStep')}
                <IconArrowRight size={16} aria-hidden="true" />
              </Button>
            </>
          )}
          {step === STEPS.length - 1 && (
            <>
              <Button variant="ghost" size="lg" onClick={() => setScreen('doctor')}>
                {t('onboarding', 'runDiagnostics')}
              </Button>
              <Button
                variant="primary"
                size="lg"
                loading={busy}
                onClick={() => void finish()}
                data-testid="onboarding-start"
                title={mode === 'dry-run' ? t('onboarding', 'startInDryRunHint') : driveBlocked ? t('onboarding', 'driveBlockedInline') : undefined}
              >
                <IconCheck size={16} aria-hidden="true" />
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
              {saveError}
              <div className="drive-confirm-actions">
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => void stayInDryRun()}>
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
              {saveError}
              <div className="drive-confirm-actions">
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => void stayInDryRun()}>
                  {t('common', 'cancel')}
                </Button>
                <Button variant="primary" size="sm" loading={busy} onClick={() => void finishNow()}>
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
