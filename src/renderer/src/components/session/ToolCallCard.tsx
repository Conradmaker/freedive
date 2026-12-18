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
  IconCircleCheck,
  IconAlertCircle,
  IconTypography,
  IconArrowBackUp,
  IconChevronDown
} from '@tabler/icons-react'
import type { Action } from '@shared/actions'
import type { ActionStatus } from '@shared/events'
import { useState } from 'react'
import { translate, useI18n } from '../../i18n'
import { describeAction, previewAction, STATUS_KEY } from '../../lib/format'
import { Spinner, cx } from '../ui'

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

/** affectUI Tool Call Card: one quiet mark per row, no badges. */
function StatusMark({ status, label }: { status: ActionStatus; label: string }): React.JSX.Element {
  const icon =
    status === 'done' ? (
      <IconCircleCheck size={14} aria-hidden="true" />
    ) : status === 'executing' ? (
      <Spinner size={12} />
    ) : status === 'error' || status === 'blocked' ? (
      <IconAlertCircle size={14} aria-hidden="true" />
    ) : null
  // Done shows only the check; every other state also says its name.
  return (
    <span className={cx('tool-call-status', `is-${status}`)}>
      {icon}
      <span className={status === 'done' ? 'sr-only' : undefined}>{label}</span>
    </span>
  )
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
  mode,
  detail,
  detailKey,
  postCheck
}: {
  action: Action
  status: ActionStatus
  mode: 'dry-run' | 'drive'
  detail?: string
  detailKey?: string
  postCheck?: 'verified' | 'unverified'
}): React.JSX.Element {
  const t = useOptionalT()
  const [open, setOpen] = useState(false)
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
        {/* A rehearsed step says so in its detail line below. */}
        {!(mode === 'dry-run' && status === 'done') && (
          <StatusMark status={status} label={t('session', STATUS_KEY[status] as never)} />
        )}
        <IconChevronDown size={14} className={cx('tool-call-chev', open && 'is-open')} aria-hidden="true" />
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
