import {
  IconAlertTriangle,
  IconCircleCheck,
  IconRotateClockwise,
  IconSettings,
  IconStethoscope,
  IconTool
} from '@tabler/icons-react'
import { useState } from 'react'
import { useOptionalT } from '../../i18n'
import { useAppStore } from '../../store/app-store'
import { useSetupStore } from '../../store/setup-store'
import { cx } from '../ui'
import { errorKey, localizeActivitySummary } from '../../lib/session-text'
import { openSettings } from '../../screens/SettingsScreen'

export function ErrorCard({
  message,
  code,
  recoverable
}: {
  message: string
  code?: string
  recoverable?: boolean
}): React.JSX.Element {
  const t = useOptionalT()
  const setScreen = useAppStore((state) => state.setScreen)
  const openProvider = useAppStore((state) => state.openProvider)
  const activeProviderId = useSetupStore((state) => state.settingsV2?.providerId)
  const runDoctorV2 = useSetupStore((state) => state.runDoctorV2)
  const fallbackProviderId = useAppStore((state) => state.settings?.providerId)
  const sendText = useAppStore((state) => state.sendText)
  const timeline = useAppStore((state) => state.timeline)
  const [resolved, setResolved] = useState(false)
  const lastUser = [...timeline].reverse().find((entry) => entry.kind === 'user')
  const codeKey = errorKey(code)
  // A spent budget or an excluded app is a setting at work, not a fault: name it, say what to do next,
  // and let Settings open the section that changes it.
  const budget = code === 'budget-exceeded'
  const excludedApp = code === 'excluded-app' ? /^Paused: "(.+)" is in Excluded apps\./.exec(message)?.[1] : undefined
  const section = budget ? 'safety' : excludedApp ? 'privacy' : undefined
  const localizedMessage = budget
    ? t('session', 'errorBudgetNext')
    : excludedApp
      ? t('session', 'errorExcludedNext')
      : codeKey
        ? t('errors', codeKey)
        : message
  const title = budget
    ? localizeActivitySummary(message, 'error', (key, params) => t('session', key, params))
    : excludedApp
      ? t('session', 'errorExcludedTitle', { app: excludedApp })
      : !recoverable
        ? t('session', 'errorFatalTitle')
        : t('session', 'errorRecoverableTitle')
  // The provider or its model went wrong: the fix is in Providers.
  const aboutModel = code?.startsWith('provider') || code === 'invalid-plan'
  // The plain cause replaces the provider's own words; keep those, quietly, for whoever needs to dig in.
  const raw = codeKey && aboutModel ? message : undefined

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

  // Same plain answer as a finished run (affectUI AI Chat / Agents), with a red alert and next steps as chips:
  // retry, then where to fix it (the provider when it was the provider, else settings), then Doctor for real faults.
  const chips = [
    recoverable && { key: budget ? 'errorContinue' : 'errorRetry', icon: <IconRotateClockwise size={16} />, run: retry, testId: 'error-retry' },
    aboutModel
      ? {
          key: 'errorProviderSettings',
          icon: <IconTool size={16} />,
          run: () => openProvider(activeProviderId ?? fallbackProviderId),
          testId: 'error-open-provider'
        }
      : { key: 'errorSettings', icon: <IconSettings size={16} />, run: () => (section ? openSettings(section) : setScreen('settings')) },
    !section && {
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
      {raw && (
        <p className="done-raw" data-testid="error-card-raw">
          {raw}
        </p>
      )}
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
