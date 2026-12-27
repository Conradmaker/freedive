import { effectiveMode } from '@shared/settings-v2'
import { IconArrowUp, IconCheck, IconChevronDown, IconChevronUp, IconCircle, IconHandStop, IconInfoCircle, IconMessageCircle, IconMicrophone, IconMinus, IconMicrophoneOff, IconPlayerPlay, IconPlayerStop, IconRotateClockwise, IconX } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { getBridge } from '../bridge'
import { AnswerRows } from '../components/session/AnswerRows'
import { ApprovalCard } from '../components/ApprovalCard'
import { BrandMark } from '../components/brand/BrandMark'
import { Buddy, type BuddyMood } from '../components/brand/Buddy'
import { LineRoll, lineWidth, useSteadyLine, type Line } from '../components/island/Line'
import { Shell, type Size } from '../components/island/Shell'
import { ModelList, useCurrentModel } from '../components/ModelSwitcher'
import { ModelPull } from '../components/ModelPull'
import { ProviderLogo } from '../components/ProviderLogo'
import { cutShort, cutState } from '../components/session/ThinkingSteps'
import { VoiceTrace } from '../components/session/VoiceTrace'
import { Button, Kbd, Spinner, cx } from '../components/ui'
import { useT } from '../i18n'
import { PHASE_LABEL_KEY, formatElapsed, keyLabel, stepText } from '../lib/format'
import { useMotion, useTheme } from '../lib/theme'
import { budgetNote, errorKey, inTwo, localizeSessionText } from '../lib/session-text'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import type { TimelineAction } from '../store/reducer'
import '../styles/panel.css'
import { recallKey, rememberRequest } from '../lib/recall'

/** The cloud above the shell, and the room around both for their shadows (`body.is-panel #root`). */
const CLOUD = 68
const CLOUD_ROOM = 59
const PAD_TOP = 8
const PAD = 24
/**
 * The folded island is as wide as what it has to say, between these: it grows with your words and draws in for a short
 * step. Longer lines fade out at the edge. The card (`.sp`, 420) is only a little wider, so it opens downwards.
 */
const PILL_MIN = 260
const PILL_MAX = 380
const PILL_HEIGHT = 40
/** How long a finished result stays open before it folds away, unless you are at it. */
const RESULT_MS = 7000
/** The shell's own time to shrink (panel.css): the window follows once it is there. */
const SHRINK_MS = 620
const RING = 2 * Math.PI * 6
const RING_OUT = 2 * Math.PI * 12.5
/** "Save the bill, archive the mail": how much is still to come, for the ring. */
const partsOf = (left: string): number => left.split(/[,;·、，；]/).filter((part) => part.trim()).length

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

/** Between two steps it thinks for a moment: the cloud keeps its working face through that instead of flickering. */
function useCalm(mood: BuddyMood): BuddyMood {
  const [shown, setShown] = useState(mood)
  useEffect(() => {
    if (mood === shown) return
    const timer = setTimeout(() => setShown(mood), shown === 'acting' && mood === 'thinking' ? 900 : 0)
    return () => clearTimeout(timer)
  }, [mood, shown])
  return shown
}

/** Which way its own pointer is from this window, -1..1 each way; the pointer's place is in thousandths of the screen. */
function lookAt(pointer: { x: number; y: number } | undefined): { x: number; y: number } | undefined {
  if (!pointer) return undefined
  const { availLeft = 0, availTop = 0, width, height } = window.screen as Screen & { availLeft?: number; availTop?: number }
  if (!width || !height) return undefined
  const dx = pointer.x / 1000 - (window.screenX + window.innerWidth / 2 - availLeft) / width
  const dy = pointer.y / 1000 - (window.screenY - availTop) / height
  const far = Math.max(0.12, Math.hypot(dx, dy))
  return { x: dx / far, y: dy / far }
}

/**
 * The Skydive-style panel (`?panel=1`): one compact surface at the top of the screen. A single input row (mark, ask or
 * steer, mic), then, only while there is something to say, one line on what it does now with the last steps under it.
 * The cloud on top shows the state with its face and tint. While it listens or works the card folds into an island one
 * line high; a click on the line opens the steps. An approval takes the whole card. After affectUI Command Menu (search row), Agent Island (now, steps, acts) and Voice
 * Capture (the bars).
 */
