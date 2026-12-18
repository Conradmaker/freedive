import {
  IconAlertTriangle,
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconExternalLink,
  IconFolderOpen,
  IconKey,
  IconPlugConnected,
  IconRefresh,
  IconTerminal2
} from '@tabler/icons-react'
import { getCliProviderMeta } from '@shared/cli-providers'
import type { ProviderDescriptor } from '@shared/provider'
import type { ProviderStatusV2 } from '@shared/provider-status'
import type { ApiKeySaveResult, SettingsWarning } from '@shared/settings-v2'
import { useEffect, useMemo, useState } from 'react'
import { useProviderConnection } from '../hooks/useProviderConnection'
import { useFormat, useT } from '../i18n'
import {
  authLayerLabel,
  detailTextFor,
  healthLabel,
  healthTone,
  providerDescription,
  providerLabel,
  warningMessageFor
} from '../lib/provider-ui'
import { useAppStore } from '../store/app-store'
import { Badge, Button, StatusDot, cx } from './ui'

type ConnectTranslate = ReturnType<typeof useT>

function cliDisplayName(provider: ProviderDescriptor, fallback: string): string {
  return getCliProviderMeta(provider.id)?.cliName ?? fallback
}

function diagnosticsReportText(provider: ProviderDescriptor, status: ProviderStatusV2 | undefined): string {
  const lines: string[] = [`provider: ${provider.id}`, `label: ${provider.label}`]
  if (!status) {
    lines.push('status: unknown')
    return lines.join('\n')
  }
  lines.push(`health: ${status.health}`)
  lines.push(
    `layers: configured=${String(status.layers.configured)} connected=${String(status.layers.connected)} authenticated=${String(status.layers.authenticated)}`
  )
  if (status.version) lines.push(`version: ${status.version}`)
  if (status.resolvedPath) lines.push(`resolvedPath: ${status.resolvedPath}`)
  if (status.authSource) lines.push(`authSource: ${status.authSource}`)
  if (status.authRequired !== undefined) lines.push(`authRequired: ${String(status.authRequired)}`)
  if (status.auth) {
    lines.push(
      `auth: state=${status.auth.state} account=${status.auth.account ?? 'unknown'} method=${status.auth.method ?? ''} plan=${status.auth.plan ?? ''}`
    )
  }
  if (status.diagnostics) {
    const d = status.diagnostics
    if (d.source) lines.push(`source: ${d.source}`)
    if (d.command) lines.push(`command: ${d.command}`)
    if (d.searchedDirs?.length) lines.push(`searchedDirs: ${d.searchedDirs.join(', ')}`)
    if (d.candidates?.length) {
      lines.push(
        `candidates: ${d.candidates
          .map((candidate) => `${candidate.path} (${candidate.ok ? `ok ${candidate.version ?? ''}` : candidate.error ?? 'failed'})`)
          .join('; ')}`
      )
    }
    if (d.loginShellPathDirs?.length) lines.push(`loginShellPathDirs: ${d.loginShellPathDirs.join(', ')}`)
    if (d.loginShellEnvOk !== undefined) lines.push(`loginShellEnvOk: ${String(d.loginShellEnvOk)}`)
    if (d.suggestedPath) lines.push(`suggestedPath: ${d.suggestedPath}${d.suggestedVersion ? ` (${d.suggestedVersion})` : ''}`)
    if (d.authCommand) lines.push(`authCommand: ${d.authCommand}`)
    if (d.authState) lines.push(`authState: ${d.authState}`)
    if (d.httpStatus !== undefined) lines.push(`httpStatus: ${d.httpStatus}`)
    if (d.baseUrl) lines.push(`baseUrl: ${d.baseUrl}`)
    if (d.errorCode) lines.push(`errorCode: ${d.errorCode}`)
    if (d.minVersion) lines.push(`minVersion: ${d.minVersion}`)
    if (d.docsUrl) lines.push(`docsUrl: ${d.docsUrl}`)
  }
  if (status.modelsSource) lines.push(`modelsSource: ${status.modelsSource}`)
  if (status.modelsIncomplete) lines.push('modelsIncomplete: true')
  return lines.join('\n')
}

