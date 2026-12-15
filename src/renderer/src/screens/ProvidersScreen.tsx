import {
  IconCheck,
  IconChevronDown,
  IconExternalLink,
  IconFolderOpen,
  IconKey,
  IconPlugConnected,
  IconRefresh,
  IconRobot,
  IconShieldCheck,
  IconTerminal2,
  IconWorld
} from '@tabler/icons-react'
import type { ProviderDescriptor } from '@shared/provider'
import type { ProviderHealth, ProviderStatusV2 } from '@shared/provider-status'
import { motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { TextField } from '../affectui/TextField'
import { Badge, Button, Card, Field, Select, StatusDot, cx, type Tone } from '../components/ui'
import { useFormat, useT } from '../i18n'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'

type GroupId = 'demo' | 'api' | 'realtime' | 'cli'

const GROUP_ORDER: GroupId[] = ['demo', 'api', 'realtime', 'cli']

function groupOf(provider: ProviderDescriptor): GroupId {
  if (provider.kind === 'demo') return 'demo'
  if (provider.kind === 'cli') return 'cli'
  if (provider.kind === 'realtime') return 'realtime'
  return 'api'
}

function healthTone(health: ProviderHealth | undefined): Tone {
  if (health === 'ready') return 'success'
  if (health === 'unauthenticated' || health === 'unreachable') return 'danger'
  if (health === 'error') return 'warning'
  return 'neutral'
}

function healthLabel(health: ProviderHealth | undefined, t: ReturnType<typeof useT>): string {
  if (health === 'ready') return t('providers', 'ready')
  if (health === 'unauthenticated') return t('providers', 'unauthenticated')
  if (health === 'unreachable') return t('providers', 'unreachable')
  if (health === 'not-configured') return t('providers', 'notConfigured')
  if (health === 'error') return t('providers', 'unreachable')
  if (health === 'unknown') return t('providers', 'layerUnknown')
  return t('providers', 'notConfigured')
}

function providerIcon(provider: ProviderDescriptor): React.JSX.Element {
  if (provider.kind === 'cli') return <IconTerminal2 size={18} stroke={1.7} aria-hidden="true" />
  if (provider.kind === 'demo') return <IconRobot size={18} stroke={1.7} aria-hidden="true" />
  return <IconWorld size={18} stroke={1.7} aria-hidden="true" />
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

function detailText(status: ProviderStatusV2 | undefined, t: ReturnType<typeof useT>): string {
  if (!status) return ''
  if (status.detailKey) {
    const [ns, key] = status.detailKey.split('.')
    if (ns === 'errors' || ns === 'doctor' || ns === 'providers') {
      const translated = t(ns as 'errors', key as never, status.detailParams)
      if (translated && translated !== `${ns}.${key}`) return translated
    }
  }
  return status.detail ?? healthLabel(status.health, t)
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

  const [focusedId, setFocusedId] = useState<string | undefined>(undefined)
  const [apiKeyDraft, setApiKeyDraft] = useState('')
  const [modelDraft, setModelDraft] = useState('')
  const [baseUrlDraft, setBaseUrlDraft] = useState('')
  const [cliPathDraft, setCliPathDraft] = useState('')
  const [checking, setChecking] = useState<string | undefined>(undefined)
  const [checkingAll, setCheckingAll] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const detailPanelRef = useRef<HTMLDivElement>(null)
  const focusScrollPending = useRef(false)

  const activeId = settingsV2?.providerId ?? settings?.providerId ?? 'demo'
  const focused = providers.find((provider) => provider.id === (focusedId ?? activeId)) ?? providers[0]
  const entry = focused ? (settingsV2?.providers?.[focused.id] ?? {}) : {}
  const isActive = focused?.id === activeId
  const keyStored = focused ? (settingsV2?.apiKeyStored?.[focused.id] ?? settingsV2?.hasApiKey ?? false) : false
  const keySource = focused ? statusesV2[focused.id]?.authSource : undefined

  useEffect(() => {
    if (!focused) return
    setModelDraft(entry.model ?? '')
    setBaseUrlDraft(entry.baseUrl ?? '')
    setCliPathDraft(entry.cliPath ?? '')
    setApiKeyDraft('')
    setConfirmRemove(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused?.id, entry.model, entry.baseUrl, entry.cliPath])

  useEffect(() => {
    void refreshSettingsV2()
    void refreshStatusesV2()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Narrow widths stack the detail below every group; bring it into view on
  // focus change. Wide widths keep it sticky beside the cards (CSS), so the
  // scroll is a no-op there because the panel is already visible. Reduced
  // motion (settings override or OS media query, mirrored on data-motion by
  // App) switches the scroll to an instant jump.
  useEffect(() => {
    if (!focusScrollPending.current) return
    focusScrollPending.current = false
    const panel = detailPanelRef.current
    if (!panel || typeof panel.scrollIntoView !== 'function') return
    const reduced =
      typeof document !== 'undefined' && document.documentElement.dataset['motion'] === 'reduced'
    panel.scrollIntoView({
      block: 'start',
      behavior: reduced ? 'auto' : 'smooth'
    })
  }, [focused?.id])

  const grouped = useMemo(() => {
    const map = new Map<GroupId, ProviderDescriptor[]>()
    for (const provider of providers) {
      const group = groupOf(provider)
      const list = map.get(group) ?? []
      list.push(provider)
      map.set(group, list)
    }
    return GROUP_ORDER.filter((group) => (map.get(group)?.length ?? 0) > 0).map((group) => ({
      id: group,
      items: map.get(group) ?? []
    }))
  }, [providers])

  if (!settings || !focused) {
    return (
      <div className="screen">
        <header className="screen-header">
          <h1 className="screen-title">{t('providers', 'title')}</h1>
        </header>
        <div className="screen-body">
          <Card>
            <p className="inspector-note">{t('common', 'loading')}</p>
          </Card>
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
  const isCustomModel = modelValue.length > 0 && !(focused.models ?? []).includes(modelValue)

  const selectActive = async (provider: ProviderDescriptor): Promise<void> => {
    await updateSettingsV2({
      providerId: provider.id,
      provider: { providerId: provider.id, ...settingsV2?.providers?.[provider.id] }
    })
    setFocusedId(provider.id)
    void refreshStatusesV2()
  }

  const saveKey = async (): Promise<void> => {
    const value = apiKeyDraft.trim()
    if (!value) return
    const { warnings } = await updateSettingsV2({
      providerId: focused.id,
      provider: { providerId: focused.id },
      apiKey: value
    })
    const storageFailed = warnings.some((warning) => warning.toLowerCase().includes('secure storage') || warning.toLowerCase().includes('not saved'))
    if (storageFailed) {
      pushToast(t('providers', 'keySaveFailedToast'), 'error')
    } else {
      pushToast(t('providers', 'keySavedToast'), 'success')
      setApiKeyDraft('')
    }
    void checkProviderV2(focused.id)
    void refreshSettingsV2()
  }

  const clearKey = async (): Promise<void> => {
    await updateSettingsV2({
      providerId: focused.id,
      provider: { providerId: focused.id },
      apiKey: null
    })
    setConfirmRemove(false)
    pushToast(t('providers', 'keyRemovedToast'), 'info')
    void checkProviderV2(focused.id)
    void refreshSettingsV2()
  }

  const saveModel = async (value: string): Promise<void> => {
    await updateSettingsV2({
      providerId: focused.id,
      provider: { providerId: focused.id, model: value.trim() }
    })
    pushToast(t('providers', 'modelSavedToast'), 'success')
  }

  const saveBaseUrl = async (): Promise<void> => {
    await updateSettingsV2({
      providerId: focused.id,
      provider: { providerId: focused.id, baseUrl: baseUrlDraft.trim() }
    })
    pushToast(t('providers', 'endpointSavedToast'), 'success')
    void checkProviderV2(focused.id)
  }

  const saveCliPath = async (value: string): Promise<void> => {
    await updateSettingsV2({
      providerId: focused.id,
      provider: { providerId: focused.id, cliPath: value.trim() }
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
    try {
      await checkProviderV2(providerId)
    } finally {
      setChecking(undefined)
    }
  }

  const runCheckAll = async (): Promise<void> => {
    setCheckingAll(true)
    try {
      await checkAllProvidersV2()
    } finally {
      setCheckingAll(false)
    }
  }

  const groupMeta = (group: GroupId): { title: string; hint: string } => {
    if (group === 'demo') return { title: t('providers', 'groupDemo'), hint: t('providers', 'groupDemoHint') }
    if (group === 'api') return { title: t('providers', 'groupApiKeys'), hint: t('providers', 'groupApiKeysHint') }
    if (group === 'realtime') return { title: t('providers', 'groupRealtime'), hint: t('providers', 'groupRealtimeHint') }
    return { title: t('providers', 'groupClis'), hint: t('providers', 'groupClisHint') }
  }

  return (
    <div className="screen">
      <header className="screen-header">
        <div>
          <h1 className="screen-title">{t('providers', 'title')}</h1>
          <p className="screen-subtitle">{t('providers', 'subtitle')}</p>
        </div>
        <Button
          variant="primary"
          icon={<IconRefresh size={14} stroke={1.9} aria-hidden="true" />}
          loading={checkingAll}
          onClick={() => void runCheckAll()}
          data-testid="providers-check-all"
        >
          {checkingAll ? t('providers', 'checkAllRunning') : t('providers', 'checkAll')}
        </Button>
      </header>

      <div className="screen-body providers-layout">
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
                    return (
                      <motion.div
                        key={provider.id}
                        role="listitem"
                        className={cx('provider-card', selected && 'is-selected', active && 'is-active')}
                        data-testid={`provider-${provider.id}`}
                        whileHover={{ y: -1 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                      >
                        <button
                          type="button"
                          className="provider-select"
                          aria-pressed={selected}
                          onClick={() => {
                            focusScrollPending.current = true
                            setFocusedId(provider.id)
                          }}
                        >
                          <span className="provider-icon">{providerIcon(provider)}</span>
                          <span className="provider-heading">
                            <span className="provider-name">{provider.label}</span>
                            <span className="provider-kind">{transportLabel(provider, t)}</span>
                          </span>
                          {active && (
                            <span className="provider-check" aria-label={t('providers', 'selected')}>
                              <IconCheck size={14} stroke={2.4} aria-hidden="true" />
                            </span>
                          )}
                        </button>
                        <p className="provider-desc">{provider.description}</p>
                        <div className="provider-layers" aria-label={t('providers', 'layersTitle')}>
                          <LayerPill label={t('providers', 'layerConfigured')} value={providerStatus?.layers.configured ?? null} />
                          <LayerPill label={t('providers', 'layerConnected')} value={providerStatus?.layers.connected ?? null} />
                          <LayerPill label={t('providers', 'layerAuthenticated')} value={providerStatus?.layers.authenticated ?? null} />
                        </div>
                        <div className="provider-footer">
                          <span className="provider-status" title={detailText(providerStatus, t)}>
                            <StatusDot tone={healthTone(providerStatus?.health)} />
                            <span>{healthLabel(providerStatus?.health, t)}</span>
                            {providerStatus?.version && <span className="provider-version">{providerStatus.version}</span>}
                            {(provider.models?.length ?? 0) > 0 && (
                              <span className="provider-models">{t('providers', 'modelCount', { count: provider.models?.length ?? 0 })}</span>
                            )}
                          </span>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<IconRefresh size={13} stroke={1.9} aria-hidden="true" />}
                            loading={checking === provider.id}
                            onClick={() => void runCheck(provider.id)}
                          >
                            {t('providers', 'check')}
                          </Button>
                        </div>
                      </motion.div>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>

        <div ref={detailPanelRef} className="provider-detail-wrap">
        <Card
          className="provider-detail"
          title={
            <span className="provider-detail-title">
              <IconShieldCheck size={16} stroke={1.8} aria-hidden="true" />
              {focused.label}
            </span>
          }
          subtitle={focused.description}
          actions={<Badge tone={healthTone(status?.health)} dot>{healthLabel(status?.health, t)}</Badge>}
        >
          <div className="provider-detail-status">
            <div className="provider-layers provider-layers-lg">
              <LayerPill label={t('providers', 'layerConfigured')} value={status?.layers.configured ?? null} />
              <LayerPill label={t('providers', 'layerConnected')} value={status?.layers.connected ?? null} />
              <LayerPill label={t('providers', 'layerAuthenticated')} value={status?.layers.authenticated ?? null} />
            </div>
            <span className="provider-checked-at">
              {status ? t('providers', 'checkedAt', { time: formatTime(status.checkedAt) }) : t('providers', 'neverChecked')}
            </span>
            {isActive && <Badge tone="azure">{t('providers', 'selected')}</Badge>}
            {!isActive && (
              <Button size="sm" variant="primary" icon={<IconPlugConnected size={14} stroke={1.9} aria-hidden="true" />} onClick={() => void selectActive(focused)}>
                {t('providers', 'selectProvider')}
              </Button>
            )}
          </div>

          {status?.detail && (
            <div className="provider-status-detail">
              <StatusDot tone={healthTone(status.health)} />
              <span>{detailText(status, t)}</span>
            </div>
          )}

          <div className="form-grid">
            {focused.kind === 'demo' && <p className="inspector-note">{focused.description}</p>}

            {needsKey && (
              <Field
                label={isCompatible ? t('providers', 'keyOptionalForCompatible') : t('providers', 'apiKey')}
                hint={
                  keySource === 'env'
                    ? t('providers', 'envFallback')
                    : keyStored
                      ? t('providers', 'keyStoredHint')
                      : t('providers', 'keyMissingHint')
                }
              >
                <div className="field-stack">
                  <div className="input-row">
                    <TextField
                      className="fd-text-input"
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={keyStored ? '••••••••••••••••  (replace key)' : 'sk-…'}
                      value={apiKeyDraft}
                      onChange={(event) => setApiKeyDraft(event.target.value)}
                      aria-label={t('providers', 'apiKey')}
                      data-testid="api-key-input"
                    />
                    <Button
                      variant="primary"
                      icon={<IconKey size={14} stroke={1.9} aria-hidden="true" />}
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
                  {confirmRemove && (
                    <div className="provider-remove-confirm" role="alertdialog" aria-label={t('providers', 'keyRemoveConfirmTitle')}>
                      <strong>{t('providers', 'keyRemoveConfirmTitle')}</strong>
                      <p>{t('providers', 'keyRemoveConfirmBody', { provider: focused.label })}</p>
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
              <Field label={t('providers', 'model')} hint={t('providers', 'customModelHint')}>
                <div className="model-row">
                  {(focused.models?.length ?? 0) > 0 ? (
                    <Select
                      value={isCustomModel ? '__custom__' : modelValue || focused.defaultModel || ''}
                      onChange={(value) => {
                        if (value === '__custom__') return
                        setModelDraft(value)
                        void saveModel(value)
                      }}
                      aria-label={t('providers', 'model')}
                      options={[
                        ...(focused.defaultModel
                          ? [{ value: focused.defaultModel, label: `${focused.defaultModel} ${t('providers', 'defaultModelSuffix')}` }]
                          : []),
                        ...(focused.models ?? []).map((model) => ({ value: model, label: model })),
                        { value: '__custom__', label: `${t('providers', 'customModel')}…` }
                      ]}
                    />
                  ) : null}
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
              </Field>
            )}

            {needsCli && (
              <>
                <Field label={t('providers', 'model')} hint={t('providers', 'cliDefaultModel')}>
                  <TextField
                    className="fd-text-input"
                    placeholder={t('providers', 'cliDefaultModel')}
                    spellCheck={false}
                    value={modelDraft}
                    onChange={(event) => setModelDraft(event.target.value)}
                    onBlur={() => {
                      if (modelDraft.trim() !== (entry.model ?? '')) void saveModel(modelDraft)
                    }}
                    aria-label={t('providers', 'model')}
                    data-testid="custom-model-input"
                  />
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
                      <Button variant="secondary" icon={<IconFolderOpen size={14} stroke={1.9} aria-hidden="true" />} onClick={() => void browse()}>
                        {t('providers', 'browse')}
                      </Button>
                    </div>
                    {status?.resolvedPath && (
                      <span className="field-hint">
                        {t('providers', 'cliResolved', { path: status.resolvedPath })}
                        {status.version ? ` · ${t('providers', 'cliVersion', { version: status.version })}` : ''}
                      </span>
                    )}
                    {status?.health === 'unreachable' && <span className="field-hint field-hint-warn">{t('providers', 'cliNotFound')}</span>}
                  </div>
                </Field>
              </>
            )}

            {isCompatible && (
              <Field label={t('providers', 'baseUrl')} hint={t('providers', 'baseUrlRequiredHint')}>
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
                  <Button variant="primary" onClick={() => void saveBaseUrl()}>
                    {t('providers', 'saveEndpoint')}
                  </Button>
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
                  <IconChevronDown size={14} stroke={1.9} aria-hidden="true" className={cx(advancedOpen && 'is-open')} />
                  {t('providers', 'advanced')} — {t('providers', 'baseUrl')}
                </button>
                {advancedOpen && (
                  <Field label={t('providers', 'baseUrl')} hint={t('providers', 'baseUrlAdvancedHint')}>
                    <div className="input-row">
                      <TextField
                        className="fd-text-input"
                        placeholder="https://api.example.com/v1"
                        spellCheck={false}
                        value={baseUrlDraft}
                        onChange={(event) => setBaseUrlDraft(event.target.value)}
                        aria-label={t('providers', 'baseUrl')}
                      />
                      <Button variant="primary" onClick={() => void saveBaseUrl()}>
                        {t('providers', 'saveEndpoint')}
                      </Button>
                    </div>
                  </Field>
                )}
              </div>
            )}

            {focused.docsUrl && (
              <a className="provider-docs-link" href={focused.docsUrl} target="_blank" rel="noreferrer">
                <IconExternalLink size={13} stroke={1.9} aria-hidden="true" /> {t('providers', 'docsLink')}
              </a>
            )}
          </div>

          <div className="provider-detail-actions">
            <Button
              variant="secondary"
              icon={<IconRefresh size={14} stroke={1.9} aria-hidden="true" />}
              loading={checking === focused.id}
              onClick={() => void runCheck(focused.id)}
            >
              {t('providers', 'check')}
            </Button>
            {status && <span className="provider-checked-at">{t('providers', 'checkedAt', { time: formatTime(status.checkedAt) })}</span>}
          </div>

          {needsCli && (
            <div className="provider-cli-note">
              <strong>{t('providers', 'cliHowTitle')}</strong>
              <p>{t('providers', 'cliHowBody')}</p>
            </div>
          )}
        </Card>
        </div>
      </div>
    </div>
  )
}
