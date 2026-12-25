import {
  IconAdjustments,
  IconAdjustmentsHorizontal,
  IconBolt,
  IconChevronLeft,
  IconDeviceDesktop,
  IconEye,
  IconKeyboard,
  IconMoon,
  IconShieldLock,
  IconSun,
  IconVolume
} from '@tabler/icons-react'
import type { BargeInMode, LoginItem, SettingsView, ThemeMode } from '@shared/bridge'
import type { LocalePreference, SupportedLocale } from '@shared/locale'
import { CLOUD_VOICES, cloudVoice, DEFAULT_MAX_STEPS, DEFAULT_SETTINGS_V2, effectiveMode, type SettingsUpdateInputV2, type SttServerSettings } from '@shared/settings-v2'
import { AUTO_STT_MODEL, knowsLanguage, STT_MODELS, sttModelFor, sttModelInfo, WHISPER_BASE } from '@shared/stt-models'
import { STT_SERVICES, sttService, sttWeakAt, type SttService, type SttServiceId } from '@shared/stt-services'
import { Fragment, useEffect, useRef, useState } from 'react'
import { TagInput } from '../affectui/TagInput'
import { BrandTile } from '../components/brand/BrandMark'
import { NumberField } from '../components/NumberField'
import { Button, Field, Kbd, Segmented, Select, Spinner, Switch, TextArea, TextInput, cx } from '../components/ui'
import { detectLocale, useI18n, useT } from '../i18n'
import { formatDuration, isMac } from '../lib/format'
import { DeciderFields } from '../components/DeciderFields'
import { HotkeyField } from '../components/HotkeyField'
import { MemoryPanel } from '../components/MemoryPanel'
import { Page, PageGroup, PageRow } from '../components/Page'
import { SessionDot } from '../components/SessionDot'
import { ModelPull } from '../components/ModelPull'
import { AutonomyDial } from '../components/AutonomyDial'
import { getBridge } from '../bridge'
import { forgetRequests } from '../lib/recall'
import { useAppStore } from '../store/app-store'
import { useSection, type SectionId } from '../store/settings-section'
import { useSetupStore, type SettingsUpdateOutcome } from '../store/setup-store'

const NAV_GROUPS = [
  { id: 'preferences', labelKey: 'navGroupPreferences', items: ['general', 'speed', 'voice'] },
  { id: 'system', labelKey: 'navGroupSystem', items: ['safety', 'privacy', 'shortcuts', 'advanced'] }
] as const

const SECTION_META: Record<SectionId, { labelKey: string; icon: React.JSX.Element }> = {
  general: { labelKey: 'sectionGeneral', icon: <IconAdjustments size={16} aria-hidden="true" /> },
  speed: { labelKey: 'sectionSpeed', icon: <IconBolt size={16} aria-hidden="true" /> },
  voice: { labelKey: 'navVoice', icon: <IconVolume size={16} aria-hidden="true" /> },
  safety: { labelKey: 'sectionSafety', icon: <IconShieldLock size={16} aria-hidden="true" /> },
  privacy: { labelKey: 'sectionPrivacy', icon: <IconEye size={16} aria-hidden="true" /> },
  shortcuts: { labelKey: 'sectionShortcuts', icon: <IconKeyboard size={16} aria-hidden="true" /> },
  advanced: { labelKey: 'sectionAdvanced', icon: <IconAdjustmentsHorizontal size={16} aria-hidden="true" /> }
}

/**
 * affectUI Settings sidebar: while Settings is open it takes the app nav's place — a back link, then the
 * sections in two groups.
 */
export function SettingsNav(): React.JSX.Element {
  const t = useT()
  const setScreen = useAppStore((state) => state.setScreen)
  const section = useSection((state) => state.section)
  const waiting = useAppStore((state) => Boolean(state.pendingApproval))
  return (
    <nav className="nav settings-nav" aria-label={t('settings', 'title')}>
      <button
        type="button"
        className="nav-back"
        aria-label={[t('common', 'back'), t('settings', 'title'), ...(waiting ? [t('hud', 'approvalNeeded')] : [])].join(' · ')}
        onClick={() => {
          // Reset on the way out, not on unmount: StrictMode's dev remount would undo openSettings(section).
          useSection.setState({ section: 'general' })
          setScreen('session')
        }}
        data-testid="settings-back"
      >
        <IconChevronLeft size={16} aria-hidden="true" />
        {t('settings', 'title')}
        {/* The way back is where a session that waits for an answer shows from here. */}
        <SessionDot />
      </button>
      {NAV_GROUPS.map((group) => (
        <div className="nav-group" role="group" aria-labelledby={`settings-nav-group-${group.id}`} key={group.id}>
          <span className="nav-label" id={`settings-nav-group-${group.id}`}>
            {t('settings', group.labelKey)}
          </span>
          {group.items.map((item) => (
            <button
              key={item}
              type="button"
              className={cx('nav-item', section === item && 'is-active')}
              aria-current={section === item ? 'page' : undefined}
              onClick={() => useSection.setState({ section: item })}
              data-testid={`settings-nav-${item}`}
            >
              {SECTION_META[item].icon}
              <span>{t('settings', SECTION_META[item].labelKey as never)}</span>
            </button>
          ))}
        </div>
      ))}
    </nav>
  )
}

