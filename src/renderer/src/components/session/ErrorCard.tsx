import { IconAlertTriangle, IconCircleCheck, IconRotateClockwise, IconStethoscope, IconTool } from '@tabler/icons-react'
import { useState } from 'react'
import { translate, useI18n } from '../../i18n'
import { useAppStore } from '../../store/app-store'
import { useSetupStore } from '../../store/setup-store'

const ERROR_CODE_KEY: Record<string, string> = {
  stuck: 'stuck'
}

/** Only remap the engine/studio default text; custom provider messages stay verbatim. */
const PROVIDER_TIMEOUT_MESSAGE =
  'The provider did not respond within 30 seconds. Your screen was not captured again.'

export function ErrorCard({
  message,
  code,
  recoverable
}: {
  message: string
  code?: string
  recoverable?: boolean
}): React.JSX.Element {
  const i18n = ((): ReturnType<typeof useI18n> | null => {
    try {
      return useI18n()
    } catch {
      return null
    }
  })()
  const t = (ns: 'session' | 'common' | 'errors', key: string, params?: Record<string, string | number>): string =>
    i18n ? i18n.t(ns as never, key as never, params) : translate('en', ns, key, params ?? {})
  const setScreen = useAppStore((state) => state.setScreen)
  const openProvider = useAppStore((state) => state.openProvider)
  const activeProviderId = useSetupStore((state) => state.settingsV2?.providerId)
  const fallbackProviderId = useAppStore((state) => state.settings?.providerId)
  const runDoctor = useAppStore((state) => state.runDoctor)
  const sendText = useAppStore((state) => state.sendText)
  const timeline = useAppStore((state) => state.timeline)
  const [resolved, setResolved] = useState(false)
  const lastUser = [...timeline].reverse().find((entry) => entry.kind === 'user')
  const codeKey =
    code === 'provider-timeout'
      ? message === PROVIDER_TIMEOUT_MESSAGE
        ? 'providerTimeout'
        : undefined
      : code
        ? ERROR_CODE_KEY[code]
        : undefined
  const localizedMessage = codeKey ? t('errors', codeKey) : message

  if (resolved) {
    return (
      <div className="error-card error-card-resolved" role="status" data-testid="error-card-resolved">
        <span className="error-card-icon" aria-hidden="true">
          <IconCircleCheck size={16} stroke={1.9} />
        </span>
        <div className="error-card-main">
          <strong>{t('session', 'errorResolved')}</strong>
          <p>{localizedMessage}</p>
        </div>
      </div>
    )
  }

  const retry = (): void => {
    const prompt =
      lastUser && lastUser.kind === 'user' ? lastUser.text : t('session', 'retryTaskPrompt')
    // Mark this card resolved and collapse it before the retry turn starts
    // (D-12); the retry prompt must read like user input, not a UI label.
    setResolved(true)
    void sendText(prompt)
  }

  return (
    <div className="error-card" role="alert" data-testid="error-card">
      <span className="error-card-icon" aria-hidden="true">
        <IconAlertTriangle size={16} stroke={1.9} />
      </span>
      <div className="error-card-main">
        <strong>{recoverable ? t('session', 'errorRecoverable') : t('session', 'errorTitle')}</strong>
        <p>{localizedMessage}</p>
        {code && <code className="error-card-code">{code}</code>}
        <div className="error-card-actions">
          {recoverable && (
            <button type="button" className="error-card-btn is-primary" onClick={retry} data-testid="error-retry">
              <IconRotateClockwise size={13} stroke={2} aria-hidden="true" />
              {t('session', 'errorRetry')}
            </button>
          )}
          {code && code.startsWith('provider') && (
            <button
              type="button"
              className="error-card-btn is-primary"
              onClick={() => openProvider(activeProviderId ?? fallbackProviderId)}
              data-testid="error-open-provider"
            >
              <IconTool size={13} stroke={1.9} aria-hidden="true" />
              {t('session', 'errorProviderSettings')}
            </button>
          )}
          <button type="button" className="error-card-btn" onClick={() => setScreen('settings')}>
            <IconTool size={13} stroke={1.9} aria-hidden="true" />
            {t('session', 'errorSettings')}
          </button>
          <button
            type="button"
            className="error-card-btn"
            onClick={() => {
              setScreen('doctor')
              void runDoctor()
            }}
          >
            <IconStethoscope size={13} stroke={1.9} aria-hidden="true" />
            {t('session', 'errorDoctor')}
          </button>
        </div>
      </div>
    </div>
  )
}
