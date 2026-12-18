import {
  IconAlertCircle,
  IconApps,
  IconArrowBackUp,
  IconArrowDown,
  IconChevronDown,
  IconCircleDot,
  IconClick,
  IconClock,
  IconCursorText,
  IconHandMove,
  IconKeyboard,
  IconMessageCircle,
  IconRectangle,
  IconTypography
} from '@tabler/icons-react'
import type { Action } from '@shared/actions'
import { useEffect, useState } from 'react'
import { type LooseT as T, useOptionalT } from '../../i18n'
import { describeAction, formatElapsed, STATUS_KEY } from '../../lib/format'
import { useAppStore } from '../../store/app-store'
import type { TimelineAction } from '../../store/reducer'

export function ActionIcon({ action }: { action: Action }): React.JSX.Element {
  const size = 16
  switch (action.type) {
    case 'click':
    case 'double-click':
    case 'right-click':
      return <IconClick size={size} aria-hidden="true" />
    case 'move':
    case 'drag':
      return <IconHandMove size={size} aria-hidden="true" />
    case 'scroll':
      return <IconArrowDown size={size} aria-hidden="true" />
    case 'type':
      return <IconTypography size={size} aria-hidden="true" />
    case 'key':
      return <IconKeyboard size={size} aria-hidden="true" />
    case 'open-app':
      return <IconApps size={size} aria-hidden="true" />
    case 'wait':
      return <IconClock size={size} aria-hidden="true" />
    case 'say':
    case 'ask':
      return <IconMessageCircle size={size} aria-hidden="true" />
    case 'annotate':
      return action.annotation.kind === 'box' ? (
        <IconRectangle size={size} aria-hidden="true" />
      ) : action.annotation.kind === 'point' ? (
        <IconCircleDot size={size} aria-hidden="true" />
      ) : (
        <IconCursorText size={size} aria-hidden="true" />
      )
    case 'done':
      return <IconArrowBackUp size={size} aria-hidden="true" />
  }
}

/** The 3×3 pixel mark of affectUI Thinking State and Agent Island: it blinks while the agent works. */
export function WorkMark({ working }: { working: boolean }): React.JSX.Element {
  return (
    <span className="work-mark" data-working={working || undefined} aria-hidden="true">
      {[0, 1, 2, 1, 2, 3, 2, 3, 4].map((wave, index) => (
        <i key={index} style={{ animationDelay: `${wave * 120}ms` }} />
      ))}
    </span>
  )
}

const RUNNING = new Set(['planned', 'executing', 'awaiting-approval'])
const ACTIVE = new Set(['executing', 'awaiting-approval'])
const MISSED = new Set(['skipped', 'blocked', 'error'])
/** A step you cut off (Stop, a correction, taking over) did not fail: it never ran, or you stopped it while it ran. */
const CUT_STATE: Record<string, string> = { 'cut-short': 'statusNotRun', interrupted: 'statusStopped' }
/** The session key that names a cut-off step ("Not run", "Stopped"), or undefined for any other step. */
export const cutState = (item: TimelineAction): string | undefined =>
  item.status === 'skipped' && item.detail ? CUT_STATE[item.detail] : undefined
export const cutShort = (item: TimelineAction): boolean => Boolean(cutState(item))
const SCOPE_KEY = { once: 'approvalScopeOnce', session: 'approvalScopeSession', always: 'approvalScopeAlways' } as const

// While a long turn runs, keep the latest steps in view (affectUI Progress).
const RECENT = 3

/** What the engine writes in a step's detail, as the words each language says it with. */
const DETAIL_KEY: Record<string, string> = {
  'repeat-no-change': 'errors.repeatNoChange',
  'stale-target': 'errors.staleTarget',
  'post-check-unverified': 'errors.postCheckUnverified',
  'Dry run: input not injected': 'session.dryRunNotInjected',
  'Recorded by dry-run driver': 'session.dryRunRecorded',
  'Denied by user': 'session.approvalResolvedDenied',
  'Approval expired': 'session.activityApprovalExpired'
}
const NAMESPACES = new Set(['session', 'common', 'hud', 'errors'])

function stepDetail(item: TimelineAction, t: T): string | undefined {
  if (cutShort(item)) return undefined
  const dotted = item.detailKey ?? (item.detail ? DETAIL_KEY[item.detail] : undefined)
  if (dotted) {
    const [ns, ...rest] = dotted.split('.')
    const key = rest.join('.')
    const out = ns && NAMESPACES.has(ns) ? t(ns as never, key) : undefined
    if (out && out !== dotted) return out
  }
  // Untranslated engine and driver text ("Opened: Safari", "Safe action") only explains a failure.
  return MISSED.has(item.status) ? item.detail : undefined
}

