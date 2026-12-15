import {
  IconAlertTriangle,
  IconCheck,
  IconClock,
  IconShieldCheck,
  IconShieldExclamation,
  IconX
} from '@tabler/icons-react'
import type { ApprovalDecision, ApprovalRequest } from '@shared/events'
import { useEffect, useRef, useState } from 'react'
import { describeAction, RISK_LABEL } from '../lib/format'
import { Badge, Button, cx } from './ui'

export function ApprovalCard({
  request,
  onRespond,
  compact = false
}: {
  request: ApprovalRequest
  onRespond: (decision: ApprovalDecision) => void
  compact?: boolean
}): React.JSX.Element {
  const [now, setNow] = useState(() => Date.now())
  const cardRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 120)
    return () => clearInterval(timer)
  }, [request.id])

  useEffect(() => {
    cardRef.current?.focus()
  }, [request.id])

  const remaining = Math.max(0, request.expiresAt - now)
  const total = Math.max(1, request.countdownMs)
  const ratio = Math.max(0, Math.min(1, remaining / total))
  const seconds = Math.ceil(remaining / 1000)
  const tone = request.risk === 'destructive' ? 'danger' : request.risk === 'risky' ? 'warning' : 'info'
  const Icon = request.risk === 'safe' ? IconShieldCheck : IconShieldExclamation
  const canSession = request.scopes.includes('session') && request.risk !== 'destructive'
  const canAlways = request.scopes.includes('always') && request.risk !== 'destructive'
  const preview = request.preview.length > 0 ? request.preview : [describeAction(request.action)]

  const respond = (allow: boolean, scope?: ApprovalDecision['scope']): void => {
    onRespond({ requestId: request.id, allow, scope })
  }

  return (
    <div
      ref={cardRef}
      tabIndex={-1}
      role="alertdialog"
      aria-modal="false"
      aria-labelledby={`approval-title-${request.id}`}
      aria-describedby={`approval-reason-${request.id}`}
      className={cx('approval-card', `approval-${tone}`, compact && 'approval-compact')}
    >
      <header className="approval-header">
        <span className={cx('approval-icon', `tone-${tone}`)}>
          <Icon size={18} stroke={1.9} aria-hidden="true" />
        </span>
        <div className="approval-heading">
          <div className="approval-title-row">
            <h2 id={`approval-title-${request.id}`} className="approval-title">
              Approval needed
            </h2>
            <Badge tone={tone}>{RISK_LABEL[request.risk]}</Badge>
          </div>
          <p id={`approval-reason-${request.id}`} className="approval-reason">
            {request.reason}
          </p>
        </div>
        <div className="approval-countdown" title={`Auto-denies in ${seconds} seconds`}>
          <IconClock size={14} stroke={1.8} aria-hidden="true" />
          <span>{seconds}s</span>
        </div>
      </header>

      <div className="approval-body">
        <div className="approval-action-line">{describeAction(request.action)}</div>
        <ul className="approval-preview">
          {preview.map((row, index) => (
            <li key={index}>{row}</li>
          ))}
        </ul>
        {request.risk === 'destructive' && (
          <p className="approval-pinned">
            <IconAlertTriangle size={13} stroke={1.9} aria-hidden="true" />
            Destructive actions always ask. They cannot be remembered for the session or forever.
          </p>
        )}
      </div>

      <div className="approval-progress" aria-hidden="true">
        <span
          className={cx('approval-progress-fill', ratio < 0.25 && 'is-low')}
          style={{ transform: `scaleX(${ratio})` }}
        />
      </div>

      <footer className="approval-actions">
        <Button
          variant="ghost"
          size="sm"
          icon={<IconX size={14} stroke={2} />}
          onClick={() => respond(false)}
        >
          Deny
        </Button>
        <div className="approval-allow-group">
          {canSession && (
            <Button variant="secondary" size="sm" onClick={() => respond(true, 'session')}>
              Allow for session
            </Button>
          )}
          {canAlways && (
            <Button variant="secondary" size="sm" onClick={() => respond(true, 'always')}>
              Always allow
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            icon={<IconCheck size={14} stroke={2.2} />}
            onClick={() => respond(true, 'once')}
          >
            Allow once
          </Button>
        </div>
      </footer>
    </div>
  )
}
