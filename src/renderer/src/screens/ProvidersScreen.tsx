import { COMPAT_PRESETS, compatPresetFor } from '@shared/compat-presets'
import {
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconExternalLink,
  IconFolderOpen,
  IconKey,
  IconRefresh,
  IconRobot,
  IconSearch,
  IconSettings,
  IconShieldCheck,
  IconStethoscope,
  IconTerminal2,
  IconWorld,
  IconX
} from '@tabler/icons-react'
import { checkBaseUrl, withScheme } from '@shared/base-url'
import { envKeyNamesFor } from '@shared/env-keys'
import type { ProviderDescriptor } from '@shared/provider'
import type { ApiKeySaveResult, SettingsWarning } from '@shared/settings-v2'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { TextField } from '../affectui/TextField'
import { ProviderConnectCard } from '../components/ProviderConnectCard'
import { Badge, Button, Card, EmptyState, Field, IconButton, Segmented, Select, cx } from '../components/ui'
import {
  authLayerLabel,
  healthLabel,
  healthTone,
  providerDescription,
  providerLabel,
  screenRecipient,
  shortProviderLabel,
  warningMessageFor
} from '../lib/provider-ui'
import { useFormat, useT } from '../i18n'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'

type GroupId = 'demo' | 'api' | 'realtime' | 'cli'

const GROUP_ORDER: GroupId[] = ['cli', 'api', 'realtime', 'demo']
type ProviderCategory = 'all' | GroupId
const FILTER_KEY = {
  all: 'filterAll',
  cli: 'groupClis',
  api: 'groupApiKeys',
  realtime: 'groupRealtime',
  demo: 'groupDemo'
} as const satisfies Record<ProviderCategory, string>

function groupOf(provider: ProviderDescriptor): GroupId {
  if (provider.kind === 'demo') return 'demo'
  if (provider.kind === 'cli') return 'cli'
  if (provider.kind === 'realtime') return 'realtime'
  return 'api'
}

// Opensky's "Help me choose": start from what the user wants, not from a catalog.
const SUBSCRIPTION_CLIS = ['cli-codex', 'cli-claude', 'cli-antigravity', 'cli-gemini', 'cli-copilot', 'cli-opencode', 'cli-cursor', 'cli-kimi', 'cli-qwen']
const GOALS = [
  {
    key: 'Plan',
    pick: (statuses: Record<string, { health?: string } | undefined>) =>
      SUBSCRIPTION_CLIS.find((id) => statuses[id]?.health === 'ready') ?? 'cli-codex'
  },
  { key: 'Local', pick: () => 'openai-compatible' },
  { key: 'Live', pick: () => 'openai-realtime' }
] as const

function providerIcon(provider: ProviderDescriptor): React.JSX.Element {
  if (provider.kind === 'cli') return <IconTerminal2 size={18} aria-hidden="true" />
  if (provider.kind === 'demo') return <IconRobot size={18} aria-hidden="true" />
  return <IconWorld size={18} aria-hidden="true" />
}

function transportLabel(provider: ProviderDescriptor, t: ReturnType<typeof useT>): string {
  if (provider.transport === 'offline') return t('providers', 'transportOffline')
  if (provider.transport === 'http') return t('providers', 'transportHttp')
  if (provider.transport === 'websocket') return t('providers', 'transportWebSocket')
  return t('providers', 'transportCli')
}

function LayerPill({ label, value }: { label: string; value: boolean | null }): React.JSX.Element {
  const t = useT()
  return (
    <Badge
      size="sm"
      dot
      tone={value === true ? 'success' : 'neutral'}
      className={cx('layer-badge', value === false && 'is-off')}
      title={`${label}: ${value === null ? t('providers', 'layerUnknown') : value ? t('providers', 'layerOn') : t('providers', 'layerOff')}`}
    >
      {label}
    </Badge>
  )
}

/**
 * Providers (ux-gap §5.2): four grouped sections (Demo / API keys / Realtime /
 * Subscription CLIs) with 3-layer status cards and a detail panel — write-only
 * key with honest save success/failure, env fallback, CLI path + Browse +
 * resolved path/version/login state, custom model, compatible baseUrl +
 * optional key, collapsed Advanced baseUrl with warning + docs link, Check
 * with timestamp, and parallel Check all. Settings persist per provider via
 * settings.updateV2 so switching never overwrites another provider.
 */
