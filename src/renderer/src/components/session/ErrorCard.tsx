import { IconAlertTriangle, IconRotateClockwise, IconStethoscope, IconTool } from '@tabler/icons-react'
import { translate } from '../../i18n'
import { useAppStore } from '../../store/app-store'

function t(ns: 'session' | 'common', key: string): string {
  return translate('en', ns, key)
}

export function ErrorCard({
  message,
  code,
  recoverable
}: {
  message: string
  code?: string
  recoverable?: boolean
}): React.JSX.Element {
  const setScreen = useAppStore((state) => state.setScreen)
  const openProvider = useAppStore((state) => state.openProvider)
  const activeProviderId = useAppStore((state) => state.settings?.providerId)
  const runDoctor = useAppStore((state) => state.runDoctor)
  const sendText = useAppStore((state) => state.sendText)
  const timeline = useAppStore((state) => state.timeline)
  const lastUser = [...timeline].reverse().find((entry) => entry.kind === 'user')

  return (
    <div className="error-card" role="alert" data-testid="error-card">
      <span className="error-card-icon" aria-hidden="true">
        <IconAlertTriangle size={16} stroke={1.9} />
      </span>
      <div className="error-card-main">
        <strong>{recoverable ? t('session', 'errorRecoverable') : t('session', 'errorTitle')}</strong>
        <p>{message}</p>
        {code && <code className="error-card-code">{code}</code>}
        <div className="error-card-actions">
          {recoverable && (
            <button
              type="button"
              className="error-card-btn is-primary"
              onClick={() => void sendText(lastUser && lastUser.kind === 'user' ? lastUser.text : t('session', 'retryLastTask'))}
            >
              <IconRotateClockwise size={13} stroke={2} aria-hidden="true" />
              {t('session', 'errorRetry')}
            </button>
          )}
          {code && code.startsWith('provider') && (
            <button
              type="button"
              className="error-card-btn is-primary"
              onClick={() => openProvider(activeProviderId)}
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
