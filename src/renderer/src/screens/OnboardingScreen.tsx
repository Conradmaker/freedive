import { IconCheck } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { getBridge } from '../bridge'
import { BrandMark } from '../components/brand/BrandMark'
import { Button, Kbd, Select, cx } from '../components/ui'
import { detectLocale, useI18n, useT } from '../i18n'
import { hotkeyParts, keyLabel } from '../lib/format'
import { healthLabel, providerLabel } from '../lib/provider-ui'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import type { PermissionStatus } from '@shared/bridge'
import type { SupportedLocale } from '@shared/locale'
import '../styles/onboarding.css'

const LOCALES: Array<{ value: SupportedLocale; label: string }> = [
  { value: 'en', label: 'English' },
  { value: 'ko', label: '한국어' },
  { value: 'ja', label: '日本語' },
  { value: 'zh', label: '中文' },
  { value: 'hi', label: 'हिन्दी' }
]

/**
 * First run, Skydive-style: three things on one card — screen access, a
 * brain, and the shortcut — then Start. Visual language follows affectUI
 * Clean Progress Tracker (one card, thin blue bar, n/3, blue checks).
 */
export function OnboardingScreen(): React.JSX.Element {
  const t = useT()
  const { locale, setLocale } = useI18n()
  const permissions = useAppStore((s) => s.permissions)
  const refreshPermissions = useAppStore((s) => s.refreshPermissions)
  const requestPermission = useAppStore((s) => s.requestPermission)
  const dismissOnboarding = useAppStore((s) => s.dismissOnboarding)
  const setScreen = useAppStore((s) => s.setScreen)
  const startSession = useAppStore((s) => s.startSession)
  const settings = useAppStore((s) => s.settings)
  const providers = useAppStore((s) => s.providers)
  const settingsV2 = useSetupStore((s) => s.settingsV2)
  const statusesV2 = useSetupStore((s) => s.statusesV2)
  const updateSettingsV2 = useSetupStore((s) => s.updateSettingsV2)
  const openPermissionSettings = useSetupStore((s) => s.openPermissionSettings)
  const refreshStatusesV2 = useSetupStore((s) => s.refreshStatusesV2)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void refreshStatusesV2()
    void refreshPermissions()
  }, [refreshStatusesV2, refreshPermissions])

  const name = (kind: PermissionStatus['kind']): string =>
    kind === 'screen' ? t('onboarding', 'screenRecording') : kind === 'accessibility' ? t('onboarding', 'accessibility') : t('onboarding', 'microphone')
  const missing = permissions.filter((p) => p.status !== 'granted')
  const required = permissions.filter((p) => p.kind !== 'microphone')
  const permsDone = required.length > 0 && required.every((p) => p.status === 'granted')
  const next = missing[0]

  const providerId = settingsV2?.providerId ?? settings?.providerId ?? 'demo'
  const provider = providers.find((p) => p.id === providerId)
  const health = statusesV2[providerId]?.health
  const brainDone = providerId !== 'demo' && health === 'ready'
  const brainName = providerId === 'demo' ? t('onboarding', 'providerDemo') : provider ? providerLabel(provider, t as never) : providerId

  const hotkey = settingsV2?.hotkey ?? settings?.hotkey ?? 'Control+Space'
  const hotkeyText = keyLabel(hotkeyParts(hotkey))
  const doneCount = [permsDone, brainDone, tried].filter(Boolean).length

  const tryPanel = (): void => {
    setTried(true)
    void getBridge().invoke('panel.show').catch(() => undefined)
    // See it work first (Freefall 0.3.0): before a brain is connected, the demo brain rehearses
    // a scroll, so the whole loop shows with nothing at stake. A real brain only opens the panel.
    if (providerId === 'demo') void startSession({ text: t('onboarding', 'tryRequest') })
  }

  const start = async (): Promise<void> => {
    setBusy(true)
    try {
      await dismissOnboarding()
      setScreen('session')
    } finally {
      setBusy(false)
    }
  }

  const rows = [
    {
      id: 'permissions',
      done: permsDone,
      title: t('onboarding', 'rowScreenTitle'),
      body:
        missing.length === 0
          ? permissions.map((p) => name(p.kind)).join(' · ')
          : t('onboarding', 'rowScreenMissing', { list: missing.map((p) => name(p.kind)).join(', ') }),
      action: next ? (
        next.status === 'denied' || next.status === 'restricted' ? (
          <Button size="sm" variant="secondary" data-testid="onboarding-open-settings" onClick={() => void openPermissionSettings(next.kind)}>
            {t('onboarding', 'openSettings')}
          </Button>
        ) : (
          <Button size="sm" variant="secondary" data-testid="onboarding-request" onClick={() => void requestPermission(next.kind)}>
            {t('onboarding', 'allowName', { name: name(next.kind) })}
          </Button>
        )
      ) : null,
      testId: 'onboarding-permission-summary'
    },
    {
      id: 'brain',
      done: brainDone,
      title: t('onboarding', 'rowBrainTitle'),
      body: providerId === 'demo' ? t('onboarding', 'rowBrainDemo') : `${brainName} · ${healthLabel(health, t as never)}`,
      action: (
        <Button size="sm" variant="secondary" data-testid="onboarding-choose-provider" onClick={() => setScreen('providers')}>
          {brainDone ? t('onboarding', 'change') : t('onboarding', 'connect')}
        </Button>
      ),
      testId: 'onboarding-provider-summary'
    },
    {
      id: 'shortcut',
      done: tried,
      title: t('onboarding', 'rowShortcutTitle', { key: hotkeyText }),
      body: t('onboarding', 'rowShortcutBody'),
      action: (
        <Button size="sm" variant="secondary" data-testid="onboarding-try" onClick={tryPanel}>
          {/* The row title already names the key; read the button as its action alone. */}
          <Kbd aria-hidden="true">{hotkeyText}</Kbd>
          {t('onboarding', 'tryIt')}
        </Button>
      ),
      testId: 'onboarding-shortcut'
    }
  ]

  return (
    <div className="ob">
      <div className="ob-inner">
        <BrandMark size={28} />
        <h1 className="onboarding-title">{t('onboarding', 'setupTitle')}</h1>
        <p className="ob-lead">{t('onboarding', 'setupLead', { key: hotkeyText })}</p>

        <section className="ob-card" aria-labelledby="ob-card-title">
          <header className="ob-card-head">
            <h2 id="ob-card-title">{t('onboarding', 'gettingReady')}</h2>
            <span className="ob-count">{doneCount}/3</span>
          </header>
          <div className="ob-bar" role="progressbar" aria-valuemin={0} aria-valuemax={3} aria-valuenow={doneCount} aria-label={t('onboarding', 'gettingReady')}>
            <span style={{ width: `${(doneCount / 3) * 100}%` }} />
          </div>
          <ol className="ob-rows">
            {rows.map((row) => (
              <li
                key={row.id}
                className={cx('ob-row', row.done && 'is-done', row === rows.find((r) => !r.done) && 'is-current')}
                data-testid={row.testId}
              >
                <span className="ob-check" aria-hidden="true">
                  {row.done && <IconCheck size={12} stroke={2.4} />}
                </span>
                <span className="ob-text">
                  <span className="ob-title">{row.title}</span>
                  <span className="ob-body">{row.body}</span>
                </span>
                {row.action}
              </li>
            ))}
          </ol>
        </section>

        <footer className="ob-foot">
          <p className="ob-privacy">{t('onboarding', 'privacyLine')}</p>
          <div className="ob-actions">
            <Select
              aria-label={t('onboarding', 'languageTitle')}
              value={locale}
              options={LOCALES}
              onChange={(value) => {
                const next = (value || detectLocale()) as SupportedLocale
                setLocale(next)
                void updateSettingsV2({ locale: next })
              }}
            />
            <Button variant="primary" data-testid="onboarding-start" disabled={busy} onClick={() => void start()}>
              {t('onboarding', 'start')}
            </Button>
          </div>
        </footer>
      </div>
    </div>
  )
}