export function QuickPanel(): React.JSX.Element {
  const t = useT()
  const initialized = useAppStore((s) => s.initialized)
  const init = useAppStore((s) => s.init)
  const phase = useAppStore((s) => s.phase)
  const settings = useAppStore((s) => s.settings)
  const inUse = useCurrentModel()
  const timeline = useAppStore((s) => s.timeline)
  const pendingApproval = useAppStore((s) => s.pendingApproval)
  const partialTranscript = useAppStore((s) => s.partialTranscript)
  const lastSummary = useAppStore((s) => s.lastSummary)
  const lastVerification = useAppStore((s) => s.lastVerification)
  const dictating = useAppStore((s) => s.dictating)
  const left = useAppStore((s) => s.left)
  const waiting = useAppStore((s) => s.waiting)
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
  const [choosing, setChoosing] = useState(false)
  const [open, setOpen] = useState(false)
  const [folded, setFolded] = useState(false)
  const over = useRef(false)
  const brainRef = useRef<HTMLButtonElement | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!initialized) void init()
    // Which model each provider is set to: this window has no setup screens that would have read it.
    void useSetupStore.getState().refreshSettingsV2()
  }, [initialized, init])

  // The panel window has no AppShell: mirror the theme on the root.
  useTheme(settings?.theme)
  useMotion(settings?.reducedMotion)

  const listening = phase === 'listening'
  // The mic can stay open while a task runs, to take spoken corrections.
  const micOpen = listening || micOn
  const running = !['idle', 'done', 'error', 'listening'].includes(phase)
  const active = running || listening
  // Which model answers, as in the sidebar: its logo and name, and whether it only rehearses.
  const brain = settings
    ? [inUse.model || inUse.provider, effectiveMode(settings) !== 'drive' ? t('session', 'dryRun') : undefined].filter(Boolean).join(' · ')
    : ''
  const finished = phase === 'done' || phase === 'error'
  // One line while it listens or works, and once a result was read; typing, a download or an approval needs the card.
  const island = (active ? !open : finished && folded) && !pendingApproval && !draft && !failed && !sttDownload
  // On open, and whenever the card is back (unfolded, or an answered approval left with focus), the next words go to the input.
  useEffect(() => {
    if (pendingApproval || island) return
    const at = document.activeElement
    if (!at || at === document.body) inputRef.current?.focus()
  }, [pendingApproval, island])

  // The model list gives way as soon as something runs or needs an answer.
  const listOpen = choosing && !active && !pendingApproval
  useEffect(() => {
    if (active || pendingApproval) setChoosing(false)
  }, [active, pendingApproval])
  const closeList = (): void => {
    setChoosing(false)
    brainRef.current?.focus()
  }
  const openMain = (): void => {
    setChoosing(false)
    invoke('window.showMain')
  }

  const [listeningSince, setListeningSince] = useState(0)
  useEffect(() => {
    if (listening) setListeningSince(Date.now())
  }, [listening])

  // Ticks while it works or listens, for the turn's clock and the budget note.
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [active])

  // A result opens by itself, stays while you are at it, then folds to one line. A question or a failure stays open.
  const settles = phase === 'done' && lastVerification !== 'asked'
  useEffect(() => {
    setFolded(false)
  }, [phase, lastSummary])
  useEffect(() => {
    if (!settles || folded) return
    let since = Date.now()
    const timer = setInterval(() => {
      if (over.current || document.hasFocus()) since = Date.now()
      else if (Date.now() - since >= RESULT_MS) setFolded(true)
    }, 500)
    return () => clearInterval(timer)
  }, [settles, folded])

  // The window makes room before the shell grows and gives it back after it shrank, so nothing is cut off on the way.
  // It also learns where the shell is: everywhere else in the window, clicks go to what is under it.
  const room = useRef<{ height: number; timer?: ReturnType<typeof setTimeout> }>({ height: 0 })
  useEffect(() => () => clearTimeout(room.current.timer), [])
  const onSize = (size: Size): void => {
    const height = CLOUD_ROOM + size.height + PAD
    const middle = window.innerWidth / 2
    const seen = [
      { x: middle - CLOUD / 2, y: PAD_TOP, width: CLOUD, height: CLOUD_ROOM },
      { x: middle - size.width / 2, y: PAD_TOP + CLOUD_ROOM, width: size.width, height: size.height }
    ]
    clearTimeout(room.current.timer)
    const shrinks = height < room.current.height
    if (!shrinks) room.current.height = height
    invoke('panel.resize', room.current.height, seen)
    if (!shrinks) return
    room.current.timer = setTimeout(() => {
      room.current.height = height
      invoke('panel.resize', height, seen)
    }, SHRINK_MS)
  }

  const steps = timeline.filter((e): e is TimelineAction => e.kind === 'action' && e.action.type !== 'done')
  // A plan can queue several steps: the one running now, else the next one up (never the last one queued).
  const current = steps.find((s) => s.status === 'executing') ?? steps.find((s) => s.status === 'planned')
  const done = steps.filter((s) => s.status !== 'executing' && s.status !== 'planned' && s.status !== 'awaiting-approval')
  // A step that did what it should needs no words, only its check.
  const stepResult = (s: (typeof steps)[number]): string | undefined => {
    const key = s.postCheck === 'unverified' ? 'postCheckUnverified' : cutState(s)
    return key ? t('session', key as never) : undefined
  }

  const submit = async (): Promise<void> => {
    const value = draft.trim()
    if (!value || sending) return
    rememberRequest(value)
    setDraft('')
    setFailed('')
    if (running || pendingApproval) {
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
      if (event.key === 'Escape' && listOpen) {
        if (event.isComposing) return
        event.preventDefault()
        setChoosing(false)
        brainRef.current?.focus()
      } else if (event.key === 'Escape' && !active) {
        event.preventDefault()
        invoke('panel.hide')
      } else if (event.key === 'Escape' && listening && !running) {
        event.preventDefault()
        void stopListening(true)
      } else if (event.key === 'Enter' && listening && !running && event.target === document.body) {
        event.preventDefault()
        void stopListening()
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd') {
        event.preventDefault()
        if (micOpen) void stopListening()
        else if (micBlocked) invoke('permissions.openSettings', 'microphone')
        else void startListening()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, listOpen, listening, running, pendingApproval, micOpen, micBlocked, stopListening, startListening])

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
    // While they still speak, their words: a step done meanwhile takes no longer than a key.
    : current && !(listening && partialTranscript)
      ? stepText(current.action, t as never)
      : (partialTranscript?.text ?? (listening ? t('hud', 'quickHintListening') : lastAsk?.kind === 'user' ? lastAsk.text : t('hud', 'thinking')))
  // A failed run may end without a summary: show the error itself.
  const lastError = phase === 'error' ? [...timeline].reverse().find((e) => e.kind === 'error') : undefined
  const errorKeyName = lastError?.kind === 'error' ? errorKey(lastError.code) : undefined
  // What failed or gave up can be asked again as it was.
  const again = lastAsk?.kind === 'user' && (phase === 'error' || (phase === 'done' && lastVerification === 'stopped')) ? lastAsk.text : ''
  const errorText = errorKeyName ? t('errors', errorKeyName as never) : lastError?.kind === 'error' ? lastError.text : ''
  // Same verdict as the main window: a rehearsal's summary says what would have happened, so lead with what did;
  // only a checked result gets the check mark.
  const rehearsed = lastVerification === 'rehearsed'
  const summary =
    (rehearsed ? t('session', 'doneSummaryRehearsed') : localizeSessionText(lastSummary, (key, params) => t('session', key as never, params as never))) ||
    errorText
  // An error of our own wording, as in the main window: the cause, then one quiet line on what helps.
  const [cause, help] = errorKeyName && summary === errorText ? inTwo(errorText) : [summary]
  const lastNote = timeline.at(-1)
  const answers = finished && lastVerification === 'asked' && lastNote?.kind === 'note' ? lastNote.options : undefined
  // The turn's clock, as in the main window: from what you asked to its answer, or to now while it works.
  const lastAt = timeline.reduce((at, e) => ('at' in e ? e.at : at), 0)
  const turnMs = lastAsk?.kind === 'user' && (running || finished) ? (running ? now : lastAt) - lastAsk.at : 0
  const elapsed = turnMs >= 1000 ? formatElapsed(turnMs) : ''
  const showBody = Boolean(pendingApproval) || running || (listening && Boolean(partialTranscript)) || (finished && Boolean(summary))
  // "Just start talking" only while the mic is open; otherwise ask for typing (⌘D voice sits below).
  const placeholder = dictating
    ? t('hud', 'dictatingPlaceholder')
    : pendingApproval
    ? t('session', 'composerWaitingPlaceholder')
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
  const micLevel = useAppStore((s) => s.micLevel)
  const pointer = useAppStore((s) => s.pointer)
  const saying = useAppStore((s) => s.speaking)
  const mood = useCalm(
    pendingApproval
      ? 'asking'
      : failed || phase === 'error'
        ? 'error'
        : paused
          ? 'paused'
          : phase === 'speaking' || saying
            ? 'speaking'
            : listening
              ? 'listening'
              : phase === 'acting'
                ? 'acting'
                : running || sending || sttDownload
                  ? 'thinking'
                  : phase !== 'done'
                    ? 'rest'
                    : lastVerification === 'asked'
                      ? 'asking'
                      : lastVerification === 'stopped'
                        ? 'paused'
                        : !lastVerification || lastVerification === 'verified'
                          ? 'done'
                          : 'rest'
  )
  const share = steps.length > 0 ? done.length / (steps.length + (left ? partsOf(left) : 0)) : 0
  // affectUI Voice Capture: while you speak, your voice takes the line. Typing takes it back.
  const tracing = listening && !draft
  const micLabel = micOpen ? t('hud', 'muteMic') : micBlocked ? t('hud', 'micBlocked') : t('hud', 'unmuteMic')
  const mod = keyLabel(['cmd'])
  // What left this computer, then which brain got it (Skydive's top privacy question).
  const sent = framesSent > 0 ? t('session', 'headerScreens', { frames: framesSent }) : ''
  // Past the warn line the time left matters more than what was sent.
  const budgetText = active
    ? budgetNote(budget, settings?.sessionBudgetMinutes, now, (key, params) => t('session', key as never, params))
    : ''
  const footMeta = active ? budgetText || sent : finished ? sent : ''

  const cloud = <Buddy mood={mood} level={micOpen ? micLevel : 0} look={mood === 'acting' ? lookAt(pointer) : undefined} size={68} />
  // Read out, not shown: the cloud and the line under it say the same.
  const spoken = (
    <span
      className={cx('sr-only', `is-${status.tone}`)}
      role="status"
      aria-live="polite"
      data-testid="quick-panel-status"
      hidden={status.tone === 'neutral'}
    >
      {status.text}
    </span>
  )

  const words = partialTranscript?.text && partialTranscript.role !== 'assistant' ? partialTranscript.text : ''
  const stepLine = (one: (typeof done)[number], busy = false): Line => ({
    id: `step:${one.id}`,
    text: stepText(one.action, t as never),
    mark: one.action.type,
    busy
  })
  const line = useSteadyLine(
    finished
      ? {
          id: 'result',
          text: summary || status.text,
          mark: phase === 'error' ? 'failed' : lastVerification === 'stopped' ? 'stopped' : !lastVerification || lastVerification === 'verified' ? 'check' : 'info'
        }
      : paused
        ? { id: 'paused', text: t('hud', 'pausedShort'), mark: 'hand' }
        : listening || (micOpen && words)
          ? // Your words stay where they are when it starts on them: only the voice bars go and the light comes on.
            { id: words ? 'ask' : 'listening', text: words || t('hud', 'quickHintListening'), mark: 'voice', live: true }
          : current
            ? stepLine(current, true)
            : done.length === 0 && lastAsk?.kind === 'user'
              ? { id: 'ask', text: lastAsk.text, busy: true }
              : { id: 'thinking', text: t('hud', 'thinking'), busy: true, ...(done.length > 0 ? { after: stepLine(done.at(-1)!) } : {}) },
    island
  )
  const measure = (inside: HTMLElement): Size | undefined => {
    const card = inside.querySelector<HTMLElement>('.sp')
    if (card) return { width: card.offsetWidth, height: card.offsetHeight }
    const words = lineWidth(inside)
    const end = inside.querySelector<HTMLElement>('.fl-end')
    if (words === undefined || !end) return undefined
    const wanted = Math.ceil(words + end.offsetWidth + 16)
    // Only a line that does not fit fades at its edge (panel.css).
    inside.toggleAttribute('data-long', wanted > PILL_MAX)
    return { width: Math.max(PILL_MIN, Math.min(PILL_MAX, wanted)), height: PILL_HEIGHT }
  }

  // affectUI Agent Island, folded: what it does now, the time, and the one act that matters.
  const pill = island && (
    <div key="pill" className="fl-pill">
      <button
        type="button"
        className="fl-now"
        aria-expanded={false}
        title={active ? t('hud', 'showSteps') : line.text}
        onClick={() => (active ? setOpen(true) : setFolded(false))}
        data-testid={finished ? 'panel-result' : 'panel-partial'}
      >
        <LineRoll line={line} level={micLevel} />
      </button>
      <span className="fl-end" data-size="end">
        {working && waiting && (
          <span className="isl-time" title={waiting.join(' · ')} data-testid="panel-waiting">
            <span aria-hidden="true">+{waiting.length}</span>
            <span className="sr-only">{t('session', 'stepsNext', { said: waiting.join(' · ') })}</span>
          </span>
        )}
        {elapsed && !listening && <span className="isl-time">{elapsed}</span>}
        {paused && (
          <button type="button" className="fl-act is-primary" aria-label={t('hud', 'handBack')} title={t('hud', 'handBack')} onClick={() => invoke('session.resume')}>
            <IconPlayerPlay size={12} aria-hidden="true" />
          </button>
        )}
        {listening && words && (
          <button type="button" className="fl-act is-primary" aria-label={t('session', 'send')} title={`${t('session', 'send')} (↵)`} onClick={() => void stopListening()} data-testid="panel-done-talking">
            <IconArrowUp size={14} aria-hidden="true" />
          </button>
        )}
        {finished ? (
          <button type="button" className="fl-act" aria-label={t('common', 'close')} title={t('common', 'close')} onClick={() => invoke('panel.hide')}>
            <IconX size={14} aria-hidden="true" />
          </button>
        ) : running ? (
          <button type="button" className="fl-stop" aria-label={t('session', 'stop')} title={`${t('session', 'stop')} (Esc Esc)`} onClick={() => void stopSession()}>
            {/* The ring around Stop fills with the steps done. */}
            <svg viewBox="0 0 28 28" aria-hidden="true" data-spin={(share === 0 && working) || undefined}>
              <circle cx="14" cy="14" r="12.5" className="fl-track" />
              <circle cx="14" cy="14" r="12.5" className="fl-arc" strokeDasharray={`${(share || 0.2) * RING_OUT} ${RING_OUT}`} transform="rotate(-90 14 14)" />
            </svg>
            <i aria-hidden="true" />
          </button>
        ) : (
          <button type="button" className="fl-stop" aria-label={t('session', 'discard')} title={`${t('session', 'discard')} (Esc)`} onClick={() => void stopListening(true)} data-testid="panel-discard">
            <i aria-hidden="true" />
          </button>
        )}
      </span>
    </div>
  )

  return (
    <div
      ref={rootRef}
      className="fl"
      data-shape={island ? 'line' : 'card'}
      data-testid="quick-panel"
      role="region"
      aria-label={t('hud', 'quickPanelTitle')}
      onMouseEnter={() => (over.current = true)}
      onMouseLeave={() => (over.current = false)}
    >
    <span className="fl-cloud">{cloud}</span>
    {spoken}
    <Shell className={island ? 'is-line' : 'is-card'} radius={island ? PILL_HEIGHT / 2 : active ? 26 : 22} measure={measure} onSize={onSize}>
    {pill || (
    <div key="card" className={cx('sp', active && 'is-active', pendingApproval && 'is-review')} data-size="card">
      <div className="sp-bar">
        <span className="sp-field">
          <input
            ref={inputRef}
            className="sp-input"
            value={draft}
            placeholder={tracing ? '' : placeholder}
            aria-label={placeholder}
            onChange={(e) => {
              const next = e.target.value
              if (draft.length === 0 && next.length > 0) invoke('session.warm')
              setDraft(next)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                if (tracing) void stopListening()
                else void submit()
                return
              }
              recallKey(e, draft, setDraft)
            }}
          />
          {tracing && <VoiceTrace level={micLevel} wide />}
        </span>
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
            onClick={toggleMic}
          >
            {micOpen ? <IconMicrophone size={16} aria-hidden="true" /> : <IconMicrophoneOff size={16} aria-hidden="true" />}
          </button>
        )}
        {active && !pendingApproval && (
          <button type="button" className="sp-icon" aria-label={t('hud', 'hideSteps')} title={t('hud', 'hideSteps')} aria-expanded onClick={() => { setDraft(''); setOpen(false) }}>
            <IconChevronUp size={16} aria-hidden="true" />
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

      {listOpen && (
        <div className="sp-models" data-testid="panel-models">
          <ModelList
            onPicked={() => {
              // The next thing is to say what to do with it.
              setChoosing(false)
              inputRef.current?.focus()
            }}
            onProviders={openMain}
            onQuickSettings={openMain}
          />
        </div>
      )}

      {showBody && !listOpen && (
        <div className="sp-body">
          {pendingApproval ? (
            <ApprovalCard request={pendingApproval} onRespond={(d) => void respondApproval(d)} onStop={() => void stopSession()} compact />
          ) : (
            // affectUI Agent Island: what it is doing now, the time and a ring; the last steps under it.
            <div className="isl" data-testid={finished ? 'panel-result' : 'panel-partial'} aria-live="polite">
              <div className={cx('isl-head', phase === 'error' && 'is-error')}>
                {/* While you speak it is not working yet: the voice above and the red dot below say so. */}
                {!listening && (
                  <IslandState phase={phase} share={share} verification={lastVerification} />
                )}
                <span className={cx('isl-now', working && 'shimmer')} data-text={finished ? summary : wellText}>
                  {finished ? cause : wellText}
                  {finished && help && <> <span className="isl-help">{help}</span></>}
                </span>
                {elapsed && <span className="isl-time">{elapsed}</span>}
              </div>
              {(steps.length > 0 || (working && waiting)) && (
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
                      <span className="isl-label">{stepText(s.action, t as never)}</span>
                      {stepResult(s) && <span className="isl-detail">{stepResult(s)}</span>}
                    </li>
                  ))}
                  {/* affectUI Agent Plan: a step to come has an empty mark and quieter words. */}
                  {working && left && (
                    <li className="isl-step is-left" data-testid="panel-left">
                      <IconCircle size={16} aria-hidden="true" />
                      <span className="isl-label" title={left}>
                        {t('session', 'stepsLeft', { left })}
                      </span>
                    </li>
                  )}
                  {/* Said meanwhile: heard, and done as soon as this is. */}
                  {working && waiting && (
                    <li className="isl-step is-left" data-testid="panel-next">
                      <IconCircle size={16} aria-hidden="true" />
                      <span className="isl-label" title={waiting.join(' · ')}>
                        {t('session', 'stepsNext', { said: waiting.join(' · ') })}
                      </span>
                    </li>
                  )}
                </ol>
              )}
              {/* affectUI Decision Card: the box above takes any other answer. */}
              {answers && <AnswerRows options={answers} />}
            </div>
          )}
        </div>
      )}

      <div className="sp-foot" hidden={Boolean(pendingApproval)}>
        {!pendingApproval && !active && brain && (
          <button
            ref={brainRef}
            type="button"
            className={cx('sp-brain', listOpen && 'is-open')}
            aria-expanded={listOpen}
            title={`${inUse.provider} · ${t('session', 'modelSwitchTitle')}`}
            onClick={() => (listOpen ? closeList() : setChoosing(true))}
            data-testid="panel-brain"
          >
            <ProviderLogo id={inUse.id} label={inUse.provider} size={14} bare />
            <span>{brain}</span>
            <IconChevronDown size={12} aria-hidden="true" />
          </button>
        )}
        {listening && !running && (
          <span className="sp-rec" data-testid="panel-listening-time">
            <i aria-hidden="true" />
            {formatElapsed(Math.max(0, now - listeningSince))}
          </span>
        )}
        {!pendingApproval && footMeta && (
          <span className={cx('sp-mode', budgetText && 'is-warn')} data-testid="panel-meta">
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
            <span className="sp-twice">
              <Kbd>Esc</Kbd>
              <Kbd>Esc</Kbd>
            </span>
          </button>
        ) : listening ? (
          // Only talking so far: nothing runs yet. One drops what was heard, the other sends it without waiting for the pause.
          <>
            <button type="button" className="sp-act is-quiet" onClick={() => void stopListening(true)} data-testid="panel-discard">
              {t('session', 'discard')}
              <Kbd>Esc</Kbd>
            </button>
            <button type="button" className="sp-act is-primary" onClick={() => void stopListening()} data-testid="panel-done-talking">
              {t('session', 'send')}
              <Kbd>↵</Kbd>
            </button>
          </>
        ) : again ? (
          <button type="button" className="sp-act" onClick={() => void sendText(again)} data-testid="panel-again">
            <IconRotateClockwise size={12} aria-hidden="true" />
            {t('session', 'errorRetry')}
          </button>
        ) : (
          <span className="sp-hint">
            {t('hud', 'voiceHint')} <Kbd>{`${mod}D`}</Kbd>
          </span>
        )}
      </div>
    </div>
    )}
    </Shell>
    </div>
  )
}
