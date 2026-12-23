import { useT } from '../../i18n'
import { formatClock } from '../../lib/format'
import { localizeActivitySummary } from '../../lib/session-text'
import { useAppStore } from '../../store/app-store'

export function ActivityLog(): React.JSX.Element {
  const t = useT()
  const activity = useAppStore((state) => state.activity)
  const refreshActivity = useAppStore((state) => state.refreshActivity)
  if (activity.length === 0) {
    return <p className="details-none">{t('session', 'activityEmptyText')}</p>
  }
  return (
    <ul className="activity-list" data-testid="activity-feed">
      {activity.slice(0, 14).map((entry) => (
        <li className="activity-row" key={entry.id} data-type={entry.type}>
          <span className="activity-time">{formatClock(entry.at)}</span>
          <span className="activity-summary">
            {localizeActivitySummary(
              entry.summary,
              entry.type,
              (key, params) => t('session', key as never, params),
              (key) => t('errors', key as never)
            )}
          </span>
        </li>
      ))}
      <li className="activity-refresh-row">
        <button type="button" className="activity-refresh" onClick={() => void refreshActivity()}>
          {t('session', 'activityRefresh')}
        </button>
      </li>
    </ul>
  )
}
