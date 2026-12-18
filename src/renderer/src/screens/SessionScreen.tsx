import {
  IconApps,
  IconArrowDown,
  IconCircleDot,
  IconHandStop,
  IconLayoutSidebarRight,
  IconPlayerPlay,
  IconPlayerStop,
  IconMessageCircle,
  IconPlus,
  IconSparkles
} from '@tabler/icons-react'
import type { ApprovalDecision } from '@shared/events'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApprovalCard, ApprovalResolvedRow } from '../components/ApprovalCard'
import { Inspector } from '../components/Inspector'
import { ChatComposer as Composer } from '../components/session/ChatComposer'
import { Timeline } from '../components/Timeline'
import { Badge, Button, cx, IconButton, InlineNotice, Kbd } from '../components/ui'
import { WorkMark } from '../components/session/ThinkingSteps'
import { useT } from '../i18n'
import { useElapsedMs } from '../hooks/useElapsedMs'
import { formatCount, formatElapsed, hotkeyParts } from '../lib/format'
import { budgetNote } from '../lib/session-text'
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
  const hotkey = useAppStore((state) => state.settings?.hotkey)
  const budgetMinutes = useAppStore((state) => state.settings?.sessionBudgetMinutes)
  const timeline = useAppStore((state) => state.timeline)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const lastVerification = useAppStore((state) => state.lastVerification)
  const egress = useAppStore((state) => state.egress)
  const budget = useAppStore((state) => state.budget)
  const thinking = useAppStore((state) => state.thinking)
  const sendText = useAppStore((state) => state.sendText)
  const respondApproval = useAppStore((state) => state.respondApproval)
  const newSession = useAppStore((state) => state.newSession)
  const stopSession = useAppStore((state) => state.stopSession)
  const setPaused = useAppStore((state) => state.setPaused)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const toggleRef = useRef<HTMLButtonElement | null>(null)
  const drawerRef = useRef<HTMLElement | null>(null)
  const stickRef = useRef(true)
  const prevCountRef = useRef(timeline.length)
  const resolvedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [unread, setUnread] = useState(0)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [dockVisible, setDockVisible] = useState(false)
  const userToggledDockRef = useRef(false)
  const [resolvedInfo, setResolvedInfo] = useState<{
    allow: boolean
    scope?: ApprovalDecision['scope']
    at: number
  } | null>(null)

  const empty = timeline.length === 0 && !pendingApproval
  const active = ACTIVE_PHASES.has(phase) || phase === 'listening' || Boolean(pendingApproval)

  const SUGGESTIONS = [
    // FirstSuccess-231: the first suggestion is a safe dry-run demo (no approval).
    { text: t('session', 'suggestionScroll'), hint: t('session', 'suggestionScrollHint'), icon: <IconArrowDown size={12} /> },
    { text: t('session', 'suggestionEmail'), hint: t('session', 'suggestionEmailHint'), icon: <IconMessageCircle size={12} /> },
    { text: t('session', 'suggestionCircle'), hint: t('session', 'suggestionCircleHint'), icon: <IconCircleDot size={12} /> },
    { text: t('session', 'suggestionCalculator'), hint: t('session', 'suggestionCalculatorHint'), icon: <IconApps size={12} /> }
  ]

  const elapsedMs = useElapsedMs() ?? 0
  const frames = budget?.stats?.frames ?? egress?.totalFrames ?? 0
  const requests = budget?.stats?.requests ?? egress?.totalTextTurns ?? 0
  const tokens = egress?.totalTokens ?? 0

  useEffect(() => {
    if (!narrow) setDrawerOpen(false)
  }, [narrow])

  // Auto-collapse Inspector on the empty hero screen for calm breathing room,
  // and reveal it automatically once a run starts unless the user explicitly hid it.
  useEffect(() => {
    if (userToggledDockRef.current) return
    setDockVisible(!empty)
  }, [empty])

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
    let lastTop = node.scrollTop
    let lastHeight = node.scrollHeight
    const onScroll = (): void => {
      const gap = node.scrollHeight - node.scrollTop - node.clientHeight
      // Only the user scrolling up lets go of the bottom: a smooth scroll on its way down,
      // or content shrinking and growing, also fires scroll events away from it.
      if (gap < 80) stickRef.current = true
      else if (node.scrollTop < lastTop && node.scrollHeight === lastHeight) stickRef.current = false
      lastTop = node.scrollTop
      lastHeight = node.scrollHeight
      if (stickRef.current) setUnread(0)
    }
    node.addEventListener('scroll', onScroll, { passive: true })
    return () => node.removeEventListener('scroll', onScroll)
  }, [])

  // Entries keep growing after they arrive (the approval card animates in and loads its preview):
  // stay at the bottom while they do, unless the user scrolled up.
  useEffect(() => {
    const node = scrollRef.current
    const content = node?.firstElementChild
    if (!node || !content || empty || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (stickRef.current) node.scrollTo({ top: node.scrollHeight, behavior: 'instant' })
    })
    observer.observe(content)
    return () => observer.disconnect()
  }, [empty])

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
  const headerStatsText = [
    // A running clock ticks from 0:00; a finished sub-second run needs no time.
    ...(active || elapsedMs >= 1000 ? [formatElapsed(elapsedMs)] : []),
    ...(frames > 0 ? [t('session', 'headerScreens', { frames })] : []),
    ...(tokens > 0 ? [t('session', 'headerTokens', { tokens: formatCount(tokens) })] : [])
  ].join(' · ')
  const metaVisible = active || frames > 0 || requests > 0 || phase === 'done'
  const budgetText = active
    ? budgetNote(budget, budgetMinutes, Date.now(), (key, params) => t('session', key as never, params))
    : ''
  // affectUI AI Chat bar: "Session / the task", the task being the first request.
  const ask = timeline.find((entry) => entry.kind === 'user')
  const task = ask && 'text' in ask ? ask.text : ''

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
  // Skydive users' top memory complaint: a correction is forgotten next time.
  // Saving it appends one line to the custom instructions every session reads.
  const rememberCorrection = (text: string): void => {
    const { settingsV2, updateSettingsV2 } = useSetupStore.getState()
    const current = settingsV2?.customInstructions ?? ''
    if (current.split('\n').includes(text)) return
    void updateSettingsV2({ customInstructions: (current ? `${current}\n${text}` : text).slice(0, 1000) })
  }
  const focusComposer = (): void => {
    document.querySelector<HTMLElement>('[data-testid="composer-input"]')?.focus({ preventScroll: true })
  }
  const toggleInspector = (): void => {
    if (narrow) {
      setDrawerOpen((v) => !v)
    } else {
      userToggledDockRef.current = true
      setDockVisible((v) => !v)
    }
  }
  const inspectorExpanded = narrow ? drawerOpen : dockVisible

  const renderHeader = (): React.JSX.Element => (
    <>
      <header className="session-header">
        <div className="session-title-group">
          <h1 className="screen-title">{t('session', 'title')}</h1>
          {task && (
            <>
              <i className="session-crumb-sep" aria-hidden="true">/</i>
              <b className="session-task" title={task}>
                {task}
              </b>
            </>
          )}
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
          {budgetText && (
            <span className="session-budget-note" role="status" data-testid="session-budget-note">
              {budgetText}
            </span>
          )}
        </div>
        <div className="session-header-actions">
          {/* affectUI Computer Use: take the screen back without ending the task. */}
          {(phase === 'thinking' || phase === 'acting' || phase === 'paused') && (
            <Button
              variant="ghost"
              size="sm"
              icon={phase === 'paused' ? <IconPlayerPlay size={14} aria-hidden="true" /> : <IconHandStop size={14} aria-hidden="true" />}
              onClick={() => void setPaused(phase !== 'paused')}
              data-testid="takeover-button"
            >
              {t('hud', phase === 'paused' ? 'handBack' : 'takeOver')}
            </Button>
          )}
          {(active || phase === 'paused') && (
            // Labelled, like affectUI's "Stop run": the one control that must never be hunted for.
            <Button
              variant="secondary"
              size="sm"
              icon={<IconPlayerStop size={14} aria-hidden="true" />}
              className="session-stop-btn"
              title={t('session', 'stopSession')}
              onClick={() => void stopSession()}
              data-testid="stop-button"
            >
              {t('session', 'stop')}
            </Button>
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
            label={t('session', 'newSession')}
            variant="ghost"
            size="md"
            className="session-new-btn"
            data-testid="session-new"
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

          {empty ? (
            // affectUI AI Chat / Overview: a title, the composer, and the numbers card under it.
            <div className="hero session-content">
              <h2 className="hero-title">{t('session', 'heroTitle')}</h2>
              {/* The hotkey sits in the sentence as key caps: calling it from any app is the main way in. */}
              <p className="hero-subtitle">
                {t('session', 'heroSubtitle')
                  .split('{hotkey}')
                  .map((text, index) => (
                    <span key={index}>
                      {index > 0 && hotkeyParts(hotkey ?? 'Control+Space').map((part) => <Kbd key={part}>{part}</Kbd>)}
                      {text}
                    </span>
                  ))}
              </p>
              <div className="hero-composer">
                <Composer />
              </div>
              <section className="ov-card" aria-labelledby="hero-examples">
                <h3 className="ov-head" id="hero-examples">
                  <IconSparkles size={14} aria-hidden="true" />
                  {t('session', 'exampleRequests')}
                </h3>
                <ul className="ov-list">
                  {SUGGESTIONS.map((suggestion) => (
                    <li key={suggestion.text}>
                      <button type="button" className="ov-row" onClick={() => void sendText(suggestion.text)}>
                        <span className="ov-mark" aria-hidden="true">
                          {suggestion.icon}
                        </span>
                        <span className="ov-title">{suggestion.text}</span>
                        <span className="ov-meta">{suggestion.hint}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          ) : (
            <div className="session-canvas session-content">
              <Timeline
                entries={timeline}
                elapsedMs={elapsedMs}
                onNewSession={startFresh}
                onOpenInspector={inspectorExpanded ? undefined : openInspectorFromDone}
                onFocusComposer={focusComposer}
                onRemember={rememberCorrection}
              />
              {(phase === 'thinking' || phase === 'transcribing') && (
                // affectUI Thinking State head: the pixel mark and a shimmering word, under the last message.
                <div className="think run-thinking" data-running="">
                  <span className="think-head">
                    <WorkMark working />
                    <span className="think-title">
                      <span className="shimmer" data-text={thinking?.label ?? t('session', 'thinking')}>
                        {thinking?.label ?? t('session', 'thinking')}
                      </span>
                    </span>
                  </span>
                </div>
              )}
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

    </div>
  )
}
