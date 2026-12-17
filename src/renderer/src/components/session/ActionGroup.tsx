import { IconChevronDown } from '@tabler/icons-react'
import { useState } from 'react'
import { translate, useI18n } from '../../i18n'
import type { TimelineAction } from '../../store/reducer'
import { cx } from '../ui'
import { ActionIcon, ToolCallCard } from './ToolCallCard'

const RUNNING = new Set(['planned', 'executing', 'awaiting-approval'])
const MISSED = new Set(['skipped', 'blocked', 'error'])
// While a long turn runs, keep the latest steps in view (affectUI Progress).
const RECENT = 3

/**
 * Consecutive steps of one turn under one quiet line (affectUI Tool Call Card
 * group): open while they run or when one went wrong, folded once all is done.
 */
export function ActionGroup({ items }: { items: TimelineAction[] }): React.JSX.Element {
  const i18n = ((): ReturnType<typeof useI18n> | null => { try { return useI18n() } catch { return null } })()
  const t = (key: string, params?: Record<string, number>): string =>
    i18n ? i18n.t('session' as never, key as never, params) : translate('en', 'session', key, params ?? {})
  const running = items.some((item) => RUNNING.has(item.status))
  const missed = items.filter((item) => MISSED.has(item.status)).length
  const [choice, setChoice] = useState<boolean>()
  const open = choice ?? (running || missed > 0)
  const [all, setAll] = useState(false)
  const hidden = running && !all && items.length > RECENT + 1 ? items.length - RECENT : 0

  return (
    <div className={cx('action-group', open && 'is-open')} data-testid="action-group">
      <button type="button" className="action-group-head" aria-expanded={open} onClick={() => setChoice(!open)}>
        <span className="action-group-stack" aria-hidden="true">
          {items.slice(-3).map((item) => (
            <span key={item.id} className="action-group-icon">
              <ActionIcon action={item.action} />
            </span>
          ))}
        </span>
        <span className={cx('action-group-title', running && 'is-running')}>
          {running ? t('stepsRunning') : t('stepsDone', { count: items.length })}
        </span>
        {!running && missed > 0 && <span className="action-group-missed">· {t('stepsMissed', { count: missed })}</span>}
        <IconChevronDown className="action-group-chevron" size={12} aria-hidden="true" />
      </button>
      <div className="action-group-body" inert={!open}>
        <div className="action-group-clip">
          <div className="action-group-list">
            {hidden > 0 && (
              <button type="button" className="action-group-earlier" onClick={() => setAll(true)}>
                {t('stepsEarlier', { count: hidden })}
              </button>
            )}
            {items.slice(hidden).map((item) => (
              <ToolCallCard
                key={item.id}
                action={item.action}
                status={item.status}
                risk={item.risk}
                mode={item.mode}
                detail={item.detail}
                detailKey={item.detailKey}
                postCheck={item.postCheck}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
