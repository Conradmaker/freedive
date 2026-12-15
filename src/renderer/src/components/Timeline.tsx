import {
  IconAlertTriangle,
  IconApps,
  IconArrowBackUp,
  IconCircleDot,
  IconClick,
  IconClock,
  IconCursorText,
  IconHandMove,
  IconKeyboard,
  IconMessageCircle,
  IconRectangle,
  IconArrowDown,
  IconShield,
  IconTypography
} from '@tabler/icons-react'
import type { Action } from '@shared/actions'
import type { ActionStatus, RiskLevel } from '@shared/events'
import { describeAction, formatClock, RISK_LABEL, STATUS_LABEL } from '../lib/format'
import type { TimelineAction, TimelineEntry } from '../store/reducer'
import { Badge, cx } from './ui'

function ActionIcon({ action }: { action: Action }): React.JSX.Element {
  const size = 16
  const stroke = 1.8
  switch (action.type) {
    case 'click':
    case 'double-click':
    case 'right-click':
      return <IconClick size={size} stroke={stroke} aria-hidden="true" />
    case 'move':
    case 'drag':
      return <IconHandMove size={size} stroke={stroke} aria-hidden="true" />
    case 'scroll':
      return <IconArrowDown size={size} stroke={stroke} aria-hidden="true" />
    case 'type':
      return <IconTypography size={size} stroke={stroke} aria-hidden="true" />
    case 'key':
      return <IconKeyboard size={size} stroke={stroke} aria-hidden="true" />
    case 'open-app':
      return <IconApps size={size} stroke={stroke} aria-hidden="true" />
    case 'wait':
      return <IconClock size={size} stroke={stroke} aria-hidden="true" />
    case 'say':
    case 'ask':
      return <IconMessageCircle size={size} stroke={stroke} aria-hidden="true" />
    case 'annotate':
      return action.annotation.kind === 'box' ? (
        <IconRectangle size={size} stroke={stroke} aria-hidden="true" />
      ) : action.annotation.kind === 'point' ? (
        <IconCircleDot size={size} stroke={stroke} aria-hidden="true" />
      ) : (
        <IconCursorText size={size} stroke={stroke} aria-hidden="true" />
      )
    case 'done':
      return <IconArrowBackUp size={size} stroke={stroke} aria-hidden="true" />
  }
}

const STATUS_TONE: Record<ActionStatus, 'neutral' | 'azure' | 'success' | 'warning' | 'danger'> = {
  planned: 'neutral',
  'awaiting-approval': 'warning',
  executing: 'azure',
  done: 'success',
  skipped: 'neutral',
  blocked: 'danger',
  error: 'danger'
}

function RiskBadge({ risk }: { risk?: RiskLevel }): React.JSX.Element | null {
  if (!risk) return null
  const tone = risk === 'destructive' ? 'danger' : risk === 'risky' ? 'warning' : 'neutral'
  return (
    <Badge tone={tone}>
      {risk !== 'safe' && <IconShield size={11} stroke={2} aria-hidden="true" />}
      {RISK_LABEL[risk]}
    </Badge>
  )
}

function ActionCard({ entry }: { entry: TimelineAction }): React.JSX.Element {
  const { action, status, risk, mode, detail } = entry
  const active = status === 'executing' || status === 'awaiting-approval'
  return (
    <div
      className={cx('action-card', `status-${status}`)}
      data-testid="action-card"
      data-action-type={action.type}
      data-status={status}
    >
      <span className="action-icon">
        <ActionIcon action={action} />
      </span>
      <div className="action-main">
        <div className="action-title-row">
          <span className="action-title">{describeAction(action)}</span>
          <span className="action-badges">
            <RiskBadge risk={risk} />
            <Badge tone={STATUS_TONE[status]} dot={active}>
              {STATUS_LABEL[status]}
            </Badge>
            {mode === 'dry-run' && <Badge tone="neutral">Dry run</Badge>}
          </span>
        </div>
        {detail && <p className="action-detail">{detail}</p>}
      </div>
    </div>
  )
}

function Entry({ entry, isLast }: { entry: TimelineEntry; isLast: boolean }): React.JSX.Element | null {
  switch (entry.kind) {
    case 'user':
      return (
        <div className="tl-user" data-testid="timeline-user">
          <span className="tl-user-label">You</span>
          <p>{entry.text}</p>
        </div>
      )
    case 'assistant':
      return (
        <div className="tl-assistant" data-testid="timeline-assistant">
          <span className="tl-assistant-mark" aria-hidden="true" />
          <p>{entry.text}</p>
        </div>
      )
    case 'action':
      return <ActionCard entry={entry} />
    case 'annotation':
      return null
    case 'error':
      return (
        <div className="tl-error" role="alert" data-testid="timeline-error">
          <IconAlertTriangle size={16} stroke={1.9} aria-hidden="true" />
          <div>
            <strong>{entry.recoverable ? 'Recoverable error' : 'Error'}</strong>
            <p>{entry.text}</p>
          </div>
        </div>
      )
    case 'note': {
      const isSummary = entry.id.startsWith('summary-')
      return (
        <div className={cx('tl-note', isSummary && 'tl-summary', isLast && 'is-last')}>
          {isSummary ? (
            <>
              <span className="tl-summary-dot" aria-hidden="true" />
              <span>{entry.text}</span>
            </>
          ) : (
            <>
              <IconShield size={13} stroke={1.8} aria-hidden="true" />
              <span>{entry.text}</span>
            </>
          )}
        </div>
      )
    }
  }
}

export function Timeline({ entries }: { entries: TimelineEntry[] }): React.JSX.Element {
  const visible = entries.filter((entry) => entry.kind !== 'annotation')
  return (
    <div className="timeline" role="log" aria-live="polite" aria-label="Session timeline">
      {visible.map((entry, index) => (
        <div
          key={entry.id}
          className={cx('timeline-entry', `kind-${entry.kind}`)}
          style={{ animationDelay: `${Math.min(index, 6) * 12}ms` }}
        >
          <Entry entry={entry} isLast={index === visible.length - 1} />
        </div>
      ))}
    </div>
  )
}

export function TimelineClock({ at }: { at: number }): React.JSX.Element {
  return <span className="tl-clock">{formatClock(at)}</span>
}
