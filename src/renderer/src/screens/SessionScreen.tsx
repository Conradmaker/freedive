import {
  IconArrowRight,
  IconCircleDot,
  IconEye,
  IconMail,
  IconPlayerStop,
  IconPlus,
  IconLayoutSidebarRight,
  IconSparkles,
  IconSquare,
  IconTerminal2
} from '@tabler/icons-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApprovalCard } from '../components/ApprovalCard'
import { drivePreflightIssues } from '../components/ReadinessBar'
import { Inspector } from '../components/Inspector'
import { ChatComposer as Composer } from '../components/session/ChatComposer'
import { VoiceStrip } from '../components/session/VoiceStrip'
import { Timeline } from '../components/Timeline'
import { VoiceOrb } from '../components/VoiceOrb'
import { Badge, cx, InlineNotice, Segmented } from '../components/ui'
import { useT } from '../i18n'
import { PHASE_LABEL_KEY, formatElapsed } from '../lib/format'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import '../styles/session.css'

const ACTIVE_PHASES = new Set(['thinking', 'acting', 'awaiting_approval', 'transcribing', 'speaking'])

export function SessionScreen(): React.JSX.Element {
  const t = useT()
  const reduced = useReducedMotion()
  const phase = useAppStore((state) => state.phase)
  const timeline = useAppStore((state) => state.timeline)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const settings = useAppStore((state) => state.settings)
  const micLevel = useAppStore((state) => state.micLevel)
  const lastSummary = useAppStore((state) => state.lastSummary)
  const egress = useAppStore((state) => state.egress)
  const budget = useAppStore((state) => state.budget)
  const sendText = useAppStore((state) => state.sendText)
  const setMode = useAppStore((state) => state.setMode)
  const respondApproval = useAppStore((state) => state.respondApproval)
  const newSession = useAppStore((state) => state.newSession)
  const stopSession = useAppStore((state) => state.stopSession)
  const permissions = useAppStore((state) => state.permissions)
  const refreshPermissions = useAppStore((state) => state.refreshPermissions)
  const statusesV2 = useSetupStore((state) => state.statusesV2)
  const openPermissionSettings = useSetupStore((state) => state.openPermissionSettings)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const [heroOrbSize, setHeroOrbSize] = useState(216)
  useEffect(() => {
    const update = (): void => {
      const h = typeof window !== 'undefined' ? window.innerHeight : 900
      const w = typeof window !== 'undefined' ? window.innerWidth : 1440
      // Short/narrow windows: shrink the hero orb so orb + title + suggestions
      // fit above the composer without the orb sliding under the header.
      setHeroOrbSize(w <= 980 || h <= 820 ? 144 : 216)
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  const stickRef = useRef(true)
  const prevCountRef = useRef(timeline.length)
  const [unread, setUnread] = useState(0)
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [inspectorTab, setInspectorTab] = useState<'usage' | 'activity'>('usage')
  const [now, setNow] = useState(() => Date.now())
  const [driveConfirm, setDriveConfirm] = useState(false)
  const [driveBlockers, setDriveBlockers] = useState<string[] | null>(null)

  const empty = timeline.length === 0 && !pendingApproval
  const active = ACTIVE_PHASES.has(phase) || phase === 'listening'
  const listening = phase === 'listening'
  const mode = settings?.mode ?? 'dry-run'

  const SUGGESTIONS = [
    { text: t('session', 'suggestionEmail'), icon: <IconMail size={15} stroke={1.8} aria-hidden="true" />, hint: t('session', 'suggestionEmailHint') },
    { text: t('session', 'suggestionCircle'), icon: <IconCircleDot size={15} stroke={1.8} aria-hidden="true" />, hint: t('session', 'suggestionCircleHint') },
    { text: t('session', 'suggestionCalculator'), icon: <IconSquare size={15} stroke={1.8} aria-hidden="true" />, hint: t('session', 'suggestionCalculatorHint') },
    { text: t('session', 'suggestionSummarize'), icon: <IconEye size={15} stroke={1.8} aria-hidden="true" />, hint: t('session', 'suggestionSummarizeHint') },
    { text: t('session', 'suggestionScroll'), icon: <IconTerminal2 size={15} stroke={1.8} aria-hidden="true" />, hint: t('session', 'suggestionScrollHint') }
  ]

  useEffect(() => {
    if (phase === 'idle' || phase === 'done') return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [phase])
  const firstAt = timeline.find((entry) => entry.kind !== 'annotation')
  const startedAt = egress?.startedAt ?? (firstAt && 'at' in firstAt ? (firstAt as { at: number }).at : now)
  const elapsedMs = Math.max(0, now - (startedAt as number))
  const frames = budget?.stats?.frames ?? egress?.totalFrames ?? 0
  const requests = budget?.stats?.requests ?? egress?.totalTextTurns ?? 0

  const scrollToBottom = useCallback(() => {
    const node = scrollRef.current
    if (!node) return
    if (typeof node.scrollTo === 'function') {
      node.scrollTo({ top: node.scrollHeight, behavior: reduced ? 'auto' : 'smooth' })
    } else {
      node.scrollTop = node.scrollHeight
    }
    stickRef.current = true
    setUnread(0)
  }, [reduced])

  useEffect(() => {
    const node = scrollRef.current
    if (!node) return
    const onScroll = (): void => {
      const gap = node.scrollHeight - node.scrollTop - node.clientHeight
      stickRef.current = gap < 80
      if (stickRef.current) setUnread(0)
    }
    node.addEventListener('scroll', onScroll, { passive: true })
    return () => node.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    const added = timeline.length - prevCountRef.current
    prevCountRef.current = timeline.length
    // Empty timeline = hero state: never auto-scroll (it would push the
    // orb under the header in short windows). Scroll-to-bottom only kicks
    // in once conversation entries exist.
    if (timeline.length === 0) return
    if (stickRef.current) {
      scrollToBottom()
    } else if (added > 0) {
      setUnread((v) => v + added)
    }
  }, [timeline.length, pendingApproval?.id, phase, scrollToBottom])

  const requestMode = (next: 'dry-run' | 'drive'): void => {
    if (next === 'drive' && mode !== 'drive') {
      const issues = drivePreflightIssues(
        {
          permissions,
          providerId: settings?.providerId,
          providerHealth: settings?.providerId ? statusesV2[settings.providerId]?.health : undefined
        },
        (key, params) => t('common', key as never, params)
      )
      if (issues.length > 0) {
        setDriveBlockers(issues)
        return
      }
      setDriveConfirm(true)
      return
    }
    void setMode(next)
  }

  const recheckDrive = (): void => {
    void refreshPermissions().then(() => {
      const issues = drivePreflightIssues(
        {
          permissions: useAppStore.getState().permissions,
          providerId: settings?.providerId,
          providerHealth: settings?.providerId ? useSetupStore.getState().statusesV2[settings.providerId]?.health : undefined
        },
        (key, params) => t('common', key as never, params)
      )
      if (issues.length === 0) {
        setDriveBlockers(null)
        setDriveConfirm(true)
      } else {
        setDriveBlockers(issues)
      }
    })
  }

  return (
    <div className={cx('session', inspectorOpen && 'session--inspector-open')}>
      <div className="session-main">
        <header className="session-header">
          <div className="session-title-group">
            <h1 className="screen-title">{t('session', 'title')}</h1>
            <Badge
              tone={
                phase === 'awaiting_approval'
                  ? 'warning'
                  : phase === 'error'
                    ? 'danger'
                    : phase === 'acting' || phase === 'thinking' || phase === 'speaking'
                      ? 'azure'
                      : phase === 'done'
                        ? 'success'
                        : 'neutral'
              }
              dot
            >
              {phase === 'done' && lastSummary ? lastSummary : t('session', PHASE_LABEL_KEY[phase] as never)}
            </Badge>
            {(active || frames > 0 || requests > 0) && (
              <span className="session-run-meta" aria-label={t('session', 'elapsed')}>
                {formatElapsed(elapsedMs)} · {frames} {t('common', 'framesSuffix')} · {requests} {t('common', 'turnsSuffix')}
              </span>
            )}
          </div>
          <div className="session-header-actions">
            <Segmented
              size="sm"
              ariaLabel={t('session', 'executionMode')}
              value={mode}
              onChange={(value) => requestMode(value)}
              options={[
                { value: 'dry-run', label: t('session', 'dryRun'), title: t('session', 'modeDryRunTitle') },
                { value: 'drive', label: t('session', 'drive'), title: t('session', 'modeDriveTitle') }
              ]}
            />
            {active && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void stopSession()}>
                <IconPlayerStop size={14} stroke={2} aria-hidden="true" />
                {t('session', 'stop')}
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm session-inspector-toggle"
              aria-expanded={inspectorOpen}
              aria-controls="session-inspector"
              onClick={() => setInspectorOpen((v) => !v)}
              title={inspectorOpen ? t('session', 'inspectorHide') : t('session', 'inspectorShow')}
            >
              <IconLayoutSidebarRight size={15} stroke={1.9} aria-hidden="true" />
              {t('session', 'inspector')}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void newSession()}
              title={t('session', 'clearTimeline')}
            >
              <IconPlus size={14} stroke={2} aria-hidden="true" />
              {t('common', 'newLabel')}
            </button>
          </div>
        </header>
        <div className="sr-only" role="status" aria-live="polite">
          {phase === 'done' ? t('session', 'done') : t('session', PHASE_LABEL_KEY[phase] as never)}
        </div>

        <div className="session-body" ref={scrollRef}>
          {mode === 'drive' && (
            <div className="session-notice-row">
              <InlineNotice tone="warning" title={t('session', 'driveNoticeTitle')}>
                {t('session', 'driveNotice')}
              </InlineNotice>
            </div>
          )}

          {empty ? (
            <div className="hero">
              <div className="hero-orb">
                <VoiceOrb state={phase} level={listening ? micLevel : 0} size={heroOrbSize} />
              </div>
              <p className="hero-eyebrow">
                <IconSparkles size={13} stroke={1.9} aria-hidden="true" />
                {t('session', 'heroEyebrow')}
              </p>
              <h2 className="hero-title">{t('session', 'heroTitle')}</h2>
              <p className="hero-subtitle">{t('session', 'heroSubtitle')}</p>
              <div className="suggestion-grid" role="group" aria-label={t('session', 'exampleRequests')}>
                {SUGGESTIONS.map((suggestion) => (
                  <button key={suggestion.text} type="button" className="suggestion" onClick={() => void sendText(suggestion.text)}>
                    <span className="suggestion-icon">{suggestion.icon}</span>
                    <span className="suggestion-text">
                      <span className="suggestion-title">{suggestion.text}</span>
                      <span className="suggestion-hint">{suggestion.hint}</span>
                    </span>
                    <IconArrowRight size={14} stroke={1.8} className="suggestion-arrow" aria-hidden="true" />
                  </button>
                ))}
              </div>
              <div className="hero-hints">
                <span>
                  <strong>{t('session', 'dryRun')}</strong> {t('session', 'heroHintDryRun')}
                </span>
                <span>
                  <strong>{t('session', 'pushToTalk')}</strong> {t('session', 'heroHintPushToTalk')}
                </span>
              </div>
            </div>
          ) : (
            <div className="session-canvas">
              <VoiceStrip />
              <Timeline entries={timeline} />
              {phase === 'paused' && (
                <InlineNotice tone="warning" title={t('session', 'pausedTitle')}>
                  {t('session', 'pausedBody')}
                </InlineNotice>
              )}
              {pendingApproval && (
                <div className="approval-slot">
                  <ApprovalCard request={pendingApproval} onRespond={(decision) => void respondApproval(decision)} />
                </div>
              )}
            </div>
          )}
        </div>

        {unread > 0 && (
          <button type="button" className="session-new-badge" onClick={scrollToBottom}>
            {t('session', unread === 1 ? 'newItems_one' : 'newItems_other', { count: unread })} · {t('session', 'scrollToLatest')}
          </button>
        )}

        <Composer />
      </div>

      <div id="session-inspector" className="session-inspector-wrap">
        <div className="session-inspector-tabs" role="tablist" aria-label={t('session', 'inspector')}>
          <button type="button" role="tab" aria-selected={inspectorTab === 'usage'} className={cx('session-inspector-tab', inspectorTab === 'usage' && 'is-active')} onClick={() => setInspectorTab('usage')}>
            {t('session', 'tabUsage')}
          </button>
          <button type="button" role="tab" aria-selected={inspectorTab === 'activity'} className={cx('session-inspector-tab', inspectorTab === 'activity' && 'is-active')} onClick={() => setInspectorTab('activity')}>
            {t('session', 'tabActivity')}
          </button>
        </div>
        <div className="session-inspector-panel" data-tab={inspectorTab}>
          <Inspector />
        </div>
      </div>

      <AnimatePresence>
        {driveBlockers && (
          <motion.div className="drive-confirm-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div role="alertdialog" aria-modal="true" aria-labelledby="drive-blocked-title" className="drive-confirm drive-blocked" data-testid="drive-preflight">
              <h2 id="drive-blocked-title">{t('session', 'driveBlockedTitle')}</h2>
              <p>{t('session', 'driveBlockedBody')}</p>
              <ul className="drive-blocked-list">
                {driveBlockers.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
              <div className="drive-confirm-actions">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDriveBlockers(null)}>
                  {t('session', 'driveBlockedStayDry')}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    const deniedKinds = permissions
                      .filter((p) => p.status !== 'granted')
                      .map((p) => p.kind)
                    const kind = deniedKinds.includes('screen') ? 'screen' : deniedKinds[0]
                    if (kind) {
                      void openPermissionSettings(kind).then(() => void refreshPermissions())
                    } else {
                      void refreshPermissions()
                    }
                  }}
                >
                  {t('session', 'driveOpenSettings')}
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={recheckDrive}>
                  {t('session', 'driveRecheck')}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {driveConfirm && (
          <motion.div className="drive-confirm-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div role="alertdialog" aria-modal="true" aria-labelledby="drive-confirm-title" className="drive-confirm">
              <h2 id="drive-confirm-title">{t('session', 'driveConfirmTitle')}</h2>
              <p>{t('session', 'driveConfirmBody')}</p>
              <div className="drive-confirm-actions">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDriveConfirm(false)}>
                  {t('common', 'cancel')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setDriveConfirm(false)
                    void setMode('drive')
                  }}
                >
                  {t('session', 'driveConfirmSwitch')}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
