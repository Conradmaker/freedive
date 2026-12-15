import type { Action } from '@shared/actions'
import type { BridgeEvent } from '@shared/bridge'
import type {
  ActionStatus,
  ApprovalRequest,
  BudgetLevel,
  BudgetStats,
  EgressSummary,
  ExecutionMode,
  LatencyClocks,
  RiskLevel,
  SessionPhase
} from '@shared/events'

export interface TimelineMessage {
  kind: 'user' | 'assistant' | 'error' | 'note'
  id: string
  text: string
  at: number
  code?: string
  recoverable?: boolean
}

export interface TimelineAction {
  kind: 'action'
  id: string
  actionId: string
  action: Action
  status: ActionStatus
  risk?: RiskLevel
  mode: ExecutionMode
  detail?: string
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
  annotations: Annotation[]
}

export const initialSessionState: SessionViewState = {
  phase: 'idle',
  timeline: [],
  latencyHistory: [],
  annotations: []
}

function appendMessage(timeline: TimelineEntry[], message: TimelineMessage): TimelineEntry[] {
  const index = timeline.findIndex((entry) => entry.id === message.id)
  if (index === -1) return [...timeline, message]
  const next = [...timeline]
  next[index] = message
  return next
}

function upsertAction(timeline: TimelineEntry[], action: TimelineAction): TimelineEntry[] {
  const index = timeline.findIndex(
    (entry) => entry.kind === 'action' && entry.actionId === action.actionId
  )
  if (index === -1) return [...timeline, action]
  const next = [...timeline]
  next[index] = action
  return next
}

let localMessageCounter = 0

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
      const next: SessionViewState = {
        ...state,
        phase: event.state,
        sessionId: event.sessionId
      }
      if (event.state !== 'thinking') next.thinking = undefined
      if (event.state === 'idle' && !state.pendingApproval) delete next.pendingApproval
      return next
    }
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
      localMessageCounter += 1
      const id = `msg-${event.at}-${event.role}-${localMessageCounter}`
      return {
        ...state,
        timeline: appendMessage(withoutInterim, {
          kind: event.role === 'user' ? 'user' : 'assistant',
          id,
          text: event.text,
          at: event.at
        })
      }
    }
    case 'thinking':
      return {
        ...state,
        thinking: event.active ? { label: event.phase, active: true } : undefined
      }
    case 'action':
      return {
        ...state,
        timeline: upsertAction(state.timeline, {
          kind: 'action',
          id: `action-${event.actionId}`,
          actionId: event.actionId,
          action: event.action,
          status: event.status,
          risk: event.risk,
          mode: event.mode,
          detail: event.detail,
          at: event.at
        })
      }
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
      if (state.pendingApproval?.id !== event.requestId) return state
      const next: SessionViewState = { ...state }
      delete next.pendingApproval
      return next
    }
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
        budget: { level: event.level, reason: event.reason, stats: event.stats }
      }
    case 'egress':
      return { ...state, egress: event.summary }
    case 'session.done': {
      const next: SessionViewState = {
        ...state,
        lastSummary: event.summary,
        thinking: undefined,
        timeline: appendMessage(state.timeline, {
          kind: 'note',
          id: `summary-${event.at}`,
          text: event.summary ?? 'Session finished',
          at: event.at
        })
      }
      delete next.pendingApproval
      return next
    }
    case 'error': {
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
    case 'provenance': {
      localMessageCounter += 1
      return {
        ...state,
        timeline: [
          ...state.timeline,
          {
            kind: 'note',
            id: `provenance-${event.actionId}-${event.at}-${localMessageCounter}`,
            text:
              event.decision === 'blocked'
                ? `Instruction guard blocked: ${event.reason}`
                : `Instruction guard: ${event.reason}`,
            at: event.at
          }
        ]
      }
    }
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
    budget: state.budget
  }
}