const LANGUAGE_NAME: Record<string, 'languageEn' | 'languageKo' | 'languageZh' | 'languageJa' | 'languageHi'> = {
  en: 'languageEn',
  ko: 'languageKo',
  zh: 'languageZh',
  ja: 'languageJa',
  hi: 'languageHi'
}
const STT_LANGUAGES = ['auto', 'en', 'ko', 'zh', 'ja', 'hi']
const COMMANDS_DOC = 'https://github.com/Conradmaker/freedive/blob/main/docs/commands.md'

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
  return (
    <Field label={label} hint={hint}>
      {(control) => (
        <NumberField id={control.id} aria-describedby={control['aria-describedby']} label={label} value={value} min={min} max={max} step={step} unit={suffix} onCommit={onCommit} />
      )}
    </Field>
  )
}

const BARGE_IN_DESC_KEY: Record<BargeInMode, 'bargeInAutoDesc' | 'bargeInAlwaysDesc' | 'bargeInOffDesc'> = {
  auto: 'bargeInAutoDesc',
  always: 'bargeInAlwaysDesc',
  off: 'bargeInOffDesc'
}

/**
 * Settings, as affectUI's Settings / Preferences: one page a section, its groups named over their cards, every row a name
 * with one line and its control at the end. The language switches at once through I18nProvider and settings.updateV2; the
 * shortcut is registered at once in the main process and rolls back when that fails.
 */
const TTS_SERVER_DEFAULTS = { baseUrl: 'http://127.0.0.1:8880/v1', model: 'kokoro', voice: 'af_heart', keyId: 'tts-server' } as const

type TtsServerValue = { baseUrl?: string; model?: string; voice?: string }

/** Where replies are read aloud: the person's own Kokoro / speaches / LocalAI. */
function TtsServerFields({
  server,
  keyReady,
  onChange,
  onKey
}: {
  server: TtsServerValue
  keyReady: (keyId: string) => boolean
  onChange: (server: TtsServerValue) => void
  onKey: (keyId: string, key: string) => void
}): React.JSX.Element {
  const t = useT()
  const defaults = TTS_SERVER_DEFAULTS
  const [draft, setDraft] = useState({ baseUrl: server.baseUrl ?? '', model: server.model ?? '', voice: server.voice ?? '' })
  const [key, setKey] = useState('')
  useEffect(() => {
    setDraft({ baseUrl: server.baseUrl ?? '', model: server.model ?? '', voice: server.voice ?? '' })
  }, [server.baseUrl, server.model, server.voice])
  const field = (name: 'baseUrl' | 'model' | 'voice', label: string, hint?: string): React.JSX.Element => (
    <TextInput
      label={label}
      {...(hint ? { hint } : {})}
      placeholder={defaults[name]}
      value={draft[name]}
      onChange={(event) => setDraft({ ...draft, [name]: event.target.value })}
      onBlur={() => draft[name] !== (server[name] ?? '') && onChange({ ...server, [name]: draft[name] })}
    />
  )
  return (
    <>
      {field('baseUrl', t('settings', 'sttServerUrlLabel'), t('settings', 'ttsServerCustomDesc'))}
      {field('model', t('settings', 'sttServerModelLabel'))}
      {field('voice', t('settings', 'ttsServerVoiceLabel'))}
      <TextInput
        label={t('settings', 'sttServerKeyLabel')}
        hint={keyReady(defaults.keyId) ? t('settings', 'sttServerKeyReady') : t('settings', 'sttServerKeyMissing')}
        type="password"
        autoComplete="off"
        value={key}
        onChange={(event) => setKey(event.target.value)}
        onBlur={() => {
          if (!key.trim()) return
          onKey(defaults.keyId, key.trim())
          setKey('')
        }}
      />
    </>
  )
}

/** Who writes down what this Mac is unsure of: a service with a key or a plan here already, those first, or a server of their own. */
function SttServerFields({
  server,
  language,
  keyReady,
  onChange,
  onKey
}: {
  server: SttServerSettings
  /** The language spoken; 'auto' where it follows the system. */
  language: string
  keyReady: (keyId: string) => boolean
  onChange: (server: SttServerSettings) => void
  onKey: (keyId: string, key: string) => void
}): React.JSX.Element {
  const t = useT()
  const defaults = sttService(server.preset)
  const connected = (service: SttService): boolean => service.keyIds.some(keyReady)
  const services = STT_SERVICES.filter((service) => service.id !== 'custom').sort((a, b) => Number(connected(b)) - Number(connected(a)))
  const [baseUrl, setBaseUrl] = useState(server.baseUrl ?? '')
  const [model, setModel] = useState(server.model ?? '')
  const [key, setKey] = useState('')
  useEffect(() => {
    setBaseUrl(server.baseUrl ?? '')
    setModel(server.model ?? '')
  }, [server.preset, server.baseUrl, server.model])
  const ready = connected(defaults)
  const names = (codes: readonly string[]): string => codes.map((code) => t('common', LANGUAGE_NAME[code]!)).join(', ')
  return (
    <>
      <Select
        data-testid="settings-stt-service"
        label={t('settings', 'sttServerLabel')}
        hint={
          defaults.goodFor
            ? t('settings', sttWeakAt(defaults, language) ? 'sttServerWeak' : 'sttServerGoodFor', { languages: names(defaults.goodFor) })
            : t('settings', defaults.id === 'custom' ? 'sttServerCustomDesc' : 'sttServerCloudDesc')
        }
        value={defaults.id}
        onChange={(value) => onChange({ ...(server.when ? { when: server.when } : {}), preset: value as SttServiceId, baseUrl: '', model: '' })}
        options={[
          ...services.map((service) => ({ value: service.id, label: t('settings', connected(service) ? 'sttServerConnected' : 'sttServerNoKey', { service: service.label }) })),
          { value: 'custom', label: t('settings', 'sttServerCustom') }
        ]}
      />
      <Switch
        label={t('settings', 'sttServerDoubtLabel')}
        description={t('settings', 'sttServerDoubtDesc')}
        checked={server.when !== 'always'}
        onChange={(only) => onChange({ ...server, when: only ? 'doubt' : 'always' })}
      />
      <TextInput
        label={t('settings', 'sttServerUrlLabel')}
        placeholder={defaults.baseUrl}
        value={baseUrl}
        onChange={(event) => setBaseUrl(event.target.value)}
        onBlur={() => baseUrl !== (server.baseUrl ?? '') && onChange({ ...server, baseUrl })}
      />
      <TextInput
        label={t('settings', 'sttServerModelLabel')}
        placeholder={defaults.model}
        value={model}
        onChange={(event) => setModel(event.target.value)}
        onBlur={() => model !== (server.model ?? '') && onChange({ ...server, model })}
      />
      <TextInput
        label={t('settings', 'sttServerKeyLabel')}
        hint={ready ? t('settings', 'sttServerKeyReady') : t('settings', 'sttServerKeyMissing')}
        type="password"
        autoComplete="off"
        value={key}
        onChange={(event) => setKey(event.target.value)}
        onBlur={() => {
          if (!key.trim()) return
          onKey(defaults.keyIds[0], key.trim())
          setKey('')
        }}
      />
    </>
  )
}

