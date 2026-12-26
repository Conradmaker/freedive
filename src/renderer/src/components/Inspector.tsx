import {
  IconAlertCircle,
  IconArrowUpRight,
  IconBolt,
  IconCheck,
  IconChevronDown,
  IconClock,
  IconDeviceDesktop,
  IconListCheck,
  IconRotateClockwise
} from '@tabler/icons-react'
import type { LatencyClocks } from '@shared/events'
import { type ReactNode, useId, useState } from 'react'
import { useElapsedMs } from '../hooks/useElapsedMs'
import { useT } from '../i18n'
import { describeAction, formatCacheHitRate, formatCount, formatElapsed, STATUS_KEY } from '../lib/format'
import { providerLabel as formatProviderLabel } from '../lib/provider-ui'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import type { TimelineAction } from '../store/reducer'
import { ProviderLogo } from './ProviderLogo'
import { ActivityLog } from './session/ActivityLog'
import { cutState, foldRepeats, MISSED, QUIET, stepDetail } from './session/ThinkingSteps'
import { Button, CloseButton, EmptyState } from './ui'

const CLOCK_ROWS: Array<{ key: keyof LatencyClocks; labelKey: string }> = [
  { key: 'observeMs', labelKey: 'latencyObserve' },
  { key: 'transportMs', labelKey: 'latencyTransport' },
  { key: 'inferenceMs', labelKey: 'latencyModel' },
  { key: 'dispatchMs', labelKey: 'latencyDispatch' },
  { key: 'appResponseMs', labelKey: 'latencyAppResponse' },
  { key: 'feedbackMs', labelKey: 'latencyVoice' }
]

/** The latest steps stay in view; the ones before them open on a click (affectUI Progress, "3 earlier steps"). */
const RECENT = 8

/** Which sections are folded, for as long as the window is open. */
const folded: Record<string, boolean> = { speed: true, activity: true }

/** One section of the panel: its name folds it. */
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }): React.JSX.Element {
  const [open, setOpen] = useState(!folded[id])
  const body = useId()
  return (
    <section className="details-section" data-testid={`details-${id}`}>
      <h3 className="details-head">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={body}
          onClick={() => {
            folded[id] = open
            setOpen(!open)
          }}
        >
          {title}
          <IconChevronDown size={14} aria-hidden="true" />
        </button>
      </h3>
      <div className="details-fold" id={body} data-open={open} inert={!open}>
        <div>{children}</div>
      </div>
    </section>
  )
}

function Row({ icon, name, value, warn = false }: { icon: ReactNode; name: string; value: ReactNode; warn?: boolean }): React.JSX.Element {
  return (
    <div className="details-row" data-warn={warn || undefined}>
      <dt>
        <span className="details-row-mark" aria-hidden="true">
          {icon}
        </span>
        {name}
      </dt>
      <dd>{value}</dd>
    </div>
  )
}

function Steps(): React.JSX.Element {
  const t = useT()
  const timeline = useAppStore((state) => state.timeline)
  const phase = useAppStore((state) => state.phase)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const sendText = useAppStore((state) => state.sendText)
  const [all, setAll] = useState(false)
  const busy = Boolean(pendingApproval) || phase === 'thinking' || phase === 'acting' || phase === 'awaiting_approval'
  // Under each request's own words once there is more than one; Retry sends the request the step belongs to.
  const groups: Array<{ id: string; ask?: string; items: Array<TimelineAction & { times?: number }> }> = []
  let ask: { id: string; text: string } | undefined
  let count = 0
  for (const entry of timeline) {
    if (entry.kind === 'user') ask = entry
    else if (entry.kind === 'action') {
      const last = groups[groups.length - 1]
      if (last && last.id === (ask?.id ?? '')) last.items.push(entry)
      else groups.push({ id: ask?.id ?? '', ask: ask?.text, items: [entry] })
    }
  }
  for (const group of groups) {
    group.items = foldRepeats(group.items)
    count += group.items.length
  }
  if (count === 0) {
    return <p className="details-none">{t('session', 'stepsEmptyText')}</p>
  }
  let skip = all || count <= RECENT + 1 ? 0 : count - RECENT
  const hidden = skip
  return (
    <>
      {hidden > 0 && (
        <button type="button" className="details-earlier" onClick={() => setAll(true)}>
          {t('session', 'stepsEarlier', { count: hidden })}
        </button>
      )}
      {groups.map((group) => {
        const items = group.items.slice(skip)
        skip = Math.max(0, skip - group.items.length)
        if (items.length === 0) return null
        return (
          <div key={group.id || 'steps'}>
            {groups.length > 1 && (
              <p className="details-ask" id={`steps-${group.id}`}>
                {group.ask}
              </p>
            )}
            <ol
              className="details-steps"
              {...(groups.length > 1 ? { 'aria-labelledby': `steps-${group.id}` } : { 'aria-label': t('session', 'stepsLabel') })}
            >
              {items.map((item) => {
                const missed = MISSED.has(item.status) && !cutState(item)
                const state = QUIET.has(item.status) ? undefined : t('session', (cutState(item) ?? STATUS_KEY[item.status]) as never)
                const note = [state, stepDetail(item, t as never) ?? (item.postCheck === 'unverified' ? t('session', 'postCheckUnverified') : undefined)]
                  .filter(Boolean)
                  .join(' · ')
                return (
                  <li key={item.id} data-status={item.status} data-missed={missed || undefined}>
                    <span className="details-step-mark" aria-hidden="true">
                      {item.status === 'done' ? <IconCheck size={10} stroke={3} /> : missed ? <IconAlertCircle size={16} /> : null}
                    </span>
                    <span className="details-step-text">
                      <span className="details-step-label">
                        {describeAction(item.action, t as never)}
                        {item.times ? ` ×${item.times}` : ''}
                      </span>
                      {note && <small>{note}</small>}
                      {(item.status === 'error' || item.status === 'blocked') && (
                        <Button
                          variant="secondary"
                          size="sm"
                          className="details-retry"
                          icon={<IconRotateClockwise size={14} aria-hidden="true" />}
                          disabled={busy}
                          onClick={() => void sendText(group.ask ?? t('session', 'retryTaskPrompt'))}
                        >
                          {t('session', 'errorRetry')}
                        </Button>
                      )}
                    </span>
                  </li>
                )
              })}
            </ol>
          </div>
        )
      })}
    </>
  )
}