/** One step on the rail: a dot, what it does, and a quiet line when there is more to say. */
function Step({ item, t }: { item: TimelineAction; t: T }): React.JSX.Element {
  const label = describeAction(item.action, t as never)
  const detail = stepDetail(item, t)
  const check =
    item.postCheck === 'verified' ? t('session', 'postCheckVerified') : item.postCheck === 'unverified' ? t('session', 'postCheckUnverified') : undefined
  const active = ACTIVE.has(item.status)
  const cut = cutShort(item)
  return (
    <li
      className="think-item"
      data-testid="action-card"
      data-action-type={item.action.type}
      data-status={item.status}
      data-active={active || undefined}
      data-cut={cut || undefined}
    >
      <span className="think-node" aria-hidden="true">
        {MISSED.has(item.status) && !cut ? <IconAlertCircle size={14} /> : <span className="think-dot" />}
      </span>
      <div className="think-content">
        <span className="think-label" data-text={label}>
          {label}
        </span>
        {item.status !== 'done' && (
          <span className="think-state"> · {t('session', (cutState(item) ?? STATUS_KEY[item.status]) as never)}</span>
        )}
        {/* A denied step already says so in its detail; an approved one keeps who allowed it and for how long. */}
        {item.approval?.allow && (
          <p className="think-detail" data-testid="action-approval">
            {t('session', 'approvalResolvedApproved')} · {t('session', SCOPE_KEY[item.approval.scope ?? 'once'])}
          </p>
        )}
        {detail && (
          <p className="think-detail" data-testid="action-detail">
            {detail}
          </p>
        )}
        {check && (
          <p className="think-detail" data-testid="action-postcheck">
            {check}
          </p>
        )}
      </div>
    </li>
  )
}

/**
 * A turn's computer-use steps as affectUI Thinking State: a quiet line with the
 * pixel mark and the time, and the steps on a thin rail under it. Open while the
 * steps run or when one went wrong, folded once all is done.
 */
export function ThinkingSteps({ items, since }: { items: TimelineAction[]; since?: number }): React.JSX.Element {
  const t = useOptionalT()
  const running = items.some((item) => RUNNING.has(item.status))
  // While it waits for you (you have the controls, or a step needs your OK) nothing runs: say so and stop
  // the motion (the clock goes on).
  const paused = useAppStore((state) => state.phase === 'paused')
  const asking = items.some((item) => item.status === 'awaiting-approval')
  const working = running && !paused && !asking
  const missed = items.filter((item) => MISSED.has(item.status) && !cutShort(item)).length
  const [choice, setChoice] = useState<boolean>()
  const open = choice ?? (running || missed > 0)
  const [all, setAll] = useState(false)
  const hidden = running && !all && items.length > RECENT + 1 ? items.length - RECENT : 0
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [running])
  const ms = (running ? now : items[items.length - 1]!.at) - (since ?? items[0]!.at)
  const title = !running
    ? t('session', 'stepsDone', { count: items.length })
    : paused
      ? t('session', 'paused')
      : asking
        ? t('session', 'statusAwaitingApproval')
        : t('session', 'stepsRunning')

  return (
    <div className="think" data-testid="action-group" data-running={running || undefined}>
      <button type="button" className="think-head" aria-expanded={open} onClick={() => setChoice(!open)}>
        <WorkMark working={working} />
        <span className="think-title">
          <span className={working ? 'shimmer' : undefined} data-text={title}>
            {title}
          </span>
          {ms >= 1000 && <span className="think-time">{formatElapsed(ms)}</span>}
          {!running && missed > 0 && <span className="think-missed">{t('session', 'stepsMissed', { count: missed })}</span>}
        </span>
        <IconChevronDown className="think-chevron" size={16} aria-hidden="true" />
      </button>
      <div className="think-body" data-open={open} inert={!open}>
        <div className="think-clip">
          <ol className="think-list">
            {hidden > 0 && (
              <li className="think-item">
                <span className="think-node" aria-hidden="true">
                  <span className="think-dot" />
                </span>
                <button type="button" className="think-earlier" onClick={() => setAll(true)}>
                  {t('session', 'stepsEarlier', { count: hidden })}
                </button>
              </li>
            )}
            {items.slice(hidden).map((item) => (
              <Step key={item.id} item={item} t={t} />
            ))}
          </ol>
        </div>
      </div>
    </div>
  )
}
