import { effectiveMode } from '@shared/settings-v2'
import {
  IconAlertTriangle,
  IconCheck,
  IconClock,
  IconHistory,
  IconInfoCircle,
  IconListCheck,
  IconRotateClockwise
} from '@tabler/icons-react'
import type { LatencyClocks } from '@shared/events'
import { useEffect, useState } from 'react'
import { useT } from '../i18n'
import { describeAction, formatClock, formatDuration, formatElapsed, RISK_KEY, STATUS_KEY } from '../lib/format'
import { providerLabel as formatProviderLabel } from '../lib/provider-ui'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import type { LatencyRecord, TimelineAction } from '../store/reducer'
import { Button, Card, CloseButton, cx, EmptyState, Segmented } from './ui'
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

const PHASE_STATUS_KEY: Record<string, string> = {
  idle: 'phaseIdle',
  listening: 'phaseListening',
  transcribing: 'phaseTranscribing',
  thinking: 'phaseThinking',
  acting: 'phaseActing',
  awaiting_approval: 'phaseApprovalNeeded',
  speaking: 'phaseSpeaking',
  done: 'done',
  error: 'phaseError'
}

const DETAIL_REASON_KEY: Record<string, string> = {
  'repeat-no-change': 'repeatNoChange',
  'stale-target': 'staleTarget',
  'post-check-unverified': 'postCheckUnverified'
}

type InspectorTab = 'overview' | 'steps' | 'activity'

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
          icon={<IconClock size={18} aria-hidden="true" />}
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

function useElapsedMs(): number | undefined {
  const phase = useAppStore((state) => state.phase)
  const timeline = useAppStore((state) => state.timeline)
  const egress = useAppStore((state) => state.egress)
  const [now, setNow] = useState(() => Date.now())
  const active = phase !== 'idle' && phase !== 'done' && phase !== 'error'

  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active])

  const first = timeline.find((entry) => entry.kind !== 'annotation')
  const startAt = egress?.startedAt ?? first?.at
  if (!startAt) return undefined
  if (!active) {
    const last = timeline[timeline.length - 1]
    const endAt = last && 'at' in last ? last.at : now
    return Math.max(0, endAt - startAt)
  }
  return Math.max(0, now - startAt)
}

function OverviewPanel({
  elapsedMs,
  onShowSteps
}: {
  elapsedMs?: number
  onShowSteps: () => void
}): React.JSX.Element {
  const t = useT()
  const phase = useAppStore((state) => state.phase)
  const timeline = useAppStore((state) => state.timeline)
  const latencyHistory = useAppStore((state) => state.latencyHistory)
  const lastVerification = useAppStore((state) => state.lastVerification)
  const settings = useAppStore((state) => state.settings)
  const providers = useAppStore((state) => state.providers)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const actions = timeline.filter((entry): entry is TimelineAction => entry.kind === 'action')
  const doneActions = actions.filter((entry) => entry.status === 'done').length
  const providerId = settingsV2?.providerId ?? settings?.providerId
  const activeProvider = providers.find((provider) => provider.id === providerId)
  const providerLabel =
    providerId === 'demo'
      ? t('onboarding', 'providerDemo')
      : activeProvider
        ? formatProviderLabel(activeProvider, t as never)
        : providerId
  const mode = effectiveMode({ providerId, mode: settingsV2?.mode ?? settings?.mode ?? 'dry-run' })
  const modeLabel = mode === 'drive' ? t('session', 'drive') : t('session', 'dryRun')
  const statusKey =
    phase === 'done' && lastVerification === 'stopped'
      ? 'doneStopped'
      : PHASE_STATUS_KEY[phase] ?? 'phaseIdle'
  const hasData = timeline.length > 0 || phase !== 'idle'

  if (!hasData) {
    return (
      <div role="tabpanel" id="inspector-panel" aria-label={t('session', 'tabOverview')}>
        <EmptyState
          bare
          className="inspector-empty"
          icon={<IconInfoCircle size={18} aria-hidden="true" />}
          title={t('session', 'inspectorEmpty')}
        />
      </div>
    )
  }

  return (
    <div role="tabpanel" id="inspector-panel" aria-label={t('session', 'tabOverview')}>
      <dl className="inspector-stats">
        <div className="inspector-stat">
          <dt>{t('session', 'statusLabel')}</dt>
          <dd>{t('session', statusKey as never)}</dd>
        </div>
        <div className="inspector-stat">
          <dt>{t('session', 'elapsed')}</dt>
          <dd>{typeof elapsedMs === 'number' ? formatElapsed(elapsedMs) : '—'}</dd>
        </div>
        <div className="inspector-stat">
          <dt>{t('session', 'tabSteps')}</dt>
          <dd>
            {actions.length > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                className="inspector-result-btn"
                onClick={onShowSteps}
              >
                {doneActions}/{actions.length}
              </Button>
            ) : (
              '—'
            )}
          </dd>
        </div>
        <div className="inspector-stat">
          <dt>{t('session', 'statToolCalls')}</dt>
          <dd>{actions.length}</dd>
        </div>
        <div className="inspector-stat">
          <dt>{t('session', 'statProvider')}</dt>
          <dd>{providerLabel ?? '—'}</dd>
        </div>
        <div className="inspector-stat">
          <dt>{t('session', 'statMode')}</dt>
          <dd>{modeLabel}</dd>
        </div>
      </dl>
      {(() => {
        const latest = latencyHistory[latencyHistory.length - 1]
        if (!latest) return null
        const totalMs = Math.round(clocksTotal(latest.clocks))
        const deltaMs = LATENCY_BUDGET_MS - totalMs
        const under = deltaMs >= 0
        const barBase = Math.max(totalMs, 1)
        const segments = CLOCK_ROWS.map((row) => ({
          key: row.key,
          labelKey: row.labelKey,
          value: Math.max(0, Math.round(latest.clocks[row.key] ?? 0))
        })).filter((seg) => seg.value > 0)
        return (
          <section className="inspector-latency" aria-label={t('session', 'latencyTitle')} data-testid="inspector-latency-summary">
            <div className="inspector-latency-head">
              <div className="inspector-latency-total">
                <strong>{totalMs} ms</strong>
                <span>{t('session', 'latencyTitle')}</span>
              </div>
              <span className={cx('inspector-latency-budget', under ? 'is-under' : 'is-over')}>
                {under
                  ? t('session', 'latencyUnderBudget', { ms: deltaMs })
                  : t('session', 'latencyOverBudget', { ms: Math.abs(deltaMs) })}
              </span>
            </div>
            <div className="inspector-latency-bar" aria-hidden="true">
              {segments.map((seg) => (
                <span
                  key={seg.key}
                  className={cx('inspector-latency-seg', `is-${seg.key}`)}
                  style={{ width: `${Math.max(4, (seg.value / barBase) * 100)}%` }}
                />
              ))}
            </div>
            {segments.length > 0 && (
              <div className="inspector-latency-legend">
                {segments.map((seg) => (
                  <span key={seg.key} className="inspector-latency-item">
                    <span className={cx('inspector-latency-dot', `is-${seg.key}`)} aria-hidden="true" />
                    <span className="inspector-latency-item-label">{t('session', seg.labelKey as never)}</span>
                    <strong className="inspector-latency-item-val">{seg.value} ms</strong>
                  </span>
                ))}
              </div>
            )}
          </section>
        )
      })()}
    </div>
  )
}

