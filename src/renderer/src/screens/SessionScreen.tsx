import {
  IconArrowUpRight,
  IconLayoutSidebarRight,
  IconPlayerStop,
  IconPlus
} from '@tabler/icons-react'
import type { ApprovalDecision } from '@shared/events'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApprovalCard, ApprovalResolvedRow } from '../components/ApprovalCard'
import { BrandMark } from '../components/brand/BrandMark'
import { drivePreflightIssues } from '../components/ReadinessBar'
import { Inspector } from '../components/Inspector'
import { ChatComposer as Composer } from '../components/session/ChatComposer'
import { Timeline } from '../components/Timeline'
import { Badge, Button, cx, IconButton, InlineNotice, Segmented, ThinkingLoader } from '../components/ui'
import { useT } from '../i18n'
import { formatElapsed } from '../lib/format'
import { permissionSummaryText } from '../lib/permissions'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import '../styles/session.css'

const ACTIVE_PHASES = new Set(['thinking', 'acting', 'awaiting_approval', 'transcribing', 'speaking'])

function useIsNarrow(): boolean {
  const get = (): boolean =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(max-width: 1239px)').matches
  const [narrow, setNarrow] = useState(get)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(max-width: 1239px)')
    const onChange = (): void => setNarrow(mq.matches)
    onChange()
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    }
    return undefined
  }, [])
  return narrow
}