export function SettingsScreen(): React.JSX.Element {
  const t = useT()
  const { setLocale } = useI18n()
  const settings = useAppStore((state) => state.settings)
  const updateSettings = useAppStore((state) => state.updateSettings)
  const pushToast = useAppStore((state) => state.pushToast)
  const setScreen = useAppStore((state) => state.setScreen)
  const setApprovalMode = useAppStore((state) => state.setApprovalMode)
  const version = useAppStore((state) => state.version)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const statusesV2 = useSetupStore((state) => state.statusesV2)
  const updateSettingsV2 = useSetupStore((state) => state.updateSettingsV2)
  const refreshSettingsV2 = useSetupStore((state) => state.refreshSettingsV2)
  const section = useSection((state) => state.section)
  const [instructionsDraft, setInstructionsDraft] = useState('')
  const sttDownload = useAppStore((state) => state.sttDownload)
  const [historyCleared, setHistoryCleared] = useState(false)
  const [login, setLogin] = useState<LoginItem>()
  const update = useAppStore((state) => state.update)
  const checkUpdate = useAppStore((state) => state.checkUpdate)
  const canInstallUpdate = useAppStore((state) => state.canInstallUpdate)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const retryRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    void refreshSettingsV2()
    void getBridge().invoke('login.get').then(setLogin)
    void getBridge()
      .invoke('updates.state')
      .then((state) => useAppStore.setState({ canInstallUpdate: state.canInstall, ...(state.update ? { update: state.update } : {}) }))
  }, [refreshSettingsV2])

  useEffect(() => {
    if (settingsV2?.customInstructions !== undefined) setInstructionsDraft(settingsV2.customInstructions)
  }, [settingsV2?.customInstructions])

  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [])

  const flashSaved = (): void => {
    setSaveState('saved')
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => setSaveState('idle'), 1600)
  }

  const runV2 = async (patch: SettingsUpdateInputV2): Promise<SettingsUpdateOutcome | undefined> => {
    setSaveState('saving')
    const run = async (): Promise<SettingsUpdateOutcome | undefined> => {
      try {
        const result = await updateSettingsV2(patch)
        const failed =
          !result.view &&
          result.warnings.some((warning) => typeof warning === 'string' && warning.includes('failed'))
        if (failed) {
          setSaveState('error')
          return result
        }
        flashSaved()
        return result
      } catch {
        setSaveState('error')
        return undefined
      }
    }
    retryRef.current = () => {
      void runV2(patch)
    }
    return run()
  }

  /** Persist once via canonical v2 and mirror scalar fields to v1 store without concurrent disk writes. */
  // Push-to-talk and keep-listening exclude each other: turning one on turns the other off.
  const setListening = (patch: { pushToTalk?: boolean; autoListen?: boolean }): void => void syncV2(patch, patch)

  const syncV2 = (patch: SettingsUpdateInputV2, mirror?: Partial<SettingsView>): Promise<SettingsUpdateOutcome | undefined> =>
    runV2(patch).then((outcome) => {
      if (outcome && mirror) {
        useAppStore.setState((state) => {
          if (!state.settings) return state
          const nextSettings = { ...state.settings, ...mirror }
          return {
            settings: nextSettings,
            state: state.state
              ? {
                  ...state.state,
                  settings: nextSettings,
                  ...(mirror.onboardingComplete !== undefined ? { onboardingComplete: mirror.onboardingComplete } : {})
                }
              : state.state
          }
        })
      }
      return outcome
    })

  if (!settings) {
    return (
      <Page title={t('settings', 'title')}>
        <div data-testid="settings-loading" aria-busy="true">
          <div className="page-card">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="settings-row-skeleton" aria-hidden="true">
                <span className="settings-skeleton-line is-title" />
                <span className="settings-skeleton-line" />
              </div>
            ))}
          </div>
          <span className="sr-only">{t('common', 'loading')}</span>
        </div>
      </Page>
    )
  }

  const localePref: LocalePreference = settingsV2?.locale ?? 'auto'
  const stt = settingsV2?.stt ?? DEFAULT_SETTINGS_V2.stt
  const spoken = stt.language === 'auto' ? detectLocale() : stt.language
  const bestModel = sttModelInfo(sttModelFor(AUTO_STT_MODEL, spoken))!
  const sttModels = STT_MODELS.filter((model) => model.id !== WHISPER_BASE && knowsLanguage(model, spoken))
  const pickedModel = sttModels.find((model) => model.id === stt.model)
  const tts = settingsV2?.tts ?? {
    enabled: settings.ttsEnabled,
    language: 'auto',
    mode: 'platform' as const
  }
  const streamingIntent = settingsV2?.streamingIntent ?? { enabled: false }
  const brainRouting = settingsV2?.brainRouting ?? 'fixed'
  const bargeInMode: BargeInMode = settingsV2?.bargeInMode ?? settings.bargeInMode ?? 'auto'
  const sttConsent = settingsV2?.sttConsent ?? settings.sttConsent ?? false
  // Cloud TTS is an explicit opt-in that bills the user's OpenAI key, so the
  // option stays disabled until a key/env value exists for OpenAI.
  const openAiKeyAvailable = Boolean(
    settingsV2?.apiKeyStored?.['openai'] ??
      (settingsV2?.providerId === 'openai' ? settingsV2.hasApiKey : settings.hasApiKey && settings.providerId === 'openai')
  )

  const saveHotkey = async (value: string): Promise<void> => {
    if (value === settings.hotkey) return
    const outcome = await runV2({ hotkey: value })
    if (!outcome) return
    const { warnings } = outcome
    if (
      warnings.some((warning) =>
        typeof warning === 'string'
          ? warning.toLowerCase().includes('hotkey')
          : warning.messageKey.toLowerCase().includes('hotkey')
      )
    ) {
      pushToast(t('settings', 'hotkeyFailedToast'), 'error')
      return
    }
    useAppStore.setState((state) => (state.settings ? { settings: { ...state.settings, hotkey: value } } : state))
    pushToast(t('settings', 'hotkeySavedToast'), 'success')
  }

  const changeLocale = (value: LocalePreference): void => {
    setLocale(value === 'auto' ? detectLocale('auto') : (value as SupportedLocale))
    void runV2({ locale: value })
  }

  const keyReady = (id: string): boolean => Boolean(settingsV2?.providerKeySource?.[id] && settingsV2.providerKeySource[id]!.active !== 'none')
  const saveKey = (id: string, apiKey: string): void => void runV2({ provider: { providerId: id }, apiKey })
  const spokenLanguages = STT_LANGUAGES.map((language) => ({
    value: language,
    label: language === 'auto' ? t('settings', 'languageAuto') : t('common', LANGUAGE_NAME[language]!)
  }))

  const general = (
    <>
      <PageGroup title={t('settings', 'groupAppearance')}>
        <div className="page-card">
          <PageRow label={t('settings', 'themeLabel')} hint={t('settings', 'themeDesc')}>
            <Segmented
              ariaLabel={t('settings', 'themeLabel')}
              value={settings.theme as ThemeMode}
              onChange={(theme) => void syncV2({ theme }, { theme })}
              options={[
                { value: 'system', label: t('common', 'themeSystem'), icon: <IconDeviceDesktop size={14} aria-hidden="true" /> },
                { value: 'light', label: t('common', 'themeLight'), icon: <IconSun size={14} aria-hidden="true" /> },
                { value: 'dark', label: t('common', 'themeDark'), icon: <IconMoon size={14} aria-hidden="true" /> }
              ]}
            />
          </PageRow>
          <PageRow label={t('settings', 'reducedMotionLabel')} hint={t('settings', 'reducedMotionDesc')}>
            <Segmented
              ariaLabel={t('settings', 'reducedMotionLabel')}
              value={(settingsV2?.reducedMotion ?? 'system') as 'system' | 'full' | 'on'}
              onChange={(reducedMotion) => void runV2({ reducedMotion })}
              options={[
                { value: 'system', label: t('settings', 'reducedMotionSystem') },
                { value: 'full', label: t('settings', 'reducedMotionReduced') },
                { value: 'on', label: t('settings', 'reducedMotionFull') }
              ]}
            />
          </PageRow>
          <Select
            data-testid="settings-locale"
            label={t('settings', 'language')}
            hint={t('settings', 'languageDesc')}
            value={localePref}
            onChange={(value) => changeLocale(value as LocalePreference)}
            options={[
              { value: 'auto', label: t('settings', 'languageAuto') },
              ...Object.entries(LANGUAGE_NAME).map(([value, name]) => ({ value, label: t('common', name) }))
            ]}
          />
        </div>
      </PageGroup>
      <PageGroup title={t('settings', 'groupBehavior')}>
        <div className="page-card">
          <Switch
            label={t('settings', 'keepFocusLabel')}
            description={t('settings', 'keepFocusDesc')}
            checked={settingsV2?.keepFocus ?? true}
            onChange={(keepFocus) => void runV2({ keepFocus })}
          />
          {/* Shown only where it works (Opensky SET-3); the system's login item is the record. */}
          {login?.available && (
            <Switch
              label={t('settings', 'openAtLoginLabel')}
              description={login.blockedBy ? t('settings', 'openAtLoginBlocked', { path: login.blockedBy }) : t('settings', 'openAtLoginDesc')}
              checked={login.enabled}
              onChange={(enabled) => void getBridge().invoke('login.set', enabled).then(setLogin)}
            />
          )}
        </div>
      </PageGroup>
      <PageGroup title={t('settings', 'customInstructionsLabel')} sub={t('settings', 'customInstructionsDesc')}>
        <TextArea
          className="settings-instructions"
          value={instructionsDraft}
          onChange={(event) => setInstructionsDraft(event.target.value)}
          onBlur={() => {
            const trimmed = instructionsDraft.trim()
            if (trimmed !== (settingsV2?.customInstructions ?? '')) void runV2({ customInstructions: trimmed })
          }}
          placeholder={t('settings', 'customInstructionsPlaceholder')}
          maxLength={1000}
          minRows={3}
          maxRows={6}
          aria-label={t('settings', 'customInstructionsLabel')}
          data-testid="custom-instructions-input"
        />
      </PageGroup>
      {/* Skydive's Memory, as affectUI Memory Panel: each line edits or is forgotten in place, with Undo. */}
      <MemoryPanel
        notes={settingsV2?.memory ?? []}
        facts={settingsV2?.facts ?? []}
        learn={settingsV2?.learnFacts ?? true}
        onChange={(patch) => void runV2(patch)}
        onLearn={(learnFacts) => void runV2({ learnFacts })}
      />
    </>
  )

  const speed = (
    <>
      <PageGroup title={t('settings', 'groupActions')}>
        <div className="page-card">
          <PageRow label={t('settings', 'actionSpeedLabel')} hint={t('settings', 'actionSpeedDesc')}>
            <Segmented
              ariaLabel={t('settings', 'actionSpeedLabel')}
              value={settings.actionSpeed}
              onChange={(actionSpeed) => void syncV2({ actionSpeed }, { actionSpeed })}
              options={[
                { value: 'deliberate', label: t('settings', 'actionSpeedDeliberate'), title: `${formatDuration(700)}` },
                { value: 'balanced', label: t('settings', 'actionSpeedBalanced'), title: `${formatDuration(280)}` },
                { value: 'fast', label: t('settings', 'actionSpeedFast'), title: `${formatDuration(60)}` }
              ]}
            />
          </PageRow>
          <Switch
            label={t('settings', 'streamingIntentLabel')}
            description={t('settings', 'streamingIntentDesc')}
            checked={streamingIntent.enabled}
            onChange={(enabled) => void runV2({ streamingIntent: { enabled } })}
          />
          <Switch
            label={t('settings', 'localCommandsLabel')}
            description={
              <>
                {t('settings', 'localCommandsDesc')}{' '}
                <a href={COMMANDS_DOC} target="_blank" rel="noreferrer">
                  {t('settings', 'localCommandsAll')}
                </a>
              </>
            }
            checked={settings.localCommands}
            onChange={(localCommands) => void syncV2({ localCommands }, { localCommands })}
          />
          <Switch
            label={t('settings', 'learnNamesLabel')}
            description={t('settings', 'learnNamesDesc')}
            checked={settings.learnNames !== false}
            onChange={(learnNames) => void syncV2({ learnNames }, { learnNames })}
          />
        </div>
      </PageGroup>
      <PageGroup title={t('settings', 'groupModels')}>
        <div className="page-card">
          <DeciderFields settings={settingsV2} statuses={statusesV2} onChange={(patch) => void runV2(patch)} />
          <Select
            data-testid="settings-brain-routing"
            label={t('settings', 'brainRoutingLabel')}
            hint={t(
              'settings',
              brainRouting === 'backup' ? 'brainRoutingBackupDesc' : brainRouting === 'fastest' ? 'brainRoutingFastestDesc' : 'brainRoutingFixedDesc'
            )}
            value={brainRouting}
            onChange={(value) => void runV2({ brainRouting: value === 'backup' || value === 'fastest' ? value : 'fixed' })}
            options={[
              { value: 'fixed', label: t('settings', 'brainRoutingFixed') },
              { value: 'backup', label: t('settings', 'brainRoutingBackup') },
              { value: 'fastest', label: t('settings', 'brainRoutingFastest') }
            ]}
          />
          <Switch
            label={t('settings', 'fastRepliesLabel')}
            description={t('settings', 'fastRepliesDesc')}
            checked={settingsV2?.fastReplies ?? false}
            onChange={(fastReplies) => void runV2({ fastReplies })}
          />
        </div>
      </PageGroup>
    </>
  )

  const voice = (
    <>
      <PageGroup title={t('settings', 'groupListening')}>
        <div className="page-card">
          <Switch
            label={t('settings', 'pushToTalkLabel')}
            description={t('settings', 'pushToTalkDesc')}
            checked={settings.pushToTalk}
            onChange={(pushToTalk) => setListening(pushToTalk ? { pushToTalk, autoListen: false } : { pushToTalk })}
          />
          <Switch
            label={t('settings', 'autoListenLabel')}
            description={t('settings', 'autoListenDesc')}
            checked={settings.autoListen}
            onChange={(autoListen) => setListening(autoListen ? { autoListen, pushToTalk: false } : { autoListen })}
          />
          <Switch
            label={t('settings', 'slowSpeechLabel')}
            description={t('settings', 'slowSpeechDesc')}
            checked={settingsV2?.slowSpeech ?? false}
            onChange={(slowSpeech) => void runV2({ slowSpeech })}
          />
          <Select
            data-testid="settings-barge-in"
            label={t('settings', 'bargeInLabel')}
            hint={t('settings', BARGE_IN_DESC_KEY[bargeInMode])}
            value={bargeInMode}
            onChange={(value) => {
              const next: BargeInMode = value === 'always' || value === 'off' ? value : 'auto'
              void syncV2({ bargeInMode: next }, { bargeInMode: next })
            }}
            options={[
              { value: 'auto', label: t('settings', 'bargeInAuto') },
              { value: 'always', label: t('settings', 'bargeInAlways') },
              { value: 'off', label: t('settings', 'bargeInOff') }
            ]}
          />
        </div>
      </PageGroup>
      <PageGroup title={t('settings', 'recognitionTitle')}>
        <div className="page-card">
          <Select
            label={t('settings', 'sttLanguageLabel')}
            hint={t('settings', 'sttLanguageDesc')}
            value={stt.language}
            onChange={(value) => void runV2({ stt: { language: value } })}
            options={spokenLanguages}
          />
          <Select
            label={t('settings', 'sttEngineLabel')}
            hint={t('settings', 'sttEngineDesc')}
            value={stt.engine ?? 'auto'}
            onChange={(value) => void runV2({ stt: { engine: value === 'whisper' || value === 'server' ? value : 'auto' } })}
            options={[
              { value: 'auto', label: t('settings', 'sttEngineAuto') },
              { value: 'whisper', label: t('settings', 'sttEngineWhisper') },
              { value: 'server', label: t('settings', 'sttEngineServer') }
            ]}
          />
          {stt.engine === 'server' && (
            <SttServerFields server={stt.server ?? { preset: 'openai' }} language={spoken} keyReady={keyReady} onChange={(server) => void runV2({ stt: { server } })} onKey={saveKey} />
          )}
          <Switch
            label={t('settings', 'sttConsentLabel')}
            description={t('settings', 'sttConsentDesc', { mb: (pickedModel ?? bestModel).mb })}
            checked={sttConsent}
            onChange={(next) => void syncV2({ sttConsent: next }, { sttConsent: next })}
          />
          <Select
            label={t('settings', 'sttModelLabel')}
            hint={t('settings', 'sttModelDesc')}
            value={pickedModel?.id ?? AUTO_STT_MODEL}
            onChange={(value) => void runV2({ stt: { model: value } })}
            options={[
              { value: AUTO_STT_MODEL, label: `${t('settings', 'sttEngineAuto')} · ${bestModel.name}` },
              // The size of the picked one is in the row above, and would not fit.
              ...sttModels.map(({ id, name, mb }) => ({ value: id, label: id === pickedModel?.id ? name : `${name} (${mb} MB)` }))
            ]}
          />
        </div>
        {sttDownload && <ModelPull files={sttDownload.files} startedAt={sttDownload.startedAt} />}
      </PageGroup>
      <PageGroup title={t('settings', 'spokenRepliesTitle')}>
        <div className="page-card">
          <Switch
            label={t('settings', 'ttsEnabledLabel')}
            description={t('settings', 'ttsEnabledDesc')}
            checked={tts.enabled}
            onChange={(enabled) => void syncV2({ tts: { enabled } }, { ttsEnabled: enabled })}
          />
          <Select
            data-testid="settings-tts-mode"
            label={t('settings', 'ttsModeLabel')}
            hint={openAiKeyAvailable ? t('settings', 'ttsModeDesc') : t('settings', 'ttsCloudNoKeyNote')}
            value={tts.mode}
            onChange={(value) => void runV2({ tts: { mode: value as 'platform' | 'cloud' | 'server' } })}
            options={[
              { value: 'platform', label: t('settings', 'ttsModePlatform') },
              { value: 'cloud', label: t('settings', 'ttsModeCloud'), disabled: !openAiKeyAvailable },
              { value: 'server', label: t('settings', 'ttsModeServer') }
            ]}
          />
          {tts.mode === 'server' && (
            <TtsServerFields server={tts.server ?? {}} keyReady={keyReady} onChange={(server) => void runV2({ tts: { server } })} onKey={saveKey} />
          )}
          {tts.mode === 'cloud' && (
            <Select
              data-testid="settings-tts-cloud-voice"
              label={t('settings', 'ttsCloudVoiceLabel')}
              value={cloudVoice(tts.cloudVoice)}
              onChange={(value) => void runV2({ tts: { cloudVoice: value } })}
              options={CLOUD_VOICES.map((name) => ({ value: name, label: name.charAt(0).toUpperCase() + name.slice(1) }))}
            />
          )}
          <Select
            label={t('settings', 'ttsLanguageLabel')}
            value={tts.language}
            onChange={(value) => void runV2({ tts: { language: value } })}
            options={spokenLanguages}
          />
          <NumberSetting
            label={t('settings', 'ttsRateLabel')}
            value={tts.rate ?? 1}
            min={0.5}
            max={2}
            step={0.1}
            suffix="×"
            onCommit={(rate) => void runV2({ tts: { rate } })}
          />
        </div>
      </PageGroup>
    </>
  )

  const safety = (
    <>
      <PageGroup title={t('settings', 'askWhenLabel')}>
        <AutonomyDial mode={settings.approvalMode} onChange={(mode) => void setApprovalMode(mode)} />
      </PageGroup>
      <PageGroup title={t('settings', 'groupControl')}>
        <div className="page-card">
          <Switch
            label={t('settings', 'rehearsalLabel')}
            description={settings.providerId === 'demo' ? t('settings', 'rehearsalDemoDesc') : t('settings', 'rehearsalDesc')}
            checked={effectiveMode(settings) !== 'drive'}
            disabled={settings.providerId === 'demo'}
            onChange={(on) => void syncV2({ mode: on ? 'dry-run' : 'drive' }, { mode: on ? 'dry-run' : 'drive' })}
          />
          {isMac() && (
            <Switch
              label={t('settings', 'backgroundModeLabel')}
              description={t('settings', 'backgroundModeDesc')}
              checked={settings.backgroundMode === true}
              onChange={(backgroundMode) => void updateSettings({ backgroundMode })}
            />
          )}
          <Switch
            label={t('settings', 'promptGuardLabel')}
            description={t('settings', 'promptGuardDesc')}
            checked={settings.promptInjectionGuard}
            onChange={(promptInjectionGuard) => void syncV2({ promptInjectionGuard }, { promptInjectionGuard })}
          />
        </div>
      </PageGroup>
      <PageGroup title={t('settings', 'limitsTitle')}>
        <div className="page-card">
          <NumberSetting
            label={t('settings', 'approvalCountdownLabel')}
            hint={t('settings', 'approvalCountdownDesc')}
            value={settings.approvalCountdownSec}
            min={2}
            max={120}
            suffix={t('settings', 'unitSecondsShort')}
            onCommit={(approvalCountdownSec) => void syncV2({ approvalCountdownSec }, { approvalCountdownSec })}
          />
          <NumberSetting
            label={t('settings', 'maxStepsLabel')}
            hint={t('settings', 'maxStepsDesc')}
            value={settingsV2?.maxStepsPerTurn ?? DEFAULT_MAX_STEPS}
            min={1}
            max={25}
            onCommit={(maxStepsPerTurn) => void runV2({ maxStepsPerTurn })}
          />
          <NumberSetting
            label={t('settings', 'sessionBudgetLabel')}
            hint={t('settings', 'sessionBudgetDesc')}
            value={settings.sessionBudgetMinutes}
            min={1}
            max={480}
            suffix={t('settings', 'unitMinutesShort')}
            onCommit={(sessionBudgetMinutes) => void syncV2({ sessionBudgetMinutes }, { sessionBudgetMinutes })}
          />
          <NumberSetting
            label={t('settings', 'warnAtLabel')}
            hint={t('settings', 'warnAtDesc')}
            value={settings.warnAtPercent}
            min={10}
            max={95}
            step={5}
            suffix="%"
            onCommit={(warnAtPercent) => void syncV2({ warnAtPercent }, { warnAtPercent })}
          />
        </div>
      </PageGroup>
    </>
  )

  const privacy = (
    <>
      <PageGroup title={t('settings', 'groupScreen')}>
        <div className="page-card">
          {isMac() && (
            <Switch
              label={t('settings', 'captureFrontOnlyLabel')}
              description={t('settings', 'captureFrontOnlyDesc')}
              checked={settings.captureFrontOnly === true}
              onChange={(captureFrontOnly) => void updateSettings({ captureFrontOnly })}
            />
          )}
          <PageRow stack label={t('settings', 'excludedAppsLabel')} hint={t('settings', 'excludedAppsDesc')}>
            <TagInput
              value={settings.excludedApps}
              max={50}
              placeholder={t('settings', 'excludedAppsPlaceholder')}
              morePlaceholder={t('settings', 'excludedAppsAddMore')}
              removeLabel={(app) => t('settings', 'excludedAppsRemove', { app })}
              limitMessage={(max) => t('settings', 'excludedAppsLimit', { max })}
              aria-label={t('settings', 'excludedAppsLabel')}
              onChange={(apps) => void syncV2({ excludedApps: apps }, { excludedApps: apps })}
            />
          </PageRow>
          <NumberSetting
            label={t('settings', 'captureEdgeLabel')}
            hint={t('settings', 'captureEdgeDesc')}
            value={settings.captureMaxEdge}
            min={320}
            max={2560}
            step={160}
            suffix="px"
            onCommit={(captureMaxEdge) => void updateSettings({ captureMaxEdge })}
          />
          <NumberSetting
            label={t('settings', 'captureFpsLabel')}
            hint={t('settings', 'captureFpsDesc')}
            value={settings.captureFps}
            min={1}
            max={5}
            onCommit={(captureFps) => void updateSettings({ captureFps: Math.round(captureFps) })}
          />
        </div>
      </PageGroup>
      <PageGroup title={t('settings', 'historyLabel')} sub={t('settings', 'historyDesc')} aside={
        <Button
          variant="secondary"
          size="sm"
          disabled={historyCleared}
          data-testid="settings-clear-history"
          onClick={() => {
            forgetRequests()
            void getBridge().invoke('history.clear').then(() => setHistoryCleared(true))
          }}
        >
          {t('settings', historyCleared ? 'historyCleared' : 'historyClear')}
        </Button>
      } />
    </>
  )

  const shortcuts = (
    <>
      <PageGroup title={t('settings', 'groupAnywhere')}>
        <div className="page-card">
          <HotkeyField label={t('settings', 'hotkeyLabel')} value={settings.hotkey} onChange={(hotkey) => void saveHotkey(hotkey)} />
          <PageRow label={t('session', 'stopSession')}>
            <Keys keys={['Esc', 'Esc']} />
          </PageRow>
        </div>
      </PageGroup>
      <PageGroup title={t('settings', 'groupDuringTask')}>
        <div className="page-card">
          <PageRow label={t('session', 'voiceToggleShortcut')}>
            <Keys keys={[isMac() ? '⌘D' : 'Ctrl+D']} />
          </PageRow>
          <PageRow label={t('hud', 'allowOnce')}>
            <Keys keys={[isMac() ? '⌘⇧↵' : 'Ctrl+Shift+Enter', 'Y']} or />
          </PageRow>
          <PageRow label={t('hud', 'allowSession')}>
            <Keys keys={['2']} />
          </PageRow>
          <PageRow label={t('hud', 'deny')}>
            <Keys keys={['N']} />
          </PageRow>
        </div>
      </PageGroup>
    </>
  )

  const advanced = (
    <>
      <PageGroup title={t('settings', 'updatesLabel')}>
        <div className="page-card">
          <PageRow
            live
            label={
              <span className="settings-version">
                <BrandTile size={20} />
                Freedive {version}
              </span>
            }
            hint={
              <span data-testid="update-result">
                {update === undefined || update === 'checking' ? (
                  t('settings', 'updatesDesc')
                ) : 'version' in update ? (
                  <>
                    {t('settings', update.status === 'ready' ? 'updatesReady' : 'updatesAvailable', { version: update.version })}{' '}
                    <a href={update.url} target="_blank" rel="noreferrer">
                      {t('settings', update.status === 'available' && !update.installable ? 'updatesDownload' : 'updatesNotes')}
                    </a>
                  </>
                ) : (
                  t('settings', update.status === 'current' ? 'updatesCurrent' : 'updatesFailed')
                )}
              </span>
            }
          >
            {typeof update === 'object' && update.status === 'ready' ? (
              <Button variant="primary" size="sm" onClick={() => void getBridge().invoke('updates.restart')}>
                {t('settings', 'updatesRestart')}
              </Button>
            ) : typeof update === 'object' && update.status === 'downloading' ? (
              <span className="page-row-status">{t('settings', 'updatesDownloading', { percent: update.percent })}</span>
            ) : typeof update === 'object' && update.status === 'available' && update.installable ? (
              <Button variant="primary" size="sm" onClick={() => void getBridge().invoke('updates.download')}>
                {t('settings', 'updatesInstall')}
              </Button>
            ) : (
              <Button variant="secondary" size="sm" disabled={update === 'checking'} onClick={() => void checkUpdate()}>
                {t('settings', update === 'checking' ? 'updatesChecking' : 'updatesCheck')}
              </Button>
            )}
          </PageRow>
          <Switch
            label={t('settings', 'updatesDailyLabel')}
            description={t('settings', 'updatesDailyDesc')}
            checked={settingsV2?.updateCheckDaily ?? false}
            onChange={(updateCheckDaily) => void runV2({ updateCheckDaily })}
          />
          {canInstallUpdate && settingsV2?.updateCheckDaily && (
            <Switch
              label={t('settings', 'updatesInstallLabel')}
              description={t('settings', 'updatesInstallDesc')}
              checked={settingsV2.updateInstall ?? false}
              onChange={(updateInstall) => void runV2({ updateInstall })}
            />
          )}
        </div>
      </PageGroup>
      <PageGroup title={t('settings', 'groupOtherApps')}>
        <div className="page-card">
          <Switch
            label={t('settings', 'allowControlLabel')}
            description={t('settings', 'allowControlDesc')}
            checked={settingsV2?.allowControl ?? false}
            onChange={(allowControl) => void runV2({ allowControl })}
          />
        </div>
      </PageGroup>
      <PageGroup
        title={t('settings', 'setupTitle')}
        sub={t('settings', 'setupDesc')}
        aside={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void syncV2({ onboardingComplete: false }, { onboardingComplete: false }).then(() => setScreen('session'))
            }}
          >
            {t('settings', 'showOnboardingAgain')}
          </Button>
        }
      />
    </>
  )

  const pages: Record<SectionId, { title: string; subtitle: string; body: React.JSX.Element }> = {
    general: { title: t('settings', 'sectionGeneral'), subtitle: t('settings', 'sectionGeneralDesc'), body: general },
    speed: { title: t('settings', 'sectionSpeed'), subtitle: t('settings', 'sectionSpeedDesc'), body: speed },
    voice: { title: t('settings', 'sectionVoice'), subtitle: t('settings', 'sectionVoiceDesc'), body: voice },
    safety: { title: t('settings', 'sectionSafety'), subtitle: t('settings', 'sectionSafetyDesc'), body: safety },
    privacy: { title: t('settings', 'sectionPrivacy'), subtitle: t('settings', 'sectionPrivacyDesc'), body: privacy },
    shortcuts: { title: t('settings', 'sectionShortcuts'), subtitle: t('settings', 'sectionShortcutsDesc'), body: shortcuts },
    advanced: { title: t('settings', 'sectionAdvanced'), subtitle: t('settings', 'sectionAdvancedDesc'), body: advanced }
  }
  const page = pages[section]
  return (
    // Its own page a section: a long one left scrolled down must not open the next one halfway.
    <Page
      key={section}
      title={page.title}
      subtitle={page.subtitle}
      action={
        <div className="settings-save-status" role="status" aria-live="polite" data-testid="settings-save-status">
          {saveState === 'saving' && (
            <>
              <Spinner size={14} />
              <span>{t('settings', 'savingLabel')}</span>
            </>
          )}
          {saveState === 'saved' && <span className="settings-saved">{t('settings', 'savedLabel')}</span>}
        </div>
      }
    >
      {saveState === 'error' && (
        <div className="settings-error-strip" role="alert" data-testid="settings-save-error">
          <span>{t('settings', 'saveFailed')}</span>
          <Button size="sm" variant="secondary" onClick={() => retryRef.current?.()}>
            {t('common', 'retry')}
          </Button>
        </div>
      )}
      {page.body}
    </Page>
  )
}

/** One after the other, or with `or` either of them. */
const Keys = ({ keys, or }: { keys: string[]; or?: boolean }): React.JSX.Element => (
  <span className="shortcut-keys">
    {keys.map((key, index) => (
      <Fragment key={index}>
        {or && index > 0 && <span aria-hidden="true">/</span>}
        <Kbd>{key}</Kbd>
      </Fragment>
    ))}
  </span>
)
