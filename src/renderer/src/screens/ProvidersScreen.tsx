import {
  IconCheck,
  IconKey,
  IconRefresh,
  IconRobot,
  IconShieldCheck,
  IconTerminal2,
  IconWorld
} from '@tabler/icons-react'
import type { ProviderDescriptor, ProviderStatusInfo } from '@shared/provider'
import { useEffect, useState } from 'react'
import { Badge, Button, Card, cx, Field, StatusDot, TextInput, type Tone } from '../components/ui'
import { PROVIDER_KIND_LABEL } from '../lib/format'
import { useAppStore } from '../store/app-store'

function statusTone(status: ProviderStatusInfo['status'] | undefined): Tone {
  switch (status) {
    case 'ready':
      return 'success'
    case 'missing-cli':
    case 'unauthenticated':
      return 'warning'
    case 'error':
      return 'danger'
    default:
      return 'neutral'
  }
}

function statusLabel(status: ProviderStatusInfo['status'] | undefined): string {
  switch (status) {
    case 'ready':
      return 'Ready'
    case 'missing-cli':
      return 'CLI missing'
    case 'unauthenticated':
      return 'Sign in needed'
    case 'not-configured':
      return 'Not configured'
    case 'error':
      return 'Error'
    default:
      return 'Unknown'
  }
}

function CapabilityChips({ provider }: { provider: ProviderDescriptor }): React.JSX.Element {
  const caps = provider.capabilities
  return (
    <div className="cap-chips">
      {caps.vision && <span className="cap-chip">Vision</span>}
      {caps.voiceInput && <span className="cap-chip">Voice in</span>}
      {caps.voiceOutput && <span className="cap-chip">Voice out</span>}
      {caps.streaming && <span className="cap-chip">Streaming</span>}
      {caps.structuredOutput && <span className="cap-chip">JSON schema</span>}
      {caps.requiresCli && <span className="cap-chip">Subscription CLI</span>}
      {caps.requiresApiKey && <span className="cap-chip">API key</span>}
    </div>
  )
}

