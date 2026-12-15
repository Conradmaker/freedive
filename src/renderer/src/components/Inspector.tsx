import { IconClock } from '@tabler/icons-react'
import type { LatencyClocks } from '@shared/events'
import { formatClock, formatDuration } from '../lib/format'
import { useAppStore } from '../store/app-store'
import type { LatencyRecord } from '../store/reducer'
import { Card } from './ui'
import { ActivityLog } from './session/ActivityLog'
import { UsageMeter } from './session/UsageMeter'

const CLOCK_ROWS: Array<{ key: keyof LatencyClocks; label: string }> = [
  { key: 'observeMs', label: 'Observe' },
  { key: 'transportMs', label: 'Transport' },
  { key: 'inferenceMs', label: 'Model' },
  { key: 'dispatchMs', label: 'Dispatch' },
  { key: 'appResponseMs', label: 'App response' },
  { key: 'feedbackMs', label: 'Voice' }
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
  const history = useAppStore((state) => state.latencyHistory)
  const latest: LatencyRecord | undefined = history[history.length - 1]
  const inferenceValues = history
    .map((record) => record.clocks.inferenceMs)
    .filter((value): value is number => typeof value === 'number')
  const p50Inference = percentile(inferenceValues, 0.5)

  return (
    <Card title="Latency" subtitle="Six clocks per turn · 800 ms budget" actions={latest ? <span className="card-meta">{formatClock(latest.at)}</span> : undefined}>
      {!latest ? (
        <div className="inspector-empty">
          <IconClock size={16} stroke={1.7} aria-hidden="true" />
          <span>Latency clocks appear after the first turn.</span>
        </div>
      ) : (
        <div className="latency">
          {CLOCK_ROWS.map((row) => {
            const value = latest.clocks[row.key] ?? 0
            const width = Math.max(2, Math.min(100, (value / LATENCY_BUDGET_MS) * 100))
            const hot = row.key === 'inferenceMs' && value > 600
            return (
              <div className="latency-row" key={row.key}>
                <span className="latency-label">{row.label}</span>
                <span className="latency-track">
                  <span className={`latency-fill${row.key === 'inferenceMs' ? ' is-model' : ''}${hot ? ' is-hot' : ''}`} style={{ width: `${width}%` }} />
                </span>
                <span className="latency-value">{value.toFixed(0)} ms</span>
              </div>
            )
          })}
          <div className="latency-footer">
            <span>Total <strong>{formatDuration(clocksTotal(latest.clocks))}</strong></span>
            <span>Model p50 <strong>{formatDuration(p50Inference)}</strong></span>
          </div>
        </div>
      )}
    </Card>
  )
}

export function BudgetEgressPanel(): React.JSX.Element {
  return (
    <Card title="Budget" subtitle="Session time and egress">
      <UsageMeter />
    </Card>
  )
}

export function ActivityFeed(): React.JSX.Element {
  return (
    <Card title="Activity" subtitle="Engine events across sessions">
      <ActivityLog />
    </Card>
  )
}

export function Inspector(): React.JSX.Element {
  return (
    <aside className="inspector" aria-label="Session inspector">
      <BudgetEgressPanel />
      <LatencyPanel />
      <ActivityFeed />
    </aside>
  )
}
