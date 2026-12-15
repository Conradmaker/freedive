import { IconActivity, IconCircleCheck, IconClock, IconGauge, IconHistory, IconShieldLock } from '@tabler/icons-react'
import { useT } from '../../i18n'
import { formatClock } from '../../lib/format'
import { useAppStore } from '../../store/app-store'
import { cx } from '../ui'

const ACTIVITY_ICON: Record<string, React.JSX.Element> = {
  transcript: <IconActivity size={13} stroke={1.8} aria-hidden="true" />,
  approval: <IconShieldLock size={13} stroke={1.8} aria-hidden="true" />,
  budget: <IconGauge size={13} stroke={1.8} aria-hidden="true" />,
  session: <IconCircleCheck size={13} stroke={1.8} aria-hidden="true" />,
  error: <IconClock size={13} stroke={1.8} aria-hidden="true" />
}

export function ActivityLog(): React.JSX.Element {
  const t = useT()
  const activity = useAppStore((state) => state.activity)
  const refreshActivity = useAppStore((state) => state.refreshActivity)
  if (activity.length === 0) {
    return (
      <div className="inspector-empty">
        <IconHistory size={16} stroke={1.7} aria-hidden="true" />
        <span>{t('session', 'activityEmpty')}</span>
      </div>
    )
  }
  return (
    <ul className="activity-list" data-testid="activity-feed">
      {activity.slice(0, 14).map((entry) => (
        <li className="activity-row" key={entry.id}>
          <span className={cx('activity-icon', `type-${entry.type}`)}>
            {entry.type.startsWith('action') ? (
              <IconActivity size={13} stroke={1.8} aria-hidden="true" />
            ) : (
              ACTIVITY_ICON[entry.type] ?? <IconActivity size={13} stroke={1.8} aria-hidden="true" />
            )}
          </span>
          <span className="activity-summary">{entry.summary}</span>
          <span className="activity-time">{formatClock(entry.at)}</span>
        </li>
      ))}
      <li>
        <button type="button" className="activity-refresh" onClick={() => void refreshActivity()}>
          {t('session', 'activityRefresh')}
        </button>
      </li>
    </ul>
  )
}
