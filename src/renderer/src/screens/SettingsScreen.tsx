import {
  IconAdjustments,
  IconAdjustmentsHorizontal,
  IconDeviceDesktop,
  IconEye,
  IconKeyboard,
  IconLanguage,
  IconMoon,
  IconShieldLock,
  IconSun,
  IconVolume
} from '@tabler/icons-react'
import type { ThemeMode } from '@shared/bridge'
import type { LocalePreference, SupportedLocale } from '@shared/locale'
import { useEffect, useState } from 'react'
import { TagInput } from '../affectui/TagInput'
import { BrandTile, BrandWordmark } from '../components/brand/BrandMark'
import { Button, Card, Field, Segmented, Select, Switch, TextInput } from '../components/ui'
import { useI18n, useT } from '../i18n'
import { formatDuration } from '../lib/format'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'

const SECTIONS = ['general', 'language', 'voice', 'safety', 'privacy', 'shortcuts', 'advanced'] as const
type SectionId = (typeof SECTIONS)[number]

const STT_MODELS = ['Xenova/whisper-tiny', 'Xenova/whisper-base', 'Xenova/whisper-small']
const STT_LANGUAGES = ['auto', 'en', 'ko', 'zh', 'ja', 'hi']

function NumberSetting({
  label,
  hint,
  value,
  min,
  max,
  step = 1,
  suffix,
  onCommit
}: {
  label: string
  hint?: string
  value: number
  min: number
  max: number
  step?: number
  suffix?: string
  onCommit: (value: number) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => {
    setDraft(String(value))
  }, [value])
  const commit = (): void => {
    const parsed = Number(draft)
    if (!Number.isFinite(parsed)) {
      setDraft(String(value))
      return
    }
    const clamped = Math.min(max, Math.max(min, parsed))
    setDraft(String(clamped))
    if (clamped !== value) onCommit(clamped)
  }
  return (
    <Field label={label} hint={hint}>
      {(control) => (
        <div className="number-row">
          <TextInput
            id={control.id}
            aria-describedby={control['aria-describedby']}
            aria-invalid={control['aria-invalid']}
            aria-required={control['aria-required']}
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            step={step}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                commit()
              }
            }}
            aria-label={label}
          />
          {suffix && <span className="number-suffix">{suffix}</span>}
        </div>
      )}
    </Field>
  )
}

/**
 * Settings with a sidebar of sections (General / Language / Voice & STT /
 * Safety / Privacy / Shortcuts / Advanced). Row pattern with Switch /
 * Segmented / Number / Tag inputs. Language switches immediately (no
 * restart) via I18nProvider + settings.updateV2; the hotkey re-registers
 * immediately in the main process and rolls back on failure.
 */
