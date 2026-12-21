import { effectiveMode } from '@shared/settings-v2'
import { IconArrowUp, IconCheck, IconHandStop, IconInfoCircle, IconMessageCircle, IconMicrophone, IconMinus, IconMicrophoneOff, IconPlayerPlay, IconPlayerStop, IconX } from '@tabler/icons-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getBridge } from '../bridge'
import { ApprovalCard } from '../components/ApprovalCard'
import { BrandMark } from '../components/brand/BrandMark'
import { ModelPull } from '../components/ModelPull'
import { WorkMark, cutShort, cutState } from '../components/session/ThinkingSteps'
import { Button, Kbd, Spinner, cx } from '../components/ui'
import { useT } from '../i18n'
import { PHASE_LABEL_KEY, describeAction, formatElapsed, keyLabel } from '../lib/format'
import { shortProviderLabel } from '../lib/provider-ui'
import { useMotion, useTheme } from '../lib/theme'
import { budgetNote, errorKey, localizeSessionText } from '../lib/session-text'
import { useAppStore } from '../store/app-store'
import type { TimelineAction } from '../store/reducer'
import '../styles/panel.css'
import { recallKey, rememberRequest } from '../lib/recall'

const SHADOW_PAD = 24
const RING = 2 * Math.PI * 6

/**
 * Agent Island's state mark: a ring that fills with the steps done, a check when done, a cross when it failed.
 * A run that ended on a question gets the main window's speech bubble; one not checked on screen, an info mark.
 */
function IslandState({ phase, share, verification }: { phase: string; share: number; verification?: string }): React.JSX.Element {
  if (phase === 'done' && verification === 'asked') return <IconMessageCircle className="isl-state" size={16} aria-hidden="true" />
  // Stopped before finishing (Stop, or it gave up): the main window's stop mark, never a check.
  if (phase === 'done' && verification === 'stopped') return <IconPlayerStop className="isl-state" size={16} aria-hidden="true" />
  if (phase === 'done' && (verification === 'rehearsed' || verification === 'unverified')) {
    return <IconInfoCircle className="isl-state" size={16} aria-hidden="true" />
  }
  if (phase === 'done') return <IconCheck className="isl-state is-done" size={16} aria-hidden="true" />
  if (phase === 'error') return <IconX className="isl-state is-error" size={16} aria-hidden="true" />
  return (
    <svg className="isl-state" viewBox="0 0 16 16" aria-hidden="true" data-spin={(share === 0 && phase !== 'paused') || undefined}>
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" />
      <circle
        className="isl-arc"
        cx="8"
        cy="8"
        r="6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={`${(share || 0.28) * RING} ${RING}`}
        transform="rotate(-90 8 8)"
      />
    </svg>
  )
}

function invoke(channel: string, ...args: unknown[]): void {
  try {
    void (getBridge() as unknown as { invoke: (c: string, ...a: unknown[]) => Promise<void> })
      .invoke(channel, ...args)
      .catch(() => undefined)
  } catch {
    // no bridge (tests without a stub)
  }
}

/**
 * The Skydive-style panel (`?panel=1`): one compact surface at the top of the
 * screen. A single input row (orb · ask/steer · mic), then — only while a
 * session runs — the current step with a clock, a progress ring, the last few
 * finished steps and Stop. Approvals morph into the same card. Layout follows
 * affectUI Command Menu (search row) + Agent Island (now, steps, acts).
 */