function CopyButton({
  text,
  label,
  compact = false,
  testId,
  icon
}: {
  text: string
  label: string
  compact?: boolean
  testId?: string
  icon?: React.ReactNode
}): React.JSX.Element {
  const t = useT()
  const [copied, setCopied] = useState(false)
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      // Clipboard may be unavailable (jsdom, insecure context); leave the label unchanged.
    }
  }
  return (
    <Button
      size="sm"
      variant="secondary"
      icon={icon ?? <IconCopy size={14} aria-hidden="true" />}
      aria-label={copied ? t('providers', 'copied') : label}
      title={label}
      onClick={() => void copy()}
      data-testid={testId}
    >
      {copied ? t('providers', 'copied') : compact ? t('common', 'copy') : label}
    </Button>
  )
}

export function ProviderDiagnosticsPanel({
  provider,
  status,
  defaultOpen = false
}: {
  provider: ProviderDescriptor
  status: ProviderStatusV2 | undefined
  defaultOpen?: boolean
}): React.JSX.Element {
  const t = useT()
  const [open, setOpen] = useState(defaultOpen)
  const d = status?.diagnostics
  const report = useMemo(() => diagnosticsReportText(provider, status), [provider, status])
  const sourceLabel = (source: string | undefined): string => {
    if (source === 'config') return t('providers', 'sourceConfig')
    if (source === 'login-shell') return t('providers', 'sourceLoginShell')
    if (source === 'path' || source === 'candidate') return t('providers', 'sourcePath')
    return source ?? '—'
  }
  return (
    <div className="connect-diagnostics" data-testid={`provider-diagnostics-${provider.id}`}>
      <button
        type="button"
        className="provider-advanced-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        data-testid={`provider-details-toggle-${provider.id}`}
      >
        <IconChevronDown size={14} aria-hidden="true" className={cx(open && 'is-open')} />
        {open ? t('providers', 'hideDetails') : t('providers', 'details')}
      </button>
      {open && (
        <div className="connect-diagnostics-body">
          <dl className="connect-diagnostics-grid">
            {status?.resolvedPath && (
              <>
                <dt>{t('providers', 'resolvedPathLabel')}</dt>
                <dd className="mono">{status.resolvedPath}</dd>
              </>
            )}
            {status?.version && (
              <>
                <dt>{t('providers', 'versionLabel')}</dt>
                <dd className="mono">{status.version}</dd>
              </>
            )}
            {d?.source && (
              <>
                <dt>{t('providers', 'sourceLabel')}</dt>
                <dd>{sourceLabel(d.source)}</dd>
              </>
            )}
            {d?.minVersion && (
              <>
                <dt>{t('providers', 'minVersionLabel')}</dt>
                <dd className="mono">{d.minVersion}</dd>
              </>
            )}
            {d?.searchedDirs?.length ? (
              <>
                <dt>{t('providers', 'searchedDirsLabel')}</dt>
                <dd className="mono">{d.searchedDirs.join(', ')}</dd>
              </>
            ) : null}
            {d?.candidates?.length ? (
              <>
                <dt>{t('providers', 'candidatesLabel')}</dt>
                <dd>
                  <ul className="connect-candidate-list">
                    {d.candidates.map((candidate) => (
                      <li key={candidate.path}>
                        <code>{candidate.path}</code>{' '}
                        {candidate.ok ? `ok${candidate.version ? ` ${candidate.version}` : ''}` : candidate.error ?? 'failed'}
                      </li>
                    ))}
                  </ul>
                </dd>
              </>
            ) : null}
            {d?.loginShellPathDirs?.length ? (
              <>
                <dt>{t('providers', 'loginShellDirsLabel')}</dt>
                <dd className="mono">{d.loginShellPathDirs.join(', ')}</dd>
              </>
            ) : null}
            {d?.loginShellEnvOk !== undefined && (
              <>
                <dt>{t('providers', 'loginShellEnvOkLabel')}</dt>
                <dd>{d.loginShellEnvOk ? t('providers', 'layerOn') : t('providers', 'layerOff')}</dd>
              </>
            )}
            {d?.authCommand && (
              <>
                <dt>{t('providers', 'authProbeLabel')}</dt>
                <dd className="mono">{d.authCommand}</dd>
              </>
            )}
            {d?.authState && (
              <>
                <dt>{t('providers', 'authStateLabel')}</dt>
                <dd>{d.authState}</dd>
              </>
            )}
            {d?.httpStatus !== undefined && (
              <>
                <dt>{t('providers', 'httpStatusLabel')}</dt>
                <dd>{d.httpStatus}</dd>
              </>
            )}
            {d?.baseUrl && (
              <>
                <dt>{t('providers', 'baseUrlLabel')}</dt>
                <dd className="mono">{d.baseUrl}</dd>
              </>
            )}
            {d?.errorCode && (
              <>
                <dt>{t('providers', 'errorCodeLabel')}</dt>
                <dd className="mono">{d.errorCode}</dd>
              </>
            )}
            {d?.docsUrl && (
              <>
                <dt>{t('providers', 'docsUrlLabel')}</dt>
                <dd>
                  <a href={d.docsUrl} target="_blank" rel="noreferrer">
                    {d.docsUrl}
                  </a>
                </dd>
              </>
            )}
          </dl>
          <div className="connect-diagnostics-actions">
            <CopyButton
              text={report}
              label={t('providers', 'copyReport')}
              testId={`provider-copy-report-${provider.id}`}
            />
          </div>
        </div>
      )}
    </div>
  )
}

