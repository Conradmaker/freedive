import { IconShield } from '@tabler/icons-react'
import { motion, useReducedMotion } from 'motion/react'
import { localizeSessionText } from '../lib/session-text'
import { formatClock } from '../lib/format'
import { translate, useI18n } from '../i18n'
import type { TimelineEntry } from '../store/reducer'
import { cx } from './ui'
import { ErrorCard } from './session/ErrorCard'
import { ToolCallCard } from './session/ToolCallCard'

function Entry({ entry, isLast }: { entry: TimelineEntry; isLast: boolean }): React.JSX.Element | null {
  const i18n = ((): ReturnType<typeof useI18n> | null => { try { return useI18n() } catch { return null } })()
  const t = (key: string): string => (i18n ? i18n.t('session' as never, key as never) : translate('en', 'session', key))
  switch (entry.kind) {
    case 'user':
      return (
        <div className="tl-user" data-testid="timeline-user">
          <span className="tl-user-label">{t('you')}</span>
          <p>{entry.text}</p>
        </div>
      )
    case 'assistant':
      return (
        <div className="tl-assistant" data-testid="timeline-assistant">
          <span className="tl-assistant-mark" aria-hidden="true" />
          <p>{localizeSessionText(entry.text, (key) => t(key))}</p>
        </div>
      )
    case 'action':
      return (
        <ToolCallCard
          action={entry.action}
          status={entry.status}
          risk={entry.risk}
          mode={entry.mode}
          detail={entry.detail}
          detailKey={entry.detailKey}
          postCheck={entry.postCheck}
        />
      )
    case 'annotation':
      return null
    case 'error':
      return (
        <div data-testid="timeline-error">
          <ErrorCard message={entry.text} code={entry.code} recoverable={entry.recoverable} />
        </div>
      )
    case 'note': {
      const isSummary = entry.id.startsWith('summary-')
      const verificationKey =
        entry.verification === 'verified'
          ? 'doneVerified'
          : entry.verification === 'unverified'
            ? 'doneUnverified'
            : entry.verification === 'asked'
              ? 'doneAsked'
              : entry.verification === 'stopped'
                ? 'doneStopped'
                : undefined
      return (
        <div className={cx('tl-note', isSummary && 'tl-summary', isLast && 'is-last')} data-testid={isSummary ? 'completion-summary' : undefined}>
          {isSummary ? (
            <>
              <span className="tl-summary-dot" aria-hidden="true" />
              <span>
                {verificationKey
                  ? `${t(verificationKey)}${entry.text ? ` · ${localizeSessionText(entry.text, (key) => t(key))}` : ''}`
                  : localizeSessionText(entry.text, (key) => t(key)) || t('completionSummary')}
              </span>
            </>
          ) : (
            <>
              <IconShield size={14} aria-hidden="true" />
              <span>{entry.text}</span>
            </>
          )}
        </div>
      )
    }
  }
}

export function Timeline({ entries }: { entries: TimelineEntry[] }): React.JSX.Element {
  const i18n = ((): ReturnType<typeof useI18n> | null => { try { return useI18n() } catch { return null } })()
  const reduced = useReducedMotion()
  const visible = entries.filter((entry) => entry.kind !== 'annotation')
  return (
    <div className="timeline" role="log" aria-live="polite" aria-label={i18n ? i18n.t('common', 'timelineLabel') : translate('en', 'common', 'timelineLabel')}>
      {visible.map((entry, index) => (
        <motion.div
          key={entry.id}
          className={cx('timeline-entry', `kind-${entry.kind}`)}
          initial={entry.kind === 'error' ? false : reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0.1 : 0.28, delay: Math.min(index, 6) * 0.03 }}
        >
          <Entry entry={entry} isLast={index === visible.length - 1} />
        </motion.div>
      ))}
    </div>
  )
}

export function TimelineClock({ at }: { at: number }): React.JSX.Element {
  return <span className="tl-clock">{formatClock(at)}</span>
}
