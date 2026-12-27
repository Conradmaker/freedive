import type { Action } from '@shared/actions'
import type { BridgeEvent } from '@shared/bridge'
import type {
  ActionStatus,
  ApprovalRequest,
  ApprovalScope,
  BudgetLevel,
  BudgetStats,
  EgressSummary,
  ExecutionMode,
  LatencyClocks,
  RiskLevel,
  SessionDoneVerification,
  SessionPhase
} from '@shared/events'

export interface TimelineMessage {
  kind: 'user' | 'assistant' | 'error' | 'note'
  id: string
  text: string
  at: number
  code?: string
  recoverable?: boolean
  verification?: SessionDoneVerification
  /** A question's answers to pick from. */
  options?: string[]
}

/** Live partial transcript (v0.2 `transcript.delta`): not yet committed to the timeline. */
export interface PartialTranscript {
  role: 'user' | 'assistant'
  text: string
  at: number
}

/** Decision-model verdict surfaced in the voice strip (v0.2 `decision` event). */
export interface DecisionView {
  verdict: 'act' | 'ask' | 'ignore'
  reason: string
  score: number
  at: number
}

/** Streaming-intent frame receipt (v0.2 `streaming.frame`): HUD/minimap preview only. */
export interface StreamingFrameView {
  frameId: string
  at: number
  width: number
  height: number
  previewBase64?: string
}

/** Live agent pointer beacon, emitted before coordinate input; in rehearsal it only shows the target. */
export interface PointerBeacon {
  x: number
  y: number
  kind: 'move' | 'click' | 'drag' | 'scroll'
  click?: boolean
  glideMs?: number
  rehearsal?: boolean
  at: number
}

export type TtsStatus = 'idle' | 'playing' | 'stopped'

export interface TimelineAction {
  kind: 'action'
  id: string
  actionId: string
  action: Action
  status: ActionStatus
  risk?: RiskLevel
  mode: ExecutionMode
  detail?: string
  detailKey?: string
  postCheck?: 'verified' | 'unverified'
  /** What you decided when this step asked first; it stays on the step in the thread. */
  approval?: { allow: boolean; scope?: ApprovalScope }
  at: number
}

type Annotation = Extract<Action, { type: 'annotate' }>['annotation']

export interface TimelineAnnotation {
  kind: 'annotation'
  id: string
  annotation: Annotation
}

export type TimelineEntry = TimelineMessage | TimelineAction | TimelineAnnotation

export interface LatencyRecord {
  id: string
  clocks: LatencyClocks
  at: number
  turnId?: string
}

export interface BudgetView {
  level: BudgetLevel
  reason?: string
  stats?: BudgetStats
  /** When the core measured `stats`; the live elapsed time is stats.elapsedMs + (now - at). */
  at?: number
}

export interface SessionViewState {
  phase: SessionPhase
  sessionId?: string
  timeline: TimelineEntry[]
  pendingApproval?: ApprovalRequest
  thinking?: { label: string; active: boolean }
  latencyHistory: LatencyRecord[]
  budget?: BudgetView
  egress?: EgressSummary
  lastSummary?: string
  /** Completion verification from the latest session.done (TASK-26 P0-1). */
  lastVerification?: SessionDoneVerification
  annotations: Annotation[]
  /** v0.2 partial transcript shown grayed in the composer / voice strip. */
  partialTranscript?: PartialTranscript
  /** v0.2 latest decision verdict (voice strip). */
  decision?: DecisionView
  /** v0.2 latest streaming-intent frame receipt. */
  streamingFrame?: StreamingFrameView
  /** v0.2 TTS playback status (barge-in sets this to 'stopped'). */
  ttsStatus: TtsStatus
  /** v0.2 last resolved approval, kept for the resolved-row morph. */
  resolvedApprovalId?: string
  /** Live Drive-mode pointer beacon for Overlay HUD feedback. */
  pointer?: PointerBeacon
  /** Dictation mode: what is said is typed, not run. */
  dictating?: boolean
  /** What a request in several steps still has to do, in the model's words, while it runs. */
  left?: string
  /** The turns of what is done while a sentence is still being said, and the first step of those in the list. */
  early?: { turns: readonly string[]; first?: string }
  /** Requests that are heard and wait until the one under way is done. */
  waiting?: readonly string[]
  /** What was said last, and what it took off the screen: given back when it is no word on the work under way. */
  said?: { id: string; left?: string; annotations: Annotation[] }
  /** The turn of a request done beside the one under way, and its message in the list. */
  beside?: { turnId: string; id: string }
}

