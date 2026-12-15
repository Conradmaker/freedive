import { IconClock } from '@tabler/icons-react'
import type { LatencyClocks } from '@shared/events'
import { useT } from '../i18n'
import { formatClock, formatDuration } from '../lib/format'
import { useAppStore } from '../store/app-store'
import type { LatencyRecord } from '../store/reducer'
import { Card, EmptyState } from './ui'
import { ActivityLog } from './session/ActivityLog'
import { UsageMeter } from './session/UsageMeter'

const CLOCK_ROWS: Array<{ key: keyof LatencyClocks; labelKey: string }> = [
  { key: 'observeMs', labelKey: 'latencyObserve' },
  { key: 'transportMs', labelKey: 'latencyTransport' },
  { key: 'inferenceMs', labelKey: 'latencyModel' },
  { key: 'dispatchMs', labelKey: 'latencyDispatch' },
  { key: 'appResponseMs', labelKey: 'latencyAppResponse' },
  { key: 'feedbackMs', labelKey: 'latencyVoice' }
]

const LATENCY_BUDGET_MS = 800

function clocksTotal(clocks: LatencyClocks): number {
  return CLOCK_ROWS.reduce((sum, row) => sum + (clocks[row.key] ?? 0), 0)
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)))
  return sorted[index] ?? 0
}

export function LatencyPanel(): React.JSX.Element {
  const t = useT()
  const history = useAppStore((state) => state.latencyHistory)
  const latest: LatencyRecord | undefined = history[history.length - 1]
  const inferenceValues = history
    .map((record) => record.clocks.inferenceMs)
    .filter((value): value is number => typeof value === 'number')
  const p50Inference = percentile(inferenceValues, 0.5)

  return (
    <Card title={t('session', 'latencyTitle')} subtitle={t('session', 'latencySubtitle')} actions={latest ? <span className="card-meta">{formatClock(latest.at)}</span> : undefined}>
      {!latest ? (
        <EmptyState
          bare
          icon={<IconClock size={18} stroke={1.7} aria-hidden="true" />}
          title={t('session', 'latencyEmpty')}
        />
      ) : (
        <div className="latency">
          {CLOCK_ROWS.map((row) => {
            const value = latest.clocks[row.key] ?? 0
            const width = Math.max(2, Math.min(100, (value / LATENCY_BUDGET_MS) * 100))
            const hot = row.key === 'inferenceMs' && value > 600
            return (
              <div className="latency-row" key={row.key}>
                <span className="latency-label">{t('session', row.labelKey as never)}</span>
                <span className="latency-track">
                  <span className={`latency-fill${row.key === 'inferenceMs' ? ' is-model' : ''}${hot ? ' is-hot' : ''}`} style={{ width: `${width}%` }} />
                </span>
                <span className="latency-value">{value.toFixed(0)} ms</span>
              </div>
            )
          })}
          <div className="latency-footer">
            <span>{t('session', 'latencyTotal')} <strong>{formatDuration(clocksTotal(latest.clocks))}</strong></span>
            <span>{t('session', 'latencyModelP50')} <strong>{formatDuration(p50Inference)}</strong></span>
          </div>
        </div>
      )}
    </Card>
  )
}

export function BudgetEgressPanel(): React.JSX.Element {
  const t = useT()
  return (
    <Card title={t('session', 'budgetTitle')} subtitle={t('session', 'budgetSubtitle')}>
      <UsageMeter />
    </Card>
  )
}

export function ActivityFeed(): React.JSX.Element {
  const t = useT()
  return (
    <Card title={t('session', 'activityTitle')} subtitle={t('session', 'activitySubtitle')}>
      <ActivityLog />
    </Card>
  )
}

export function Inspector(): React.JSX.Element {
  const t = useT()
  return (
    <aside className="inspector" aria-label={t('common', 'inspectorLabel')}>
      <BudgetEgressPanel />
      <LatencyPanel />
      <ActivityFeed />
    </aside>
  )
}
