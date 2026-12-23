import { IconChevronDown, IconCopy } from '@tabler/icons-react'
import { getCliProviderMeta } from '@shared/cli-providers'
import type { ProviderDescriptor } from '@shared/provider'
import type { ProviderStatusV2 } from '@shared/provider-status'
import { useMemo, useState } from 'react'
import { useProviderConnection } from '../hooks/useProviderConnection'
import { useFormat, useT } from '../i18n'
import { detailTextFor, providerDescription, providerLabel, shortProviderLabel } from '../lib/provider-ui'
import { useAppStore } from '../store/app-store'
import { Button, cx } from './ui'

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

function ProviderDiagnosticsPanel({
  provider,
  status
}: {
  provider: ProviderDescriptor
  status: ProviderStatusV2 | undefined
}): React.JSX.Element {
  const t = useT()
  const [open, setOpen] = useState(false)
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

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/**
 * How one provider stands and the next thing to do about it: use it, install it, sign in, check again. Only the
 * explicit Use changes the active provider, and an unverified one asks first. Keys and paths have their own fields.
 */
export function ProviderConnectCard({ provider }: { provider: ProviderDescriptor }): React.JSX.Element | null {
  const t = useT()
  const { formatDate } = useFormat()
  const pushToast = useAppStore((state) => state.pushToast)
  const conn = useProviderConnection(provider)
  const { status, phase } = conn
  const meta = getCliProviderMeta(provider.id)
  const name = shortProviderLabel(provider, t as never)
  const cliName = meta?.cliName ?? providerLabel(provider, t as never)
  const isCli = provider.kind === 'cli'
  const [checking, setChecking] = useState(false)
  const [activating, setActivating] = useState(false)
  const [confirmUnverified, setConfirmUnverified] = useState(false)

  const isMissingCli = isCli && phase === 'needs-install'
  const isSignedOut = isCli && phase === 'needs-login'
  const isUnverified = phase === 'unverified'
  const isUnsupported = phase === 'unsupported-version'
  const isReady = phase === 'ready'
  const minVersion = status?.diagnostics?.minVersion ?? meta?.minVersion ?? ''
  const suggestedPath = isMissingCli ? status?.diagnostics?.suggestedPath : undefined
  const account = status?.auth ? [status.auth.plan, status.auth.method].filter(Boolean).join(' · ') || status.auth.account : undefined
  // A CLI sign-in that ends within a week: say when, before a task fails on it.
  const signInEnds = isCli && status?.auth?.expiresAt ? Date.parse(status.auth.expiresAt) : NaN
  const signInEndsSoon = signInEnds - Date.now() < WEEK_MS

  const checkAfter = async (first?: Promise<unknown>): Promise<void> => {
    setChecking(true)
    try {
      await first
      await conn.check()
    } finally {
      setChecking(false)
    }
  }

  const activate = async (): Promise<void> => {
    setActivating(true)
    try {
      await conn.activate()
      setConfirmUnverified(false)
      pushToast(t('providers', 'providerActivatedToast', { provider: name }), 'success')
    } finally {
      setActivating(false)
    }
  }

  const title = ((): string | undefined => {
    if (isReady || phase === 'idle' || phase === 'checking' || phase === 'not-configured') return undefined
    if (isMissingCli) return t('providers', 'cliNotFoundTitle', { cli: cliName })
    if (isUnsupported) return t('providers', 'updateRequired', { version: minVersion })
    if (isCli && status?.diagnostics?.errorCode === 'CLI_UNTRUSTED_PATH') return t('providers', 'cliUntrustedTitle')
    if (isSignedOut) return t('providers', 'installedNotSignedIn')
    if (isUnverified) return t('providers', 'unverified')
    if (phase === 'needs-login') return t('providers', 'keyRejectedTitle')
    if (status?.detailKey === 'errors.providerRateLimited') return t('providers', 'rateLimitedTitle')
    return t('providers', 'checkFailedTitle', { provider: name })
  })()

  // One line: what to do about it, else what went wrong, else what it is.
  const line = ((): string => {
    if (phase === 'idle' && isCli) return t('providers', 'layerUnknown')
    if (isMissingCli) return t('providers', 'cliInstallHint')
    if (isSignedOut) return t('providers', 'cliSignInHint')
    if (isUnverified && isCli) return t('providers', 'cliAuthUnverifiedBody')
    if (isUnsupported) return t('providers', 'cliVersionRequired', { min: minVersion })
    if (isReady && signInEndsSoon) return t('providers', 'signInEnds', { date: formatDate(signInEnds, { month: 'short', day: 'numeric' }) })
    if (isReady && account) return t('providers', 'readyUsesPlan', { account })
    if (isReady && status?.authRequired === false) return t('providers', 'noKeyRequired')
    return (title || status?.detailKey === 'errors.compatibleModelMissing' ? detailTextFor(status, t as never) : '') || providerDescription(provider, t as never)
  })()

  const loginCommand =
    (typeof status?.detailParams?.loginCommand === 'string' && status.detailParams.loginCommand.trim()) || meta?.loginCommand
  const command = isMissingCli
    ? { text: meta?.installCommand, label: t('providers', 'installCommandLabel') }
    : isSignedOut || (isReady && signInEndsSoon)
      ? { text: loginCommand, label: t('providers', 'loginCommandLabel') }
      : isUnverified && isCli
        ? { text: meta?.statusCommand || status?.diagnostics?.authCommand, label: t('providers', 'statusCommandLabel') }
        : undefined

  // The chosen model is gone from this server: the list below has the others.
  const modelMissing = status?.detailKey === 'errors.compatibleModelMissing'
  // Nothing to say beyond the dialog's own head: a missing key is asked for by its field.
  if ((phase === 'not-configured' && !modelMissing) || (phase === 'idle' && !isCli && provider.kind !== 'demo')) return null

  const canUse = !conn.isActive && (isReady || isUnverified || provider.kind === 'demo')
  // A missing key is asked for by its field below; checking again would only repeat that.
  const canCheck = !isReady && !modelMissing && provider.kind !== 'demo'

  return (
    <div className={cx('connect-card', !title && 'is-line')} data-testid={`provider-connect-card-${provider.id}`} data-provider-id={provider.id}>
      <div className="connect-text">
        {title && <strong>{title}</strong>}
        <p data-testid={isReady && signInEndsSoon ? `connect-signin-ends-${provider.id}` : undefined}>{line}</p>
      </div>

      {command?.text && (
        <div className="connect-command">
          <code data-testid={`connect-command-${provider.id}`} tabIndex={0} aria-label={command.label}>
            {command.text}
          </code>
          <CopyButton text={command.text} label={t('providers', 'copyCommand')} compact testId={`connect-copy-${provider.id}`} />
        </div>
      )}

      {suggestedPath && (
        <div className="connect-found" role="status">
          <p>{t('providers', 'foundInLoginShellBody', { path: suggestedPath })}</p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void checkAfter(conn.saveEntry({ cliPath: suggestedPath }))}
            data-testid={`connect-use-path-${provider.id}`}
          >
            {t('providers', 'useThisPath')}
          </Button>
        </div>
      )}

      {confirmUnverified ? (
        <div className="connect-confirm" role="alertdialog" aria-label={t('providers', 'useAnywayTitle')}>
          <strong>{t('providers', 'useAnywayTitle')}</strong>
          <p>{t('providers', 'useAnywayBody', { provider: name })}</p>
          <div className="connect-actions">
            <Button size="sm" variant="primary" loading={activating} onClick={() => void activate()} data-testid={`connect-use-anyway-confirm-${provider.id}`}>
              {t('providers', 'useAnywayConfirm')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmUnverified(false)}>
              {t('common', 'cancel')}
            </Button>
          </div>
        </div>
      ) : (
        (canUse || canCheck) && (
          <div className="connect-actions">
            {canCheck && (
              <Button size="sm" variant="primary" loading={checking} onClick={() => void checkAfter()} data-testid={`connect-check-${provider.id}`}>
                {isSignedOut ? t('providers', 'signedInCheckAgain') : t('providers', phase === 'idle' ? 'check' : 'checkAgain')}
              </Button>
            )}
            {canUse && (
              <Button
                size="sm"
                variant={isUnverified ? 'secondary' : 'primary'}
                loading={activating}
                onClick={() => (isUnverified ? setConfirmUnverified(true) : void activate())}
                data-testid={`connect-use-${provider.id}`}
              >
                {isUnverified ? t('providers', 'useAnyway') : t('providers', 'useProviderName', { provider: name })}
              </Button>
            )}
          </div>
        )
      )}

      {title && status?.diagnostics && <ProviderDiagnosticsPanel provider={provider} status={status} />}
    </div>
  )
}