export function ProvidersScreen(): React.JSX.Element {
  const t = useT()
  const { formatTime } = useFormat()
  const providers = useAppStore((state) => state.providers)
  const settings = useAppStore((state) => state.settings)
  const pushToast = useAppStore((state) => state.pushToast)
  const statusesV2 = useSetupStore((state) => state.statusesV2)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const updateSettingsV2 = useSetupStore((state) => state.updateSettingsV2)
  const checkProviderV2 = useSetupStore((state) => state.checkProviderV2)
  const checkAllProvidersV2 = useSetupStore((state) => state.checkAllProvidersV2)
  const browseCli = useSetupStore((state) => state.browseCli)
  const refreshSettingsV2 = useSetupStore((state) => state.refreshSettingsV2)
  const refreshStatusesV2 = useSetupStore((state) => state.refreshStatusesV2)
  const checkingProgress = useSetupStore((state) => state.checkingProgress)
  const providerFocusId = useAppStore((state) => state.providerFocusId)
  const bridgeKind = useAppStore((state) => state.bridgeKind)

  const [focusedId, setFocusedId] = useState<string | undefined>(undefined)
  const [apiKeyDraft, setApiKeyDraft] = useState('')
  const [modelDraft, setModelDraft] = useState('')
  const [baseUrlDraft, setBaseUrlDraft] = useState('')
  const [cliPathDraft, setCliPathDraft] = useState('')
  const [checking, setChecking] = useState<string | undefined>(undefined)
  const [checkingAll, setCheckingAll] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [keyFailure, setKeyFailure] = useState<ApiKeySaveResult['reason'] | undefined>(undefined)
  const [keyWarnings, setKeyWarnings] = useState<Array<string | SettingsWarning>>([])
  const [fieldWarnings, setFieldWarnings] = useState<Array<string | SettingsWarning>>([])
  const [modelsRefreshing, setModelsRefreshing] = useState(false)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<ProviderCategory>('all')
  const [detailOpen, setDetailOpen] = useState(false)
  const [checkError, setCheckError] = useState(false)
  const [failedCheckId, setFailedCheckId] = useState<string | undefined>(undefined)
  const [isWide, setIsWide] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
    return window.matchMedia('(min-width: 1440px)').matches
  })
  const detailPanelRef = useRef<HTMLDivElement>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const setScreen = useAppStore((state) => state.setScreen)

  const activeId = settingsV2?.providerId ?? settings?.providerId ?? 'demo'
  const focused = providers.find((provider) => provider.id === (focusedId ?? providerFocusId ?? activeId)) ?? providers[0]
  const entry = focused ? (settingsV2?.providers?.[focused.id] ?? {}) : {}
  const isActive = focused?.id === activeId
  const activeProvider = providers.find((provider) => provider.id === activeId)
  const activeModel = settingsV2?.providers?.[activeId]?.model || activeProvider?.defaultModel
  const keySourceInfo = focused ? settingsV2?.providerKeySource?.[focused.id] : undefined
  const keyStored = focused
    ? (keySourceInfo?.stored ?? settingsV2?.apiKeyStored?.[focused.id] ?? false)
    : false
  const keySource = focused ? (keySourceInfo?.active ?? statusesV2[focused.id]?.authSource) : undefined
  const envVars = focused
    ? [...(focused.id === 'openai-compatible' ? (compatPresetFor(entry.baseUrl)?.keyEnv ?? []) : []), ...envKeyNamesFor(focused.id)]
    : []
  const refreshModelsV2 = useSetupStore((state) => state.refreshModelsV2)

  useEffect(() => {
    if (!focused) return
    setModelDraft(entry.model ?? '')
    setBaseUrlDraft(entry.baseUrl ?? '')
    setCliPathDraft(entry.cliPath ?? '')
    setApiKeyDraft('')
    setConfirmRemove(false)
    setKeyFailure(undefined)
    setKeyWarnings([])
    setFieldWarnings([])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused?.id, entry.model, entry.baseUrl, entry.cliPath])

  useEffect(() => {
    if (providerFocusId && providers.some((provider) => provider.id === providerFocusId)) {
      setFocusedId(providerFocusId)
      setDetailOpen(true)
    }
  }, [providerFocusId, providers])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(min-width: 1440px)')
    const onChange = (event: MediaQueryListEvent): void => setIsWide(event.matches)
    setIsWide(media.matches)
    media.addEventListener?.('change', onChange)
    return () => media.removeEventListener?.('change', onChange)
  }, [])

  useEffect(() => {
    void refreshSettingsV2()
    void refreshStatusesV2()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const filteredProviders = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return providers.filter((provider) => {
      if (category !== 'all' && groupOf(provider) !== category) return false
      if (!needle) return true
      const label = providerLabel(provider, t as never).toLowerCase()
      const description = providerDescription(provider, t as never).toLowerCase()
      return (
        label.includes(needle) ||
        description.includes(needle) ||
        provider.id.toLowerCase().includes(needle) ||
        transportLabel(provider, t).toLowerCase().includes(needle)
      )
    })
  }, [providers, category, query, t])

  const grouped = useMemo(() => {
    const map = new Map<GroupId, ProviderDescriptor[]>()
    for (const provider of filteredProviders) {
      const group = groupOf(provider)
      const list = map.get(group) ?? []
      list.push(provider)
      map.set(group, list)
    }
    return GROUP_ORDER.filter((group) => (map.get(group)?.length ?? 0) > 0).map((group) => ({
      id: group,
      items: map.get(group) ?? []
    }))
  }, [filteredProviders])

  const openDetail = useCallback((providerId: string, opener?: HTMLElement | null) => {
    if (opener) returnFocusRef.current = opener
    setFocusedId(providerId)
    setDetailOpen(true)
  }, [])

  const closeDetail = useCallback(() => {
    setDetailOpen(false)
    const saved = returnFocusRef.current
    returnFocusRef.current = null
    if (saved && document.contains(saved)) saved.focus()
  }, [])

  const showDetail = isWide || detailOpen

  useEffect(() => {
    if (isWide || !detailOpen) return
    const panel = detailPanelRef.current
    const focusables = (): HTMLElement[] =>
      panel
        ? Array.from(
            panel.querySelectorAll<HTMLElement>(
              'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )
          )
        : []
    ;(panel?.querySelector<HTMLElement>('.provider-detail-close') ?? focusables()[0] ?? panel)?.focus()
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        closeDetail()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusables()
      if (items.length === 0) {
        event.preventDefault()
        panel?.focus()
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
  }, [isWide, detailOpen, closeDetail])

  if (!settings || !focused) {
    return (
      <div className="screen">
        <div className="screen-body providers-body">
          <header className="screen-header">
            <h1 className="screen-title">{t('providers', 'title')}</h1>
          </header>
          <div
            className="provider-skeleton-grid"
            data-testid="providers-loading"
            role="status"
            aria-busy="true"
            aria-label={t('providers', 'loading')}
          >
            {[0, 1, 2].map((index) => (
              <div key={index} className="provider-skeleton" aria-hidden="true">
                <span className="provider-skeleton-icon" />
                <span className="provider-skeleton-line is-wide" />
                <span className="provider-skeleton-line" />
                <span className="provider-skeleton-line is-short" />
              </div>
            ))}
            <span className="sr-only">{t('providers', 'loading')}</span>
          </div>
        </div>
      </div>
    )
  }

  const needsKey = focused.capabilities.requiresApiKey || focused.id === 'openai-compatible'
  const needsCli = focused.capabilities.requiresCli
  const isCompatible = focused.id === 'openai-compatible'
  const isHttp = focused.transport === 'http' || focused.transport === 'websocket'
  const showAdvancedBaseUrl = isHttp && !isCompatible
  const status = statusesV2[focused.id]
  const modelValue = modelDraft.trim()
  const probeModels = status?.models ?? []
  const descriptorModels = (focused.models ?? []).map((id) => ({ id }))
  const modelChoices: Array<{ id: string; label?: string }> =
    probeModels.length > 0 ? probeModels : descriptorModels
  const modelIdSet = new Set(modelChoices.map((model) => model.id))
  const isCustomModel = modelValue.length > 0 && !modelIdSet.has(modelValue)
  const baseUrlCheck = isHttp && baseUrlDraft.trim().length > 0
    ? checkBaseUrl(baseUrlDraft, { allowCleartextLoopback: true })
    : undefined
  const baseUrlInvalid = baseUrlCheck ? !baseUrlCheck.ok : false
  const keyWarningTexts = keyWarnings
    .map((warning) => warningMessageFor(warning, t as never))
    .filter((message) => message.length > 0)
  const fieldWarningTexts = fieldWarnings
    .map((warning) => warningMessageFor(warning, t as never))
    .filter((message) => message.length > 0)
  const readyCount = Object.values(statusesV2).filter((entry) => entry.health === 'ready').length
  const attentionCount = Object.values(statusesV2).filter(
    (entry) => entry.health !== 'ready' && entry.health !== 'unknown' && entry.health !== 'not-configured'
  ).length
  const keySourceLabel = (() => {
    if (keySourceInfo?.active === 'stored' || keyStored) return t('providers', 'keySourceStored')
    if (keySourceInfo?.active === 'env') {
      return t('providers', 'keySourceEnv', {
        envVar: keySourceInfo.envVar ?? envVars[0] ?? 'env'
      })
    }
    if (isCompatible && !keyStored) return t('providers', 'noKeyRequired')
    return t('providers', 'keySourceNone')
  })()
  const keySourceTone = keyStored || keySourceInfo?.active === 'stored'
    ? 'success'
    : keySourceInfo?.active === 'env'
      ? 'azure'
      : 'neutral'

  const saveKey = async (): Promise<void> => {
    const value = apiKeyDraft.trim()
    if (!value) return
    const outcome = await updateSettingsV2({
      provider: { providerId: focused.id },
      apiKey: value
    })
    setKeyWarnings(outcome.warnings)
    setFieldWarnings([])
    const structuredFailure = outcome.warnings.some(
      (warning) => typeof warning === 'object' && warning.code === 'key-storage-unsafe'
    )
    const storageFailed = outcome.apiKey ? !outcome.apiKey.saved : structuredFailure
    if (storageFailed) {
      setKeyFailure(outcome.apiKey?.reason ?? 'secure-storage-unavailable')
      pushToast(t('providers', 'keySaveFailedToast'), 'error')
      return
    }
    setKeyFailure(undefined)
    pushToast(t('providers', 'keySavedToast'), 'success')
    setApiKeyDraft('')
    void checkProviderV2(focused.id)
  }

  const clearKey = async (): Promise<void> => {
    const outcome = await updateSettingsV2({
      provider: { providerId: focused.id },
      apiKey: null
    })
    setKeyWarnings(outcome.warnings)
    setKeyFailure(undefined)
    setConfirmRemove(false)
    pushToast(t('providers', 'keyRemovedToast'), 'info')
    void checkProviderV2(focused.id)
  }

  const saveModel = async (value: string): Promise<void> => {
    const model = value.trim()
    await updateSettingsV2({
      provider: { providerId: focused.id, model: model.length > 0 ? model : null }
    })
    pushToast(t('providers', 'modelSavedToast'), 'success')
    // A compatible server is only ready if it serves the chosen model.
    if (isCompatible) void checkProviderV2(focused.id)
  }

  const saveBaseUrl = async (override?: string): Promise<void> => {
    const value = withScheme(override ?? baseUrlDraft)
    setBaseUrlDraft(value)
    const outcome = await updateSettingsV2({
      provider: { providerId: focused.id, baseUrl: value.length > 0 ? value : null }
    })
    setFieldWarnings(outcome.warnings)
    pushToast(t('providers', 'endpointSavedToast'), 'success')
    void checkProviderV2(focused.id)
  }

  const saveCliPath = async (value: string): Promise<void> => {
    const trimmed = value.trim()
    await updateSettingsV2({
      provider: { providerId: focused.id, cliPath: trimmed.length > 0 ? trimmed : null }
    })
    pushToast(t('providers', 'cliPathSavedToast'), 'success')
    void checkProviderV2(focused.id)
  }

  const browse = async (): Promise<void> => {
    const picked = await browseCli(focused.id)
    if (picked) {
      setCliPathDraft(picked)
      await saveCliPath(picked)
    }
  }

  const runCheck = async (providerId: string): Promise<void> => {
    setChecking(providerId)
    setCheckError(false)
    setFailedCheckId(undefined)
    try {
      await checkProviderV2(providerId)
    } catch {
      setCheckError(true)
      setFailedCheckId(providerId)
    } finally {
      setChecking(undefined)
    }
  }

  const runCheckAll = async (): Promise<void> => {
    setCheckingAll(true)
    setCheckError(false)
    setFailedCheckId(undefined)
    try {
      await checkAllProvidersV2()
    } catch {
      setCheckError(true)
    } finally {
      setCheckingAll(false)
    }
  }

  const refreshModels = async (): Promise<void> => {
    setModelsRefreshing(true)
    try {
      await refreshModelsV2(focused.id)
    } finally {
      setModelsRefreshing(false)
    }
  }

  const groupMeta = (group: GroupId): { title: string; hint: string } => {
    if (group === 'demo') return { title: t('providers', 'groupDemo'), hint: t('providers', 'groupDemoHint') }
    if (group === 'api') return { title: t('providers', 'groupApiKeys'), hint: t('providers', 'groupApiKeysHint') }
    if (group === 'realtime') return { title: t('providers', 'groupRealtime'), hint: t('providers', 'groupRealtimeHint') }
    return { title: t('providers', 'groupClis'), hint: t('providers', 'groupClisHint') }
  }

  const labels = (provider: ProviderDescriptor): { label: string; description: string } => ({
    label: providerLabel(provider, t as never),
    description: providerDescription(provider, t as never)
  })
  const focusedLabels = labels(focused)
  const recipient = screenRecipient(focused.id, baseUrlDraft || entry.baseUrl)

  return (
    <div className="screen">
      <div className="screen-body providers-body">
        <header className="screen-header">
          <div>
            <h1 className="screen-title">
              {t('providers', 'title')}
              {bridgeKind === 'studio' && (
                <Badge size="sm" tone="warning" className="studio-mock-badge">
                  {t('providers', 'studioMock')}
                </Badge>
              )}
            </h1>
            <p className="screen-subtitle">{t('providers', 'subtitle')}</p>
            {(readyCount > 0 || attentionCount > 0) && (
              <p className="screen-subtitle" data-testid="providers-summary">
                {attentionCount > 0
                  ? t('providers', 'connectSummary', { ready: readyCount, attention: attentionCount })
                  : t('providers', 'connectReady', { ready: readyCount })}
              </p>
            )}
          </div>
          <div className="screen-header-actions">
            <Button
              variant="secondary"
              icon={<IconStethoscope size={14} aria-hidden="true" />}
              onClick={() => setScreen('doctor')}
              data-testid="providers-doctor"
            >
              {t('common', 'doctor')}
            </Button>
            <Button
              variant="primary"
              icon={<IconRefresh size={14} aria-hidden="true" />}
              loading={checkingAll || Boolean(checkingProgress)}
              disabled={Boolean(checkingProgress)}
              onClick={() => void runCheckAll()}
              data-testid="providers-check-all"
            >
              {checkingProgress
                ? t('providers', 'checkingProgress', {
                    completed: checkingProgress.completed,
                    total: checkingProgress.total
                  })
                : checkingAll
                  ? t('providers', 'checkAllRunning')
                  : t('providers', 'checkAll')}
            </Button>
          </div>
        </header>
        <div className="providers-layout">
          <div className="providers-main">
            {activeProvider && (
              // affectUI Settings / Models "Defaults": what runs now, above the catalogue.
              <section className="provider-in-use" aria-label={t('providers', 'inUseTitle')} data-testid="provider-in-use">
                <span className="provider-icon">{providerIcon(activeProvider)}</span>
                <span className="provider-in-use-text">
                  <span className="provider-in-use-label">{t('providers', 'inUseTitle')}</span>
                  <span className="provider-in-use-name">
                    {labels(activeProvider).label}
                    {activeModel && <span className="provider-in-use-model">{activeModel}</span>}
                  </span>
                </span>
                <Badge size="sm" dot tone={healthTone(statusesV2[activeId]?.health)}>
                  {healthLabel(statusesV2[activeId]?.health, (ns, key, params) => t(ns, key as never, params))}
                </Badge>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<IconSettings size={14} aria-hidden="true" />}
                  onClick={(event) => openDetail(activeId, event.currentTarget)}
                >
                  {t('providers', 'settingsAction')}
                </Button>
              </section>
            )}
            {/* affectUI Settings / Models bar: a small tray filter on the left, a 220px search on the right. */}
            <div className="providers-toolbar">
              <Segmented<ProviderCategory>
                value={category}
                onChange={setCategory}
                ariaLabel={t('providers', 'filterLabel')}
                size="sm"
                variant="tray"
                className="provider-filters"
                options={(['all', ...GROUP_ORDER] satisfies ProviderCategory[]).map((id) => ({
                  value: id,
                  label: t('providers', FILTER_KEY[id])
                }))}
              />
              <div className="provider-search">
                <IconSearch size={14} aria-hidden="true" />
                <TextField
                  className="fd-text-input provider-search-input"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t('providers', 'searchPlaceholder')}
                  aria-label={t('providers', 'searchPlaceholder')}
                  spellCheck={false}
                  data-testid="provider-search-input"
                />
              </div>
            </div>

            {query === '' && category === 'all' && (
              <section className="providers-group provider-goals" aria-label={t('providers', 'goalsTitle')} data-testid="provider-goals">
                <div className="providers-group-head">
                  <h2>{t('providers', 'goalsTitle')}</h2>
                </div>
                <div className="provider-goals-grid">
                  {GOALS.map((goal) => {
                    const id = goal.pick(statusesV2)
                    const target = providers.find((provider) => provider.id === id)
                    return (
                      <button
                        key={goal.key}
                        type="button"
                        className="provider-goal"
                        onClick={(event) => openDetail(id, event.currentTarget)}
                        data-testid={`provider-goal-${goal.key}`}
                      >
                        <span className="provider-goal-title">{t('providers', `goal${goal.key}Title`)}</span>
                        <span className="provider-goal-body">{t('providers', `goal${goal.key}Body`)}</span>
                        <span className="provider-goal-pick">
                          {target ? shortProviderLabel(target, t as never) : id}
                          <IconChevronRight size={14} aria-hidden="true" />
                        </span>
                      </button>
                    )
                  })}
                </div>
              </section>
            )}

            {checkError && (
              <div className="provider-error-strip" role="alert" data-testid="providers-error">
                <span>{t('providers', 'checkError')}</span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void (failedCheckId ? runCheck(failedCheckId) : runCheckAll())}
                >
                  {t('providers', 'retryCheck')}
                </Button>
              </div>
            )}

            {grouped.length === 0 ? (
              <div data-testid="providers-empty">
                <EmptyState
                  icon={<IconSearch size={18} aria-hidden="true" />}
                  title={t('providers', 'emptyTitle')}
                  description={t('providers', 'emptyBody')}
                  action={
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setQuery('')
                        setCategory('all')
                      }}
                    >
                      {t('providers', 'clearSearch')}
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className="providers-groups">
                {grouped.map((group) => {
                  const meta = groupMeta(group.id)
                  return (
                    <section key={group.id} className="providers-group" aria-label={meta.title}>
                      <div className="providers-group-head">
                        <h2>{meta.title}</h2>
                        <span>{meta.hint}</span>
                      </div>
                      <div className="provider-grid" role="list">
                        {group.items.map((provider) => {
                          const providerStatus = statusesV2[provider.id]
                          const selected = provider.id === focused.id
                          const active = provider.id === activeId
                          const copy = labels(provider)
                          return (
                            <div
                              key={provider.id}
                              role="listitem"
                              className={cx('provider-card', selected && 'is-selected', active && 'is-active')}
                              data-testid={`provider-${provider.id}`}
                            >
                              <button
                                type="button"
                                className="provider-select"
                                aria-pressed={selected}
                                onClick={(event) => openDetail(provider.id, event.currentTarget)}
                              >
                                <span className="provider-icon">{providerIcon(provider)}</span>
                                <span className="provider-heading">
                                  {/* The group heading already names the kind, as affectUI Settings / Models does. */}
                                  <span className="provider-name">{shortProviderLabel(provider, t as never)}</span>
                                </span>
                                {active && (
                                  <span className="provider-check" aria-label={t('providers', 'selected')}>
                                    <IconCheck size={12} aria-hidden="true" />
                                    <span>{t('providers', 'selected')}</span>
                                  </span>
                                )}
                              </button>
                              <div className="provider-card-meta">
                                <Badge
                                  size="sm"
                                  dot
                                  tone={healthTone(providerStatus?.health)}
                                  className="provider-status-badge"
                                >
                                  {healthLabel(providerStatus?.health, (ns, key, params) => t(ns, key as never, params))}
                                </Badge>
                                {providerStatus?.version && (
                                  <span className="provider-version">{providerStatus.version}</span>
                                )}
                                {(provider.models?.length ?? 0) > 0 && (
                                  <span className="provider-models">
                                    {t('providers', 'modelCount', { count: provider.models?.length ?? 0 })}
                                  </span>
                                )}
                              </div>
                              <p className="provider-desc">{copy.description}</p>
                              {/* The same action as the name button above, for the pointer: keyboard and screen readers
                                  meet each card once. */}
                              <div className="provider-footer">
                                <Button
                                  size="sm"
                                  tabIndex={-1}
                                  aria-hidden="true"
                                  variant="secondary"
                                  icon={<IconSettings size={14} aria-hidden="true" />}
                                  className="provider-card-select"
                                  onClick={(event) => openDetail(provider.id, event.currentTarget)}
                                >
                                  {t('providers', 'settingsAction')}
                                </Button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </section>
                  )
                })}
              </div>
            )}
          </div>

          {!isWide && detailOpen && (
            <div className="provider-drawer-scrim" onClick={closeDetail} aria-hidden="true" />
          )}
          {showDetail && (
            <div
              ref={detailPanelRef}
              className={cx('provider-detail-wrap', isWide ? 'is-docked' : 'is-drawer')}
              role={isWide ? undefined : 'dialog'}
              aria-modal={isWide ? undefined : true}
              aria-label={focusedLabels.label}
            >
              <Card
                className="provider-detail"
                title={
                  <span className="provider-detail-title">
                    <IconShieldCheck size={16} aria-hidden="true" />
                    {focusedLabels.label}
                  </span>
                }
                subtitle={focusedLabels.description}
                actions={
                  <span className="provider-detail-head-actions">
                    <Badge tone={healthTone(status?.health)} dot>
                      {healthLabel(status?.health, (ns, key, params) => t(ns, key as never, params))}
                    </Badge>
                    {!isWide && (
                      <IconButton
                        label={t('providers', 'closeDetails')}
                        size="sm"
                        className="provider-detail-close"
                        onClick={closeDetail}
                      >
                        <IconX size={14} aria-hidden="true" />
                      </IconButton>
                    )}
                  </span>
                }
              >
                <div className="provider-detail-status">
                  {/* The three checks explain a failure; once it is ready the badge above already says so. */}
                  {status?.health !== 'ready' && (
                    <div className="provider-layers provider-layers-lg">
                      <LayerPill label={t('providers', 'layerConfigured')} value={status?.layers.configured ?? null} />
                      <LayerPill label={t('providers', 'layerConnected')} value={status?.layers.connected ?? null} />
                      <LayerPill
                        label={authLayerLabel(status, (ns, key) => t(ns, key as never))}
                        value={status?.layers.authenticated ?? null}
                      />
                    </div>
                  )}
                  <span className="provider-checked-at">
                    {status
                      ? t('providers', 'checkedAt', { time: formatTime(status.checkedAt) })
                      : t('providers', 'neverChecked')}
                  </span>
                  {isActive && <Badge tone="neutral">{t('providers', 'selected')}</Badge>}
                </div>
                {recipient && (
                  <p className="provider-recipient" data-testid="provider-recipient">
                    {recipient.kind === 'company'
                      ? t('providers', 'recipientCompany', { name: recipient.name })
                      : t('providers', recipient.kind === 'local' ? 'recipientLocal' : 'recipientNone')}
                  </p>
                )}

                <ProviderConnectCard provider={focused} variant="detail" />

                {fieldWarningTexts.length > 0 && (
                  <ul className="connect-warning-list" role="status" data-testid="provider-field-warnings">
                    {fieldWarningTexts.map((message, index) => (
                      <li key={`${message}-${index}`}>{message}</li>
                    ))}
                  </ul>
                )}

          <div className="form-grid">
            {needsKey && (
              <Field
                label={isCompatible ? t('providers', 'keyOptionalForCompatible') : t('providers', 'apiKey')}
                hint={
                  keySourceInfo?.active === 'env'
                    ? t('providers', 'keySourceEnvHint', {
                        envVar: keySourceInfo.envVar ?? envVars.join(', ')
                      })
                    : keyStored
                      ? t('providers', 'keyStoredHint')
                      : t('providers', 'keyMissingHint')
                }
              >
                <div className="field-stack">
                  <div className="key-source-row">
                    <Badge size="sm" tone={keySourceTone} dot>
                      {keySourceLabel}
                    </Badge>
                    {envVars.length > 0 && (
                      <span className="field-hint">
                        {t('providers', 'envKeyHint', { vars: envVars.join(', ') })}
                      </span>
                    )}
                  </div>
                  {keyStored && envVars.length > 0 && (
                    <span className="field-hint">{t('providers', 'keyStoredWinsEnv')}</span>
                  )}
                  <div className="input-row">
                    <TextField
                      className="fd-text-input"
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={keyStored ? t('providers', 'keyReplacePlaceholder') : 'sk-…'}
                      value={apiKeyDraft}
                      onChange={(event) => setApiKeyDraft(event.target.value)}
                      showPasswordLabel={t('providers', 'keyShowLabel')}
                      hidePasswordLabel={t('providers', 'keyHideLabel')}
                      aria-label={t('providers', 'apiKey')}
                      data-testid="api-key-input"
                    />
                    <Button
                      variant="primary"
                      icon={<IconKey size={14} aria-hidden="true" />}
                      disabled={apiKeyDraft.trim().length === 0}
                      onClick={() => void saveKey()}
                    >
                      {t('providers', 'keySave')}
                    </Button>
                    {(keyStored || keySource === 'stored') && !confirmRemove && (
                      <Button variant="ghost" onClick={() => setConfirmRemove(true)}>
                        {t('common', 'remove')}
                      </Button>
                    )}
                  </div>
                  {keyFailure && (
                    <p className="connect-key-error" role="alert" data-testid="key-save-error">
                      {keyFailure === 'encryption-failed'
                        ? t('providers', 'keyEncryptionFailed')
                        : t('errors', 'keyStorageUnavailable')}
                    </p>
                  )}
                  {keyWarningTexts.length > 0 && (
                    <ul className="connect-warning-list" role="status" data-testid="key-warnings">
                      {keyWarningTexts.map((message, index) => (
                        <li key={`${message}-${index}`}>{message}</li>
                      ))}
                    </ul>
                  )}
                  {confirmRemove && (
                    <div className="provider-remove-confirm" role="alertdialog" aria-label={t('providers', 'keyRemoveConfirmTitle')}>
                      <strong>{t('providers', 'keyRemoveConfirmTitle')}</strong>
                      <p>{t('providers', 'keyRemoveConfirmBody', { provider: providerLabel(focused, t as never) })}</p>
                      <div className="input-row">
                        <Button variant="danger" size="sm" onClick={() => void clearKey()}>
                          {t('providers', 'keyRemove')}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setConfirmRemove(false)}>
                          {t('common', 'cancel')}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </Field>
            )}

            {!needsCli && (
              <Field
                label={t('providers', 'model')}
                hint={
                  status?.modelsSource === 'probe'
                    ? t('providers', 'modelsFromProbe', { count: modelChoices.length })
                    : status?.modelsSource === 'catalog'
                      ? t('providers', 'modelsFromCatalog', { count: modelChoices.length })
                      : t('providers', 'customModelHint')
                }
              >
                <div className="field-stack">
                  <div className="model-row">
                    <Select
                      value={isCustomModel ? '__custom__' : modelValue}
                      onChange={(value) => {
                        if (value === '__custom__') return
                        setModelDraft(value)
                        void saveModel(value)
                      }}
                      aria-label={t('providers', 'model')}
                      options={[
                        {
                          value: '',
                          label: focused.defaultModel
                            ? `${t('providers', 'defaultModel')} (${focused.defaultModel})`
                            : t('providers', 'defaultModel')
                        },
                        ...modelChoices.map((model) => ({
                          value: model.id,
                          label: model.label && model.label !== model.id ? `${model.label} (${model.id})` : model.id
                        })),
                        { value: '__custom__', label: `${t('providers', 'customModel')}…` }
                      ]}
                    />
                    <TextField
                      className="fd-text-input"
                      placeholder={t('providers', 'customModel')}
                      spellCheck={false}
                      value={modelDraft}
                      onChange={(event) => setModelDraft(event.target.value)}
                      onBlur={() => {
                        if (modelDraft.trim() !== (entry.model ?? '')) void saveModel(modelDraft)
                      }}
                      aria-label={t('providers', 'customModel')}
                      data-testid="custom-model-input"
                    />
                  </div>
                  {isCompatible &&
                    status?.detailKey === 'errors.providerModelsUnsupported' && (
                      <span className="field-hint field-hint-warn">{t('providers', 'noModelsProbe')}</span>
                    )}
                </div>
              </Field>
            )}

            {needsCli && (
              <>
                <Field
                  label={t('providers', 'model')}
                  hint={
                    status?.modelsSource === 'cli'
                      ? t('providers', 'modelsFromCli', { version: status.version ?? '' })
                      : status?.modelsSource === 'curated'
                        ? t('providers', 'modelsFromCurated')
                        : t('providers', 'cliDefaultModel')
                  }
                >
                  <div className="field-stack">
                    <div className="model-row">
                      <Select
                        value={isCustomModel ? '__custom__' : modelValue}
                        onChange={(value) => {
                          if (value === '__custom__') return
                          setModelDraft(value)
                          void saveModel(value)
                        }}
                        aria-label={t('providers', 'model')}
                        options={[
                          { value: '', label: t('providers', 'cliDefaultOption') },
                          ...modelChoices.map((model) => ({
                            value: model.id,
                            label: model.label && model.label !== model.id ? `${model.label} (${model.id})` : model.id
                          })),
                          { value: '__custom__', label: `${t('providers', 'customModel')}…` }
                        ]}
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<IconRefresh size={14} aria-hidden="true" />}
                        loading={modelsRefreshing}
                        onClick={() => void refreshModels()}
                        data-testid="models-refresh"
                      >
                        {t('providers', 'refreshModels')}
                      </Button>
                    </div>
                    <TextField
                      className="fd-text-input"
                      placeholder={t('providers', 'cliDefaultModel')}
                      spellCheck={false}
                      value={modelDraft}
                      onChange={(event) => setModelDraft(event.target.value)}
                      onBlur={() => {
                        if (modelDraft.trim() !== (entry.model ?? '')) void saveModel(modelDraft)
                      }}
                      aria-label={t('providers', 'customModel')}
                      data-testid="custom-model-input"
                    />
                    {status?.modelsSource === 'cli' && status.modelsFetchedAt && (
                      <span className="field-hint">
                        {t('providers', 'modelsRefreshed', {
                          time: formatTime(status.modelsFetchedAt)
                        })}
                      </span>
                    )}
                    {status?.modelsIncomplete && (
                      <span className="field-hint field-hint-warn">{t('providers', 'modelsIncomplete')}</span>
                    )}
                  </div>
                </Field>
                <Field label={t('providers', 'cliPath')} hint={t('providers', 'cliPathHint')}>
                  <div className="field-stack">
                    <div className="input-row">
                      <TextField
                        className="fd-text-input"
                        placeholder={focused.id === 'cli-codex' ? 'codex' : focused.id === 'cli-claude' ? 'claude' : 'agy'}
                        spellCheck={false}
                        value={cliPathDraft}
                        onChange={(event) => setCliPathDraft(event.target.value)}
                        onBlur={() => {
                          if (cliPathDraft.trim() !== (entry.cliPath ?? '')) void saveCliPath(cliPathDraft)
                        }}
                        aria-label={t('providers', 'cliPath')}
                        data-testid="cli-path-input"
                      />
                      <Button variant="secondary" icon={<IconFolderOpen size={14} aria-hidden="true" />} onClick={() => void browse()}>
                        {t('providers', 'browse')}
                      </Button>
                    </div>
                    {status?.resolvedPath && (
                      <span className="field-hint">
                        {t('providers', 'cliResolved', { path: status.resolvedPath })}
                        {status.version ? ` · ${t('providers', 'cliVersion', { version: status.version })}` : ''}
                      </span>
                    )}
                    {status?.health === 'unreachable' && (
                      <span className="field-hint field-hint-warn">{t('providers', 'cliNotFound')}</span>
                    )}
                  </div>
                </Field>
              </>
            )}

            {isCompatible && (
              <Field label={t('providers', 'baseUrl')} hint={t('providers', 'baseUrlRequiredHint')}>
                <div className="field-stack">
                  {(() => {
                    const detectedBaseUrl = !entry.baseUrl ? status?.diagnostics?.baseUrl : undefined
                    if (!detectedBaseUrl) return null
                    return (
                      <div className="connect-suggestion is-detected" role="status" data-testid="detected-local-server">
                        <strong>{t('providers', 'localServerDetectedTitle')}</strong>
                        <p>
                          <code>{detectedBaseUrl}</code>
                        </p>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void saveBaseUrl(detectedBaseUrl)}
                          data-testid="use-detected-local-url"
                        >
                          {t('providers', 'localServerUseAction')}
                        </Button>
                      </div>
                    )
                  })()}
                  <div className="input-row">
                    <TextField
                      className="fd-text-input"
                      placeholder="http://localhost:11434/v1"
                      spellCheck={false}
                      value={baseUrlDraft}
                      onChange={(event) => setBaseUrlDraft(event.target.value)}
                      aria-label={t('providers', 'baseUrl')}
                      data-testid="base-url-input"
                    />
                    <Button variant="primary" disabled={baseUrlInvalid} onClick={() => void saveBaseUrl()}>
                      {t('providers', 'saveEndpoint')}
                    </Button>
                  </div>
                  {baseUrlInvalid && (
                    <span className="field-hint field-hint-warn" role="alert">
                      {t('providers', 'baseUrlInvalidInline')}
                    </span>
                  )}
                  <div className="compat-presets" role="group" aria-label={t('providers', 'compatPresets')} data-testid="compat-presets">
                    {COMPAT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className={cx('done-chip', compatPresetFor(entry.baseUrl)?.id === preset.id && 'is-primary')}
                        aria-pressed={compatPresetFor(entry.baseUrl)?.id === preset.id}
                        onClick={() => void saveBaseUrl(preset.baseUrl)}
                        data-testid={`compat-preset-${preset.id}`}
                      >
                        <span>{preset.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </Field>
            )}

            {showAdvancedBaseUrl && (
              <div className="provider-advanced">
                <button
                  type="button"
                  className="provider-advanced-toggle"
                  aria-expanded={advancedOpen}
                  onClick={() => setAdvancedOpen((value) => !value)}
                >
                  <IconChevronDown size={14} aria-hidden="true" className={cx(advancedOpen && 'is-open')} />
                  {t('providers', 'advanced')} — {t('providers', 'baseUrl')}
                </button>
                {advancedOpen && (
                  <Field label={t('providers', 'baseUrl')} hint={t('providers', 'baseUrlAdvancedHint')}>
                    <div className="field-stack">
                      <div className="input-row">
                        <TextField
                          className="fd-text-input"
                          placeholder="https://api.example.com/v1"
                          spellCheck={false}
                          value={baseUrlDraft}
                          onChange={(event) => setBaseUrlDraft(event.target.value)}
                          aria-label={t('providers', 'baseUrl')}
                        />
                        <Button variant="primary" disabled={baseUrlInvalid} onClick={() => void saveBaseUrl()}>
                          {t('providers', 'saveEndpoint')}
                        </Button>
                      </div>
                      {baseUrlInvalid && (
                        <span className="field-hint field-hint-warn" role="alert">
                          {t('providers', 'baseUrlInvalidInline')}
                        </span>
                      )}
                    </div>
                  </Field>
                )}
              </div>
            )}

            {focused.docsUrl && (
              <a className="provider-docs-link" href={focused.docsUrl} target="_blank" rel="noreferrer">
                <IconExternalLink size={14} aria-hidden="true" /> {t('providers', 'docsLink')}
              </a>
            )}
          </div>

          <div className="provider-detail-actions">
            <Button
              variant="secondary"
              size="sm"
              icon={<IconRefresh size={14} aria-hidden="true" />}
              loading={checking === focused.id}
              onClick={() => void runCheck(focused.id)}
            >
              {t('providers', 'check')}
            </Button>
          </div>

          {needsCli && (
            <div className="provider-cli-note">
              <strong>{t('providers', 'cliHowTitle')}</strong>
              <p>{t('providers', 'cliHowBody')}</p>
            </div>
          )}
              </Card>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