export function SettingsScreen(): React.JSX.Element {
  const t = useT()
  const { setLocale } = useI18n()
  const settings = useAppStore((state) => state.settings)
  const updateSettings = useAppStore((state) => state.updateSettings)
  const pushToast = useAppStore((state) => state.pushToast)
  const setScreen = useAppStore((state) => state.setScreen)
  const version = useAppStore((state) => state.version)
  const platform = useAppStore((state) => state.state?.platform)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const updateSettingsV2 = useSetupStore((state) => state.updateSettingsV2)
  const refreshSettingsV2 = useSetupStore((state) => state.refreshSettingsV2)
  const [section, setSection] = useState<SectionId>('general')
  const [hotkeyDraft, setHotkeyDraft] = useState('')

  useEffect(() => {
    void refreshSettingsV2()
  }, [refreshSettingsV2])

  useEffect(() => {
    if (settings) setHotkeyDraft(settings.hotkey)
  }, [settings])

  if (!settings) {
    return (
      <div className="screen">
        <header className="screen-header">
          <h1 className="screen-title">{t('settings', 'title')}</h1>
        </header>
      </div>
    )
  }

  const localePref: LocalePreference = settingsV2?.locale ?? 'auto'
  const stt = settingsV2?.stt ?? { enabled: true, model: 'Xenova/whisper-tiny', language: 'auto' }
  const tts = settingsV2?.tts ?? {
    enabled: settings.ttsEnabled,
    language: 'auto',
    mode: 'platform' as const
  }
  const streamingIntent = settingsV2?.streamingIntent ?? { enabled: false, fps: 2, maxEdge: 1280 }
  // Cloud TTS is an explicit opt-in that bills the user's OpenAI key, so the
  // option stays disabled until a key/environ value exists for OpenAI.
  const openAiKeyAvailable = Boolean(
    settingsV2?.apiKeyStored?.['openai'] ??
      (settingsV2?.providerId === 'openai' ? settingsV2.hasApiKey : settings.hasApiKey && settings.providerId === 'openai')
  )

  const saveHotkey = async (): Promise<void> => {
    const value = hotkeyDraft.trim()
    if (!value || value === settings.hotkey) return
    const { warnings } = await updateSettingsV2({ hotkey: value })
    if (
      warnings.some((warning) =>
        typeof warning === 'string'
          ? warning.toLowerCase().includes('hotkey')
          : warning.messageKey.toLowerCase().includes('hotkey')
      )
    ) {
      pushToast(t('settings', 'hotkeyFailedToast'), 'error')
      setHotkeyDraft(settings.hotkey)
      return
    }
    await updateSettings({ hotkey: value })
    pushToast(t('settings', 'hotkeySavedToast'), 'success')
  }

  const changeLocale = (value: LocalePreference): void => {
    setLocale(value === 'auto' ? 'en' : (value as SupportedLocale))
    void updateSettingsV2({ locale: value })
  }

  const sectionLabel = (id: SectionId): string => {
    if (id === 'general') return t('settings', 'sectionGeneral')
    if (id === 'language') return t('settings', 'sectionLanguage')
    if (id === 'voice') return t('settings', 'sectionVoice')
    if (id === 'safety') return t('settings', 'sectionSafety')
    if (id === 'privacy') return t('settings', 'sectionPrivacy')
    if (id === 'shortcuts') return t('settings', 'sectionShortcuts')
    return t('settings', 'sectionAdvanced')
  }

  const sectionIcon = (id: SectionId): React.JSX.Element => {
    if (id === 'general') return <IconAdjustments size={16} aria-hidden="true" />
    if (id === 'language') return <IconLanguage size={16} aria-hidden="true" />
    if (id === 'voice') return <IconVolume size={16} aria-hidden="true" />
    if (id === 'safety') return <IconShieldLock size={16} aria-hidden="true" />
    if (id === 'privacy') return <IconEye size={16} aria-hidden="true" />
    if (id === 'shortcuts') return <IconKeyboard size={16} aria-hidden="true" />
    return <IconAdjustmentsHorizontal size={16} aria-hidden="true" />
  }

  return (
    <div className="screen">
      <header className="screen-header">
        <div>
          <h1 className="screen-title">{t('settings', 'title')}</h1>
          <p className="screen-subtitle">{t('settings', 'subtitle')}</p>
        </div>
      </header>
      <div className="screen-body settings-shell">
        <nav className="settings-nav" aria-label={t('settings', 'title')}>
          {[
            { id: 'preferences', label: t('settings', 'navGroupPreferences'), items: ['general', 'language', 'voice'] },
            { id: 'system', label: t('settings', 'navGroupSystem'), items: ['safety', 'privacy', 'shortcuts', 'advanced'] }
          ].map((group) => (
            <div className="settings-nav-group" role="group" aria-labelledby={`settings-nav-group-${group.id}`} key={group.id}>
              <span className="settings-nav-label" id={`settings-nav-group-${group.id}`}>
                {group.label}
              </span>
              {group.items.map((id) => {
                const item = id as SectionId
                return (
                  <button
                    key={item}
                    type="button"
                    className={section === item ? 'settings-nav-item is-active' : 'settings-nav-item'}
                    aria-current={section === item ? 'page' : undefined}
                    onClick={() => setSection(item)}
                    data-testid={`settings-nav-${item}`}
                  >
                    {sectionIcon(item)}
                    <span>{sectionLabel(item)}</span>
                  </button>
                )
              })}
            </div>
          ))}
        </nav>

        <div className="settings-main">
          {section === 'general' && (
            <Card
              title={
                <span className="card-title-icon">
                  <IconAdjustments size={16} aria-hidden="true" />
                  {t('settings', 'appearance')}
                </span>
              }
            >
              <div className="setting-row">
                <div className="setting-text">
                  <span className="setting-label">{t('settings', 'themeLabel')}</span>
                  <span className="setting-desc">{t('settings', 'themeDesc')}</span>
                </div>
                <Segmented
                  ariaLabel={t('settings', 'themeLabel')}
                  value={settings.theme as ThemeMode}
                  onChange={(theme) => {
                    void updateSettings({ theme })
                    void updateSettingsV2({ theme })
                  }}
                  options={[
                    { value: 'light', label: t('common', 'themeLight'), icon: <IconSun size={14} aria-hidden="true" /> },
                    { value: 'dark', label: t('common', 'themeDark'), icon: <IconMoon size={14} aria-hidden="true" /> },
                    {
                      value: 'system',
                      label: t('common', 'themeSystem'),
                      icon: <IconDeviceDesktop size={14} aria-hidden="true" />
                    }
                  ]}
                />
              </div>
              <div className="setting-row">
                <div className="setting-text">
                  <span className="setting-label">{t('settings', 'actionSpeedLabel')}</span>
                  <span className="setting-desc">{t('settings', 'actionSpeedDesc')}</span>
                </div>
                <Segmented
                  ariaLabel={t('settings', 'actionSpeedLabel')}
                  value={settings.actionSpeed}
                  onChange={(actionSpeed) => {
                    void updateSettings({ actionSpeed })
                    void updateSettingsV2({ actionSpeed })
                  }}
                  options={[
                    { value: 'deliberate', label: t('settings', 'actionSpeedDeliberate'), title: `${formatDuration(700)}` },
                    { value: 'balanced', label: t('settings', 'actionSpeedBalanced'), title: `${formatDuration(280)}` },
                    { value: 'fast', label: t('settings', 'actionSpeedFast'), title: `${formatDuration(60)}` }
                  ]}
                />
              </div>
              <div className="setting-row">
                <div className="setting-text">
                  <span className="setting-label">{t('settings', 'reducedMotionLabel')}</span>
                  <span className="setting-desc">{t('settings', 'reducedMotionDesc')}</span>
                </div>
                <Segmented
                  ariaLabel={t('settings', 'reducedMotionLabel')}
                  value={(settingsV2?.reducedMotion ?? 'system') as 'system' | 'full' | 'on'}
                  onChange={(reducedMotion) => void updateSettingsV2({ reducedMotion })}
                  options={[
                    { value: 'system', label: t('settings', 'reducedMotionSystem') },
                    { value: 'full', label: t('settings', 'reducedMotionReduced') },
                    { value: 'on', label: t('settings', 'reducedMotionFull') }
                  ]}
                />
              </div>
            </Card>
          )}

          {section === 'language' && (
            <Card
              title={
                <span className="card-title-icon">
                  <IconLanguage size={16} aria-hidden="true" />
                  {t('settings', 'language')}
                </span>
              }
              subtitle={t('settings', 'languageDesc')}
            >
              <div data-testid="settings-locale">
                <Select
                  label={t('settings', 'language')}
                  value={localePref}
                  onChange={(value) => changeLocale(value as LocalePreference)}
                  options={[
                    { value: 'auto', label: t('settings', 'languageAuto') },
                    { value: 'en', label: t('common', 'languageEn') },
                    { value: 'ko', label: t('common', 'languageKo') },
                    { value: 'zh', label: t('common', 'languageZh') },
                    { value: 'ja', label: t('common', 'languageJa') },
                    { value: 'hi', label: t('common', 'languageHi') }
                  ]}
                />
              </div>
            </Card>
          )}

          {section === 'voice' && (
            <Card
              title={
                <span className="card-title-icon">
                  <IconVolume size={16} aria-hidden="true" />
                  {t('settings', 'sectionVoice')}
                </span>
              }
            >
              <Switch
                label={t('settings', 'pushToTalkLabel')}
                description={t('settings', 'pushToTalkDesc')}
                checked={settings.pushToTalk}
                onChange={(pushToTalk) => {
                  void updateSettings({ pushToTalk })
                  void updateSettingsV2({ pushToTalk })
                }}
              />
              <Switch
                label={t('settings', 'autoListenLabel')}
                description={t('settings', 'autoListenDesc')}
                checked={settings.autoListen}
                onChange={(autoListen) => {
                  void updateSettings({ autoListen })
                  void updateSettingsV2({ autoListen })
                }}
              />
              <Switch
                label={t('settings', 'sttEnabledLabel')}
                description={t('settings', 'sttEnabledDesc')}
                checked={stt.enabled}
                onChange={(enabled) => void updateSettingsV2({ stt: { enabled } })}
              />
              <div className="setting-grid">
                <Select
                  label={t('settings', 'sttModelLabel')}
                  hint={t('settings', 'sttModelDesc')}
                  value={stt.model}
                  onChange={(value) => void updateSettingsV2({ stt: { model: value } })}
                  options={STT_MODELS.map((model) => ({ value: model, label: model }))}
                />
                <Select
                  label={t('settings', 'sttLanguageLabel')}
                  hint={t('settings', 'sttLanguageDesc')}
                  value={stt.language}
                  onChange={(value) => void updateSettingsV2({ stt: { language: value } })}
                  options={STT_LANGUAGES.map((language) => ({
                    value: language,
                    label: language === 'auto' ? t('settings', 'languageAuto') : language
                  }))}
                />
              </div>
              <Switch
                label={t('settings', 'ttsEnabledLabel')}
                description={t('settings', 'ttsEnabledDesc')}
                checked={tts.enabled}
                onChange={(enabled) => {
                  void updateSettings({ ttsEnabled: enabled })
                  void updateSettingsV2({ tts: { enabled } })
                }}
              />
              <div className="field-stack">
                <div data-testid="settings-tts-mode">
                  <Select
                    label={t('settings', 'ttsModeLabel')}
                    hint={t('settings', 'ttsModeDesc')}
                    value={tts.mode}
                    onChange={(value) =>
                      void updateSettingsV2({ tts: { mode: value as 'platform' | 'cloud' } })
                    }
                    options={[
                      { value: 'platform', label: t('settings', 'ttsModePlatform') },
                      { value: 'cloud', label: t('settings', 'ttsModeCloud'), disabled: !openAiKeyAvailable }
                    ]}
                  />
                </div>
                {!openAiKeyAvailable && <span className="field-hint">{t('settings', 'ttsCloudNoKeyNote')}</span>}
              </div>
              {tts.mode === 'cloud' && (
                <div data-testid="settings-tts-cloud-voice">
                  <Select
                    label={t('settings', 'ttsCloudVoiceLabel')}
                    value={tts.cloudVoice ?? 'alloy'}
                    onChange={(value) => void updateSettingsV2({ tts: { cloudVoice: value } })}
                    options={['alloy', 'nova', 'shimmer'].map((voice) => ({ value: voice, label: voice }))}
                  />
                </div>
              )}
              <div className="setting-grid">
                <Select
                  label={t('settings', 'ttsLanguageLabel')}
                  value={tts.language}
                  onChange={(value) => void updateSettingsV2({ tts: { language: value } })}
                  options={STT_LANGUAGES.map((language) => ({
                    value: language,
                    label: language === 'auto' ? t('settings', 'languageAuto') : language
                  }))}
                />
                <Select
                  label={t('settings', 'ttsVoiceLabel')}
                  value={tts.voiceId ?? ''}
                  onChange={(value) => void updateSettingsV2({ tts: { voiceId: value || '' } })}
                  options={[{ value: '', label: t('settings', 'ttsVoiceDefault') }]}
                />
                <NumberSetting
                  label={t('settings', 'ttsRateLabel')}
                  value={tts.rate ?? 1}
                  min={0.5}
                  max={2}
                  step={0.1}
                  suffix="×"
                  onCommit={(rate) => void updateSettingsV2({ tts: { rate } })}
                />
              </div>
            </Card>
          )}

          {section === 'safety' && (
            <Card
              title={
                <span className="card-title-icon">
                  <IconShieldLock size={16} aria-hidden="true" />
                  {t('settings', 'sectionSafety')}
                </span>
              }
            >
              <Switch
                label={t('settings', 'promptGuardLabel')}
                description={t('settings', 'promptGuardDesc')}
                checked={settings.promptInjectionGuard}
                onChange={(promptInjectionGuard) => {
                  void updateSettings({ promptInjectionGuard })
                  void updateSettingsV2({ promptInjectionGuard })
                }}
              />
              <Switch
                label={t('settings', 'localCommandsLabel')}
                description={t('settings', 'localCommandsDesc')}
                checked={settings.localCommands}
                onChange={(localCommands) => {
                  void updateSettings({ localCommands })
                  void updateSettingsV2({ localCommands })
                }}
              />
              <div className="setting-grid">
                <NumberSetting
                  label={t('settings', 'approvalCountdownLabel')}
                  hint={t('settings', 'approvalCountdownDesc')}
                  value={settings.approvalCountdownSec}
                  min={2}
                  max={120}
                  suffix="s"
                  onCommit={(approvalCountdownSec) => {
                    void updateSettings({ approvalCountdownSec })
                    void updateSettingsV2({ approvalCountdownSec })
                  }}
                />
                <NumberSetting
                  label={t('settings', 'sessionBudgetLabel')}
                  hint={t('settings', 'sessionBudgetDesc')}
                  value={settings.sessionBudgetMinutes}
                  min={1}
                  max={480}
                  suffix="min"
                  onCommit={(sessionBudgetMinutes) => {
                    void updateSettings({ sessionBudgetMinutes })
                    void updateSettingsV2({ sessionBudgetMinutes })
                  }}
                />
                <NumberSetting
                  label={t('settings', 'warnAtLabel')}
                  hint={t('settings', 'warnAtDesc')}
                  value={settings.warnAtPercent}
                  min={10}
                  max={95}
                  step={5}
                  suffix="%"
                  onCommit={(warnAtPercent) => {
                    void updateSettings({ warnAtPercent })
                    void updateSettingsV2({ warnAtPercent })
                  }}
                />
              </div>
            </Card>
          )}

          {section === 'privacy' && (
            <Card
              title={
                <span className="card-title-icon">
                  <IconEye size={16} aria-hidden="true" />
                  {t('settings', 'sectionPrivacy')}
                </span>
              }
            >
              <div className="setting-grid">
                <Select
                  label={t('settings', 'captureFpsLabel')}
                  hint={t('settings', 'captureFpsDesc')}
                  value={String(settings.captureFps)}
                  onChange={(value) => {
                    void updateSettings({ captureFps: Number(value) })
                  }}
                  options={[1, 2, 3, 4, 5].map((fps) => ({ value: String(fps), label: `${fps} fps` }))}
                />
                <NumberSetting
                  label={t('settings', 'captureEdgeLabel')}
                  hint={t('settings', 'captureEdgeDesc')}
                  value={settings.captureMaxEdge}
                  min={320}
                  max={2560}
                  step={160}
                  suffix="px"
                  onCommit={(captureMaxEdge) => {
                    void updateSettings({ captureMaxEdge })
                  }}
                />
              </div>
              <Field label={t('settings', 'excludedAppsLabel')} hint={t('settings', 'excludedAppsDesc')}>
                <TagInput
                  value={settings.excludedApps}
                  max={50}
                  placeholder={t('settings', 'excludedAppsPlaceholder')}
                  aria-label={t('settings', 'excludedAppsLabel')}
                  onChange={(apps) => {
                    void updateSettings({ excludedApps: apps })
                    void updateSettingsV2({ excludedApps: apps })
                  }}
                />
              </Field>
            </Card>
          )}

          {section === 'shortcuts' && (
            <Card
              title={
                <span className="card-title-icon">
                  <IconKeyboard size={16} aria-hidden="true" />
                  {t('settings', 'sectionShortcuts')}
                </span>
              }
            >
              <TextInput
                label={t('settings', 'hotkeyLabel')}
                hint={t('settings', 'hotkeyDesc')}
                value={hotkeyDraft}
                onChange={(event) => setHotkeyDraft(event.target.value)}
                onBlur={() => void saveHotkey()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void saveHotkey()
                }}
                spellCheck={false}
                data-testid="settings-hotkey"
              />
            </Card>
          )}

          {section === 'advanced' && (
            <Card
              title={
                <span className="card-title-icon">
                  <IconAdjustmentsHorizontal size={16} aria-hidden="true" />
                  {t('settings', 'sectionAdvanced')}
                </span>
              }
            >
              <Switch
                label={t('settings', 'streamingIntentLabel')}
                description={t('settings', 'streamingIntentDesc')}
                checked={streamingIntent.enabled}
                onChange={(enabled) => void updateSettingsV2({ streamingIntent: { enabled } })}
              />
              <div className="setting-grid">
                <NumberSetting
                  label={t('settings', 'streamingIntentFpsLabel')}
                  value={streamingIntent.fps}
                  min={0.5}
                  max={5}
                  step={0.5}
                  suffix="fps"
                  onCommit={(fps) => void updateSettingsV2({ streamingIntent: { fps } })}
                />
                <NumberSetting
                  label={t('settings', 'streamingIntentEdgeLabel')}
                  value={streamingIntent.maxEdge}
                  min={320}
                  max={2560}
                  step={160}
                  suffix="px"
                  onCommit={(maxEdge) => void updateSettingsV2({ streamingIntent: { maxEdge } })}
                />
              </div>
              <div className="about-brand">
                <BrandTile size={40} />
                <div className="about-brand-copy">
                  <span className="about-label">{t('settings', 'aboutTitle')}</span>
                  <div className="about-brand-row">
                    <BrandWordmark height={17} />
                    <span className="about-brand-meta">v{version}</span>
                  </div>
                </div>
              </div>
              <div className="about-grid">
                <div>
                  <span className="about-label">{t('settings', 'aboutPlatform')}</span>
                  <span className="about-value">
                    {platform
                      ? `${platform.os}${platform.os === 'windows' ? ' (alpha)' : ''} · ${platform.arch} · ${platform.release}`
                      : 'unknown'}
                  </span>
                </div>
                <div>
                  <span className="about-label">{t('settings', 'aboutInputDriver')}</span>
                  <span className="about-value">{platform?.inputDriver ?? 'unknown'}</span>
                </div>
                <div>
                  <span className="about-label">{t('settings', 'aboutCapture')}</span>
                  <span className="about-value">
                    {platform?.captureDriver ?? 'desktopCapturer'}
                    {platform?.displays.length
                      ? ` · ${platform.displays.length}`
                      : ''}
                  </span>
                </div>
                <div className="about-actions">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      // App gates the wizard on the canonical v2 flag, so
                      // update both views (v1 mirror kept for legacy screens).
                      void updateSettings({ onboardingComplete: false })
                      void updateSettingsV2({ onboardingComplete: false }).then(() => setScreen('session'))
                    }}
                  >
                    {t('settings', 'showOnboardingAgain')}
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
