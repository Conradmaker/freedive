import { IconAlertTriangle, IconRotateClockwise } from '@tabler/icons-react'
import { useState } from 'react'
import { useOptionalT } from '../../i18n'
import { useAppStore } from '../../store/app-store'
import { useSetupStore } from '../../store/setup-store'
import { Button } from '../ui'
import { errorKey, localizeActivitySummary, inTwo } from '../../lib/session-text'
import { openSettings } from '../../store/settings-section'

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
  const [open, setOpen] = useState(false)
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
  // A cause we know is said at once; for one we do not, a plain line comes before the engine's own words.
  const title = budget
    ? localizeActivitySummary(message, 'error', (key, params) => t('session', key, params))
    : excludedApp
      ? t('session', 'errorExcludedTitle', { app: excludedApp })
      : codeKey
        ? localizedMessage
        : t('session', recoverable ? 'errorRecoverableTitle' : 'errorFatalTitle')
  // The provider or its model went wrong: the fix is in Providers.
  const aboutModel = code?.startsWith('provider') || code === 'invalid-plan'
  // The plain cause replaces the provider's own words; keep those, quietly, for whoever needs to dig in.
  const raw = codeKey && aboutModel ? message : undefined

  if (resolved) {
    return (
      <section className="done" role="status" data-testid="error-card-resolved">
        <p className="done-verdict">
          <IconRotateClockwise size={16} aria-hidden="true" />
          <span>{t('session', 'errorResolved')}</span>
        </p>
        <p className="done-note">{title}</p>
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

  // affectUI AI Chat / Fix Connection (Clean): what is wrong, one quiet line on what helps, one black button. The
  // engine's own words are behind Details, for whoever has to dig in.
  const buttons = [
    recoverable && { key: budget ? 'errorContinue' : 'errorRetry', icon: <IconRotateClockwise size={16} />, run: retry, testId: 'error-retry' },
    aboutModel
      ? { key: 'errorProviderSettings', run: () => openProvider(activeProviderId ?? fallbackProviderId), testId: 'error-open-provider' }
      : { key: 'errorSettings', run: () => (section ? openSettings(section) : setScreen('settings')) },
    !section && {
      key: 'errorDoctor',
      run: () => {
        setScreen('doctor')
        void runDoctorV2()
      }
    }
  ].filter((button) => button !== false && button !== undefined)
  const [cause, help] = title === localizedMessage ? inTwo(title) : [title, localizedMessage]
  const words = (raw || code) && !section

  return (
    <section className="fault" role="alert" data-testid="error-card">
      <p className="fault-cause">
        <IconAlertTriangle size={16} aria-hidden="true" />
        <span>{cause}</span>
      </p>
      {help && <p className="fault-help">{help}</p>}
      <div className="fault-actions">
        {buttons.map(({ key, icon, run, testId }, index) => (
          <Button key={key} size="sm" variant={index === 0 ? 'primary' : 'secondary'} icon={icon} onClick={run} data-testid={testId}>
            {t('session', key)}
          </Button>
        ))}
        {words && (
          <Button size="sm" variant="ghost" className="fault-more" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="error-details">
            {t('providers', 'details')}
          </Button>
        )}
      </div>
      {words && (
        <p className="fault-words" hidden={!open}>
          {raw && <span data-testid="error-card-raw">{raw}</span>}
          {code && <code data-testid="error-card-code">{code}</code>}
        </p>
      )}
    </section>
  )
}
