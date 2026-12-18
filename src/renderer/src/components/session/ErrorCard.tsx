import {
  IconAlertTriangle,
  IconCircleCheck,
  IconRotateClockwise,
  IconSettings,
  IconStethoscope,
  IconTool
} from '@tabler/icons-react'
import { useState } from 'react'
import { translate, useI18n } from '../../i18n'
import { useAppStore } from '../../store/app-store'
import { useSetupStore } from '../../store/setup-store'
import { cx } from '../ui'
import { errorKey } from '../../lib/session-text'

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
  const codeKey = errorKey(message, code)
  const localizedMessage = codeKey ? t('errors', codeKey) : message
  const title = !recoverable
    ? t('session', 'errorFatalTitle')
    : code === 'provider-timeout'
      ? t('session', 'errorTimeoutTitle')
      : t('session', 'errorRecoverableTitle')

  if (resolved) {
    return (
      <section className="done" role="status" data-testid="error-card-resolved" data-verification="verified">
        <p className="done-verdict">
          <IconCircleCheck size={16} aria-hidden="true" />
          {t('session', 'errorResolved')}
        </p>
        <p className="done-summary">{localizedMessage}</p>
      </section>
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

  // Same plain answer as a finished run (affectUI AI Chat / Agents), with a red alert and next steps as chips.
  const chips = [
    recoverable && { key: 'errorRetry', icon: <IconRotateClockwise size={16} />, run: retry, testId: 'error-retry' },
    code?.startsWith('provider') && {
      key: 'errorProviderSettings',
      icon: <IconTool size={16} />,
      run: () => openProvider(activeProviderId ?? fallbackProviderId),
      testId: 'error-open-provider'
    },
    { key: 'errorSettings', icon: <IconSettings size={16} />, run: () => setScreen('settings') },
    {
      key: 'errorDoctor',
      icon: <IconStethoscope size={16} />,
      run: () => {
        setScreen('doctor')
        void runDoctorV2()
      }
    }
  ].filter((chip) => chip !== false && chip !== undefined)

  return (
    <section className="done is-error" role="alert" data-testid="error-card">
      <p className="done-verdict">
        <IconAlertTriangle size={16} aria-hidden="true" />
        {title}
        {code && (
          <code className="done-code" data-testid="error-card-code">
            {code}
          </code>
        )}
      </p>
      <p className="done-summary">{localizedMessage}</p>
      <div className="done-actions">
        {chips.map(({ key, icon, run, testId }, index) => (
          <button key={key} type="button" className={cx('done-chip', index === 0 && 'is-primary')} onClick={run} data-testid={testId}>
            {icon}
            <span>{t('session', key)}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