function Usage(): React.JSX.Element {
  const t = useT()
  const elapsedMs = useElapsedMs() ?? 0
  const settings = useAppStore((state) => state.settings)
  const providers = useAppStore((state) => state.providers)
  const budget = useAppStore((state) => state.budget)
  const egress = useAppStore((state) => state.egress)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const providerId = settingsV2?.providerId ?? settings?.providerId
  const provider = providers.find((entry) => entry.id === providerId)
  const providerName = providerId === 'demo' ? t('onboarding', 'providerDemo') : provider ? formatProviderLabel(provider, t as never) : providerId
  const minutes = settings?.sessionBudgetMinutes
  const time = formatElapsed(elapsedMs)
  const tokens = egress?.totalTokens ?? 0
  const cached = formatCacheHitRate(egress?.cachedInputTokens, egress?.totalInputTokens)
  return (
    <dl className="details-rows">
      {providerId && <Row icon={<ProviderLogo id={providerId} label={providerName} size={16} bare />} name={t('session', 'statProvider')} value={providerName} />}
      <Row
        icon={<IconClock size={16} />}
        name={t('session', 'usageTime')}
        value={minutes ? t('session', 'usageTimeOf', { time, minutes }) : time}
        warn={budget?.level === 'warn' || budget?.level === 'exceeded'}
      />
      <Row icon={<IconDeviceDesktop size={16} />} name={t('session', 'usageScreens')} value={budget?.stats?.frames ?? egress?.totalFrames ?? 0} />
      <Row icon={<IconArrowUpRight size={16} />} name={t('session', 'usageRequests')} value={budget?.stats?.requests ?? egress?.totalTextTurns ?? 0} />
      {tokens > 0 && (
        <Row icon={<IconBolt size={16} />} name={t('session', 'usageTokens')} value={cached ? `${formatCount(tokens)} · ${cached}` : formatCount(tokens)} />
      )}
    </dl>
  )
}

/** Where the last step's time went. */
function Speed({ clocks }: { clocks: LatencyClocks }): React.JSX.Element {
  const t = useT()
  const parts = CLOCK_ROWS.map((row) => ({ ...row, ms: Math.max(0, Math.round(clocks[row.key] ?? 0)) })).filter((part) => part.ms > 0)
  const total = parts.reduce((sum, part) => sum + part.ms, 0)
  return (
    <div className="details-speed">
      <div className="details-bar" aria-hidden="true">
        {parts.map((part) => (
          <i key={part.key} data-part={part.key} style={{ flexGrow: Math.max(part.ms, total * 0.03) }} />
        ))}
      </div>
      <dl className="details-rows">
        {parts.map((part) => (
          <Row
            key={part.key}
            icon={<i className="details-dot" data-part={part.key} />}
            name={t('session', part.labelKey as never)}
            value={`${part.ms} ms`}
          />
        ))}
      </dl>
    </div>
  )
}

/**
 * The session's side panel, after affectUI AI Chat / Progress: one column of sections, each folding under its name —
 * what it did, what that used, and, folded at first, where the time went and the log.
 */
export function Inspector({ onClose }: { onClose?: () => void }): React.JSX.Element {
  const t = useT()
  const started = useAppStore((state) => state.timeline.length > 0 || state.phase !== 'idle')
  const last = useAppStore((state) => state.latencyHistory[state.latencyHistory.length - 1])
  return (
    <aside className="inspector" aria-label={t('common', 'inspectorLabel')}>
      <h2 className="sr-only">{t('session', 'inspector')}</h2>
      {onClose && <CloseButton onClick={onClose} label={t('session', 'inspectorHide')} />}
      {started ? (
        <div className="inspector-body">
          <Section id="steps" title={t('session', 'tabSteps')}>
            <Steps />
          </Section>
          <Section id="usage" title={t('session', 'usageTitle')}>
            <Usage />
          </Section>
          {last && (
            <Section id="speed" title={t('session', 'latencyTitle')}>
              <Speed clocks={last.clocks} />
            </Section>
          )}
          <Section id="activity" title={t('session', 'tabActivity')}>
            <ActivityLog />
          </Section>
        </div>
      ) : (
        <EmptyState
          bare
          className="inspector-empty"
          icon={<IconListCheck size={18} aria-hidden="true" />}
          title={t('session', 'stepsEmpty')}
          description={t('session', 'inspectorEmptyText')}
        />
      )}
    </aside>
  )
}
