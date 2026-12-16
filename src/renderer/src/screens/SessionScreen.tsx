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
import { Badge, Button, cx, InlineNotice, Segmented } from '../components/ui'
import { useT } from '../i18n'
import { localizeSessionText } from '../lib/session-text'
import { permissionSummaryText } from '../lib/permissions'
import { PHASE_LABEL_KEY, formatElapsed } from '../lib/format'
import type { SessionDoneVerification } from '@shared/events'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import '../styles/session.css'

const ACTIVE_PHASES = new Set(['thinking', 'acting', 'awaiting_approval', 'transcribing', 'speaking'])

const VERIFICATION_KEY: Record<SessionDoneVerification, string> = {
  verified: 'doneVerified',
  unverified: 'doneUnverified',
  asked: 'doneAsked',
  stopped: 'doneStopped'
}

export function SessionScreen(): React.JSX.Element {
  const t = useT()
  const reduced = useReducedMotion()
  const phase = useAppStore((state) => state.phase)
  const timeline = useAppStore((state) => state.timeline)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const settings = useAppStore((state) => state.settings)
  const micLevel = useAppStore((state) => state.micLevel)
  const lastSummary = useAppStore((state) => state.lastSummary)
  const lastVerification = useAppStore((state) => state.lastVerification)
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
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const openPermissionSettings = useSetupStore((state) => state.openPermissionSettings)
  const driveDialogRef = useRef<HTMLDivElement | null>(null)
  const driveReturnFocusRef = useRef<HTMLElement | null>(null)
  const hadDriveModalRef = useRef(false)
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
  const mode = settingsV2?.mode ?? settings?.mode ?? 'dry-run'
  const activeProviderId = settingsV2?.providerId ?? settings?.providerId
  const modalKind = driveBlockers ? 'blockers' : driveConfirm ? 'confirm' : null

  const SUGGESTIONS = [
    // FirstSuccess-231: the first suggestion is a safe dry-run demo (no approval).
    { text: t('session', 'suggestionScroll'), icon: <IconTerminal2 size={15} stroke={1.8} aria-hidden="true" />, hint: t('session', 'suggestionScrollHint') },
    { text: t('session', 'suggestionEmail'), icon: <IconMail size={15} stroke={1.8} aria-hidden="true" />, hint: t('session', 'suggestionEmailHint') },
    { text: t('session', 'suggestionCircle'), icon: <IconCircleDot size={15} stroke={1.8} aria-hidden="true" />, hint: t('session', 'suggestionCircleHint') },
    { text: t('session', 'suggestionCalculator'), icon: <IconSquare size={15} stroke={1.8} aria-hidden="true" />, hint: t('session', 'suggestionCalculatorHint') },
    { text: t('session', 'suggestionSummarize'), icon: <IconEye size={15} stroke={1.8} aria-hidden="true" />, hint: t('session', 'suggestionSummarizeHint') }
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
          providerId: activeProviderId,
          providerHealth: activeProviderId ? statusesV2[activeProviderId]?.health : undefined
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
      const currentProviderId = useSetupStore.getState().settingsV2?.providerId ?? useAppStore.getState().settings?.providerId
      const issues = drivePreflightIssues(
        {
          permissions: useAppStore.getState().permissions,
          providerId: currentProviderId,
          providerHealth: currentProviderId
            ? useSetupStore.getState().statusesV2[currentProviderId]?.health
            : undefined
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

  // Drive confirm/preflight dialogs: focus moves inside, Tab/Shift+Tab cycle
  // within the dialog, Esc = Stay in Dry run, and closing returns focus to the
  // Drive control (audit D-05, A8).
  useEffect(() => {
    if (!modalKind) {
      if (hadDriveModalRef.current) {
        hadDriveModalRef.current = false
        const saved = driveReturnFocusRef.current
        driveReturnFocusRef.current = null
        const driveControl =
          Array.from(document.querySelectorAll<HTMLElement>('.session-header [role="radio"]')).find((el) =>
            /drive|드라이브|驱动|ドライブ/i.test(el.textContent ?? '')
          ) ?? null
        const target =
          driveControl ??
          (saved && saved !== document.body && document.contains(saved) ? saved : null)
        target?.focus()
      }
      return
    }
    if (!hadDriveModalRef.current) {
      hadDriveModalRef.current = true
      driveReturnFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
    }
    const dialog = driveDialogRef.current
    const focusables = (): HTMLElement[] =>
      dialog
        ? Array.from(
            dialog.querySelectorAll<HTMLElement>(
              'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )
          )
        : []
    // SegmentedControl selects on pointerdown; the browser's default focus
    // for that press lands after React effects, so move focus on the next
    // task to win the race (audit D-05/A8).
    const focusTimer = setTimeout(() => {
      const first = focusables()[0]
      ;(first ?? dialog)?.focus()
    }, 0)
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setDriveBlockers(null)
        setDriveConfirm(false)
        return
      }
      if (event.key !== 'Tab') return
      const items = focusables()
      if (items.length === 0) {
        event.preventDefault()
        dialog?.focus()
        return
      }
      const activeEl = document.activeElement as HTMLElement | null
      const index = activeEl ? items.indexOf(activeEl) : -1
      if (event.shiftKey) {
        if (index <= 0) {
          event.preventDefault()
          items[items.length - 1]!.focus()
        }
      } else if (index === -1 || index === items.length - 1) {
        event.preventDefault()
        items[0]!.focus()
      }
      event.stopPropagation()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      clearTimeout(focusTimer)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [modalKind])

  // A Stop moves the session to idle, then session.done records stopped:
  // keep showing Stopped (not Idle) until the next task or New session.
  const stopped = (phase === 'done' || phase === 'idle') && lastVerification === 'stopped'
  const statusLabel = (() => {
    if (phase === 'done' || stopped) {
      return lastVerification === 'stopped' ? t('session', 'headerStopped') : t('session', 'headerDone')
    }
    if (phase === 'error') return t('session', 'headerError')
    if (phase === 'thinking' || phase === 'acting' || phase === 'transcribing' || phase === 'speaking') {
      return t('session', PHASE_LABEL_KEY[phase] as never)
    }
    if (phase === 'awaiting_approval') return t('session', 'phaseApprovalNeeded')
    return t('session', PHASE_LABEL_KEY[phase] as never)
  })()
  const verificationLabel = lastVerification ? t('session', VERIFICATION_KEY[lastVerification] as never) : undefined
  const localizedSummary = localizeSessionText(lastSummary, (key) => t('session', key as never))
  const permissionText = permissionSummaryText(permissions, (ns, key, params) => t(ns, key as never, params))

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
                        ? lastVerification === 'stopped'
                          ? 'neutral'
                          : 'success'
                        : stopped
                          ? 'neutral'
                          : 'neutral'
              }
              dot
              data-testid="session-status-badge"
            >
              {statusLabel}
            </Badge>
            {(phase === 'done' || stopped) && (lastSummary || verificationLabel) && (
              <span
                className="session-summary-line"
                data-testid="session-summary-line"
                title={`${verificationLabel ?? t('session', 'completionSummary')}${localizedSummary ? ` · ${localizedSummary}` : ''}`}
              >
                {verificationLabel ?? t('session', 'completionSummary')}
                {localizedSummary ? ` · ${localizedSummary}` : ''}
              </span>
            )}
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
              <Button
                variant="ghost"
                size="sm"
                icon={<IconPlayerStop size={14} stroke={2} aria-hidden="true" />}
                onClick={() => void stopSession()}
              >
                {t('session', 'stop')}
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="session-inspector-toggle"
              icon={<IconLayoutSidebarRight size={15} stroke={1.9} aria-hidden="true" />}
              aria-expanded={inspectorOpen}
              aria-controls="session-inspector"
              onClick={() => setInspectorOpen((v) => !v)}
              title={inspectorOpen ? t('session', 'inspectorHide') : t('session', 'inspectorShow')}
            >
              {t('session', 'inspector')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon={<IconPlus size={14} stroke={2} aria-hidden="true" />}
              onClick={() => {
                void newSession().then(() => {
                  requestAnimationFrame(() => {
                    document.querySelector<HTMLElement>('[data-testid="composer-input"]')?.focus({ preventScroll: true })
                  })
                })
              }}
              title={t('session', 'clearTimeline')}
            >
              {t('common', 'newLabel')}
            </Button>
          </div>
        </header>
        <div className="sr-only" role="status" aria-live="polite">
          {statusLabel}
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
            <div ref={driveDialogRef} tabIndex={-1} role="alertdialog" aria-modal="true" aria-labelledby="drive-blocked-title" aria-describedby="drive-blocked-body" className="drive-confirm drive-blocked" data-testid="drive-preflight">
              <h2 id="drive-blocked-title">{t('session', 'driveBlockedTitle')}</h2>
              <p id="drive-blocked-body">{t('session', 'driveBlockedBody')}</p>
              <p className="drive-blocked-summary" data-testid="drive-preflight-permission-summary">
                {permissionText}
              </p>
              <ul className="drive-blocked-list">
                {driveBlockers.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
              <div className="drive-confirm-actions">
                <Button variant="secondary" size="sm" onClick={() => setDriveBlockers(null)}>
                  {t('session', 'driveBlockedStayDry')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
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
                </Button>
                <Button variant="primary" size="sm" onClick={recheckDrive}>
                  {t('session', 'driveRecheck')}
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {driveConfirm && (
          <motion.div className="drive-confirm-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div ref={driveDialogRef} tabIndex={-1} role="alertdialog" aria-modal="true" aria-labelledby="drive-confirm-title" aria-describedby="drive-confirm-body" className="drive-confirm" data-testid="drive-confirm">
              <h2 id="drive-confirm-title">{t('session', 'driveConfirmTitle')}</h2>
              <p id="drive-confirm-body">{t('session', 'driveConfirmBody')}</p>
              <div className="drive-confirm-actions">
                <Button variant="secondary" size="sm" onClick={() => setDriveConfirm(false)}>
                  {t('common', 'cancel')}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setDriveConfirm(false)
                    void setMode('drive')
                  }}
                >
                  {t('session', 'driveConfirmSwitch')}
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
