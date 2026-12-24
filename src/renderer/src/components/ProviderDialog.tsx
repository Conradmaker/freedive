import { COMPAT_PRESETS, compatPresetFor } from '@shared/compat-presets'
import { checkBaseUrl, withScheme } from '@shared/base-url'
import { getCliProviderMeta } from '@shared/cli-providers'
import { envKeyNamesFor } from '@shared/env-keys'
import { planProvider, planRegion } from '@shared/plan-providers'
import type { ProviderDescriptor } from '@shared/provider'
import type { ApiKeySaveResult, SettingsWarning } from '@shared/settings-v2'
import { IconChevronDown, IconExternalLink, IconKey, IconX } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { Spinner } from '../affectui/Spinner'
import { TextField } from '../affectui/TextField'
import { useFormat, useT } from '../i18n'
import { healthLabel, healthTone, providerDescription, providerLabel, screenRecipient, shortProviderLabel, warningMessageFor } from '../lib/provider-ui'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import { ProviderConnectCard } from './ProviderConnectCard'
import { ProviderLogo } from './ProviderLogo'
import { ProviderModels } from './ProviderModels'
import { Badge, Button, IconButton, Select, StatusDot, cx } from './ui'

const PLAN_REGION_KEY = { global: 'planRegionGlobal', china: 'planRegionChina', qwencloud: 'planRegionQwenCloud' } as const

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * One provider, over the list (affectUI Integration Settings in a dialog): who it is and how it stands, then what it
 * needs from the person, then its models. Saving a field changes only this provider's entry, never the one in use.
 */