export function SessionScreen(): React.JSX.Element {
  const t = useT()
  const reduced = useReducedMotion()
  const narrow = useIsNarrow()
  const phase = useAppStore((state) => state.phase)
  const timeline = useAppStore((state) => state.timeline)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const settings = useAppStore((state) => state.settings)
  const lastVerification = useAppStore((state) => state.lastVerification)
  const egress = useAppStore((state) => state.egress)
  const budget = useAppStore((state) => state.budget)
  const thinking = useAppStore((state) => state.thinking)
  const providers = useAppStore((state) => state.providers)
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
  const toggleRef = useRef<HTMLButtonElement | null>(null)
  const drawerRef = useRef<HTMLElement | null>(null)
  const stickRef = useRef(true)
  const prevCountRef = useRef(timeline.length)
  const resolvedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [unread, setUnread] = useState(0)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [dockVisible, setDockVisible] = useState(true)
  const [now, setNow] = useState(() => Date.now())
  const [driveConfirm, setDriveConfirm] = useState(false)
  const [driveBlockers, setDriveBlockers] = useState<string[] | null>(null)
  const [resolvedInfo, setResolvedInfo] = useState<{
    allow: boolean
    scope?: ApprovalDecision['scope']
    at: number
  } | null>(null)

  const empty = timeline.length === 0 && !pendingApproval
  const active = ACTIVE_PHASES.has(phase) || phase === 'listening' || Boolean(pendingApproval)
  const mode = settingsV2?.mode ?? settings?.mode ?? 'dry-run'
  const activeProviderId = settingsV2?.providerId ?? settings?.providerId
  const providerLabel = providers.find((provider) => provider.id === activeProviderId)?.label ?? activeProviderId ?? '—'
  const modeLabel = mode === 'drive' ? t('session', 'drive') : t('session', 'dryRun')
  const modalKind = driveBlockers ? 'blockers' : driveConfirm ? 'confirm' : null

  const SUGGESTIONS = [
    // FirstSuccess-231: the first suggestion is a safe dry-run demo (no approval).
    { text: t('session', 'suggestionScroll'), hint: t('session', 'suggestionScrollHint') },
    { text: t('session', 'suggestionEmail'), hint: t('session', 'suggestionEmailHint') },
    { text: t('session', 'suggestionCircle'), hint: t('session', 'suggestionCircleHint') },
    { text: t('session', 'suggestionCalculator'), hint: t('session', 'suggestionCalculatorHint') }
  ]

  useEffect(() => {
    if (phase === 'idle' || phase === 'done' || phase === 'error') return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [phase])
  const firstAt = timeline.find((entry) => entry.kind !== 'annotation')
  const startedAt = egress?.startedAt ?? (firstAt && 'at' in firstAt ? firstAt.at : undefined)
  const elapsedMs = startedAt ? Math.max(0, (phase === 'idle' || phase === 'done' || phase === 'error' ? (timeline[timeline.length - 1] && 'at' in timeline[timeline.length - 1]! ? (timeline[timeline.length - 1] as { at: number }).at : now) : now) - startedAt) : 0
  const frames = budget?.stats?.frames ?? egress?.totalFrames ?? 0
  const requests = budget?.stats?.requests ?? egress?.totalTextTurns ?? 0

  useEffect(() => {
    if (!narrow) setDrawerOpen(false)
  }, [narrow])

  useEffect(() => {
    if (pendingApproval) setResolvedInfo(null)
  }, [pendingApproval?.id])

  useEffect(
    () => () => {
      if (resolvedTimerRef.current) clearTimeout(resolvedTimerRef.current)
    },
    []
  )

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
    // hero under the header in short windows). Scroll-to-bottom only kicks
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

  const closeDrawer = useCallback((): void => {
    setDrawerOpen(false)
  }, [])

  // Narrow drawer: modal focus trap, Esc close, and focus return to the
  // header Inspector button that opened it.
  useEffect(() => {
    if (!narrow || !drawerOpen) return
    const panel = drawerRef.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusTimer = setTimeout(() => {
      const first =
        panel?.querySelector<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ) ?? panel
      first?.focus()
    }, 20)
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setDrawerOpen(false)
        return
      }
      if (event.key !== 'Tab' || !panel) return
      const items = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      )
      if (items.length === 0) {
        event.preventDefault()
        panel.focus()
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
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      clearTimeout(focusTimer)
      window.removeEventListener('keydown', onKeyDown, true)
      const target = toggleRef.current ?? previous
      if (target && document.contains(target)) target.focus()
    }
  }, [narrow, drawerOpen])

  const stopped = (phase === 'done' || phase === 'idle') && lastVerification === 'stopped'
  const statusLabel = (() => {
    if (phase === 'done' || stopped) {
      return lastVerification === 'stopped' ? t('session', 'headerStopped') : t('session', 'headerDone')
    }
    if (phase === 'error') return t('session', 'headerError')
    if (phase === 'awaiting_approval' || pendingApproval) return t('session', 'phaseApprovalNeeded')
    if (phase === 'thinking' || phase === 'acting' || phase === 'transcribing' || phase === 'speaking') {
      return t('session', 'running')
    }
    if (phase === 'listening') return t('session', 'listening')
    if (phase === 'paused') return t('session', 'paused')
    return t('session', 'phaseIdle')
  })()
  const showPill = phase !== 'idle' || stopped || Boolean(pendingApproval)
  const statusTone =
    phase === 'awaiting_approval' || pendingApproval
      ? 'warning'
      : phase === 'error'
        ? 'danger'
        : active
          ? 'azure'
          : 'neutral'
  const permissionText = permissionSummaryText(permissions, (ns, key, params) => t(ns, key as never, params))
  const headerStatsText = t('session', 'headerStats', {
    elapsed: formatElapsed(elapsedMs),
    frames,
    turns: requests
  })
  const metaVisible = active || frames > 0 || requests > 0 || phase === 'done'
  const lastUser = [...timeline].reverse().find((entry) => entry.kind === 'user')
  const runTitle = lastUser && lastUser.kind === 'user' ? lastUser.text : statusLabel
  const actions = timeline.filter((entry) => entry.kind === 'action')
  const settledActions = actions.filter((entry) =>
    entry.kind === 'action' && ['done', 'error', 'skipped', 'blocked'].includes(entry.status)
  ).length
  const showRunHeader = !empty && (active || phase === 'paused')

  const startFresh = (): void => {
    void newSession().then(() => {
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>('[data-testid="composer-input"]')?.focus({ preventScroll: true })
      })
    })
  }

  const handleApprovalRespond = (decision: ApprovalDecision): void => {
    setResolvedInfo({ allow: decision.allow, scope: decision.scope, at: Date.now() })
    if (resolvedTimerRef.current) clearTimeout(resolvedTimerRef.current)
    resolvedTimerRef.current = setTimeout(() => setResolvedInfo(null), 1200)
    void respondApproval(decision)
  }

  const openInspectorFromDone = (): void => {
    if (narrow) setDrawerOpen(true)
    else setDockVisible(true)
  }
  const focusComposer = (): void => {
    document.querySelector<HTMLElement>('[data-testid="composer-input"]')?.focus({ preventScroll: true })
  }
  const toggleInspector = (): void => {
    if (narrow) setDrawerOpen((v) => !v)
    else setDockVisible((v) => !v)
  }
  const inspectorExpanded = narrow ? drawerOpen : dockVisible

  const renderHeader = (): React.JSX.Element => (
    <>
      <header className="session-header">
        <div className="session-title-group">
          <h1 className="screen-title">{t('session', 'title')}</h1>
          {showPill && (
            <Badge
              tone={statusTone}
              dot
              className="session-status-pill"
              data-testid="session-status-badge"
            >
              {statusLabel}
            </Badge>
          )}
          {metaVisible && (
            <span className="session-run-meta">{headerStatsText}</span>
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
            <IconButton
              label={t('session', 'stopSession')}
              variant="ghost"
              size="md"
              className="session-stop-btn"
              onClick={() => void stopSession()}
              data-testid="stop-button"
            >
              <IconPlayerStop size={16} aria-hidden="true" />
            </IconButton>
          )}
          <IconButton
            ref={toggleRef}
            label={inspectorExpanded ? t('session', 'inspectorHide') : t('session', 'inspectorShow')}
            variant="ghost"
            size="md"
            className="session-inspector-toggle"
            aria-expanded={inspectorExpanded}
            aria-controls="session-inspector"
            onClick={toggleInspector}
          >
            <IconLayoutSidebarRight size={16} aria-hidden="true" />
          </IconButton>
          <IconButton
            label={t('common', 'newLabel')}
            variant="ghost"
            size="md"
            className="session-new-btn"
            onClick={startFresh}
            title={t('session', 'clearTimeline')}
          >
            <IconPlus size={16} aria-hidden="true" />
          </IconButton>
        </div>
      </header>
      <div className="sr-only" role="status" aria-live="polite">
        {statusLabel}
      </div>
    </>
  )

  return (
    <div
      className={cx(
        'session',
        narrow ? 'session--narrow' : 'session--wide',
        !narrow && !dockVisible && 'session--inspector-hidden'
      )}
    >
      <div className="session-main">
        {renderHeader()}

        <div className="session-body" ref={scrollRef}>
          {mode === 'drive' && (
            <div className="session-notice-row">
              <InlineNotice tone="warning" title={t('session', 'driveNoticeTitle')}>
                {t('session', 'driveNotice')}
              </InlineNotice>
            </div>
          )}

          {empty ? (
            <div className="hero session-content">
              <p className="hero-eyebrow">
                <BrandMark size={14} />
                <span>Freedive</span>
              </p>
              <h2 className="hero-title">{t('session', 'heroTitle')}</h2>
              <p className="hero-subtitle">{t('session', 'heroSubtitle')}</p>
              <div className="hero-composer">
                <Composer />
              </div>
              <p className="hero-meta">
                <span>{modeLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{providerLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{permissionText}</span>
              </p>
              <div className="suggestion-list" role="group" aria-label={t('session', 'exampleRequests')}>
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion.text}
                    type="button"
                    className="suggestion"
                    onClick={() => void sendText(suggestion.text)}
                  >
                    <span className="suggestion-text">
                      <span className="suggestion-title">{suggestion.text}</span>
                      <span className="suggestion-hint">{suggestion.hint}</span>
                    </span>
                    <IconArrowUpRight size={14} className="suggestion-arrow" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="session-canvas session-content">
              {showRunHeader && (
                <div className="run-header">
                  <div className="run-header-text">
                    <h2 className="run-title">{runTitle}</h2>
                    <div className="run-meta">
                      <span>{t('session', 'runStarted', { elapsed: formatElapsed(elapsedMs) })}</span>
                      {actions.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {t('session', 'runStepOf', { step: settledActions, total: actions.length })}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{t('session', 'runToolCalls', { count: actions.length })}</span>
                    </div>
                  </div>
                  <Badge tone={statusTone} dot className="run-header-pill">
                    {statusLabel}
                  </Badge>
                </div>
              )}
              {(phase === 'thinking' || phase === 'transcribing') && (
                <div className="run-thinking">
                  <ThinkingLoader label={thinking?.label ?? t('session', 'thinking')} />
                </div>
              )}
              <Timeline
                entries={timeline}
                elapsedMs={elapsedMs}
                frames={frames}
                onNewSession={startFresh}
                onOpenInspector={openInspectorFromDone}
                onFocusComposer={focusComposer}
              />
              {phase === 'paused' && (
                <InlineNotice tone="warning" title={t('session', 'pausedTitle')}>
                  {t('session', 'pausedBody')}
                </InlineNotice>
              )}
              {(pendingApproval || resolvedInfo) && (
                <div className="approval-slot">
                  {pendingApproval ? (
                    <ApprovalCard
                      key={pendingApproval.id}
                      request={pendingApproval}
                      onRespond={handleApprovalRespond}
                    />
                  ) : resolvedInfo ? (
                    <motion.div
                      className="approval-resolved-wrap"
                      initial={
                        reduced
                          ? { opacity: 0 }
                          : { opacity: 0, y: 8, scaleY: 0.96 }
                      }
                      animate={{ opacity: 1, y: 0, scaleY: 1 }}
                      transition={{ duration: reduced ? 0.01 : 0.3, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <ApprovalResolvedRow
                        allow={resolvedInfo.allow}
                        scope={resolvedInfo.scope}
                        at={resolvedInfo.at}
                      />
                    </motion.div>
                  ) : null}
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

        {!empty && <Composer />}
      </div>

      {!narrow && (
        <div id="session-inspector" className="session-inspector-wrap">
          <Inspector />
        </div>
      )}

      <AnimatePresence>
        {narrow && drawerOpen && (
          <motion.div
            className="session-inspector-drawer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.01 : 0.2 }}
          >
            <div className="session-inspector-scrim" onClick={closeDrawer} aria-hidden="true" />
            <motion.aside
              ref={drawerRef}
              id="session-inspector"
              className="session-inspector-drawer-panel"
              role="dialog"
              aria-modal="true"
              aria-label={t('session', 'inspector')}
              tabIndex={-1}
              initial={reduced ? { opacity: 0 } : { x: 360, opacity: 1 }}
              animate={{ x: 0, opacity: 1 }}
              exit={reduced ? { opacity: 0 } : { x: 360, opacity: 1 }}
              transition={{ duration: reduced ? 0.01 : 0.3, ease: [0.22, 1, 0.36, 1] }}
            >
              <Inspector onClose={closeDrawer} />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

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
