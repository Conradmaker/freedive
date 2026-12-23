import { useT } from '../i18n'
import { useAppStore } from '../store/app-store'
import { cx } from './ui'

const ACTIVE_PHASES = new Set(['listening', 'thinking', 'acting', 'awaiting_approval', 'speaking'])

/**
 * How the session stands, seen from any other place: blue while it runs, amber once it waits for an answer (Ace's
 * Marketer puts "Needs input" first in its sidebar). The amber one says so in words too.
 */
export function SessionDot(): React.JSX.Element | null {
  const t = useT()
  const phase = useAppStore((state) => state.phase)
  const waiting = useAppStore((state) => state.pendingApproval !== null && state.pendingApproval !== undefined)
  if (!waiting && !ACTIVE_PHASES.has(phase)) return null
  return (
    <span className={cx('nav-live', waiting && 'is-waiting')} title={waiting ? t('hud', 'approvalNeeded') : undefined}>
      {waiting && <span className="sr-only">{t('hud', 'approvalNeeded')}</span>}
    </span>
  )
}
