import { IconShield } from '@tabler/icons-react'
import { motion, useReducedMotion } from 'motion/react'
import { localizeSessionText } from '../lib/session-text'
import { formatClock } from '../lib/format'
import { translate, useI18n } from '../i18n'
import type { TimelineAction, TimelineEntry } from '../store/reducer'
import { cx } from './ui'
import { ActionGroup } from './session/ActionGroup'
import { DoneCard } from './session/DoneCard'
import { ErrorCard } from './session/ErrorCard'
import { ToolCallCard } from './session/ToolCallCard'

interface TimelineProps {
  entries: TimelineEntry[]
  elapsedMs?: number
  onNewSession?: () => void
  onOpenInspector?: () => void
  onFocusComposer?: () => void
  onRemember?: (text: string) => void
}

type Block = TimelineEntry | { kind: 'actions'; id: string; items: TimelineAction[] }

/** Runs of two or more steps fold into one group; everything else stays as is. */
function toBlocks(entries: TimelineEntry[]): Block[] {
  const blocks: Block[] = []
  for (const entry of entries) {
    const last = blocks[blocks.length - 1]
    if (entry.kind !== 'action') blocks.push(entry)
    else if (last?.kind === 'actions') last.items.push(entry)
    else if (last?.kind === 'action') blocks[blocks.length - 1] = { kind: 'actions', id: `group-${last.id}`, items: [last, entry] }
    else blocks.push(entry)
  }
  return blocks
}

/** For each summary, the last thing the user said after the task began (a correction), if any. */
function correctionsBySummary(entries: TimelineEntry[]): Map<string, string> {
  const result = new Map<string, string>()
  let said: string[] = []
  for (const entry of entries) {
    if (entry.kind === 'user') said.push(entry.text)
    if (entry.kind === 'note' && entry.id.startsWith('summary-')) {
      if (said.length > 1) result.set(entry.id, said[said.length - 1]!)
      said = []
    }
  }
  return result
}

function Entry({
  entry,
  isLast,
  elapsedMs,
  onNewSession,
  onOpenInspector,
  onFocusComposer,
  onRemember,
  correction
}: { entry: TimelineEntry; isLast: boolean; correction?: string } & Omit<TimelineProps, 'entries'>): React.JSX.Element | null {
  const i18n = ((): ReturnType<typeof useI18n> | null => { try { return useI18n() } catch { return null } })()
  const t = (key: string): string => (i18n ? i18n.t('session' as never, key as never) : translate('en', 'session', key))
  switch (entry.kind) {
    case 'user':
      return (
        <div className="tl-user" data-testid="timeline-user">
          <span className="sr-only">{t('you')}</span>
          <p>{entry.text}</p>
        </div>
      )
    case 'assistant':
      return (
        <div className="tl-assistant" data-testid="timeline-assistant">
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
      if (isSummary) {
        return (
          <DoneCard
            text={entry.text}
            verification={entry.verification}
            elapsedMs={elapsedMs}
            onNewSession={onNewSession}
            onOpenInspector={onOpenInspector}
            onFocusComposer={onFocusComposer}
            correction={correction}
            onRemember={onRemember}
          />
        )
      }
      return (
        <div className={cx('tl-note', isLast && 'is-last')}>
          <IconShield size={14} aria-hidden="true" />
          <span>{entry.text}</span>
        </div>
      )
    }
    default:
      return null
  }
}

export function Timeline({
  entries,
  elapsedMs,
  onNewSession,
  onOpenInspector,
  onFocusComposer,
  onRemember
}: TimelineProps): React.JSX.Element {
  const i18n = ((): ReturnType<typeof useI18n> | null => { try { return useI18n() } catch { return null } })()
  const reduced = useReducedMotion()
  const visible = toBlocks(entries.filter((entry) => entry.kind !== 'annotation'))
  const corrections = correctionsBySummary(entries)
  return (
    <div className="timeline" role="log" aria-live="polite" aria-label={i18n ? i18n.t('common', 'timelineLabel') : translate('en', 'common', 'timelineLabel')}>
      {visible.map((entry, index) => (
        <motion.div
          key={entry.id}
          className={cx('timeline-entry', `kind-${entry.kind}`)}
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduced ? 0.12 : 0.2,
            ease: [0.22, 1, 0.36, 1],
            delay: reduced ? 0 : Math.min(index, 6) * 0.02
          }}
        >
          {entry.kind === 'actions' ? <ActionGroup items={entry.items} /> : <Entry
            entry={entry}
            isLast={index === visible.length - 1}
            elapsedMs={elapsedMs}
            onNewSession={onNewSession}
            onOpenInspector={onOpenInspector}
            onFocusComposer={onFocusComposer}
            onRemember={onRemember}
            correction={corrections.get(entry.id)}
          />}
        </motion.div>
      ))}
    </div>
  )
}

export function TimelineClock({ at }: { at: number }): React.JSX.Element {
  return <span className="tl-clock">{formatClock(at)}</span>
}