export const initialSessionState: SessionViewState = {
  phase: 'idle',
  timeline: [],
  latencyHistory: [],
  annotations: [],
  ttsStatus: 'idle'
}

const MAX_TIMELINE_ENTRIES = 300

function capTimeline(timeline: TimelineEntry[]): TimelineEntry[] {
  return timeline.length > MAX_TIMELINE_ENTRIES
    ? timeline.slice(timeline.length - MAX_TIMELINE_ENTRIES)
    : timeline
}

function appendMessage(timeline: TimelineEntry[], message: TimelineMessage): TimelineEntry[] {
  const index = timeline.findIndex((entry) => entry.id === message.id)
  if (index === -1) return capTimeline([...timeline, message])
  const next = [...timeline]
  next[index] = message
  return next
}

/** What was done while the words were still being said stands below them once they are whole. */
function appendRequest(timeline: TimelineEntry[], message: TimelineMessage, first: string | undefined): TimelineEntry[] {
  const at = first === undefined ? -1 : timeline.findIndex((entry) => entry.id === first)
  return at < 0 ? appendMessage(timeline, message) : capTimeline([...timeline.slice(0, at), message, ...timeline.slice(at)])
}

/** `under`: the message it belongs to, when that is not the last one. */
function upsertAction(timeline: TimelineEntry[], action: TimelineAction, under?: string): TimelineEntry[] {
  const index = timeline.findIndex(
    (entry) => entry.kind === 'action' && entry.actionId === action.actionId
  )
  if (index === -1) {
    const message = under === undefined ? -1 : timeline.findIndex((entry) => entry.id === under)
    const next = message < 0 ? -1 : timeline.findIndex((entry, at) => at > message && entry.kind === 'user')
    return capTimeline(next < 0 ? [...timeline, action] : [...timeline.slice(0, next), action, ...timeline.slice(next)])
  }
  const next = [...timeline]
  // Later events update the step but keep the approval it was given.
  next[index] = { ...action, approval: (timeline[index] as TimelineAction).approval }
  return next
}

let localMessageCounter = 0
const messageId = (role: 'user' | 'assistant', at: number): string => `msg-${at}-${role}-${(localMessageCounter += 1)}`

/**
 * Said while something else was done. One that waits stands in the list once its turn comes; one done beside the work stands above the
 * request under way, whose steps go on.
 */
function applyQueue(state: SessionViewState, event: Extract<BridgeEvent, { type: 'session.queue' }>): SessionViewState {
  const { said } = state
  const message = said && (event.heard || event.beside !== undefined) ? state.timeline.find((entry) => entry.id === said.id) : undefined
  const next: SessionViewState = { ...state, waiting: event.waiting.length > 0 ? event.waiting : undefined }
  if (said && message) {
    const rest = state.timeline.filter((entry) => entry !== message)
    const under = event.beside === undefined ? -1 : rest.findLastIndex((entry) => entry.kind === 'user')
    next.timeline = event.beside === undefined ? rest : [...rest.slice(0, Math.max(0, under)), message, ...rest.slice(Math.max(0, under))]
    next.left = said.left
    next.annotations = said.annotations
    next.said = undefined
    next.beside = event.beside === undefined ? undefined : { turnId: event.beside, id: message.id }
  }
  if (event.begins === undefined) return next
  const id = messageId('user', event.at)
  return {
    ...next,
    annotations: [],
    left: undefined,
    said: undefined,
    timeline: appendMessage(next.timeline, { kind: 'user', id, text: event.begins, at: event.at })
  }
}

/**
 * Pure reducer for bridge events. Kept separate from zustand so UI state
 * transitions can be unit-tested without React or the DOM.
 */
