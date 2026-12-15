import {
  IconApps,
  IconArrowDown,
  IconClock,
  IconClick,
  IconCursorText,
  IconHandMove,
  IconKeyboard,
  IconMessageCircle,
  IconRectangle,
  IconCircleDot,
  IconShield,
  IconTypography,
  IconArrowBackUp,
  IconChevronDown
} from '@tabler/icons-react'
import type { Action } from '@shared/actions'
import type { ActionStatus, RiskLevel } from '@shared/events'
import { useState } from 'react'
import { describeAction, previewAction, RISK_LABEL, STATUS_LABEL } from '../../lib/format'
import { Badge, cx } from '../ui'

function ActionIcon({ action }: { action: Action }): React.JSX.Element {
  const size = 15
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

export function ToolCallCard({
  action,
  status,
  risk,
  mode,
  detail
}: {
  action: Action
  status: ActionStatus
  risk?: RiskLevel
  mode: 'dry-run' | 'drive'
  detail?: string
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const active = status === 'executing' || status === 'awaiting-approval'
  const tone = risk === 'destructive' ? 'danger' : risk === 'risky' ? 'warning' : 'neutral'
  const rows = previewAction(action)

  return (
    <div
      className={cx('tool-call-card', `status-${status}`)}
      data-testid="action-card"
      data-action-type={action.type}
      data-status={status}
    >
      <button
        type="button"
        className="tool-call-head"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="tool-call-icon">
          <ActionIcon action={action} />
        </span>
        <span className="tool-call-title">{describeAction(action)}</span>
        <span className="tool-call-badges">
          {risk && (
            <Badge tone={tone}>
              {risk !== 'safe' && <IconShield size={11} stroke={2} aria-hidden="true" />}
              {RISK_LABEL[risk]}
            </Badge>
          )}
          <Badge tone={STATUS_TONE[status]} dot={active}>
            {STATUS_LABEL[status]}
          </Badge>
          {mode === 'dry-run' && <Badge tone="neutral">Dry run</Badge>}
        </span>
        <IconChevronDown size={14} stroke={2} className={cx('tool-call-chev', open && 'is-open')} aria-hidden="true" />
      </button>
      {(detail || open) && (
        <div className="tool-call-body">
          {detail && <p className="tool-call-detail">{detail}</p>}
          {open && (
            <ul className="tool-call-rows">
              {rows.map((row, index) => (
                <li key={index}>{row}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
