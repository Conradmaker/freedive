import {
  IconActivity,
  IconCircleCheck,
  IconClock,
  IconCloudUpload,
  IconGauge,
  IconHistory,
  IconShieldLock
} from '@tabler/icons-react'
import type { LatencyClocks } from '@shared/events'
import { useEffect, useState } from 'react'
import { formatClock, formatDuration, formatElapsed } from '../lib/format'
import { useAppStore } from '../store/app-store'
import type { LatencyRecord } from '../store/reducer'
import { Badge, Card, cx } from './ui'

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
    <Card
      title="Latency"
      subtitle="Six clocks per turn · 800 ms budget"
      actions={latest ? <span className="card-meta">{formatClock(latest.at)}</span> : undefined}
    >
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
                  <span
                    className={cx('latency-fill', row.key === 'inferenceMs' && 'is-model', hot && 'is-hot')}
                    style={{ width: `${width}%` }}
                  />
                </span>
                <span className="latency-value">{value.toFixed(0)} ms</span>
              </div>
            )
          })}
          <div className="latency-footer">
            <span>
              Total <strong>{formatDuration(clocksTotal(latest.clocks))}</strong>
            </span>
            <span>
              Model p50 <strong>{formatDuration(p50Inference)}</strong>
            </span>
          </div>
        </div>
      )}
    </Card>
  )
}

export function BudgetEgressPanel(): React.JSX.Element {
  const budget = useAppStore((state) => state.budget)
  const egress = useAppStore((state) => state.egress)
  const settings = useAppStore((state) => state.settings)
  const phase = useAppStore((state) => state.phase)
  const timeline = useAppStore((state) => state.timeline)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [phase])

  const budgetMinutes = settings?.sessionBudgetMinutes ?? 30
  const limitMs = Math.max(1, budgetMinutes * 60_000)
  let elapsedMs = budget?.stats?.elapsedMs ?? 0
  if (egress?.startedAt) {
    elapsedMs = Math.max(elapsedMs, now - egress.startedAt)
  } else if (phase !== 'idle') {
    const first = timeline.find((entry) => entry.kind !== 'annotation')
    if (first) elapsedMs = Math.max(elapsedMs, now - first.at)
  }
  const ratio = Math.max(0, Math.min(1, elapsedMs / limitMs))
  const level = budget?.level ?? 'ok'
  const levelTone = level === 'exceeded' ? 'danger' : level === 'warn' ? 'warning' : 'success'

  return (
    <>
      <Card
        title="Budget"
        subtitle={`${budgetMinutes} min session limit`}
        actions={<Badge tone={levelTone}>{level === 'ok' ? 'On track' : level === 'warn' ? 'Warning' : 'Exceeded'}</Badge>}
      >
        <div className="budget">
          <div className="budget-top">
            <span className="budget-elapsed">{formatElapsed(elapsedMs)}</span>
            <span className="budget-limit">of {formatElapsed(limitMs)}</span>
          </div>
          <div
            className="budget-track"
            role="progressbar"
            aria-label="Session time budget"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(ratio * 100)}
          >
            <span
              className={cx('budget-fill', level !== 'ok' && `is-${level}`)}
              style={{ width: `${Math.max(2, ratio * 100)}%` }}
            />
          </div>
          <div className="budget-stats">
            <span>
              <strong>{budget?.stats?.frames ?? egress?.totalFrames ?? 0}</strong> frames
            </span>
            <span>
              <strong>{budget?.stats?.requests ?? egress?.totalTextTurns ?? 0}</strong> requests
            </span>
            <span>
              warn at <strong>{settings?.warnAtPercent ?? 80}%</strong>
            </span>
          </div>
          {budget?.reason && (
            <p className="budget-reason">{budget.reason}</p>
          )}
        </div>
      </Card>
      <Card
        title="Egress ledger"
        subtitle="What left this device · counts only, never content"
        actions={<IconShieldLock size={15} stroke={1.7} className="card-icon" aria-hidden="true" />}
      >
        <div className="egress">
          <div className="egress-grid">
            <div className="egress-stat">
              <span className="egress-value">{egress?.totalFrames ?? 0}</span>
              <span className="egress-label">frames</span>
            </div>
            <div className="egress-stat">
              <span className="egress-value">{(egress?.totalAudioSeconds ?? 0).toFixed(1)}</span>
              <span className="egress-label">audio s</span>
            </div>
            <div className="egress-stat">
              <span className="egress-value">{egress?.totalTextTurns ?? 0}</span>
              <span className="egress-label">text turns</span>
            </div>
          </div>
          {egress && Object.keys(egress.framesByProvider).length > 0 && (
            <div className="egress-providers">
              {Object.entries(egress.framesByProvider).map(([providerId, frames]) => (
                <span className="egress-chip" key={providerId}>
                  {providerId} · {frames} frames · {egress.textTurnsByProvider[providerId] ?? 0} turns
                </span>
              ))}
            </div>
          )}
          {egress && egress.domains.length > 0 && (
            <div className="egress-domains">
              <span className="egress-domain-label">
                <IconCloudUpload size={12} stroke={1.8} aria-hidden="true" /> domains mentioned
              </span>
              <div className="egress-chips">
                {egress.domains.map((domain) => (
                  <span className="egress-chip" key={domain}>
                    {domain}
                  </span>
                ))}
              </div>
            </div>
          )}
          {!egress && (
            <p className="inspector-note">
              Frames, audio seconds and text turns are counted per provider. Prompts and screenshots are never stored
              in the ledger.
            </p>
          )}
        </div>
      </Card>
    </>
  )
}

const ACTIVITY_ICON: Record<string, React.JSX.Element> = {
  transcript: <IconActivity size={13} stroke={1.8} aria-hidden="true" />,
  approval: <IconShieldLock size={13} stroke={1.8} aria-hidden="true" />,
  budget: <IconGauge size={13} stroke={1.8} aria-hidden="true" />,
  session: <IconCircleCheck size={13} stroke={1.8} aria-hidden="true" />,
  error: <IconClock size={13} stroke={1.8} aria-hidden="true" />
}

export function ActivityFeed(): React.JSX.Element {
  const activity = useAppStore((state) => state.activity)
  return (
    <Card
      title="Activity"
      subtitle="Engine events across sessions"
      actions={<IconHistory size={15} stroke={1.7} className="card-icon" aria-hidden="true" />}
    >
      {activity.length === 0 ? (
        <div className="inspector-empty">
          <IconHistory size={16} stroke={1.7} aria-hidden="true" />
          <span>Nothing yet. Activity from the engine will appear here.</span>
        </div>
      ) : (
        <ul className="activity-list" data-testid="activity-feed">
          {activity.slice(0, 12).map((entry) => (
            <li className="activity-row" key={entry.id}>
              <span className={cx('activity-icon', `type-${entry.type}`)}>
                {entry.type.startsWith('action') ? <IconActivity size={13} stroke={1.8} aria-hidden="true" /> : ACTIVITY_ICON[entry.type] ?? <IconActivity size={13} stroke={1.8} aria-hidden="true" />}
              </span>
              <span className="activity-summary">{entry.summary}</span>
              <span className="activity-time">{formatClock(entry.at)}</span>
            </li>
          ))}
        </ul>
      )}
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
