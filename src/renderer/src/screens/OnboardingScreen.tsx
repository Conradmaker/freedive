import {
  IconAlertTriangle,
  IconArrowRight,
  IconCheck,
  IconCircleCheck,
  IconLanguage,
  IconShieldCheck,
  IconShieldLock,
  IconSparkles
} from '@tabler/icons-react'
import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { PermissionRow } from '../components/PermissionRow'
import { Stepper } from '../components/Stepper'
import { Button, Card, Segmented, Select, StatusDot } from '../components/ui'
import { useI18n, useT } from '../i18n'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import type { SupportedLocale } from '@shared/locale'

const STEPS = ['permissions', 'provider', 'safety', 'ready'] as const

function platformHint(os: string | undefined, t: ReturnType<typeof useT>): string {
  if (os === 'macos') return t('onboarding', 'platformMacHint')
  if (os === 'windows') return t('onboarding', 'platformWindowsHint')
  if (os === 'linux') return t('onboarding', 'platformLinuxHint')
  return t('onboarding', 'platformLinuxHint')
}

/**
 * 4-step onboarding wizard (ux-gap §5.1-1, affectUI Stepper Form pattern):
 * Permissions → Provider → Safety/Mode → Ready. Platform-specific permission
 * checklist with Open System Settings / Check again / macOS TCC restart note,
 * provider summary, safety defaults, language selector, and a skip-to-Dry-run
 * path that lists remaining tasks on the Ready step.
 */
