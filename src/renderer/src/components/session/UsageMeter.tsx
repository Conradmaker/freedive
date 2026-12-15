import { IconCloudUpload, IconShieldLock } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { NumberTicker } from '../../affectui/NumberTicker'
import { formatElapsed } from '../../lib/format'
import { useAppStore } from '../../store/app-store'
import { Badge } from '../ui'

export function UsageMeter(): React.JSX.Element {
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
  const elapsedSec = Math.round(elapsedMs / 1000)

  return (
    <div className="usage-meter">
      <div className="usage-meter-head">
        <span>
          <NumberTicker value={elapsedSec} duration={600} />s elapsed of {formatElapsed(limitMs)}
        </span>
        <Badge tone={levelTone}>{level === 'ok' ? 'On track' : level === 'warn' ? 'Warning' : 'Exceeded'}</Badge>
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
          className="budget-fill"
          style={{ width: `${Math.max(2, ratio * 100)}%` }}
          data-level={level}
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
      {budget?.reason && <p className="budget-reason">{budget.reason}</p>}
      <div className="egress-block">
        <div className="egress-head">
          <IconShieldLock size={14} stroke={1.8} aria-hidden="true" />
          <span>Egress ledger</span>
          <span className="egress-sub">counts only, never content</span>
        </div>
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
      </div>
    </div>
  )
}
