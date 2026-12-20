import {
  IconAdjustments,
  IconAdjustmentsHorizontal,
  IconChevronLeft,
  IconDeviceDesktop,
  IconEye,
  IconKeyboard,
  IconLanguage,
  IconMoon,
  IconShieldLock,
  IconSun,
  IconVolume
} from '@tabler/icons-react'
import type { BargeInMode, LoginItem, SettingsView, ThemeMode } from '@shared/bridge'
import type { LocalePreference, SupportedLocale } from '@shared/locale'
import { CLOUD_VOICES, cloudVoice, DEFAULT_SETTINGS_V2, effectiveMode, type SettingsUpdateInputV2 } from '@shared/settings-v2'
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { TagInput } from '../affectui/TagInput'
import { BrandTile, BrandWordmark } from '../components/brand/BrandMark'
import { Button, Field, Kbd, Segmented, Select, Spinner, Switch, TextArea, TextInput, cx } from '../components/ui'
import { detectLocale, useI18n, useT } from '../i18n'
import { APPROVAL_MODE_HINT_KEY, APPROVAL_MODE_KEY, formatDuration, isMac } from '../lib/format'
import { MemoryPanel } from '../components/MemoryPanel'
import { ModelPull } from '../components/ModelPull'
import { APPROVAL_ICON } from '../components/session/ChatComposer'
import { getBridge } from '../bridge'
import { forgetRequests } from '../lib/recall'
import { useAppStore } from '../store/app-store'
import { useSetupStore, type SettingsUpdateOutcome } from '../store/setup-store'

const APPROVAL_MODES = ['ask', 'risky-only', 'full-access'] as const

type SectionId = 'general' | 'language' | 'voice' | 'safety' | 'privacy' | 'shortcuts' | 'advanced'

const NAV_GROUPS = [
  { id: 'preferences', labelKey: 'navGroupPreferences', items: ['general', 'language', 'voice'] },
  { id: 'system', labelKey: 'navGroupSystem', items: ['safety', 'privacy', 'shortcuts', 'advanced'] }
] as const

const SECTION_META: Record<SectionId, { labelKey: string; icon: React.JSX.Element }> = {
  general: { labelKey: 'sectionGeneral', icon: <IconAdjustments size={16} aria-hidden="true" /> },
  language: { labelKey: 'sectionLanguage', icon: <IconLanguage size={16} aria-hidden="true" /> },
  voice: { labelKey: 'navVoice', icon: <IconVolume size={16} aria-hidden="true" /> },
  safety: { labelKey: 'sectionSafety', icon: <IconShieldLock size={16} aria-hidden="true" /> },
  privacy: { labelKey: 'sectionPrivacy', icon: <IconEye size={16} aria-hidden="true" /> },
  shortcuts: { labelKey: 'sectionShortcuts', icon: <IconKeyboard size={16} aria-hidden="true" /> },
  advanced: { labelKey: 'sectionAdvanced', icon: <IconAdjustmentsHorizontal size={16} aria-hidden="true" /> }
}

/** The open Settings section, shared by the sidebar nav and the page. */
const useSection = create<{ section: SectionId }>(() => ({ section: 'general' }))

/** Open Settings at one section, e.g. from an error that a setting can fix. */
export function openSettings(section: SectionId): void {
  useSection.setState({ section })
  useAppStore.getState().setScreen('settings')
}

/**
 * affectUI Settings sidebar: while Settings is open it takes the app nav's place — a back link, then the
 * sections in two groups.
 */