function StepsPanel(): React.JSX.Element {
  const t = useT()
  const timeline = useAppStore((state) => state.timeline)
  const phase = useAppStore((state) => state.phase)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const sendText = useAppStore((state) => state.sendText)
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined)
  const actions = timeline.filter((entry): entry is TimelineAction => entry.kind === 'action')
  const selected = actions.find((entry) => entry.id === selectedId) ?? actions[actions.length - 1]
  const lastUser = [...timeline].reverse().find((entry) => entry.kind === 'user')
  const retryDisabled = Boolean(pendingApproval) || phase === 'thinking' || phase === 'acting' || phase === 'awaiting_approval'

  if (actions.length === 0) {
    return (
      <div role="tabpanel" id="inspector-panel" aria-label={t('session', 'tabSteps')}>
        <EmptyState
          bare
          className="inspector-empty"
          icon={<IconListCheck size={18} aria-hidden="true" />}
          title={t('session', 'stepsEmpty')}
        />
      </div>
    )
  }

  const localizeDetail = (action: TimelineAction): string | undefined => {
    if (action.detailKey) {
      const [ns, ...rest] = action.detailKey.split('.')
      const key = rest.join('.')
      if (ns === 'session' || ns === 'common' || ns === 'hud' || ns === 'errors') {
        const out = t(ns as never, key as never)
        if (out && out !== `${ns}.${key}`) return out
      }
    }
    if (action.detail === 'Dry run: input not injected') return t('session', 'dryRunNotInjected')
    if (action.detail === 'Recorded by dry-run driver') return t('session', 'dryRunRecorded')
    if (action.detail && DETAIL_REASON_KEY[action.detail]) {
      return t('errors', DETAIL_REASON_KEY[action.detail] as never)
    }
    return action.detail
  }

  return (
    <div role="tabpanel" id="inspector-panel" aria-label={t('session', 'tabSteps')}>
      <ol className="inspector-steps" aria-label={t('session', 'stepsLabel')}>
        {actions.map((entry, index) => {
          const active = selected?.id === entry.id
          const failed = entry.status === 'error' || entry.status === 'blocked'
          const detail = localizeDetail(entry)
          const postCheckText =
            entry.postCheck === 'verified'
              ? t('session', 'postCheckVerified')
              : entry.postCheck === 'unverified'
                ? t('session', 'postCheckUnverified')
                : undefined
          const riskText = entry.risk ? t('hud', RISK_KEY[entry.risk] as never) : undefined
          return (
            <li key={entry.id} className={cx('inspector-step-item', `is-${entry.status}`)}>
              <button
                type="button"
                className={cx('inspector-step-row', active && 'is-selected')}
                aria-expanded={active}
                onClick={() => setSelectedId(entry.id)}
              >
                <span className={cx('inspector-trail-node', `is-${entry.status}`)} aria-hidden="true">
                  {entry.status === 'done' ? <IconCheck size={10} stroke={2.5} /> : index + 1}
                </span>
                <span className="inspector-step-text">
                  <span className="inspector-step-name">{describeAction(entry.action, t as never)}</span>
                  {detail && <span className="inspector-step-desc">{detail}</span>}
                </span>
                <span className={cx('inspector-step-status', `is-${entry.status}`)}>{t('session', STATUS_KEY[entry.status] as never)}</span>
              </button>
              {active && (
                <div className="inspector-step-detail">
                  <div className="inspector-detail-row">
                    <span className="inspector-detail-label">{t('session', 'stepDetail')}</span>
                    <p className="inspector-detail-value">{describeAction(entry.action, t as never)}</p>
                  </div>
                  <div className="inspector-detail-row">
                    <span className="inspector-detail-label">{t('session', 'statusLabel')}</span>
                    <p className="inspector-detail-value">{t('session', STATUS_KEY[entry.status] as never)}</p>
                  </div>
                  <div className="inspector-detail-row">
                    <span className="inspector-detail-label">{t('session', 'statMode')}</span>
                    <p className="inspector-detail-value">
                      {entry.mode === 'drive' ? t('session', 'drive') : t('session', 'dryRun')}
                    </p>
                  </div>
                  {riskText && (
                    <div className="inspector-detail-row">
                      <span className="inspector-detail-label">{t('session', 'riskLabel')}</span>
                      <p className="inspector-detail-value">{riskText}</p>
                    </div>
                  )}
                  {postCheckText && (
                    <div className="inspector-detail-row">
                      <span className="inspector-detail-label">{t('session', 'postCheckLabel')}</span>
                      <p className="inspector-detail-value">{postCheckText}</p>
                    </div>
                  )}
                  {detail && <pre className="inspector-detail-code">{detail}</pre>}
                  {!detail && !postCheckText && !riskText && (
                    <p className="inspector-detail-value">{t('session', 'stepNoDetail')}</p>
                  )}
                  {failed && (
                    <div className="inspector-failed-row">
                      <span>
                        <IconAlertTriangle size={16} aria-hidden="true" />
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="inspector-retry-btn"
                        icon={<IconRotateClockwise size={14} aria-hidden="true" />}
                        disabled={retryDisabled}
                        onClick={() => {
                          if (lastUser && lastUser.kind === 'user') void sendText(lastUser.text)
                          else void sendText(t('session', 'retryTaskPrompt'))
                        }}
                      >
                        {t('session', 'errorRetry')}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export function Inspector({ onClose }: { onClose?: () => void }): React.JSX.Element {
  const t = useT()
  const [tab, setTab] = useState<InspectorTab>('overview')
  const elapsedMs = useElapsedMs()
  const tabs = [
    { value: 'overview' as const, label: t('session', 'tabOverview'), controls: 'inspector-panel' },
    { value: 'steps' as const, label: t('session', 'tabSteps'), controls: 'inspector-panel' },
    { value: 'activity' as const, label: t('session', 'tabActivity'), controls: 'inspector-panel' }
  ]

  return (
    <aside className="inspector" aria-label={t('common', 'inspectorLabel')}>
      <div className="inspector-header">
        <h2 className="inspector-title">{t('session', 'inspector')}</h2>
        {onClose && <CloseButton onClick={onClose} label={t('session', 'inspectorHide')} />}
      </div>
      <div className="inspector-tabs">
        <Segmented<InspectorTab>
          value={tab}
          options={tabs}
          onChange={setTab}
          ariaLabel={t('session', 'inspector')}
          size="sm"
          variant="underline"
          fullWidth
          kind="tabs"
          className="session-inspector-tabs"
        />
      </div>
      <div className="inspector-body">
        {tab === 'overview' && <OverviewPanel elapsedMs={elapsedMs} onShowSteps={() => setTab('steps')} />}
        {tab === 'steps' && <StepsPanel />}
        {tab === 'activity' && (
          <div role="tabpanel" id="inspector-panel" aria-label={t('session', 'tabActivity')}>
            <ActivityLog />
          </div>
        )}
      </div>
    </aside>
  )
}

export function InspectorHistoryIcon(): React.JSX.Element {
  return <IconHistory size={18} aria-hidden="true" />
}