export function ProviderDialog({
  provider: focused,
  onCheck,
  checking,
  onClose
}: {
  provider: ProviderDescriptor
  onCheck: () => void
  checking: boolean
  onClose: () => void
}): React.JSX.Element {
  const t = useT()
  const { formatTime } = useFormat()
  const pushToast = useAppStore((state) => state.pushToast)
  const settings = useAppStore((state) => state.settings)
  const status = useSetupStore((state) => state.statusesV2[focused.id])
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const updateSettingsV2 = useSetupStore((state) => state.updateSettingsV2)
  const checkProviderV2 = useSetupStore((state) => state.checkProviderV2)
  const browseCli = useSetupStore((state) => state.browseCli)

  const entry = settingsV2?.providers?.[focused.id] ?? {}
  const isActive = focused.id === (settingsV2?.providerId ?? settings?.providerId ?? 'demo')
  const keySourceInfo = settingsV2?.providerKeySource?.[focused.id]
  const keyStored = keySourceInfo?.stored ?? settingsV2?.apiKeyStored?.[focused.id] ?? false
  const keySource = keySourceInfo?.active ?? status?.authSource
  const envVars = [
    ...(focused.id === 'openai-compatible' ? (compatPresetFor(entry.baseUrl)?.keyEnv ?? []) : []),
    ...envKeyNamesFor(focused.id)
  ]

  const [apiKeyDraft, setApiKeyDraft] = useState('')
  const [baseUrlDraft, setBaseUrlDraft] = useState(entry.baseUrl ?? '')
  const [cliPathDraft, setCliPathDraft] = useState(entry.cliPath ?? '')
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  /** The key in use is about to be replaced: its field is open. */
  const [replacing, setReplacing] = useState(false)
  const [keyFailure, setKeyFailure] = useState<ApiKeySaveResult['reason'] | undefined>(undefined)
  const [keyWarnings, setKeyWarnings] = useState<Array<string | SettingsWarning>>([])
  const [fieldWarnings, setFieldWarnings] = useState<Array<string | SettingsWarning>>([])
  /** The key was just accepted: the models come into view. */
  const [accepted, setAccepted] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const connectedRef = useRef<HTMLDivElement>(null)

  useEffect(() => setBaseUrlDraft(entry.baseUrl ?? ''), [entry.baseUrl])
  useEffect(() => setCliPathDraft(entry.cliPath ?? ''), [entry.cliPath])

  // Opened before anything asked how it stands: ask now, the person need not.
  useEffect(() => {
    if (!status || status.health === 'unknown') onCheck()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const panel = panelRef.current
    const focusables = (): HTMLElement[] => Array.from(panel?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])
    // To the key when one is asked for; else the dialog itself, so no button looks chosen.
    ;(panel?.querySelector<HTMLElement>('[data-testid="api-key-input"]') ?? panel)?.focus({ preventScroll: true })
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        // A list open inside the dialog closes first.
        if (panel?.querySelector('[aria-haspopup="listbox"][aria-expanded="true"]')) return
        event.preventDefault()
        event.stopPropagation()
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusables()
      const at = items.indexOf(document.activeElement as HTMLElement)
      const next = event.shiftKey ? (at <= 0 ? items.at(-1) : undefined) : at === -1 || at === items.length - 1 ? items[0] : undefined
      if (next) {
        event.preventDefault()
        next.focus()
      }
      event.stopPropagation()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onClose])

  // Its models appeared above the key field: show them, and let Enter put them to use when nothing else has the focus.
  useEffect(() => {
    if (!accepted) return
    setAccepted(false)
    connectedRef.current?.scrollIntoView?.({ block: 'nearest' })
    // The Save button it was pressed with is off again by now, and is about to lose the focus.
    const at = document.activeElement
    if (!at || at === document.body || at.matches(':disabled')) connectedRef.current?.querySelector<HTMLElement>('[data-testid^="connect-use-"]')?.focus({ preventScroll: true })
  }, [accepted])

  const needsKey = focused.capabilities.requiresApiKey || focused.id === 'openai-compatible'
  const needsCli = focused.capabilities.requiresCli
  const isCompatible = focused.id === 'openai-compatible'
  const isHttp = focused.transport === 'http' || focused.transport === 'websocket'
  const plan = planProvider(focused.id)
  const region = plan && planRegion(plan, entry.baseUrl)
  const showAdvancedBaseUrl = isHttp && !isCompatible && !plan
  const baseUrlCheck = isHttp && baseUrlDraft.trim().length > 0 ? checkBaseUrl(baseUrlDraft, { allowCleartextLoopback: true }) : undefined
  const baseUrlInvalid = baseUrlCheck ? !baseUrlCheck.ok : false
  const messages = (warnings: Array<string | SettingsWarning>): string[] =>
    warnings.map((warning) => warningMessageFor(warning, t as never)).filter((message) => message.length > 0)
  const keyWarningTexts = messages(keyWarnings)
  const fieldWarningTexts = messages(fieldWarnings)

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
    setReplacing(false)
    const checked = await checkProviderV2(focused.id)
    if (checked?.health === 'ready') setAccepted(true)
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

  const isReady = status?.health === 'ready'
  const modelCount = status?.models?.length ?? 0
  const name = shortProviderLabel(focused, t as never)
  const docsUrl = focused.docsUrl ?? getCliProviderMeta(focused.id)?.docsUrl
  const recipient = screenRecipient(focused.id, baseUrlDraft || entry.baseUrl)
  const hasKey = keyStored || (keySourceInfo?.active ?? 'none') !== 'none'
  // A key that works is one line; one that is missing or refused is asked for.
  const askKey = !hasKey || status?.health === 'unauthenticated' || replacing
  const preset = compatPresetFor(entry.baseUrl)
  const detectedBaseUrl = isCompatible && !entry.baseUrl ? status?.diagnostics?.baseUrl : undefined
  const isUnset = !status || status.health === 'not-configured' || status.health === 'unknown'
  const showModels = focused.kind !== 'demo' && (isReady || needsCli || (isCompatible ? Boolean(entry.baseUrl) || modelCount > 0 : hasKey))

  const addressField = (save: string): React.JSX.Element => (
    <>
      <div className="input-row">
        <TextField
          className="fd-text-input"
          placeholder={isCompatible ? 'http://localhost:11434/v1' : 'https://api.example.com/v1'}
          spellCheck={false}
          value={baseUrlDraft}
          onChange={(event) => setBaseUrlDraft(event.target.value)}
          aria-label={t('providers', 'baseUrl')}
          data-testid="base-url-input"
        />
        <Button
          variant={isCompatible && !entry.baseUrl ? 'primary' : 'secondary'}
          disabled={baseUrlInvalid || withScheme(baseUrlDraft.trim()) === (entry.baseUrl ?? '')}
          onClick={() => void saveBaseUrl()}
        >
          {save}
        </Button>
      </div>
      {baseUrlInvalid && (
        <span className="field-hint field-hint-warn" role="alert">
          {t('providers', 'baseUrlInvalidInline')}
        </span>
      )}
    </>
  )

  const cliField = needsCli && (
    <Part label={t('providers', 'cliPath')} hint={status?.health === 'unreachable' ? undefined : t('providers', 'cliPathHint')}>
      <div className="input-row">
        <TextField
          className="fd-text-input"
          placeholder={status?.resolvedPath ?? getCliProviderMeta(focused.id)?.binary ?? 'agy'}
          spellCheck={false}
          value={cliPathDraft}
          onChange={(event) => setCliPathDraft(event.target.value)}
          onBlur={() => {
            if (cliPathDraft.trim() !== (entry.cliPath ?? '')) void saveCliPath(cliPathDraft)
          }}
          aria-label={t('providers', 'cliPath')}
          data-testid="cli-path-input"
        />
        <Button variant="secondary" onClick={() => void browse()}>
          {t('providers', 'browse')}
        </Button>
      </div>
      {status?.health === 'unreachable' && <span className="field-hint field-hint-warn">{t('providers', 'cliNotFound')}</span>}
    </Part>
  )
  // What works needs no path or address: they wait under Advanced.
  const hasAdvanced = showAdvancedBaseUrl || (needsCli && isReady)

  return (
    <div className="provider-dialog-layer">
      <div className="provider-dialog-scrim" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        className="provider-detail"
        role="dialog"
        aria-modal="true"
        aria-label={providerLabel(focused, t as never)}
        tabIndex={-1}
        data-testid="provider-dialog"
      >
        <header className="provider-detail-head">
          <ProviderLogo id={focused.id} label={focused.label} baseUrl={entry.baseUrl} size={40} />
          <div className="provider-detail-id">
            <h2>
              {name}
              {isActive && (
                <Badge size="sm" tone="neutral">
                  {t('providers', 'selected')}
                </Badge>
              )}
            </h2>
            <p title={status ? t('providers', 'checkedAt', { time: formatTime(status.checkedAt) }) : undefined} role="status">
              {checking ? (
                <Spinner size={12} />
              ) : (
                !isUnset && <StatusDot tone={healthTone(status?.health)} />
              )}
              {isReady && modelCount > 0 ? (
                <span data-testid="provider-confirmed">{t('providers', 'modelsConnected', { count: modelCount })}</span>
              ) : isUnset ? (
                providerDescription(focused, t as never)
              ) : (
                healthLabel(status?.health, (ns, key, params) => t(ns, key as never, params))
              )}
            </p>
          </div>
          <IconButton label={t('providers', 'closeDetails')} size="sm" className="provider-detail-close" onClick={onClose}>
            <IconX size={16} aria-hidden="true" />
          </IconButton>
        </header>

        <div className="provider-detail-body">
          <div ref={connectedRef} className="provider-connected">
            <ProviderConnectCard provider={focused} />
            {isReady && showModels && <ProviderModels key={focused.id} provider={focused} inUse={isActive} />}
          </div>

          {fieldWarningTexts.length > 0 && (
            <ul className="connect-warning-list" role="status" data-testid="provider-field-warnings">
              {fieldWarningTexts.map((message, index) => (
                <li key={`${message}-${index}`}>{message}</li>
              ))}
            </ul>
          )}

          {isCompatible && (
            <>
              {detectedBaseUrl && (
                <div className="connect-found" role="status" data-testid="detected-local-server">
                  <p>
                    {t('providers', 'localServerDetectedTitle')} <code>{detectedBaseUrl}</code>
                  </p>
                  <Button size="sm" variant="primary" onClick={() => void saveBaseUrl(detectedBaseUrl)} data-testid="use-detected-local-url">
                    {t('providers', 'localServerUseAction')}
                  </Button>
                </div>
              )}
              <Part label={t('providers', 'compatPresets')} testId="compat-presets">
                <Select
                  value={preset?.id ?? 'own'}
                  onChange={(id) => {
                    const next = COMPAT_PRESETS.find((candidate) => candidate.id === id)
                    if (next && next.id !== preset?.id) void saveBaseUrl(next.baseUrl)
                  }}
                  aria-label={t('providers', 'compatPresets')}
                  options={[
                    { value: 'own', label: t('providers', 'compatOwn') },
                    ...COMPAT_PRESETS.filter((candidate) => !candidate.row || candidate.id === preset?.id).map((candidate) => ({
                      value: candidate.id,
                      label: candidate.label,
                      icon: <ProviderLogo id="openai-compatible" label={candidate.label} baseUrl={candidate.baseUrl} size={16} bare />
                    }))
                  ]}
                />
              </Part>
              <Part label={t('providers', 'baseUrl')} hint={preset ? undefined : t('providers', 'baseUrlRequiredHint')}>
                {addressField(t('common', 'save'))}
              </Part>
            </>
          )}

          {plan && region && plan.regions.length > 1 && (
            <Part label={t('providers', 'planRegion')} hint={t('providers', 'planRegionHint')}>
              <Select
                value={region.id}
                onChange={(id) => {
                  const next = plan.regions.find((candidate) => candidate.id === id)
                  if (next && next.id !== region.id) void saveBaseUrl(next.baseUrl)
                }}
                aria-label={t('providers', 'planRegion')}
                options={plan.regions.map((candidate) => ({
                  value: candidate.id,
                  label: `${t('providers', PLAN_REGION_KEY[candidate.id])} · ${new URL(candidate.baseUrl).host}`
                }))}
              />
            </Part>
          )}

          {needsKey && !(isReady && !hasKey && status.authRequired === false) && (
            <Part
              label={isCompatible ? t('providers', 'keyOptionalForCompatible') : t('providers', 'apiKey')}
              aside={
                region && (
                  <a className="provider-docs-link" href={region.keyUrl} target="_blank" rel="noreferrer" data-testid="plan-key-page">
                    {t('providers', 'planKeyPage')}
                    <IconExternalLink size={14} aria-hidden="true" />
                  </a>
                )
              }
              hint={
                askKey
                  ? [t('providers', 'keyMissingHint'), envVars[0] && t('providers', 'envKeyHint', { vars: envVars[0] })].filter(Boolean).join(' ')
                  : keyStored && keySourceInfo?.envVar
                    ? t('providers', 'keyStoredWinsEnv')
                    : undefined
              }
            >
              {hasKey && (
                <div className="key-source-row">
                  <span>
                    <IconKey size={14} aria-hidden="true" />
                    {keyStored
                      ? t('providers', 'keySourceStored')
                      : t('providers', 'keySourceEnv', { envVar: keySourceInfo?.envVar ?? envVars[0] ?? '' })}
                  </span>
                  {!askKey && (
                    <Button size="sm" variant="ghost" onClick={() => setReplacing(true)} data-testid="key-replace">
                      {t('providers', keyStored ? 'replaceKey' : 'setupKey')}
                    </Button>
                  )}
                  {(keyStored || keySource === 'stored') && !confirmRemove && (
                    <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(true)}>
                      {t('common', 'remove')}
                    </Button>
                  )}
                </div>
              )}
              {askKey && (
                <div className="input-row">
                  <TextField
                    className="fd-text-input"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={keyStored ? t('providers', 'keyReplacePlaceholder') : `${plan?.keyPrefix ?? 'sk-'}…`}
                    value={apiKeyDraft}
                    onChange={(event) => setApiKeyDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' || event.nativeEvent.isComposing || !apiKeyDraft.trim()) return
                      // The focus moves on to Use once the key works: this press must not land there too.
                      event.preventDefault()
                      void saveKey()
                    }}
                    showPasswordLabel={t('providers', 'keyShowLabel')}
                    hidePasswordLabel={t('providers', 'keyHideLabel')}
                    aria-label={t('providers', 'apiKey')}
                    data-testid="api-key-input"
                  />
                  <Button variant="primary" disabled={apiKeyDraft.trim().length === 0} onClick={() => void saveKey()}>
                    {t('providers', 'keySave')}
                  </Button>
                </div>
              )}
              {plan?.interactiveOnly && (
                <span className="field-hint field-hint-warn" data-testid="plan-interactive-only">
                  {t('providers', 'planInteractiveOnly', { company: plan.company })}
                </span>
              )}
              {keyFailure && (
                <p className="connect-key-error" role="alert" data-testid="key-save-error">
                  {keyFailure === 'encryption-failed' ? t('providers', 'keyEncryptionFailed') : t('errors', 'keyStorageUnavailable')}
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
                  <p>{t('providers', 'keyRemoveConfirmBody', { provider: name })}</p>
                  <div className="connect-actions">
                    <Button variant="danger" size="sm" onClick={() => void clearKey()}>
                      {t('providers', 'keyRemove')}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setConfirmRemove(false)}>
                      {t('common', 'cancel')}
                    </Button>
                  </div>
                </div>
              )}
            </Part>
          )}

          {!isReady && cliField}
          {!isReady && showModels && <ProviderModels key={focused.id} provider={focused} inUse={isActive} />}

          {hasAdvanced && (
            <div className="provider-advanced">
              <button type="button" className="provider-advanced-toggle" aria-expanded={advancedOpen} onClick={() => setAdvancedOpen((value) => !value)}>
                <IconChevronDown size={14} aria-hidden="true" className={cx(advancedOpen && 'is-open')} />
                {t('providers', 'advanced')}
              </button>
              {advancedOpen && isReady && cliField}
              {advancedOpen && showAdvancedBaseUrl && (
                <Part label={t('providers', 'baseUrl')} hint={t('providers', 'baseUrlAdvancedHint')}>
                  {addressField(t('common', 'save'))}
                </Part>
              )}
            </div>
          )}
        </div>

        {(recipient || docsUrl) && (
          <footer className="provider-detail-foot">
            {recipient && (
              <p data-testid="provider-recipient">
                {recipient.kind === 'company'
                  ? t('providers', 'recipientCompany', { name: recipient.name })
                  : t('providers', recipient.kind === 'local' ? 'recipientLocal' : 'recipientNone')}
              </p>
            )}
            {docsUrl && (
              <a className="provider-docs-link" href={docsUrl} target="_blank" rel="noreferrer">
                {t('providers', 'docsLink')}
                <IconExternalLink size={14} aria-hidden="true" />
              </a>
            )}
          </footer>
        )}
      </div>
    </div>
  )
}

/** One thing to set: its name (and a link beside it), the control, and at most one line under it. */
function Part({
  label,
  aside,
  hint,
  testId,
  children
}: {
  label: string
  aside?: React.ReactNode
  hint?: string
  testId?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section className="provider-part" aria-label={label} data-testid={testId}>
      <div className="provider-part-head">
        <h3>{label}</h3>
        {aside}
      </div>
      {children}
      {hint && <p className="field-hint">{hint}</p>}
    </section>
  )
}