export function SettingsNav(): React.JSX.Element {
  const t = useT()
  const setScreen = useAppStore((state) => state.setScreen)
  const section = useSection((state) => state.section)
  return (
    <nav className="nav settings-nav" aria-label={t('settings', 'title')}>
      <button
        type="button"
        className="nav-back"
        aria-label={`${t('common', 'back')} · ${t('settings', 'title')}`}
        onClick={() => {
          // Reset on the way out, not on unmount: StrictMode's dev remount would undo openSettings(section).
          useSection.setState({ section: 'general' })
          setScreen('session')
        }}
        data-testid="settings-back"
      >
        <IconChevronLeft size={16} aria-hidden="true" />
        {t('settings', 'title')}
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

const STT_MODELS = ['Xenova/whisper-tiny', 'Xenova/whisper-base', 'Xenova/whisper-small']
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

const BARGE_IN_DESC_KEY: Record<BargeInMode, 'bargeInAutoDesc' | 'bargeInAlwaysDesc' | 'bargeInOffDesc'> = {
  auto: 'bargeInAutoDesc',
  always: 'bargeInAlwaysDesc',
  off: 'bargeInOffDesc'
}

/**
 * Settings (TASK-33, design bible D4): sticky section nav + flat sections of
 * rows (title + subtitle, 12/16 and 13/20), minimal group panels. Language
 * switches immediately via I18nProvider + settings.updateV2; the hotkey
 * re-registers immediately in the main process and rolls back on warning.
 * Barge-in policy and local STT model download consent are honest opt-ins.
 */
const STT_SERVER_DEFAULTS = {
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini-transcribe', keyId: 'openai' },
  groq: { baseUrl: 'https://api.groq.com/openai/v1', model: 'whisper-large-v3-turbo', keyId: 'groq' },
  custom: { baseUrl: 'http://127.0.0.1:8080/v1', model: 'whisper-1', keyId: 'stt-server' }
} as const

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

/** Where speech goes when the person picks a transcription server: OpenAI, Groq, or one of their own. */
function SttServerFields({
  server,
  keyReady,
  onChange,
  onKey
}: {
  server: { preset: 'openai' | 'groq' | 'custom'; baseUrl?: string; model?: string }
  keyReady: (keyId: string) => boolean
  onChange: (server: { preset: 'openai' | 'groq' | 'custom'; baseUrl?: string; model?: string }) => void
  onKey: (keyId: string, key: string) => void
}): React.JSX.Element {
  const t = useT()
  const defaults = STT_SERVER_DEFAULTS[server.preset]
  const [baseUrl, setBaseUrl] = useState(server.baseUrl ?? '')
  const [model, setModel] = useState(server.model ?? '')
  const [key, setKey] = useState('')
  useEffect(() => {
    setBaseUrl(server.baseUrl ?? '')
    setModel(server.model ?? '')
  }, [server.preset, server.baseUrl, server.model])
  const ready = keyReady(defaults.keyId)
  return (
    <>
      <Select
        label={t('settings', 'sttServerLabel')}
        hint={server.preset === 'custom' ? t('settings', 'sttServerCustomDesc') : t('settings', 'sttServerCloudDesc')}
        value={server.preset}
        onChange={(value) => onChange({ preset: value === 'groq' || value === 'custom' ? value : 'openai', baseUrl: '', model: '' })}
        options={[
          { value: 'openai', label: 'OpenAI (gpt-4o-mini-transcribe)' },
          { value: 'groq', label: 'Groq (whisper-large-v3-turbo)' },
          { value: 'custom', label: t('settings', 'sttServerCustom') }
        ]}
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
          onKey(defaults.keyId, key.trim())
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
  const platform = useAppStore((state) => state.state?.platform)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const updateSettingsV2 = useSetupStore((state) => state.updateSettingsV2)
  const refreshSettingsV2 = useSetupStore((state) => state.refreshSettingsV2)
  const section = useSection((state) => state.section)
  const [hotkeyDraft, setHotkeyDraft] = useState('')
  const [instructionsDraft, setInstructionsDraft] = useState('')
  const memory = settingsV2?.memory ?? []
  const sttDownload = useAppStore((state) => state.sttDownload)
  const [historyCleared, setHistoryCleared] = useState(false)
  const [login, setLogin] = useState<LoginItem>()
  const update = useAppStore((state) => state.update)
  const checkUpdate = useAppStore((state) => state.checkUpdate)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const retryRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    void refreshSettingsV2()
    void getBridge().invoke('login.get').then(setLogin)
  }, [refreshSettingsV2])

  useEffect(() => {
    if (settings?.hotkey !== undefined) setHotkeyDraft(settings.hotkey)
  }, [settings?.hotkey])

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
      <div className="screen">
        <div className="screen-body settings-shell">
          <div className="settings-main" data-testid="settings-loading" aria-busy="true">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="settings-row-skeleton" aria-hidden="true">
                <span className="settings-skeleton-line is-title" />
                <span className="settings-skeleton-line" />
              </div>
            ))}
            <span className="sr-only">{t('common', 'loading')}</span>
          </div>
        </div>
      </div>
    )
  }

  const localePref: LocalePreference = settingsV2?.locale ?? 'auto'
  const stt = settingsV2?.stt ?? DEFAULT_SETTINGS_V2.stt
  const tts = settingsV2?.tts ?? {
    enabled: settings.ttsEnabled,
    language: 'auto',
    mode: 'platform' as const
  }
  const streamingIntent = settingsV2?.streamingIntent ?? { enabled: false }
  const decider = settingsV2?.decider ?? 'auto'
  const compatEntry = settingsV2?.providers?.['openai-compatible']
  const compatModelReady = Boolean(compatEntry?.baseUrl?.trim() && compatEntry?.model?.trim())
  const geminiKeyAvailable = Boolean(
    settingsV2?.providerKeySource?.['gemini'] && settingsV2.providerKeySource['gemini'].active !== 'none'
  )
  const bargeInMode: BargeInMode = settingsV2?.bargeInMode ?? settings.bargeInMode ?? 'auto'
  const sttConsent = settingsV2?.sttConsent ?? settings.sttConsent ?? false
  // Cloud TTS is an explicit opt-in that bills the user's OpenAI key, so the
  // option stays disabled until a key/env value exists for OpenAI.
  const openAiKeyAvailable = Boolean(
    settingsV2?.apiKeyStored?.['openai'] ??
      (settingsV2?.providerId === 'openai' ? settingsV2.hasApiKey : settings.hasApiKey && settings.providerId === 'openai')
  )

  const saveHotkey = async (): Promise<void> => {
    const value = hotkeyDraft.trim()
    if (!value || value === settings.hotkey) return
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
      setHotkeyDraft(settings.hotkey)
      return
    }
    useAppStore.setState((state) => (state.settings ? { settings: { ...state.settings, hotkey: value } } : state))
    pushToast(t('settings', 'hotkeySavedToast'), 'success')
  }

  const changeLocale = (value: LocalePreference): void => {
    setLocale(value === 'auto' ? detectLocale('auto') : (value as SupportedLocale))
    void runV2({ locale: value })
  }

  return (
    <div className="screen">
      <div className="screen-body settings-shell">
        <div className="settings-main">
          <div className="settings-save-status" role="status" aria-live="polite" data-testid="settings-save-status">
            {saveState === 'saving' && (
              <>
                <Spinner size={14} />
                <span>{t('settings', 'savingLabel')}</span>
              </>
            )}
            {saveState === 'saved' && <span className="settings-saved">{t('settings', 'savedLabel')}</span>}
          </div>
          {saveState === 'error' && (
            <div className="settings-error-strip" role="alert" data-testid="settings-save-error">
              <span>{t('settings', 'saveFailed')}</span>
              <Button size="sm" variant="secondary" onClick={() => retryRef.current?.()}>
                {t('common', 'retry')}
              </Button>
            </div>
          )}

          {section === 'general' && (
            <section className="settings-section" aria-labelledby="settings-section-general">
              <header className="settings-section-head">
                <h1 id="settings-section-general">{t('settings', 'sectionGeneral')}</h1>
                <p>{t('settings', 'sectionGeneralDesc')}</p>
              </header>
              <div className="settings-card">
                <div className="setting-row">
                  <div className="setting-text">
                    <span className="setting-label">{t('settings', 'themeLabel')}</span>
                    <span className="setting-desc">{t('settings', 'themeDesc')}</span>
                  </div>
                  <Segmented
                    ariaLabel={t('settings', 'themeLabel')}
                    value={settings.theme as ThemeMode}
                    onChange={(theme) => void syncV2({ theme }, { theme })}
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
                    onChange={(actionSpeed) => void syncV2({ actionSpeed }, { actionSpeed })}
                    options={[
                      { value: 'deliberate', label: t('settings', 'actionSpeedDeliberate'), title: `${formatDuration(700)}` },
                      { value: 'balanced', label: t('settings', 'actionSpeedBalanced'), title: `${formatDuration(280)}` },
                      { value: 'fast', label: t('settings', 'actionSpeedFast'), title: `${formatDuration(60)}` }
                    ]}
                  />
                </div>
                <Switch
                  label={t('settings', 'keepFocusLabel')}
                  description={t('settings', 'keepFocusDesc')}
                  checked={settingsV2?.keepFocus ?? true}
                  onChange={(keepFocus) => void runV2({ keepFocus })}
                />
                <Switch
                  label={t('settings', 'fastRepliesLabel')}
                  description={t('settings', 'fastRepliesDesc')}
                  checked={settingsV2?.fastReplies ?? false}
                  onChange={(fastReplies) => void runV2({ fastReplies })}
                />
                {/* Shown only where it works (Opensky SET-3); the system's login item is the record. */}
                {login?.available && (
                  <Switch
                    label={t('settings', 'openAtLoginLabel')}
                    description={
                      login.blockedBy
                        ? t('settings', 'openAtLoginBlocked', { path: login.blockedBy })
                        : t('settings', 'openAtLoginDesc')
                    }
                    checked={login.enabled}
                    onChange={(enabled) => void getBridge().invoke('login.set', enabled).then(setLogin)}
                  />
                )}
                <div className="setting-row">
                  <div className="setting-text">
                    <span className="setting-label">{t('settings', 'reducedMotionLabel')}</span>
                    <span className="setting-desc">{t('settings', 'reducedMotionDesc')}</span>
                  </div>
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
                </div>
              </div>
              <div className="settings-card">
                <div className="setting-row setting-row-field">
                  <Field
                    label={t('settings', 'customInstructionsLabel')}
                    hint={t('settings', 'customInstructionsDesc')}
                  >
                    <TextArea
                      value={instructionsDraft}
                      onChange={(event) => setInstructionsDraft(event.target.value)}
                      onBlur={() => {
                        const trimmed = instructionsDraft.trim()
                        if (trimmed !== (settingsV2?.customInstructions ?? '')) {
                          void runV2({ customInstructions: trimmed })
                        }
                      }}
                      placeholder={t('settings', 'customInstructionsPlaceholder')}
                      maxLength={1000}
                      minRows={3}
                      maxRows={6}
                      aria-label={t('settings', 'customInstructionsLabel')}
                      data-testid="custom-instructions-input"
                    />
                  </Field>
                </div>
              </div>
              {/* Skydive's Memory, as affectUI Memory Panel: each note edits or is forgotten in place, with Undo. */}
              <MemoryPanel notes={memory} onChange={(next) => void runV2({ memory: next })} />
            </section>
          )}

          {section === 'language' && (
            <section className="settings-section" aria-labelledby="settings-section-language">
              <header className="settings-section-head">
                <h1 id="settings-section-language">{t('settings', 'language')}</h1>
                <p>{t('settings', 'sectionLanguageSubtitle')}</p>
              </header>
              <div className="settings-card">
                <div className="setting-row setting-row-field">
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
                </div>
              </div>
            </section>
          )}

          {section === 'voice' && (
            <section className="settings-section" aria-labelledby="settings-section-voice">
              <header className="settings-section-head">
                <h1 id="settings-section-voice">{t('settings', 'sectionVoice')}</h1>
                <p>{t('settings', 'sectionVoiceDesc')}</p>
              </header>
              {/* Three groups, like affectUI Settings: how it listens, how speech becomes text, how it talks back. */}
              <div className="settings-card">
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
                <div className="setting-row setting-row-column" data-testid="settings-barge-in">
                  <div className="setting-text">
                    <span className="setting-label">{t('settings', 'bargeInLabel')}</span>
                    <span className="setting-desc">{t('settings', 'bargeInDesc')}</span>
                  </div>
                  <Segmented
                    ariaLabel={t('settings', 'bargeInLabel')}
                    value={bargeInMode}
                    onChange={(nextMode) => void syncV2({ bargeInMode: nextMode }, { bargeInMode: nextMode })}
                    options={[
                      { value: 'auto', label: t('settings', 'bargeInAuto') },
                      { value: 'always', label: t('settings', 'bargeInAlways') },
                      { value: 'off', label: t('settings', 'bargeInOff') }
                    ]}
                  />
                  <p className="setting-hint" data-testid="settings-barge-in-hint">
                    {t('settings', BARGE_IN_DESC_KEY[bargeInMode])}
                  </p>
                </div>
                <Switch
                  label={t('settings', 'streamingIntentLabel')}
                  description={t('settings', 'streamingIntentDesc')}
                  checked={streamingIntent.enabled}
                  onChange={(enabled) => void runV2({ streamingIntent: { enabled } })}
                />
                <div className="setting-fields-grid">
                  <Select
                    data-testid="settings-decider"
                    label={t('settings', 'deciderLabel')}
                    hint={t(
                      'settings',
                      decider === 'gemini'
                        ? geminiKeyAvailable
                          ? 'deciderGeminiDesc'
                          : 'deciderNoKey'
                        : decider === 'openai'
                          ? openAiKeyAvailable
                            ? 'deciderOpenAiDesc'
                            : 'deciderOpenAiNoKey'
                          : decider === 'compat'
                            ? compatModelReady
                              ? 'deciderCompatDesc'
                              : 'deciderCompatMissing'
                            : decider === 'off'
                              ? 'deciderOffDesc'
                              : 'deciderAutoDesc'
                    )}
                    value={decider}
                    onChange={(value) =>
                      void runV2({
                        decider:
                          value === 'gemini' || value === 'openai' || value === 'compat' || value === 'off'
                            ? value
                            : 'auto'
                      })
                    }
                    options={[
                      { value: 'auto', label: t('settings', 'deciderAuto') },
                      { value: 'gemini', label: t('settings', 'deciderGemini') },
                      { value: 'openai', label: t('settings', 'deciderOpenAi') },
                      { value: 'compat', label: t('settings', 'deciderCompat') },
                      { value: 'off', label: t('settings', 'deciderOff') }
                    ]}
                  />
                </div>
              </div>
              <header className="settings-group-head">
                <h2>{t('settings', 'recognitionTitle')}</h2>
                <p>{t('settings', 'recognitionDesc')}</p>
              </header>
              <div className="settings-card">
                <Switch
                  label={t('settings', 'sttConsentLabel')}
                  description={t('settings', 'sttConsentDesc')}
                  checked={sttConsent}
                  onChange={(next) => void syncV2({ sttConsent: next }, { sttConsent: next })}
                />
                <div className="setting-fields-grid">
                  <Select
                    label={t('settings', 'sttEngineLabel')}
                    hint={t('settings', 'sttEngineDesc')}
                    value={stt.engine ?? 'auto'}
                    onChange={(value) =>
                      void runV2({ stt: { engine: value === 'whisper' || value === 'server' ? value : 'auto' } })
                    }
                    options={[
                      { value: 'auto', label: t('settings', 'sttEngineAuto') },
                      { value: 'whisper', label: t('settings', 'sttEngineWhisper') },
                      { value: 'server', label: t('settings', 'sttEngineServer') }
                    ]}
                  />
                  {stt.engine === 'server' ? (
                    <SttServerFields
                      server={stt.server ?? { preset: 'openai' }}
                      keyReady={(id) => Boolean(settingsV2?.providerKeySource?.[id] && settingsV2.providerKeySource[id]!.active !== 'none')}
                      onChange={(server) => void runV2({ stt: { server } })}
                      onKey={(id, apiKey) => void runV2({ provider: { providerId: id }, apiKey })}
                    />
                  ) : null}
                  <Select
                    label={t('settings', 'sttModelLabel')}
                    hint={t('settings', 'sttModelDesc')}
                    value={stt.model}
                    onChange={(value) => void runV2({ stt: { model: value } })}
                    options={STT_MODELS.map((model) => ({ value: model, label: model }))}
                  />
                  <Select
                    label={t('settings', 'sttLanguageLabel')}
                    hint={t('settings', 'sttLanguageDesc')}
                    value={stt.language}
                    onChange={(value) => void runV2({ stt: { language: value } })}
                    options={STT_LANGUAGES.map((language) => ({
                      value: language,
                      label: language === 'auto' ? t('settings', 'languageAuto') : language
                    }))}
                  />
                </div>
              </div>
              {sttDownload && (
                <div className="settings-pull">
                  <ModelPull files={sttDownload.files} startedAt={sttDownload.startedAt} />
                </div>
              )}
              <header className="settings-group-head">
                <h2>{t('settings', 'spokenRepliesTitle')}</h2>
                <p>{t('settings', 'spokenRepliesDesc')}</p>
              </header>
              <div className="settings-card">
                <Switch
                  label={t('settings', 'ttsEnabledLabel')}
                  description={t('settings', 'ttsEnabledDesc')}
                  checked={tts.enabled}
                  onChange={(enabled) => void syncV2({ tts: { enabled } }, { ttsEnabled: enabled })}
                />
                <div className="setting-fields-grid">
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
                  {tts.mode === 'server' ? (
                    <TtsServerFields
                      server={tts.server ?? {}}
                      keyReady={(id) => Boolean(settingsV2?.providerKeySource?.[id] && settingsV2.providerKeySource[id]!.active !== 'none')}
                      onChange={(server) => void runV2({ tts: { server } })}
                      onKey={(id, apiKey) => void runV2({ provider: { providerId: id }, apiKey })}
                    />
                  ) : null}
                  {tts.mode === 'cloud' && (
                    <Select
                      data-testid="settings-tts-cloud-voice"
                      label={t('settings', 'ttsCloudVoiceLabel')}
                      value={cloudVoice(tts.cloudVoice)}
                      onChange={(value) => void runV2({ tts: { cloudVoice: value } })}
                      options={CLOUD_VOICES.map((voice) => ({ value: voice, label: voice }))}
                    />
                  )}
                  <Select
                    label={t('settings', 'ttsLanguageLabel')}
                    value={tts.language}
                    onChange={(value) => void runV2({ tts: { language: value } })}
                    options={STT_LANGUAGES.map((language) => ({
                      value: language,
                      label: language === 'auto' ? t('settings', 'languageAuto') : language
                    }))}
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
              </div>
            </section>
          )}

          {section === 'safety' && (
            <section className="settings-section" aria-labelledby="settings-section-safety">
              <header className="settings-section-head">
                <h1 id="settings-section-safety">{t('settings', 'sectionSafety')}</h1>
                <p>{t('settings', 'sectionSafetyDesc')}</p>
              </header>
              <div className="settings-card">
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
                {/* affectUI Agent / Permissions: "how much it does on its own" as three tiles on a grey tray. */}
                <div className="setting-row autonomy">
                  <span className="setting-label" id="ask-when-label">
                    {t('settings', 'askWhenLabel')}
                  </span>
                  <div
                    className="autonomy-tiles"
                    role="radiogroup"
                    aria-labelledby="ask-when-label"
                    style={{ '--at': APPROVAL_MODES.indexOf(settings.approvalMode) } as React.CSSProperties}
                    onKeyDown={(event) => {
                      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
                      if (!step) return
                      event.preventDefault()
                      const next = (APPROVAL_MODES.indexOf(settings.approvalMode) + step + 3) % 3
                      void setApprovalMode(APPROVAL_MODES[next] ?? settings.approvalMode)
                      event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus()
                    }}
                  >
                    <span className="autonomy-thumb" aria-hidden="true" />
                    {APPROVAL_MODES.map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        role="radio"
                        className="autonomy-tile"
                        aria-checked={settings.approvalMode === mode}
                        aria-label={t('session', APPROVAL_MODE_KEY[mode] as never)}
                        aria-describedby={`ask-when-${mode}`}
                        tabIndex={settings.approvalMode === mode ? 0 : -1}
                        onClick={() => void setApprovalMode(mode)}
                      >
                        <span className="autonomy-tile-head" aria-hidden="true">
                          {APPROVAL_ICON[mode]}
                          {t('session', APPROVAL_MODE_KEY[mode] as never)}
                        </span>
                        <span className="autonomy-tile-text" id={`ask-when-${mode}`}>
                          {t('session', APPROVAL_MODE_HINT_KEY[mode] as never)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
                <Switch
                  label={t('settings', 'promptGuardLabel')}
                  description={t('settings', 'promptGuardDesc')}
                  checked={settings.promptInjectionGuard}
                  onChange={(promptInjectionGuard) => void syncV2({ promptInjectionGuard }, { promptInjectionGuard })}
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
              </div>
              {/* affectUI Settings group head: the numbers that make a session wait, warn or stop get their own card. */}
              <header className="settings-group-head">
                <h2>{t('settings', 'limitsTitle')}</h2>
                <p>{t('settings', 'limitsDesc')}</p>
              </header>
              <div className="settings-card">
                <div className="setting-fields-grid">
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
                  <NumberSetting
                    label={t('settings', 'maxStepsLabel')}
                    hint={t('settings', 'maxStepsDesc')}
                    value={settingsV2?.maxStepsPerTurn ?? 10}
                    min={1}
                    max={25}
                    onCommit={(maxStepsPerTurn) => void runV2({ maxStepsPerTurn })}
                  />
                </div>
              </div>
            </section>
          )}

          {section === 'privacy' && (
            <section className="settings-section" aria-labelledby="settings-section-privacy">
              <header className="settings-section-head">
                <h1 id="settings-section-privacy">{t('settings', 'sectionPrivacy')}</h1>
                <p>{t('settings', 'sectionPrivacyDesc')}</p>
              </header>
              <div className="settings-card">
                {isMac() && (
                  <Switch
                    label={t('settings', 'captureFrontOnlyLabel')}
                    description={t('settings', 'captureFrontOnlyDesc')}
                    checked={settings.captureFrontOnly === true}
                    onChange={(captureFrontOnly) => void updateSettings({ captureFrontOnly })}
                  />
                )}
                <div className="setting-fields-grid">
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
                <div className="setting-row setting-row-field">
                  <Field label={t('settings', 'excludedAppsLabel')} hint={t('settings', 'excludedAppsDesc')}>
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
                  </Field>
                </div>
              </div>
              <div className="settings-panel settings-panel-row">
                <div className="settings-panel-text">
                  <span className="setting-label">{t('settings', 'historyLabel')}</span>
                  <span className="setting-desc">{t('settings', 'historyDesc')}</span>
                </div>
                <Button
                  variant="secondary"
                  disabled={historyCleared}
                  data-testid="settings-clear-history"
                  onClick={() => {
                    forgetRequests()
                    void getBridge().invoke('history.clear').then(() => setHistoryCleared(true))
                  }}
                >
                  {t('settings', historyCleared ? 'historyCleared' : 'historyClear')}
                </Button>
              </div>
            </section>
          )}

          {section === 'shortcuts' && (
            <section className="settings-section" aria-labelledby="settings-section-shortcuts">
              <header className="settings-section-head">
                <h1 id="settings-section-shortcuts">{t('settings', 'sectionShortcuts')}</h1>
                <p>{t('settings', 'sectionShortcutsDesc')}</p>
              </header>
              <div className="settings-card">
                <div className="setting-row setting-row-field">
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
                </div>
              </div>
              <div className="settings-card">
                <div className="setting-row">
                  <div className="setting-text">
                    <span className="setting-label">{t('session', 'stopSession')}</span>
                    <span className="setting-desc">{t('session', 'cancelHint')}</span>
                  </div>
                  <span className="shortcut-keys">
                    <Kbd>Esc</Kbd>
                    <Kbd>Esc</Kbd>
                  </span>
                </div>
                <div className="setting-row">
                  <div className="setting-text">
                    <span className="setting-label">{t('session', 'voiceToggleShortcut')}</span>
                    <span className="setting-desc">{t('session', 'startListening')}</span>
                  </div>
                  <span className="shortcut-keys">
                    <Kbd>{isMac() ? '⌘D' : 'Ctrl+D'}</Kbd>
                  </span>
                </div>
                <div className="setting-row">
                  <div className="setting-text">
                    <span className="setting-label">{t('hud', 'allowOnce')}</span>
                    <span className="setting-desc">{t('hud', 'approvalTitle')}</span>
                  </div>
                  <span className="shortcut-keys">
                    <Kbd>{isMac() ? '⌘⇧↵' : 'Ctrl⇧↵'}</Kbd>
                    <Kbd>Y</Kbd>
                  </span>
                </div>
                <div className="setting-row">
                  <div className="setting-text">
                    <span className="setting-label">{t('hud', 'allowSession')} / {t('hud', 'deny')}</span>
                    <span className="setting-desc">{t('hud', 'approvalTitle')}</span>
                  </div>
                  <span className="shortcut-keys">
                    <Kbd>2</Kbd>
                    <Kbd>N</Kbd>
                  </span>
                </div>
              </div>
            </section>
          )}

          {section === 'advanced' && (
            <section className="settings-section" aria-labelledby="settings-section-advanced">
              <header className="settings-section-head">
                <h1 id="settings-section-advanced">{t('settings', 'sectionAdvanced')}</h1>
                <p>{t('settings', 'sectionAdvancedDesc')}</p>
              </header>
              <div className="settings-panel">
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
                        : t('common', 'unknown')}
                    </span>
                  </div>
                  <div>
                    <span className="about-label">{t('settings', 'aboutInputDriver')}</span>
                    <span className="about-value">{platform?.inputDriver ?? t('common', 'unknown')}</span>
                  </div>
                  <div>
                    <span className="about-label">{t('settings', 'aboutCapture')}</span>
                    <span className="about-value">
                      {platform?.captureDriver ?? t('common', 'unknown')}
                      {platform?.displays.length ? ` · ${platform.displays.length}` : ''}
                    </span>
                  </div>
                </div>
              </div>
              <div className="settings-card">
                <div className="setting-row">
                  <div className="setting-text">
                    <span className="setting-label">{t('settings', 'updatesLabel')}</span>
                    <span className="setting-desc" aria-live="polite" data-testid="update-result">
                      {update === undefined || update === 'checking' ? (
                        t('settings', 'updatesDesc')
                      ) : update.status === 'available' ? (
                        <>
                          {t('settings', 'updatesAvailable', { version: update.version })}{' '}
                          <a href={update.url} target="_blank" rel="noreferrer">
                            {t('settings', 'updatesDownload')}
                          </a>
                        </>
                      ) : (
                        t('settings', update.status === 'current' ? 'updatesCurrent' : 'updatesFailed')
                      )}
                    </span>
                  </div>
                  <Button
                    variant="secondary"
                    disabled={update === 'checking'}
                    onClick={() => void checkUpdate()}
                  >
                    {t('settings', update === 'checking' ? 'updatesChecking' : 'updatesCheck')}
                  </Button>
                </div>
                <Switch
                  label={t('settings', 'updatesDailyLabel')}
                  description={t('settings', 'updatesDailyDesc')}
                  checked={settingsV2?.updateCheckDaily ?? false}
                  onChange={(updateCheckDaily) => void runV2({ updateCheckDaily })}
                />
              </div>
              <div className="settings-card">
                <Switch
                  label={t('settings', 'allowControlLabel')}
                  description={t('settings', 'allowControlDesc')}
                  checked={settingsV2?.allowControl ?? false}
                  onChange={(allowControl) => void runV2({ allowControl })}
                />
              </div>
              <div className="settings-panel settings-panel-row">
                <div className="settings-panel-text">
                  <span className="setting-label">{t('onboarding', 'title')}</span>
                  <span className="setting-desc">{t('onboarding', 'reviewSubtitle')}</span>
                </div>
                <Button
                  variant="secondary"
                  onClick={() => {
                    void syncV2({ onboardingComplete: false }, { onboardingComplete: false }).then(() =>
                      setScreen('session')
                    )
                  }}
                >
                  {t('settings', 'showOnboardingAgain')}
                </Button>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
