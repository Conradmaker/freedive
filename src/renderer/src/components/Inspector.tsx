import { effectiveMode } from '@shared/settings-v2'
import {
  IconAlertTriangle,
  IconInfoCircle,
  IconListCheck,
  IconRotateClockwise
} from '@tabler/icons-react'
import type { LatencyClocks } from '@shared/events'
import { Fragment, useState } from 'react'
import { useElapsedMs } from '../hooks/useElapsedMs'
import { useT } from '../i18n'
import { describeAction, formatCacheHitRate, formatCount, formatElapsed, PHASE_LABEL_KEY, RISK_KEY, STATUS_KEY } from '../lib/format'
import { providerLabel as formatProviderLabel } from '../lib/provider-ui'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import type { TimelineAction } from '../store/reducer'
import { Button, CloseButton, cx, EmptyState, Segmented } from './ui'
import { ActivityLog } from './session/ActivityLog'
import { ActionIcon } from './session/ThinkingSteps'

const CLOCK_ROWS: Array<{ key: keyof LatencyClocks; labelKey: string }> = [
  { key: 'observeMs', labelKey: 'latencyObserve' },
  { key: 'transportMs', labelKey: 'latencyTransport' },
  { key: 'inferenceMs', labelKey: 'latencyModel' },
  { key: 'dispatchMs', labelKey: 'latencyDispatch' },
  { key: 'appResponseMs', labelKey: 'latencyAppResponse' },
  { key: 'feedbackMs', labelKey: 'latencyVoice' }
]

const LATENCY_BUDGET_MS = 800

const DETAIL_REASON_KEY: Record<string, string> = {
  'repeat-no-change': 'repeatNoChange',
  'stale-target': 'staleTarget',
  'post-check-unverified': 'postCheckUnverified'
}

type InspectorTab = 'overview' | 'steps' | 'activity'

function clocksTotal(clocks: LatencyClocks): number {
  return CLOCK_ROWS.reduce((sum, row) => sum + (clocks[row.key] ?? 0), 0)
}

/**
 * affectUI Usage Meter, for one session: the time used against the session's limit (Settings › Safety),
 * then what was sent to the model. Skydive keeps this in the plan; here it is on every run.
 */