function saveFailureMessage(reason: ApiKeySaveResult['reason'], t: ConnectTranslate): string {
  if (reason === 'encryption-failed') return t('providers', 'keyEncryptionFailed')
  return t('errors', 'keyStorageUnavailable')
}

/**
 * Shared connection card + status/action machine for subscription CLIs and
 * BYOK providers. Used by the onboarding hub and the Providers detail header.
 * Saving fields never changes the active provider; only an explicit Use
 * action does, and an unverified provider requires a confirmation.
 */
export function ProviderConnectCard({
  provider,
  variant = 'hub'
}: {
  provider: ProviderDescriptor
  variant?: 'hub' | 'detail'
}): React.JSX.Element {
  const t = useT()
  const { formatDate } = useFormat()
  const pushToast = useAppStore((state) => state.pushToast)
  const conn = useProviderConnection(provider)
  const status = conn.status
  const phase = conn.phase
  const meta = getCliProviderMeta(provider.id)
  const providerName = providerLabel(provider, t as never)
  const providerDesc = providerDescription(provider, t as never)
  const cliName = cliDisplayName(provider, providerName)
  const isCli = provider.kind === 'cli'
  const isDemo = provider.kind === 'demo'
  const isByok = provider.kind === 'turn' || provider.kind === 'realtime'
  const [checking, setChecking] = useState(false)
  const [activating, setActivating] = useState(false)
  const [confirmUnverified, setConfirmUnverified] = useState(false)
  const [keyOpen, setKeyOpen] = useState(false)
  const [keyDraft, setKeyDraft] = useState('')
  const [keyBusy, setKeyBusy] = useState(false)
  const [lastWarnings, setLastWarnings] = useState<Array<string | SettingsWarning>>([])
  const [keyFailure, setKeyFailure] = useState<ApiKeySaveResult['reason'] | undefined>(undefined)

  useEffect(() => {
    setKeyOpen(false)
    setKeyDraft('')
    setLastWarnings([])
    setKeyFailure(undefined)
    setConfirmUnverified(false)
  }, [provider.id])

  const detail = detailTextFor(status, t as never)
  const installCommand = meta?.installCommand
  const loginCommand =
    (typeof status?.detailParams?.loginCommand === 'string' && status.detailParams.loginCommand.trim()) ||
    meta?.loginCommand ||
    ''
  const statusCommand = meta?.statusCommand || status?.diagnostics?.authCommand || ''
  const suggestedPath = status?.diagnostics?.suggestedPath
  const isMissingCli = isCli && phase === 'needs-install'
  const isSignedOut = isCli && phase === 'needs-login'
  const isUnverified = phase === 'unverified'
  const isUnsupported = phase === 'unsupported-version'
  const isUntrusted = isCli && status?.diagnostics?.errorCode === 'CLI_UNTRUSTED_PATH'
  const isKeyRejected = isByok && !isCli && provider.id !== 'openai-compatible' && phase === 'needs-login'
  const canUse = phase === 'ready'
  const canUseAnyway = phase === 'unverified'
  const needsKeyInput = isByok && provider.id !== 'openai-compatible'
  const authSummary = status?.auth
    ? [status.auth.plan, status.auth.method].filter(Boolean).join(' · ') || status.auth.account
    : undefined
  // A CLI sign-in that ends within a week: say when, before a task fails on it.
  const signInEnds = isCli && status?.auth?.expiresAt ? Date.parse(status.auth.expiresAt) : NaN
  const signInEndsSoon = signInEnds - Date.now() < 7 * 24 * 60 * 60 * 1000

  const runCheck = async (): Promise<void> => {
    setChecking(true)
    try {
      await conn.check()
    } finally {
      setChecking(false)
    }
  }

  const useProvider = async (): Promise<void> => {
    setActivating(true)
    try {
      await conn.activate()
      setConfirmUnverified(false)
      pushToast(t('providers', 'providerActivatedToast', { provider: cliName }), 'success')
    } finally {
      setActivating(false)
    }
  }

  const saveKey = async (): Promise<void> => {
    const value = keyDraft.trim()
    if (!value) return
    setKeyBusy(true)
    setKeyFailure(undefined)
    try {
      const outcome = await conn.saveKey(value)
      setLastWarnings(outcome.warnings)
      if (outcome.apiKey && !outcome.apiKey.saved) {
        setKeyFailure(outcome.apiKey.reason ?? 'secure-storage-unavailable')
        pushToast(t('providers', 'keySaveFailedToast'), 'error')
        return
      }
      setKeyDraft('')
      setKeyOpen(false)
      pushToast(t('providers', 'keySavedToast'), 'success')
      await conn.check()
    } finally {
      setKeyBusy(false)
    }
  }

  const useSuggestedPath = async (): Promise<void> => {
    if (!suggestedPath) return
    setChecking(true)
    try {
      await conn.saveEntry({ cliPath: suggestedPath })
      await conn.check()
    } finally {
      setChecking(false)
    }
  }

  const warningsText = lastWarnings
    .map((warning) => warningMessageFor(warning, t as never))
    .filter((message) => message.length > 0)

  const diagnosticsNode = status?.diagnostics ? (
    <ProviderDiagnosticsPanel provider={provider} status={status} defaultOpen={variant === 'detail'} />
  ) : null

  const commandBox =
    isMissingCli && installCommand ? (
      <div className="connect-command">
        <div className="connect-command-head">{t('providers', 'installCommandLabel')}</div>
        <div className="connect-command-row">
          <code data-testid={`connect-command-${provider.id}`} tabIndex={0}>
            {installCommand}
          </code>
          <CopyButton
            text={installCommand}
            label={t('providers', 'copyInstallCommand')}
            compact
            testId={`connect-copy-${provider.id}`}
          />
        </div>
      </div>
    ) : (isSignedOut || signInEndsSoon) && loginCommand ? (
      <div className="connect-command">
        <div className="connect-command-head">{t('providers', 'loginCommandLabel')}</div>
        <div className="connect-command-row">
          <code data-testid={`connect-command-${provider.id}`} tabIndex={0}>
            {loginCommand}
          </code>
          <CopyButton text={loginCommand} label={t('providers', 'copyCommand')} compact testId={`connect-copy-${provider.id}`} />
        </div>
      </div>
    ) : isUnverified && isCli && statusCommand ? (
      <div className="connect-command">
        <div className="connect-command-head">{t('providers', 'statusCommandLabel')}</div>
        <div className="connect-command-row">
          <code data-testid={`connect-command-${provider.id}`} tabIndex={0}>
            {statusCommand}
          </code>
          <CopyButton text={statusCommand} label={t('providers', 'copyCommand')} compact testId={`connect-copy-${provider.id}`} />
        </div>
      </div>
    ) : null

  const headline = (): string => {
    if (isCli) {
      if (isMissingCli) return t('providers', 'cliNotFoundTitle', { cli: cliName })
      if (isSignedOut) return t('providers', 'installedNotSignedIn')
      if (isUnverified) return t('providers', 'cliAuthUnverifiedTitle')
      if (isUnsupported) return t('providers', 'updateRequired', { version: status?.diagnostics?.minVersion ?? meta?.minVersion ?? '' })
      if (isUntrusted) return t('providers', 'cliUntrustedTitle')
      if (phase === 'idle') return t('providers', 'layerUnknown')
      if (phase === 'error') return t('providers', 'checkFailedTitle', { provider: cliName })
    }
    if (isKeyRejected) return t('providers', 'keyRejectedTitle')
    if (isByok && phase === 'error' && status?.detailKey === 'errors.providerRateLimited') {
      return t('providers', 'rateLimitedTitle')
    }
    if (phase === 'unverified' && !isCli) return t('providers', 'unverified')
    if (phase === 'idle') return t('providers', 'layerUnknown')
    if (phase === 'error') return t('providers', 'checkFailedTitle', { provider: providerName })
    return providerName
  }

  const body = status ? detail : providerDesc

  const showUseButton = !conn.isActive && (canUse || canUseAnyway)
  const showInstallActions = isMissingCli
  const showSignedOutActions = isSignedOut
  const showUnverifiedActions = isUnverified && isCli
  const showErrorActions = phase === 'idle' || phase === 'error' || isUnsupported || isUntrusted

  return (
    <div
      className={cx('connect-card', conn.isActive && 'is-active', variant === 'detail' && 'is-detail')}
      data-testid={`provider-connect-card-${provider.id}`}
      data-provider-id={provider.id}
    >
      {variant === 'hub' && (
        <div className="connect-card-head">
          <div className="connect-card-title">
            {isCli ? (
              <IconTerminal2 size={16} aria-hidden="true" />
            ) : (
              <IconPlugConnected size={16} aria-hidden="true" />
            )}
            <strong>{providerName}</strong>
          </div>
          <div className="connect-card-badges">
            {conn.isActive && (
              <Badge size="sm" tone="azure" dot>
                {t('providers', 'selected')}
              </Badge>
            )}
            {status && (
              <Badge size="sm" tone={healthTone(status.health)} dot>
                {healthLabel(status.health, (ns, key, params) => t(ns, key as never, params))}
              </Badge>
            )}
          </div>
        </div>
      )}

      <div className="connect-card-installed">
        {isCli && status?.version && (
          <span className="connect-meta-chip">
            {t('providers', 'installedVersion', { version: status.version })}
          </span>
        )}
        {isCli && authSummary && <span className="connect-meta-chip">{authSummary}</span>}
        {status && variant === 'hub' && (
          <span className="connect-layers" aria-label={t('providers', 'layersTitle')}>
            <StatusDot tone={status.layers.configured ? 'success' : 'neutral'} />
            <span>{t('providers', 'layerConfigured')}</span>
            <StatusDot tone={status.layers.connected ? 'success' : 'neutral'} />
            <span>{t('providers', 'layerConnected')}</span>
            <StatusDot tone={status.layers.authenticated ? 'success' : 'neutral'} />
            <span>{authLayerLabel(status, (ns, key) => t(ns, key as never))}</span>
          </span>
        )}
      </div>

      {phase === 'idle' && !status ? null : (
        <div className="connect-card-status">
          {phase !== 'ready' && (variant !== 'detail' || headline() !== providerName) && (
            <strong>{headline()}</strong>
          )}
          <p>{body}</p>
          {isCli && authSummary && status?.health === 'ready' && (
            <p className="connect-plan-note">{t('providers', 'readyUsesPlan', { account: authSummary })}</p>
          )}
          {signInEndsSoon && (
            <p className="connect-plan-note" data-testid={`connect-signin-ends-${provider.id}`}>
              {t('providers', 'signInEnds', { date: formatDate(signInEnds, { month: 'short', day: 'numeric' }) })}
            </p>
          )}
          {isCli && meta?.subscriptionOnly && (
            <p className="connect-plan-note">{t('providers', 'cliSubscriptionOnly')}</p>
          )}
        </div>
      )}

      {suggestedPath && isMissingCli && (
        <div className="connect-suggestion" role="status">
          <strong>{t('providers', 'foundInLoginShell')}</strong>
          <p>{t('providers', 'foundInLoginShellBody', { path: suggestedPath })}</p>
          <Button size="sm" variant="primary" onClick={() => void useSuggestedPath()} data-testid={`connect-use-path-${provider.id}`}>
            {t('providers', 'useThisPath')}
          </Button>
        </div>
      )}

      {isUnsupported && (
        <p className="connect-warning">
          {t('providers', 'cliVersionRequired', { min: status?.diagnostics?.minVersion ?? meta?.minVersion ?? '' })}
        </p>
      )}
      {isUnverified && isCli && <p className="connect-hint">{t('providers', 'cliAuthUnverifiedBody')}</p>}
      {isMissingCli && <p className="connect-hint">{t('providers', 'cliInstallHint')}</p>}
      {isSignedOut && <p className="connect-hint">{t('providers', 'cliSignInHint')}</p>}

      {commandBox}

      {isByok && status?.authRequired === false && (
        <p className="connect-hint">{t('providers', 'noKeyRequiredHint')}</p>
      )}

      {warningsText.length > 0 && (
        <ul className="connect-warning-list" role="status">
          {warningsText.map((message, index) => (
            <li key={`${message}-${index}`}>{message}</li>
          ))}
        </ul>
      )}

      {needsKeyInput && variant === 'hub' && (
        <div className="connect-key-area">
          {keyOpen ? (
            <div className="connect-key-form">
              <input
                className="fd-text-input"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={t('providers', 'apiKeyPlaceholder')}
                aria-label={t('providers', 'apiKey')}
                value={keyDraft}
                onChange={(event) => setKeyDraft(event.target.value)}
                data-testid={`connect-api-key-${provider.id}`}
              />
              <Button
                size="sm"
                variant="primary"
                icon={<IconKey size={14} aria-hidden="true" />}
                loading={keyBusy}
                disabled={!keyDraft.trim()}
                onClick={() => void saveKey()}
                data-testid={`connect-save-key-${provider.id}`}
              >
                {t('providers', 'saveAndVerify')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setKeyOpen(false)}>
                {t('common', 'cancel')}
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              icon={<IconKey size={14} aria-hidden="true" />}
              onClick={() => setKeyOpen(true)}
              data-testid={`connect-open-key-${provider.id}`}
            >
              {status?.health === 'unauthenticated' ? t('providers', 'replaceKey') : t('providers', 'setupKey')}
            </Button>
          )}
          {keyFailure && (
            <p className="connect-key-error" role="alert" data-testid={`connect-key-error-${provider.id}`}>
              {saveFailureMessage(keyFailure, t)}
            </p>
          )}
        </div>
      )}

      <div className="connect-card-actions">
        {showUseButton && (
          <Button
            size="sm"
            variant="primary"
            icon={<IconCheck size={14} aria-hidden="true" />}
            loading={activating}
            onClick={() => {
              if (canUseAnyway) setConfirmUnverified(true)
              else void useProvider()
            }}
            data-testid={`connect-use-${provider.id}`}
          >
            {canUseAnyway
              ? t('providers', 'useAnyway')
              : t('providers', 'useProviderName', { provider: cliName })}
          </Button>
        )}

        {showSignedOutActions && (
          <Button
            size="sm"
            variant="primary"
            icon={<IconRefresh size={14} aria-hidden="true" />}
            loading={checking}
            onClick={() => void runCheck()}
            data-testid={`connect-check-${provider.id}`}
          >
            {t('providers', 'signedInCheckAgain')}
          </Button>
        )}

        {showInstallActions && (
          <>
            <Button
              size="sm"
              variant="primary"
              icon={<IconRefresh size={14} aria-hidden="true" />}
              loading={checking}
              onClick={() => void runCheck()}
              data-testid={`connect-check-${provider.id}`}
            >
              {t('providers', 'checkAgain')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={<IconFolderOpen size={14} aria-hidden="true" />}
              onClick={() => void conn.browse()}
            >
              {t('providers', 'browse')}
            </Button>
          </>
        )}

        {showUnverifiedActions && (
          <Button
            size="sm"
            variant="primary"
            icon={<IconRefresh size={14} aria-hidden="true" />}
            loading={checking}
            onClick={() => void runCheck()}
            data-testid={`connect-check-${provider.id}`}
          >
            {t('providers', 'checkAgain')}
          </Button>
        )}

        {showErrorActions && (
          <Button
            size="sm"
            variant="primary"
            icon={<IconRefresh size={14} aria-hidden="true" />}
            loading={checking}
            onClick={() => void runCheck()}
            data-testid={`connect-check-${provider.id}`}
          >
            {phase === 'idle' ? t('providers', 'check') : t('providers', 'checkAgain')}
          </Button>
        )}

        {isDemo && !conn.isActive && !showUseButton && (
          <Button
            size="sm"
            variant="primary"
            loading={activating}
            onClick={() => void useProvider()}
            data-testid={`connect-use-${provider.id}`}
          >
            {t('providers', 'useProviderName', { provider: providerName })}
          </Button>
        )}

        {isByok && phase === 'ready' && conn.isActive && (
          <span className="connect-connected">
            <IconCheck size={14} aria-hidden="true" /> {t('providers', 'connected')}
          </span>
        )}

        {(!provider.docsUrl || variant !== 'detail') && meta?.docsUrl && (isMissingCli || isUnsupported || isUntrusted) && (
          <a className="provider-docs-link" href={meta.docsUrl} target="_blank" rel="noreferrer">
            <IconExternalLink size={14} aria-hidden="true" /> {t('providers', 'docsLink')}
          </a>
        )}

        {diagnosticsNode && <span className="connect-details-link">{diagnosticsNode}</span>}
      </div>

      {confirmUnverified && (
        <div className="connect-confirm" role="alertdialog" aria-label={t('providers', 'useAnywayTitle')}>
          <strong>
            <IconAlertTriangle size={14} aria-hidden="true" /> {t('providers', 'useAnywayTitle')}
          </strong>
          <p>{t('providers', 'useAnywayBody', { provider: providerName })}</p>
          <div className="input-row">
            <Button size="sm" variant="primary" loading={activating} onClick={() => void useProvider()} data-testid={`connect-use-anyway-confirm-${provider.id}`}>
              {t('providers', 'useAnywayConfirm')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmUnverified(false)}>
              {t('common', 'cancel')}
            </Button>
          </div>
        </div>
      )}

      {variant !== 'detail' && !meta?.docsUrl && provider.docsUrl && phase !== 'ready' && (
        <a className="provider-docs-link" href={provider.docsUrl} target="_blank" rel="noreferrer">
          <IconExternalLink size={14} aria-hidden="true" /> {t('providers', 'docsLink')}
        </a>
      )}
    </div>
  )
}

export type { ConnectTranslate }
