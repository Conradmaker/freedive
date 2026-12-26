import { IconShield } from '@tabler/icons-react'
import { motion, useReducedMotion } from 'motion/react'
import { localizeSessionText } from '../lib/session-text'
import { useOptionalT } from '../i18n'
import { useAppStore } from '../store/app-store'
import type { TimelineAction, TimelineEntry } from '../store/reducer'
import { cx } from './ui'
import { DecisionCard } from './session/AnswerRows'
import { DoneCard } from './session/DoneCard'
import { ErrorCard } from './session/ErrorCard'
import { ThinkingSteps } from './session/ThinkingSteps'

interface TimelineProps {
  entries: TimelineEntry[]
  onOpenInspector?: () => void
  onRemember?: (text: string) => void
}

type Block = TimelineEntry | { kind: 'actions'; id: string; items: TimelineAction[]; since?: number }

/** Each run of steps becomes one Thinking State; everything else stays as is. */
function toBlocks(entries: TimelineEntry[]): Block[] {
  const blocks: Block[] = []
  // The steps' clock starts when you asked, like the header's, not at the first step.
  let asked: number | undefined
  for (const entry of entries) {
    const last = blocks[blocks.length - 1]
    if (entry.kind === 'user') asked = entry.at
    if (entry.kind !== 'action') blocks.push(entry)
    else if (last?.kind === 'actions') last.items.push(entry)
    else blocks.push({ kind: 'actions', id: `group-${entry.id}`, items: [entry], since: asked })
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

/** Replies the done card repeats word for word: with no summary of its own, a task's summary is its last reply. */
function repeatedBySummary(entries: TimelineEntry[]): Set<string> {
  const repeated = new Set<string>()
  let lastReply: { id: string; text: string } | undefined
  for (const entry of entries) {
    if (entry.kind === 'user') lastReply = undefined
    if (entry.kind === 'assistant') lastReply = entry
    if (entry.kind === 'note' && entry.id.startsWith('summary-')) {
      if (lastReply && lastReply.text.trim() === entry.text.trim()) repeated.add(lastReply.id)
      lastReply = undefined
    }
  }
  return repeated
}

function Entry({
  entry,
  isLast,
  elapsedMs,
  onOpenInspector,
  onRemember,
  correction,
  instruction
}: { entry: TimelineEntry; isLast: boolean; correction?: string; instruction?: string; elapsedMs?: number } & Omit<TimelineProps, 'entries'>): React.JSX.Element | null {
  const tr = useOptionalT()
  const t = (key: string, params?: Record<string, string | number>): string => tr('session', key, params)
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
          <p>{localizeSessionText(entry.text, t)}</p>
        </div>
      )
    case 'action':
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
        // Once it is answered, the question is a line like any other.
        if (isLast && entry.options) return <DecisionCard question={entry.text} options={entry.options} />
        return (
          <DoneCard
            text={entry.text}
            verification={entry.verification}
            elapsedMs={elapsedMs}
            instruction={instruction}
            quiet={!isLast}
            onOpenInspector={onOpenInspector}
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
  onOpenInspector,
  onRemember
}: TimelineProps): React.JSX.Element {
  const t = useOptionalT()
  const reduced = useReducedMotion()
  const left = useAppStore((state) => state.left)
  const waiting = useAppStore((state) => state.waiting)
  const repeated = repeatedBySummary(entries)
  const visible = toBlocks(entries.filter((entry) => entry.kind !== 'annotation' && !repeated.has(entry.id)))
  const corrections = correctionsBySummary(entries)
  // Each answer's own request, for its Run again, and how long that turn took (not the whole session's clock).
  // A turn with steps already shows its time on the steps line, so its answer doesn't repeat it.
  const instructions = new Map<string, string>()
  const took = new Map<string, number>()
  let asked: { text: string; at: number } | undefined
  let stepped = false
  for (const entry of entries) {
    if (entry.kind === 'user') {
      asked = entry
      stepped = false
    } else if (entry.kind === 'action') stepped = true
    else if (entry.kind === 'note' && asked) {
      instructions.set(entry.id, asked.text)
      if (!stepped) took.set(entry.id, entry.at - asked.at)
    }
  }
  const lastSteps = visible.findLast((entry) => entry.kind === 'actions')?.id
  return (
    <div className="timeline" role="log" aria-live="polite" aria-label={t('common', 'timelineLabel')}>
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
          {entry.kind === 'actions' ? <ThinkingSteps items={entry.items} since={entry.since} left={entry.id === lastSteps ? left : undefined} /> : <Entry
            entry={entry}
            isLast={index === visible.length - 1}
            elapsedMs={took.get(entry.id)}
            onOpenInspector={onOpenInspector}
            onRemember={onRemember}
            correction={corrections.get(entry.id)}
            instruction={instructions.get(entry.id)}
          />}
        </motion.div>
      ))}
      {/* Heard while something else was done: each stands here until its turn comes. */}
      {waiting?.map((said, index) => (
        <div key={`next-${index}`} className="tl-user" data-waiting data-testid="timeline-next">
          <span className="sr-only">{t('session', 'stepsNext', { said: '' })}</span>
          <p>{said}</p>
        </div>
      ))}
    </div>
  )
}