function UsageMeter({
  elapsedMs,
  minutes,
  warn,
  frames,
  requests,
  tokens,
  cachedInputTokens,
  totalInputTokens
}: {
  elapsedMs: number
  minutes?: number
  warn: boolean
  frames: number
  requests: number
  tokens: number
  cachedInputTokens?: number
  totalInputTokens?: number
}): React.JSX.Element {
  const t = useT()
  const percent = minutes ? Math.min(100, Math.round(elapsedMs / (minutes * 600))) : undefined
  const cacheTag = formatCacheHitRate(cachedInputTokens, totalInputTokens)
  const tokenDisplay = tokens > 0 ? (cacheTag ? `${formatCount(tokens)} · ${cacheTag}` : formatCount(tokens)) : '—'
  const rows: Array<[string, string]> = [
    [t('session', 'usageScreens'), String(frames)],
    [t('session', 'usageRequests'), String(requests)],
    [t('session', 'usageTokens'), tokenDisplay]
  ]
  return (
    <section className="inspector-meter" aria-label={t('session', 'usageTitle')} data-testid="inspector-usage">
      <div className="inspector-meter-head">
        <div className="inspector-meter-total">
          <strong>{formatElapsed(elapsedMs)}</strong>
          {minutes ? <span>{t('session', 'usageOfMinutes', { minutes })}</span> : null}
        </div>
        {percent !== undefined && (
          <span className={cx('inspector-meter-badge', warn ? 'is-over' : 'is-under')}>{percent}%</span>
        )}
      </div>
      {percent !== undefined && (
        <div className="inspector-meter-bar" aria-hidden="true">
          <span className={cx('inspector-meter-seg', warn ? 'is-warn' : 'is-usage')} style={{ width: `${percent}%` }} />
        </div>
      )}
      <dl className="inspector-meter-rows">
        {rows.map(([label, value]) => (
          <div key={label} className="inspector-stat">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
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
  const budget = useAppStore((state) => state.budget)
  const egress = useAppStore((state) => state.egress)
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
      : PHASE_LABEL_KEY[phase]
  const hasData = timeline.length > 0 || phase !== 'idle'

  if (!hasData) {
    return (
      <div role="tabpanel" id="inspector-panel" aria-label={t('session', 'tabOverview')}>
        <EmptyState
          bare
          className="inspector-empty"
          icon={<IconInfoCircle size={18} aria-hidden="true" />}
          title={t('session', 'inspectorEmpty')}
          description={t('session', 'inspectorEmptyText')}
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
          <dt>{t('session', 'statProvider')}</dt>
          <dd>{providerLabel ?? '—'}</dd>
        </div>
        <div className="inspector-stat">
          <dt>{t('session', 'statMode')}</dt>
          <dd>{modeLabel}</dd>
        </div>
      </dl>
      <UsageMeter
        elapsedMs={elapsedMs ?? 0}
        minutes={settings?.sessionBudgetMinutes}
        warn={budget?.level === 'warn' || budget?.level === 'exceeded'}
        frames={budget?.stats?.frames ?? egress?.totalFrames ?? 0}
        requests={budget?.stats?.requests ?? egress?.totalTextTurns ?? 0}
        tokens={egress?.totalTokens ?? 0}
        cachedInputTokens={egress?.cachedInputTokens}
        totalInputTokens={egress?.totalInputTokens}
      />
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
          <section className="inspector-meter" aria-label={t('session', 'latencyTitle')} data-testid="inspector-latency">
            <div className="inspector-meter-head">
              <div className="inspector-meter-total">
                <strong>{totalMs}</strong>
                <small>ms</small>
                <span>{t('session', 'latencyTitle')}</span>
              </div>
              <span className={cx('inspector-meter-badge', under ? 'is-under' : 'is-over')}>
                {under
                  ? t('session', 'latencyUnderBudget', { ms: deltaMs })
                  : t('session', 'latencyOverBudget', { ms: Math.abs(deltaMs) })}
              </span>
            </div>
            <div className="inspector-meter-bar" aria-hidden="true">
              {segments.map((seg) => (
                <span
                  key={seg.key}
                  className={cx('inspector-meter-seg', `is-${seg.key}`)}
                  style={{ width: `${Math.max(4, (seg.value / barBase) * 100)}%` }}
                />
              ))}
            </div>
            {segments.length > 0 && (
              <div className="inspector-meter-legend">
                {segments.map((seg) => (
                  <span key={seg.key} className="inspector-meter-item">
                    <span className={cx('inspector-meter-dot', `is-${seg.key}`)} aria-hidden="true" />
                    <span className="inspector-meter-item-label">{t('session', seg.labelKey as never)}</span>
                    <strong className="inspector-meter-item-val">{seg.value} ms</strong>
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
  // One card per request, under its own words (affectUI Settings groups) once there is more than one;
  // a failed step's Retry sends the request it belongs to.
  const groups: Array<{ id: string; ask?: string; items: TimelineAction[] }> = []
  let ask: { id: string; text: string } | undefined
  for (const entry of timeline) {
    if (entry.kind === 'user') ask = entry
    else if (entry.kind === 'action') {
      const last = groups[groups.length - 1]
      if (last && last.id === (ask?.id ?? '')) last.items.push(entry)
      else groups.push({ id: ask?.id ?? '', ask: ask?.text, items: [entry] })
    }
  }
  const retryDisabled = Boolean(pendingApproval) || phase === 'thinking' || phase === 'acting' || phase === 'awaiting_approval'

  if (actions.length === 0) {
    return (
      <div role="tabpanel" id="inspector-panel" aria-label={t('session', 'tabSteps')}>
        <EmptyState
          bare
          className="inspector-empty"
          icon={<IconListCheck size={18} aria-hidden="true" />}
          title={t('session', 'stepsEmpty')}
          description={t('session', 'stepsEmptyText')}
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
      {groups.map((group) => (
        <Fragment key={group.id || 'steps'}>
          {groups.length > 1 && (
            <h3 className="inspector-steps-ask" id={`steps-${group.id}`}>
              {group.ask}
            </h3>
          )}
          <ol
            className="inspector-steps"
            {...(groups.length > 1 ? { 'aria-labelledby': `steps-${group.id}` } : { 'aria-label': t('session', 'stepsLabel') })}
          >
            {group.items.map((entry) => {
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
                      <ActionIcon action={entry.action} />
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
                            onClick={() => void sendText(group.ask ?? t('session', 'retryTaskPrompt'))}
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
        </Fragment>
      ))}
    </div>
  )
}

/** The session's side panel, after affectUI AI Chat / Agents' brief panel: segmented tabs, labelled cards. */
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
          variant="tray"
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
