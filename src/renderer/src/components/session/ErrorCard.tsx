import {
  IconAlertTriangle,
  IconCircleCheck,
  IconRotateClockwise,
  IconStethoscope,
  IconTool
} from '@tabler/icons-react'
import { useState } from 'react'
import { translate, useI18n } from '../../i18n'
import { useAppStore } from '../../store/app-store'
import { useSetupStore } from '../../store/setup-store'
import { Button } from '../ui'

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
  const runDoctorV2 = useSetupStore((state) => state.runDoctorV2)
  const fallbackProviderId = useAppStore((state) => state.settings?.providerId)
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
  const title = !recoverable
    ? t('session', 'errorFatalTitle')
    : code === 'provider-timeout'
      ? t('session', 'errorTimeoutTitle')
      : t('session', 'errorRecoverableTitle')

  if (resolved) {
    return (
      <div className="error-card error-card-resolved" role="status" data-testid="error-card-resolved">
        <div className="error-card-head">
          <span className="error-card-icon" aria-hidden="true">
            <IconCircleCheck size={16} />
          </span>
          <strong className="error-card-title">{t('session', 'errorResolved')}</strong>
        </div>
        <p className="error-card-message">{localizedMessage}</p>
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
      <div className="error-card-head">
        <span className="error-card-icon" aria-hidden="true">
          <IconAlertTriangle size={16} />
        </span>
        <strong className="error-card-title">{title}</strong>
        {code && (
          <code className="error-card-code" data-testid="error-card-code">
            {code}
          </code>
        )}
      </div>
      <p className="error-card-message">{localizedMessage}</p>
      <div className="error-card-actions">
        {recoverable && (
          <Button
            variant="primary"
            size="sm"
            className="error-card-btn"
            icon={<IconRotateClockwise size={14} aria-hidden="true" />}
            onClick={retry}
            data-testid="error-retry"
          >
            {t('session', 'errorRetry')}
          </Button>
        )}
        {code && code.startsWith('provider') && (
          <Button
            variant="secondary"
            size="sm"
            className="error-card-btn"
            icon={<IconTool size={14} aria-hidden="true" />}
            onClick={() => openProvider(activeProviderId ?? fallbackProviderId)}
            data-testid="error-open-provider"
          >
            {t('session', 'errorProviderSettings')}
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          className="error-card-btn"
          icon={<IconTool size={14} aria-hidden="true" />}
          onClick={() => setScreen('settings')}
        >
          {t('session', 'errorSettings')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="error-card-btn"
          icon={<IconStethoscope size={14} aria-hidden="true" />}
          onClick={() => {
            setScreen('doctor')
            void runDoctorV2()
          }}
        >
          {t('session', 'errorDoctor')}
        </Button>
      </div>
    </div>
  )
}