export function ProvidersScreen(): React.JSX.Element {
  const providers = useAppStore((state) => state.providers)
  const statuses = useAppStore((state) => state.statuses)
  const settings = useAppStore((state) => state.settings)
  const updateSettings = useAppStore((state) => state.updateSettings)
  const checkProvider = useAppStore((state) => state.checkProvider)
  const pushToast = useAppStore((state) => state.pushToast)
  const [apiKeyDraft, setApiKeyDraft] = useState('')
  const [baseUrlDraft, setBaseUrlDraft] = useState('')
  const [cliPathDraft, setCliPathDraft] = useState('')
  const [checking, setChecking] = useState<string | undefined>(undefined)

  const selected = providers.find((provider) => provider.id === settings?.providerId)

  useEffect(() => {
    setBaseUrlDraft((settings as unknown as { baseUrl?: string } | undefined)?.baseUrl ?? '')
    setCliPathDraft((settings as unknown as { cliPath?: string } | undefined)?.cliPath ?? '')
    setApiKeyDraft('')
  }, [settings?.providerId]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!settings || !selected) {
    return (
      <div className="screen">
        <header className="screen-header">
          <h1 className="screen-title">Providers</h1>
        </header>
        <div className="screen-body">
          <Card>
            <p className="inspector-note">Loading providers…</p>
          </Card>
        </div>
      </div>
    )
  }

  const selectedStatus = statuses[selected.id]
  const isHttp = selected.transport === 'http' || selected.transport === 'websocket'
  const needsKey = selected.capabilities.requiresApiKey
  const needsCli = selected.capabilities.requiresCli
  const needsBaseUrl = selected.id === 'openai-compatible' || isHttp

  const saveKey = async (): Promise<void> => {
    const value = apiKeyDraft.trim()
    if (!value) return
    await updateSettings({ apiKey: value })
    setApiKeyDraft('')
    pushToast('API key saved to encrypted storage', 'success')
    void checkProvider(selected.id)
  }

  const clearKey = async (): Promise<void> => {
    await updateSettings({ apiKey: null })
    pushToast('API key removed', 'info')
    void checkProvider(selected.id)
  }

  const saveBaseUrl = async (): Promise<void> => {
    const value = baseUrlDraft.trim()
    await updateSettings({ baseUrl: value || undefined })
    pushToast('Endpoint saved', 'success')
    void checkProvider(selected.id)
  }

  const saveCliPath = async (): Promise<void> => {
    const value = cliPathDraft.trim()
    await updateSettings({ cliPath: value || null })
    pushToast('CLI path saved', 'success')
    void checkProvider(selected.id)
  }

  const runCheck = async (providerId: string): Promise<void> => {
    setChecking(providerId)
    try {
      await checkProvider(providerId)
    } finally {
      setChecking(undefined)
    }
  }

  return (
    <div className="screen">
      <header className="screen-header">
        <div>
          <h1 className="screen-title">Providers</h1>
          <p className="screen-subtitle">
            Bring your own key or the subscription CLIs you already signed in to. Freedive never reads or copies their
            credentials: keys go to OS-encrypted storage and CLIs keep their own login.
          </p>
        </div>
      </header>
      <div className="screen-body providers-layout">
        <div className="provider-grid" role="list">
          {providers.map((provider) => {
            const status = statuses[provider.id]
            const isSelected = provider.id === settings.providerId
            return (
              <div
                key={provider.id}
                role="listitem"
                className={cx('provider-card', isSelected && 'is-selected')}
                data-testid={`provider-${provider.id}`}
              >
                <button
                  type="button"
                  className="provider-select"
                  aria-pressed={isSelected}
                  onClick={() =>
                    void updateSettings({
                      providerId: provider.id,
                      model: provider.defaultModel
                    })
                  }
                >
                  <span className="provider-icon">
                    {provider.kind === 'cli' ? (
                      <IconTerminal2 size={18} stroke={1.7} aria-hidden="true" />
                    ) : provider.kind === 'demo' ? (
                      <IconRobot size={18} stroke={1.7} aria-hidden="true" />
                    ) : (
                      <IconWorld size={18} stroke={1.7} aria-hidden="true" />
                    )}
                  </span>
                  <span className="provider-heading">
                    <span className="provider-name">{provider.label}</span>
                    <span className="provider-kind">{PROVIDER_KIND_LABEL[provider.kind]}</span>
                  </span>
                  {isSelected && (
                    <span className="provider-check" aria-label="Selected">
                      <IconCheck size={14} stroke={2.4} aria-hidden="true" />
                    </span>
                  )}
                </button>
                <p className="provider-desc">{provider.description}</p>
                <CapabilityChips provider={provider} />
                <div className="provider-footer">
                  <span className="provider-status" title={status?.detail}>
                    <StatusDot tone={statusTone(status?.status)} />
                    <span>{statusLabel(status?.status)}</span>
                    {status?.version && <span className="provider-version">{status.version}</span>}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<IconRefresh size={13} stroke={1.9} aria-hidden="true" />}
                    loading={checking === provider.id}
                    onClick={() => void runCheck(provider.id)}
                  >
                    Check
                  </Button>
                </div>
              </div>
            )
          })}
        </div>

        <Card
          className="provider-detail"
          title={
            <span className="provider-detail-title">
              <IconShieldCheck size={16} stroke={1.8} aria-hidden="true" />
              {selected.label}
            </span>
          }
          subtitle={selected.description}
          actions={<Badge tone={statusTone(selectedStatus?.status)} dot>{statusLabel(selectedStatus?.status)}</Badge>}
        >
          <div className="form-grid">
            {(selected.models?.length ?? 0) > 0 && (
              <Field label="Model" hint={`Default: ${selected.defaultModel ?? 'provider default'}`}>
                <select
                  className="select"
                  value={settings.model ?? selected.defaultModel ?? ''}
                  onChange={(event) => void updateSettings({ model: event.target.value })}
                >
                  {selected.models?.map((model) => (
                    <option key={model} value={model}>
                      {model}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            {needsKey && (
              <Field
                label="API key"
                hint={
                  settings.hasApiKey
                    ? 'A key is stored in encrypted storage. It is write-only and never shown again.'
                    : 'Stored with Electron safeStorage (Keychain / DPAPI / libsecret). You can also use the matching environment variable.'
                }
              >
                <div className="input-row">
                  <TextInput
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={settings.hasApiKey ? '••••••••••••••••  (replace key)' : 'sk-…'}
                    value={apiKeyDraft}
                    onChange={(event) => setApiKeyDraft(event.target.value)}
                    data-testid="api-key-input"
                  />
                  <Button
                    variant="primary"
                    icon={<IconKey size={14} stroke={1.9} aria-hidden="true" />}
                    disabled={apiKeyDraft.trim().length === 0}
                    onClick={() => void saveKey()}
                  >
                    Save key
                  </Button>
                  {settings.hasApiKey && (
                    <Button variant="ghost" onClick={() => void clearKey()}>
                      Remove
                    </Button>
                  )}
                </div>
              </Field>
            )}

            {needsBaseUrl && (
              <Field
                label="Base URL"
                hint={
                  selected.id === 'openai-compatible'
                    ? 'Required. Example: http://localhost:11434/v1 for Ollama.'
                    : 'Optional override for proxies or compatible gateways.'
                }
              >
                <div className="input-row">
                  <TextInput
                    placeholder="https://api.example.com/v1"
                    spellCheck={false}
                    value={baseUrlDraft}
                    onChange={(event) => setBaseUrlDraft(event.target.value)}
                  />
                  <Button onClick={() => void saveBaseUrl()}>Save</Button>
                </div>
              </Field>
            )}

            {needsCli && (
              <Field
                label="CLI path"
                hint="Leave empty to use the binary on PATH (codex / claude / agy). Freedive runs the CLI as-is with read-only or plan sandbox flags."
              >
                <div className="input-row">
                  <TextInput
                    placeholder={selected.id === 'cli-codex' ? 'codex' : selected.id === 'cli-claude' ? 'claude' : 'agy'}
                    spellCheck={false}
                    value={cliPathDraft}
                    onChange={(event) => setCliPathDraft(event.target.value)}
                  />
                  <Button onClick={() => void saveCliPath()}>Save</Button>
                </div>
              </Field>
            )}

            {!needsKey && !needsCli && !needsBaseUrl && (
              <p className="inspector-note">
                This provider works offline with deterministic scripted plans. Use it to explore approvals, budgets and
                the timeline without spending anything.
              </p>
            )}
          </div>

          {selectedStatus?.detail && (
            <div className="provider-status-detail">
              <StatusDot tone={statusTone(selectedStatus.status)} />
              <span>{selectedStatus.detail}</span>
            </div>
          )}

          {needsCli && (
            <div className="provider-cli-note">
              <strong>How subscription CLIs work</strong>
              <p>
                Freedive shells out to the official CLI you are already logged in to, sends one prompt plus one
                downscaled screenshot, and parses the JSON plan it returns. No OAuth tokens are accessed, nothing is
                scraped, and your plan&apos;s own terms and limits apply. Each request is a normal CLI invocation.
              </p>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