export function applyBridgeEvent(
  state: SessionViewState,
  event: BridgeEvent
): SessionViewState {
  switch (event.type) {
    case 'session.state': {
      // A new session id: every window (main and the island) drops the last session's steps,
      // summary and budget, not only the one whose "new session" was pressed.
      const base = state.sessionId && event.sessionId !== state.sessionId ? resetForNewSession(state) : state
      const next: SessionViewState = {
        ...base,
        phase: event.state,
        sessionId: event.sessionId
      }
      // The core starts each session's budget at ok without saying so: drop the last session's level and counts.
      if (event.sessionId !== state.sessionId) delete next.budget
      if (event.state !== 'thinking') next.thinking = undefined
      if (event.state === 'idle' && !state.pendingApproval) delete next.pendingApproval
      // Stop (and errors) end the session's marks with it (Opensky MARK-2); a finished answer keeps them.
      if (event.state === 'idle') next.annotations = []
      if (event.state === 'idle') delete next.waiting
      if (event.state === 'idle' || event.state === 'done' || event.state === 'error') delete next.left
      if (event.state !== 'done' && event.state !== 'idle' && event.state !== 'error') {
        delete next.lastVerification
      }
      return next
    }
    case 'transcript.delta': {
      return {
        ...state,
        partialTranscript:
          event.text.trim().length > 0
            ? { role: event.role, text: event.text, at: event.at }
            : undefined
      }
    }
    case 'transcript.partial': {
      return {
        ...state,
        partialTranscript:
          event.text.trim().length > 0
            ? { role: 'user', text: event.text, at: event.at }
            : undefined
      }
    }
    case 'decision':
      return {
        ...state,
        decision: { verdict: event.verdict, reason: event.reason, score: event.score, at: event.at }
      }
    case 'streaming.frame':
      return {
        ...state,
        streamingFrame: {
          frameId: event.frameId,
          at: event.at,
          width: event.width,
          height: event.height,
          previewBase64: event.previewBase64
        }
      }
    case 'tts.state':
      return { ...state, ttsStatus: event.state === 'playing' ? 'playing' : 'stopped' }
    case 'transcript': {
      if (event.role === 'assistant' && !event.final) {
        return {
          ...state,
          timeline: appendMessage(state.timeline, {
            kind: 'assistant',
            id: 'assistant-interim',
            text: event.text,
            at: event.at
          })
        }
      }
      const withoutInterim =
        event.role === 'assistant'
          ? state.timeline.filter((entry) => entry.id !== 'assistant-interim')
          : state.timeline
      const id = messageId(event.role, event.at)
      const request = event.final && event.role === 'user'
      return {
        ...state,
        ...(event.final ? { partialTranscript: undefined } : {}),
        // A new request clears the last one's marks.
        ...(request ? { annotations: [], left: undefined, early: undefined, said: { id, left: state.left, annotations: state.annotations } } : {}),
        timeline: appendRequest(withoutInterim, {
          kind: event.role === 'user' ? 'user' : 'assistant',
          id,
          text: event.text,
          at: event.at
        }, request ? state.early?.first : undefined)
      }
    }
    case 'session.queue':
      return applyQueue(state, event)
    case 'thinking':
      return {
        ...state,
        thinking: event.active ? { label: event.phase, active: true } : undefined
      }
    case 'session.earlyStart':
      return { ...state, early: event.phase === 'started' && event.turnId ? { ...state.early, turns: [...(state.early?.turns ?? []), event.turnId] } : event.phase === 'dropped' ? undefined : state.early }
    case 'action':
      return {
        ...state,
        ...(state.early && event.turnId !== undefined && state.early.turns.includes(event.turnId) && state.early.first === undefined ? { early: { ...state.early, first: `action-${event.actionId}` } } : {}),
        timeline: upsertAction(state.timeline, {
          kind: 'action',
          id: `action-${event.actionId}`,
          actionId: event.actionId,
          action: event.action,
          status: event.status,
          risk: event.risk,
          mode: event.mode,
          detail: event.detail,
          detailKey: event.detailKey,
          postCheck: event.postCheck,
          at: event.at
        }, state.beside !== undefined && event.turnId === state.beside.turnId ? state.beside.id : undefined)
      }
    case 'progress':
      return { ...state, left: event.left || undefined }
    case 'dictation':
      return { ...state, dictating: event.on }
    case 'annotation': {
      if (event.clear) return { ...state, annotations: [] }
      return {
        ...state,
        annotations: [...state.annotations.slice(-19), event.annotation],
        timeline: [
          ...state.timeline,
          {
            kind: 'annotation',
            id: `annotation-${event.at}-${state.timeline.length}`,
            annotation: event.annotation
          }
        ]
      }
    }
    case 'approval.request':
      return {
        ...state,
        pendingApproval: event.request,
        phase: 'awaiting_approval'
      }
    case 'approval.resolved': {
      // Another request is waiting: this one is not ours. (Answering clears pendingApproval at once.)
      if (state.pendingApproval && state.pendingApproval.id !== event.requestId) return state
      // The run goes on with its actions; the core sends the next phase when it gets there.
      const phase = state.phase === 'awaiting_approval' ? 'acting' : state.phase
      const approval = { allow: event.decision === 'allow', ...(event.scope ? { scope: event.scope } : {}) }
      const timeline = state.timeline.map((entry) =>
        entry.kind === 'action' && entry.status === 'awaiting-approval' ? { ...entry, approval } : entry
      )
      const next: SessionViewState = { ...state, phase, timeline, resolvedApprovalId: event.requestId }
      delete next.pendingApproval
      return next
    }
    case 'session.steer':
      return {
        ...state,
        ttsStatus: 'stopped',
        partialTranscript: undefined,
        decision: undefined
      }
    case 'session.skipStep':
      return { ...state, ttsStatus: 'stopped' }
    case 'latency':
      return {
        ...state,
        latencyHistory: [
          ...state.latencyHistory.slice(-49),
          {
            id: `latency-${event.at}-${state.latencyHistory.length}`,
            clocks: event.clocks,
            at: event.at,
            turnId: event.turnId
          }
        ]
      }
    case 'budget':
      return {
        ...state,
        budget: { level: event.level, reason: event.reason, stats: event.stats, at: event.at }
      }
    case 'egress':
      return { ...state, egress: event.summary }
    case 'session.done': {
      // A completion settles any in-flight turn. A prior Stop already moved
      // the session to idle, so keep idle instead of flipping it back to done.
      const busy =
        state.phase === 'thinking' ||
        state.phase === 'acting' ||
        state.phase === 'awaiting_approval' ||
        state.phase === 'transcribing' ||
        state.phase === 'speaking'
      const next: SessionViewState = {
        ...state,
        phase: busy || state.phase === 'done' ? 'done' : state.phase,
        lastSummary: event.summary,
        ...(event.verification !== undefined
          ? { lastVerification: event.verification }
          : { lastVerification: undefined }),
        thinking: undefined,
        partialTranscript: undefined,
        timeline: appendMessage(state.timeline, {
          kind: 'note',
          id: `summary-${event.at}`,
          text: event.summary ?? '',
          at: event.at,
          ...(event.verification ? { verification: event.verification } : {}),
          ...(event.options ? { options: event.options } : {})
        })
      }
      delete next.pendingApproval
      delete next.left
      return next
    }
    case 'error': {
      // A takeover pause comes as an error event, but it is not a failure: the paused notice says it, with Hand back.
      if (event.code === 'session-paused') return state
      localMessageCounter += 1
      return {
        ...state,
        timeline: [
          ...state.timeline,
          {
            kind: 'error',
            id: `error-${event.at}-${localMessageCounter}`,
            text: event.message,
            at: event.at,
            code: event.code,
            recoverable: event.recoverable
          }
        ]
      }
    }
    case 'pointer': {
      return {
        ...state,
        pointer: {
          x: event.x,
          y: event.y,
          kind: event.kind,
          click: event.click,
          glideMs: event.glideMs,
          rehearsal: event.rehearsal,
          at: event.at
        }
      }
    }
    // The approval card already says why, in the user's language; an English copy in the steps was noise.
    case 'provenance':
      return state
    default:
      return state
  }
}

/** Reset transient session state when a fresh session begins. */
export function resetForNewSession(state: SessionViewState): SessionViewState {
  return {
    ...initialSessionState,
    phase: state.phase,
    sessionId: state.sessionId,
    egress: state.egress,
    // Dictation lives in the main process; clearing the timeline does not end it.
    dictating: state.dictating
  }
}
