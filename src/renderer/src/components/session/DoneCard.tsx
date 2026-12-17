import { IconArrowUpRight, IconBookmark, IconCheck, IconLayoutSidebarRight, IconPlus } from '@tabler/icons-react'
import { useState } from 'react'
import type { SessionDoneVerification } from '@shared/events'
import { translate, useI18n } from '../../i18n'
import { formatElapsed } from '../../lib/format'
import { localizeSessionText } from '../../lib/session-text'
import { Button } from '../ui'

const VERIFICATION_KEY: Record<SessionDoneVerification, string> = {
  verified: 'doneVerified',
  unverified: 'doneUnverified',
  asked: 'doneAsked',
  stopped: 'doneStopped'
}

// The verdict answers "Did it work?" first; what the agent did comes second
// (heyrico: users want to know whether they can trust it, not read it all).
const VERDICT_KEY: Record<SessionDoneVerification, string> = {
  verified: 'doneSummaryVerified',
  unverified: 'doneSummaryUnverified',
  asked: 'doneSummaryAsked',
  stopped: 'doneSummaryStopped'
}

function useOptionalSessionT(): (key: string, params?: Record<string, string | number>) => string {
  const i18n = ((): ReturnType<typeof useI18n> | null => {
    try {
      return useI18n()
    } catch {
      return null
    }
  })()
  return (key, params) =>
    i18n ? i18n.t('session' as never, key as never, params) : translate('en', 'session', key, params ?? {})
}

export function DoneCard({
  text,
  verification,
  elapsedMs,
  onNewSession,
  onOpenInspector,
  onFocusComposer,
  correction,
  onRemember
}: {
  text: string
  verification?: SessionDoneVerification
  elapsedMs?: number
  onNewSession?: () => void
  onOpenInspector?: () => void
  onFocusComposer?: () => void
  correction?: string
  onRemember?: (text: string) => void
}): React.JSX.Element {
  const t = useOptionalSessionT()
  const detail = localizeSessionText(text, t) || t('completionSummary')
  const label = verification ? t(VERIFICATION_KEY[verification]) : t('headerDone')
  const verdict = verification ? t(VERDICT_KEY[verification]) : t('doneSummaryDone')
  const [remembered, setRemembered] = useState(false)

  return (
    <section className="done-card" data-testid="done-card" aria-label={label}>
      <div className="done-head">
        <span className="done-question">{t('doneQuestion')}</span>
        {typeof elapsedMs === 'number' && elapsedMs >= 1000 && (
          <span className="done-elapsed">{formatElapsed(elapsedMs)}</span>
        )}
      </div>
      <h3 className="done-title">{verdict}</h3>
      <p className="done-summary" data-testid="completion-summary">
        {detail}
      </p>
      {correction && onRemember && (
        <div className="done-remember" data-testid="done-remember">
          <span className="done-remember-text">
            {t('doneRememberPrompt')} <q>{correction}</q>
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={remembered}
            icon={remembered ? <IconCheck size={13} aria-hidden="true" /> : <IconBookmark size={13} aria-hidden="true" />}
            onClick={() => {
              onRemember(correction)
              setRemembered(true)
            }}
          >
            {remembered ? t('doneRemembered') : t('doneRemember')}
          </Button>
        </div>
      )}
      <div className="done-actions">
        <Button
          variant="primary"
          size="md"
          icon={<IconPlus size={14} aria-hidden="true" />}
          onClick={() => onNewSession?.()}
        >
          {t('newSession')}
        </Button>
        <Button
          variant="ghost"
          size="md"
          icon={<IconLayoutSidebarRight size={14} aria-hidden="true" />}
          onClick={() => onOpenInspector?.()}
        >
          {t('viewInInspector')}
        </Button>
        <Button
          variant="ghost"
          size="md"
          icon={<IconArrowUpRight size={14} aria-hidden="true" />}
          onClick={() => onFocusComposer?.()}
        >
          {t('sendNextInstruction')}
        </Button>
      </div>
    </section>
  )
}