export function OnboardingScreen(): React.JSX.Element {
  const t = useT()
  const { setLocale } = useI18n()
  const permissions = useAppStore((state) => state.permissions)
  const requestPermission = useAppStore((state) => state.requestPermission)
  const refreshPermissions = useAppStore((state) => state.refreshPermissions)
  const dismissOnboarding = useAppStore((state) => state.dismissOnboarding)
  const setScreen = useAppStore((state) => state.setScreen)
  const settings = useAppStore((state) => state.settings)
  const statuses = useAppStore((state) => state.statuses)
  const platform = useAppStore((state) => state.state?.platform)
  const updateSettingsV2 = useSetupStore((state) => state.updateSettingsV2)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const openPermissionSettings = useSetupStore((state) => state.openPermissionSettings)
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [skipped, setSkipped] = useState(false)

  const steps = useMemo(
    () =>
      STEPS.map((id) => ({
        id,
        label:
          id === 'permissions'
            ? t('onboarding', 'stepPermissions')
            : id === 'provider'
              ? t('onboarding', 'stepProvider')
              : id === 'safety'
                ? t('onboarding', 'stepSafety')
                : t('onboarding', 'stepReady')
      })),
    [t]
  )

  const deniedCount = permissions.filter((permission) => permission.status !== 'granted').length
  const providerId = settings?.providerId ?? 'demo'
  const providerStatus = settings ? statuses[providerId] : undefined
  const remaining: string[] = []
  if (deniedCount > 0) {
    remaining.push(t('onboarding', 'remainingPermissions', { count: deniedCount }))
  }
  if (providerId === 'demo') {
    remaining.push(t('onboarding', 'remainingProvider'))
  }

  const finish = async (): Promise<void> => {
    setBusy(true)
    try {
      await dismissOnboarding()
      setScreen('session')
    } finally {
      setBusy(false)
    }
  }

  const skipToDryRun = async (): Promise<void> => {
    setSkipped(true)
    setStep(3)
  }

  const whyFor = (kind: string, detail?: string): string => {
    if (kind === 'screen') return t('onboarding', 'whyScreen')
    if (kind === 'accessibility') return t('onboarding', 'whyAccessibility')
    if (kind === 'microphone') return t('onboarding', 'whyMicrophone')
    return detail ?? ''
  }

  return (
    <div className="onboarding">
      <div className="onboarding-inner">
        <div className="onboarding-hero">
          <p className="hero-eyebrow">
            <IconSparkles size={13} stroke={1.9} aria-hidden="true" />
            {t('onboarding', 'title')}
          </p>
          <h1 className="onboarding-title">{t('onboarding', 'heroTitle')}</h1>
          <p className="onboarding-subtitle">{t('onboarding', 'heroSubtitle')}</p>
          <p className="onboarding-step-of" aria-live="polite">
            {t('onboarding', 'stepOf', { current: step + 1, total: steps.length })}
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
                    <IconAlertTriangle size={14} stroke={1.9} aria-hidden="true" /> {t('onboarding', 'tccRestartNote')}
                  </p>
                )}
              </Card>
            )}

            {step === 1 && (
              <>
                <Card
                  title={t('onboarding', 'provider')}
                  subtitle={t('onboarding', 'providerSubtitle')}
                  actions={<StatusDot tone={providerStatus?.status === 'ready' ? 'success' : 'warning'} />}
                >
                  <div className="onboarding-provider">
                    <div>
                      <strong>{providerId === 'demo' ? t('onboarding', 'providerDemo') : (providerStatus?.providerId ?? providerId)}</strong>
                      <p>{providerStatus?.detail ?? t('onboarding', 'providerDemoDetail')}</p>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setScreen('providers')}>
                      {t('onboarding', 'chooseProvider')}
                      <IconArrowRight size={14} stroke={1.9} aria-hidden="true" />
                    </Button>
                  </div>
                  <p className="onboarding-later">{t('onboarding', 'providerLater')}</p>
                </Card>

                <Card
                  title={
                    <span className="card-title-icon">
                      <IconLanguage size={16} stroke={1.8} aria-hidden="true" /> {t('onboarding', 'languageTitle')}
                    </span>
                  }
                  subtitle={t('onboarding', 'languageSubtitle')}
                >
                  <Select
                    aria-label={t('onboarding', 'languageTitle')}
                    value={settingsV2?.locale ?? 'auto'}
                    onChange={(event) => {
                      const value = event.target.value as 'auto' | SupportedLocale
                      setLocale(value === 'auto' ? 'en' : value)
                      void updateSettingsV2({ locale: value })
                    }}
                  >
                    <option value="auto">{t('common', 'languageAuto')}</option>
                    <option value="en">{t('common', 'languageEn')}</option>
                    <option value="ko">{t('common', 'languageKo')}</option>
                    <option value="zh">{t('common', 'languageZh')}</option>
                    <option value="ja">{t('common', 'languageJa')}</option>
                    <option value="hi">{t('common', 'languageHi')}</option>
                  </Select>
                </Card>
              </>
            )}

            {step === 2 && (
              <>
                <Card title={t('onboarding', 'safety')} subtitle={t('onboarding', 'safetySubtitle')}>
                  <ul className="onboarding-safety">
                    <li>
                      <IconShieldCheck size={16} stroke={1.8} aria-hidden="true" />
                      <span>
                        <strong>{t('onboarding', 'safetyDryRunTitle')}</strong> {t('onboarding', 'safetyDryRunBody')}
                      </span>
                    </li>
                    <li>
                      <IconShieldLock size={16} stroke={1.8} aria-hidden="true" />
                      <span>
                        <strong>{t('onboarding', 'safetyRiskyTitle')}</strong> {t('onboarding', 'safetyRiskyBody')}
                      </span>
                    </li>
                    <li>
                      <IconAlertTriangle size={16} stroke={1.8} aria-hidden="true" />
                      <span>
                        <strong>{t('onboarding', 'safetyPasswordTitle')}</strong> {t('onboarding', 'safetyPasswordBody')}
                      </span>
                    </li>
                    <li>
                      <IconCircleCheck size={16} stroke={1.8} aria-hidden="true" />
                      <span>
                        <strong>{t('onboarding', 'safetyLedgerTitle')}</strong> {t('onboarding', 'safetyLedgerBody')}
                      </span>
                    </li>
                  </ul>
                </Card>

                <Card title={t('onboarding', 'modeTitle')}>
                  <Segmented
                    ariaLabel={t('onboarding', 'modeTitle')}
                    value={settings?.mode ?? 'dry-run'}
                    onChange={(mode) => void updateSettingsV2({ mode })}
                    options={[
                      { value: 'dry-run', label: t('onboarding', 'modeDryRun') },
                      { value: 'drive', label: t('onboarding', 'modeDrive') }
                    ]}
                  />
                  <p className="onboarding-mode-hint">
                    {settings?.mode === 'drive' ? t('onboarding', 'modeDriveBody') : t('onboarding', 'modeDryRunBody')}
                  </p>
                </Card>
              </>
            )}

            {step === 3 && (
              <Card title={t('onboarding', 'readyTitle')} subtitle={t('onboarding', 'readySubtitle')}>
                {skipped && <p className="onboarding-skipped-note">{t('onboarding', 'skippedNote')}</p>}
                {remaining.length === 0 ? (
                  <p className="onboarding-ready-ok">
                    <IconCircleCheck size={16} stroke={1.9} aria-hidden="true" /> {t('onboarding', 'remainingNone')}
                  </p>
                ) : (
                  <>
                    <h4 className="onboarding-remaining-title">{t('onboarding', 'remainingTasks')}</h4>
                    <ul className="onboarding-remaining-list">
                      {remaining.map((item) => (
                        <li key={item}>
                          <IconAlertTriangle size={14} stroke={1.9} aria-hidden="true" /> {item}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </Card>
            )}
          </motion.div>
        </AnimatePresence>

        <div className="onboarding-actions">
          {step > 0 && (
            <Button variant="ghost" size="lg" onClick={() => setStep((value) => Math.max(0, value - 1))}>
              {t('onboarding', 'back')}
            </Button>
          )}
          {step < 3 && (
            <>
              <Button variant="ghost" size="lg" onClick={() => void skipToDryRun()}>
                {t('onboarding', 'skipToDryRun')}
              </Button>
              <Button variant="primary" size="lg" onClick={() => setStep((value) => Math.min(3, value + 1))}>
                {t('onboarding', 'continueStep')}
                <IconArrowRight size={15} stroke={2} aria-hidden="true" />
              </Button>
            </>
          )}
          {step === 3 && (
            <>
              <Button variant="ghost" size="lg" onClick={() => setScreen('doctor')}>
                {t('onboarding', 'runDiagnostics')}
              </Button>
              <Button variant="primary" size="lg" loading={busy} onClick={() => void finish()} data-testid="onboarding-start">
                <IconCheck size={16} stroke={2.2} aria-hidden="true" />
                {t('onboarding', 'startInDryRun')}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
