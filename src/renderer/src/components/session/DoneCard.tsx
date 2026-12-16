import {
  IconAlertTriangle,
  IconArrowUpRight,
  IconCheck,
  IconCircleCheck,
  IconLayoutSidebarRight,
  IconMessageCircle,
  IconPlayerStop,
  IconPlus
} from '@tabler/icons-react'
import type { SessionDoneVerification } from '@shared/events'
import { translate, useI18n } from '../../i18n'
import { formatElapsed } from '../../lib/format'
import { localizeSessionText } from '../../lib/session-text'
import { Badge, Button, cx } from '../ui'

const VERIFICATION_KEY: Record<SessionDoneVerification, string> = {
  verified: 'doneVerified',
  unverified: 'doneUnverified',
  asked: 'doneAsked',
  stopped: 'doneStopped'
}

const VERIFICATION_TONE: Record<SessionDoneVerification, 'success' | 'warning' | 'neutral'> = {
  verified: 'success',
  unverified: 'warning',
  asked: 'warning',
  stopped: 'neutral'
}

const SUMMARY_KEY: Record<SessionDoneVerification, string> = {
  verified: 'doneSummaryVerified',
  unverified: 'doneSummaryUnverified',
  asked: 'doneSummaryAsked',
  stopped: 'doneSummaryStopped'
}

const CHECK_KEY: Record<SessionDoneVerification, string> = {
  verified: 'postCheckVerified',
  unverified: 'postCheckUnverified',
  asked: 'doneCheckAsked',
  stopped: 'doneCheckStopped'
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
  frames,
  onNewSession,
  onOpenInspector,
  onFocusComposer
}: {
  text: string
  verification?: SessionDoneVerification
  elapsedMs?: number
  frames?: number
  onNewSession?: () => void
  onOpenInspector?: () => void
  onFocusComposer?: () => void
}): React.JSX.Element {
  const t = useOptionalSessionT()
  const title = localizeSessionText(text, t) || t('completionSummary')
  const pillLabel = verification ? t(VERIFICATION_KEY[verification]) : t('headerDone')
  const tone = verification ? VERIFICATION_TONE[verification] : 'neutral'
  const summary = verification ? t(SUMMARY_KEY[verification]) : t('doneSummaryDone')
  const CheckIcon =
    verification === 'verified'
      ? IconCircleCheck
      : verification === 'stopped'
        ? IconPlayerStop
        : verification === 'asked'
          ? IconMessageCircle
          : IconAlertTriangle
  const isWarningCheck = verification === 'unverified' || verification === 'asked' || verification === 'stopped'

  return (
    <section className="done-card" data-testid="done-card" aria-label={pillLabel}>
      <div className="done-head">
        <Badge tone={tone} className="done-pill">
          {pillLabel}
        </Badge>
        {typeof elapsedMs === 'number' && elapsedMs > 0 && (
          <span className="done-elapsed">{formatElapsed(elapsedMs)}</span>
        )}
      </div>
      <h3 className="done-title" data-testid="completion-summary">
        {title}
      </h3>
      <p className="done-summary">{summary}</p>
      {(verification || (typeof frames === 'number' && frames > 0)) && (
        <ul className="done-checks">
          {verification && (
            <li className={cx('done-check', isWarningCheck && 'is-warning')}>
              <CheckIcon size={16} aria-hidden="true" />
              <span>{t(CHECK_KEY[verification])}</span>
            </li>
          )}
          {typeof frames === 'number' && frames > 0 && verification === 'verified' && (
            <li className="done-check">
              <IconCheck size={16} aria-hidden="true" />
              <span>{t('doneCheckFrames', { count: frames })}</span>
            </li>
          )}
        </ul>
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
