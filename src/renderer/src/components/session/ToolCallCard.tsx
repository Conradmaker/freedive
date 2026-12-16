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
import { translate, useI18n } from '../../i18n'
import { describeAction, previewAction, RISK_KEY, STATUS_KEY } from '../../lib/format'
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

function useOptionalT(): (ns: 'session' | 'hud' | 'common' | 'providers' | 'errors', key: string, params?: Record<string, string | number>) => string {
  // eslint-disable-next-line react-hooks/rules-of-hooks -- single unconditional try/catch hook call, same pattern as ApprovalCard
  const i18n = ((): ReturnType<typeof useI18n> | null => {
    try {
      return useI18n()
    } catch {
      return null
    }
  })()
  return (ns, key, params) => (i18n ? i18n.t(ns as never, key as never, params) : translate('en', ns, key, params ?? {}))
}

const DETAIL_REASON_KEY: Record<string, string> = {
  'repeat-no-change': 'repeatNoChange',
  'stale-target': 'staleTarget',
  'post-check-unverified': 'postCheckUnverified'
}

export function ToolCallCard({
  action,
  status,
  risk,
  mode,
  detail,
  detailKey,
  postCheck
}: {
  action: Action
  status: ActionStatus
  risk?: RiskLevel
  mode: 'dry-run' | 'drive'
  detail?: string
  detailKey?: string
  postCheck?: 'verified' | 'unverified'
}): React.JSX.Element {
  const t = useOptionalT()
  const [open, setOpen] = useState(false)
  const active = status === 'executing' || status === 'awaiting-approval'
  const tone = risk === 'destructive' ? 'danger' : risk === 'risky' ? 'warning' : 'neutral'
  const rows = previewAction(action, t as never)
  const localizedDetail = (() => {
    if (detailKey) {
      const [ns, ...rest] = detailKey.split('.')
      const key = rest.join('.')
      if (ns === 'session' || ns === 'common' || ns === 'hud' || ns === 'errors') {
        const out = t(ns, key)
        if (out && out !== `${ns}.${key}`) return out
      }
    }
    if (detail === 'Dry run: input not injected') return t('session', 'dryRunNotInjected')
    if (detail === 'Recorded by dry-run driver') return t('session', 'dryRunRecorded')
    if (detail && DETAIL_REASON_KEY[detail]) return t('errors', DETAIL_REASON_KEY[detail]!)
    return detail
  })()
  const postCheckText =
    postCheck === 'verified'
      ? t('session', 'postCheckVerified')
      : postCheck === 'unverified'
        ? t('session', 'postCheckUnverified')
        : undefined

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
        <span className="tool-call-title">{describeAction(action, t as never)}</span>
        <span className="tool-call-badges">
          {risk && (
            <Badge tone={tone}>
              {risk !== 'safe' && <IconShield size={11} stroke={2} aria-hidden="true" />}
              {t('hud', RISK_KEY[risk] as never)}
            </Badge>
          )}
          <Badge tone={STATUS_TONE[status]} dot={active}>
            {t('session', STATUS_KEY[status] as never)}
          </Badge>
          {mode === 'dry-run' && <Badge tone="neutral">{t('session', 'dryRun')}</Badge>}
        </span>
        <IconChevronDown size={14} stroke={2} className={cx('tool-call-chev', open && 'is-open')} aria-hidden="true" />
      </button>
      {(localizedDetail || postCheckText || open) && (
        <div className="tool-call-body">
          {localizedDetail && (
            <p className="tool-call-detail" data-testid="action-detail">
              {localizedDetail}
            </p>
          )}
          {postCheckText && (
            <p className="tool-call-postcheck" data-testid="action-postcheck">
              {postCheckText}
            </p>
          )}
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