export function QuickPanel(): React.JSX.Element {
  const t = useT()
  const initialized = useAppStore((s) => s.initialized)
  const init = useAppStore((s) => s.init)
  const phase = useAppStore((s) => s.phase)
  const settings = useAppStore((s) => s.settings)
  const providers = useAppStore((s) => s.providers)
  const timeline = useAppStore((s) => s.timeline)
  const pendingApproval = useAppStore((s) => s.pendingApproval)
  const partialTranscript = useAppStore((s) => s.partialTranscript)
  const lastSummary = useAppStore((s) => s.lastSummary)
  const lastVerification = useAppStore((s) => s.lastVerification)
  const dictating = useAppStore((s) => s.dictating)
  const micOn = useAppStore((s) => s.micOn)
  const sttDownload = useAppStore((s) => s.sttDownload)
  const micBlocked = useAppStore((s) => s.micBlocked)
  const micIdle = useAppStore((s) => s.micIdle)
  const framesSent = useAppStore((s) => (s.egress && s.egress.sessionId === s.sessionId ? s.egress.totalFrames : 0))
  const budget = useAppStore((s) => s.budget)
  const sendText = useAppStore((s) => s.sendText)
  const steer = useAppStore((s) => s.steer)
  const respondApproval = useAppStore((s) => s.respondApproval)
  const startListening = useAppStore((s) => s.startListening)
  const stopListening = useAppStore((s) => s.stopListening)
  const stopSession = useAppStore((s) => s.stopSession)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState('')
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!initialized) void init()
  }, [initialized, init])

  // On open, and once an answered approval card leaves (it held focus), the next words go to the input.
  useEffect(() => {
    if (pendingApproval) return
    const at = document.activeElement
    if (!at || at === document.body) inputRef.current?.focus()
  }, [pendingApproval])

  // The panel window has no AppShell: mirror the theme on the root.
  useTheme(settings?.theme)
  useMotion(settings?.reducedMotion)

  const listening = phase === 'listening'
  // The mic can stay open while a task runs, to take spoken corrections.
  const micOpen = listening || micOn
  const running = !['idle', 'done', 'error', 'listening'].includes(phase)
  const active = running || listening
  // Which brain answers, Opensky-style: "Codex CLI · gpt-5.4 · Rehearsal".
  const brain = [
    shortProviderLabel(providers.find((p) => p.id === settings?.providerId), t as never),
    settings?.model,
    settings && effectiveMode(settings) !== 'drive' ? t('session', 'dryRun') : undefined
  ]
    .filter(Boolean)
    .join(' · ')
  const finished = phase === 'done' || phase === 'error'

  // Ticks while it works or listens, for the turn's clock and the budget note.
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [active])

  // Size the window to the card (main process clamps the height).
  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => invoke('panel.resize', el.offsetHeight + SHADOW_PAD))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const steps = timeline.filter((e): e is TimelineAction => e.kind === 'action')
  // A plan can queue several steps: the one running now, else the next one up (never the last one queued).
  const current = steps.find((s) => s.status === 'executing') ?? steps.find((s) => s.status === 'planned')
  const done = steps.filter((s) => s.status !== 'executing' && s.status !== 'planned' && s.status !== 'awaiting-approval')
  const stepResult = (s: (typeof steps)[number]): string | undefined => {
    const key = s.postCheck === 'verified' ? 'postCheckVerified' : s.postCheck === 'unverified' ? 'postCheckUnverified' : cutState(s)
    return key ? t('session', key as never) : undefined
  }

  const submit = async (): Promise<void> => {
    const value = draft.trim()
    if (!value || sending) return
    rememberRequest(value)
    setDraft('')
    setFailed('')
    if (running) {
      void steer(value)
      return
    }
    setSending(true)
    const ok = await sendText(value).catch(() => false)
    setSending(false)
    if (ok === false) setFailed(value)
  }

  const retry = (): void => {
    if (!failed) return
    setDraft(failed)
    setFailed('')
    inputRef.current?.focus()
  }

  // A blocked mic cannot be turned on here: the button opens the OS pane that allows it.
  const toggleMic = (): void => {
    if (micOpen) void stopListening()
    else if (micBlocked) invoke('permissions.openSettings', 'microphone')
    else void startListening()
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !active) {
        event.preventDefault()
        invoke('panel.hide')
      } else if (event.key === 'Escape' && listening && !running) {
        event.preventDefault()
        void stopListening(true)
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd' && !pendingApproval) {
        event.preventDefault()
        if (micOpen) void stopListening()
        else if (micBlocked) invoke('permissions.openSettings', 'microphone')
        else void startListening()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, listening, running, pendingApproval, micOpen, micBlocked, stopListening, startListening])

  const status = pendingApproval
    ? { tone: 'warning', text: t('hud', 'approvalNeeded') }
    : failed || phase === 'error'
      ? { tone: 'danger', text: t('session', PHASE_LABEL_KEY.error as never) }
      : sending
        ? { tone: 'info', text: t('hud', 'quickHintSending') }
        : phase === 'done' && lastVerification === 'stopped'
          ? // Gray, like the main window's pill: said, but not hidden as idle is.
            { tone: 'muted', text: t('session', 'headerStopped') }
          : {
              // Green only for a result checked on screen, as the island's check mark; a rehearsal or an unchecked one stays gray.
              tone: active ? 'info' : phase !== 'done' || lastVerification === 'asked' ? 'neutral' : !lastVerification || lastVerification === 'verified' ? 'success' : 'muted',
              text: t('session', PHASE_LABEL_KEY[phase] as never)
            }

  // A takeover: you have the controls, so nothing may look like it is still working.
  const paused = phase === 'paused'
  const working = running && !paused
  // Before the first step, Agent Island's head names the task: what you asked, as it was heard
  // (the footer already says Thinking).
  const lastAsk = [...timeline].reverse().find((e) => e.kind === 'user')
  const wellText = paused
    ? t('hud', 'pausedWell')
    : current
      ? describeAction(current.action, t as never)
      : (partialTranscript?.text ?? (listening ? t('hud', 'quickHintListening') : lastAsk?.kind === 'user' ? lastAsk.text : t('hud', 'thinking')))
  // A failed run may end without a summary: show the error itself.
  const lastError = phase === 'error' ? [...timeline].reverse().find((e) => e.kind === 'error') : undefined
  const errorKeyName = lastError?.kind === 'error' ? errorKey(lastError.code) : undefined
  const errorText = errorKeyName ? t('errors', errorKeyName as never) : lastError?.kind === 'error' ? lastError.text : ''
  // Same verdict as the main window: a rehearsal's summary says what would have happened, so lead with what did;
  // only a checked result gets the check mark.
  const rehearsed = lastVerification === 'rehearsed'
  const summary =
    (rehearsed ? t('session', 'doneSummaryRehearsed') : localizeSessionText(lastSummary, (key) => t('session', key as never))) ||
    errorText
  // The turn's clock, as in the main window: from what you asked to its answer, or to now while it works.
  const lastAt = timeline.reduce((at, e) => ('at' in e ? e.at : at), 0)
  const turnMs = lastAsk?.kind === 'user' && (running || finished) ? (running ? now : lastAt) - lastAsk.at : 0
  const elapsed = turnMs >= 1000 ? formatElapsed(turnMs) : ''
  const showBody = Boolean(pendingApproval) || running || (listening && Boolean(partialTranscript)) || (finished && Boolean(summary))
  // "Just start talking" only while the mic is open; otherwise ask for typing (⌘D voice sits below).
  const placeholder = dictating
    ? t('hud', 'dictatingPlaceholder')
    : running
    ? t('session', 'steerPlaceholder')
    : finished && lastVerification === 'asked'
      ? t('session', 'composerAnswerPlaceholder')
      : micOpen
      ? t('hud', 'panelPlaceholder')
      : micBlocked
        ? t('hud', 'micBlockedPlaceholder')
        : micIdle
          ? t('hud', 'micIdlePlaceholder')
          : t('session', 'typePlaceholder')
  const micLabel = micOpen ? t('hud', 'muteMic') : micBlocked ? t('hud', 'micBlocked') : t('hud', 'unmuteMic')
  const mod = keyLabel(['cmd'])
  // What left this computer, then which brain got it (Skydive's top privacy question).
  const sent = framesSent > 0 ? t('session', 'headerScreens', { frames: framesSent }) : ''
  // Past the warn line the time left matters more than what was sent.
  const budgetText = active
    ? budgetNote(budget, settings?.sessionBudgetMinutes, now, (key, params) => t('session', key as never, params))
    : ''
  const footMeta = active ? budgetText || sent : [brain, finished && sent].filter(Boolean).join(' · ')

  return (
    <div
      ref={rootRef}
      className={cx('sp', active && 'is-active', pendingApproval && 'is-review')}
      data-testid="quick-panel"
      role="region"
      aria-label={t('hud', 'quickPanelTitle')}
    >
      <div className="sp-bar">
        {/* Agent Island: the agent's pixel mark leads; the live state is in the island below. */}
        <span className="sp-mark">
          <WorkMark working={false} />
        </span>
        <input
          ref={inputRef}
          className="sp-input"
          value={draft}
          placeholder={placeholder}
          aria-label={placeholder}
          disabled={Boolean(pendingApproval)}
          onChange={(e) => {
            const next = e.target.value
            if (draft.length === 0 && next.length > 0) invoke('session.warm')
            setDraft(next)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void submit()
              return
            }
            recallKey(e, draft, setDraft)
          }}
        />
        {draft.trim() ? (
          <button type="button" className="sp-icon is-send" aria-label={t('session', 'send')} onClick={() => void submit()}>
            {sending ? <Spinner size={14} /> : <IconArrowUp size={16} aria-hidden="true" />}
          </button>
        ) : (
          <button
            type="button"
            className={cx('sp-icon', micOpen && 'is-on', micBlocked && !micOpen && 'is-blocked')}
            aria-label={micLabel}
            aria-pressed={micOpen}
            title={micBlocked && !micOpen ? micLabel : `${micLabel} (${mod}D)`}
            disabled={Boolean(pendingApproval)}
            onClick={toggleMic}
          >
            {micOpen ? <IconMicrophone size={16} aria-hidden="true" /> : <IconMicrophoneOff size={16} aria-hidden="true" />}
          </button>
        )}
        {!active && (
          <>
            <button type="button" className="sp-icon" aria-label={t('hud', 'openFreedive')} title={t('hud', 'openFreedive')} onClick={() => invoke('window.showMain')}>
              <BrandMark size={14} />
            </button>
            <button type="button" className="sp-icon" aria-label={t('common', 'close')} title={t('common', 'close')} onClick={() => invoke('panel.hide')}>
              <IconX size={14} aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {failed && (
        <div className="sp-error" role="alert">
          <span>{t('hud', 'quickHintError')}</span>
          <Button size="sm" variant="ghost" onClick={retry}>
            {t('common', 'retry')}
          </Button>
        </div>
      )}

      {/* The first voice request waits on the speech model: show it coming in, not a silent wait. */}
      {sttDownload && (
        <div className="sp-body">
          <ModelPull files={sttDownload.files} startedAt={sttDownload.startedAt} />
        </div>
      )}

      {showBody && (
        <div className="sp-body">
          {pendingApproval ? (
            <ApprovalCard request={pendingApproval} onRespond={(d) => void respondApproval(d)} compact />
          ) : (
            // affectUI Agent Island: what it is doing now, the time and a ring; the last steps under it.
            <div className="isl" data-testid={finished ? 'panel-result' : 'panel-partial'} aria-live="polite">
              <div className={cx('isl-head', phase === 'error' && 'is-error')}>
                {/* While you speak it is listening, not working yet. */}
                {listening ? <IconMicrophone className="isl-mic" size={16} aria-hidden="true" /> : <WorkMark working={working} />}
                <span className={cx('isl-now', working && 'shimmer')} data-text={finished ? summary : wellText}>
                  {finished ? summary : wellText}
                </span>
                {elapsed && <span className="isl-time">{elapsed}</span>}
                {!listening && (
                  <IslandState phase={phase} share={steps.length > 0 ? done.length / steps.length : 0} verification={lastVerification} />
                )}
              </div>
              {steps.length > 0 && (
                <ol className="isl-steps">
                  {done.slice(-3).map((s) => (
                    <li key={s.id} className={cx('isl-step', `is-${s.status}`)}>
                      {s.status === 'done' ? (
                        <IconCheck size={16} aria-hidden="true" />
                      ) : cutShort(s) ? (
                        <IconMinus size={16} aria-hidden="true" />
                      ) : (
                        <IconX size={16} aria-hidden="true" />
                      )}
                      <span className="isl-label">{describeAction(s.action, t as never)}</span>
                      {/* affectUI's quiet result on the right: what the screen did after it. */}
                      {stepResult(s) && <span className="isl-detail">{stepResult(s)}</span>}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>
      )}

      <div className="sp-foot">
        <span
          className={cx('sp-status', `is-${status.tone}`)}
          role="status"
          aria-live="polite"
          data-testid="quick-panel-status"
          hidden={Boolean(pendingApproval) || status.tone === 'neutral'}
        >
          <span className="sp-dot" aria-hidden="true" />
          {status.text}
        </span>
        {!pendingApproval && footMeta && (
          <span className={cx('sp-mode', budgetText && 'is-warn')} data-testid="panel-brain">
            {footMeta}
          </span>
        )}
        <span className="sp-spacer" />
        {phase === 'paused' && (
          <button type="button" className="sp-act" onClick={() => invoke('session.resume')}>
            <IconPlayerPlay size={12} aria-hidden="true" />
            {t('hud', 'handBack')}
          </button>
        )}
        {(phase === 'thinking' || phase === 'acting') && (
          // affectUI Computer Use: take the mouse back without ending the task.
          <button type="button" className="sp-act" onClick={() => invoke('session.pause')}>
            <IconHandStop size={12} aria-hidden="true" />
            {t('hud', 'takeOver')}
          </button>
        )}
        {running ? (
          <button type="button" className="sp-act is-stop" onClick={() => void stopSession()}>
            <IconPlayerStop size={12} aria-hidden="true" />
            {t('session', 'stop')}
            <Kbd>Esc Esc</Kbd>
          </button>
        ) : listening ? (
          // Only talking so far: nothing runs yet, so this drops what was heard.
          <button type="button" className="sp-act" onClick={() => void stopListening(true)} data-testid="panel-discard">
            <IconX size={12} aria-hidden="true" />
            {t('session', 'discard')}
            <Kbd>Esc</Kbd>
          </button>
        ) : (
          <span className="sp-hint">
            <Kbd>{`${mod}D`}</Kbd> {t('hud', 'voiceHint')}
          </span>
        )}
      </div>
    </div>
  )
}
