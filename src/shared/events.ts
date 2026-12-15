import type { Action, Annotation } from './actions'

export type SessionPhase =
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'thinking'
  | 'acting'
  | 'awaiting_approval'
  | 'paused'
  | 'speaking'
  | 'done'
  | 'error'

export type ExecutionMode = 'dry-run' | 'drive'

/** 0 Always ask · 1 Ask if risky · 2 Full access */
export type ApprovalMode = 'ask' | 'risky-only' | 'full-access'

export type RiskLevel = 'safe' | 'risky' | 'destructive'

export type ApprovalScope = 'once' | 'session' | 'always'

export type ProviderStatus =
  | 'unknown'
  | 'ready'
  | 'not-configured'
  | 'unauthenticated'
  | 'missing-cli'
  | 'error'

export type ActionSpeed = 'deliberate' | 'balanced' | 'fast'

export type BudgetLevel = 'ok' | 'warn' | 'exceeded'

export interface EgressSummary {
  sessionId: string
  framesByProvider: Record<string, number>
  audioSecondsByProvider: Record<string, number>
  textTurnsByProvider: Record<string, number>
  domains: string[]
  totalFrames: number
  totalAudioSeconds: number
  totalTextTurns: number
  startedAt: number
}

export interface BudgetStats {
  elapsedMs: number
  frames: number
  requests: number
}

export interface ApprovalRequest {
  id: string
  sessionId: string
  turnId?: string
  action: Action
  risk: RiskLevel
  reason: string
  /** Human-readable preview rows ("Click Allow", "Types 42 characters", ...). */
  preview: string[]
  /** Always-ask actions and destructive actions exclude 'always'. */
  scopes: ApprovalScope[]
  createdAt: number
  expiresAt: number
  countdownMs: number
}

export interface ApprovalDecision {
  requestId: string
  allow: boolean
  scope?: ApprovalScope
}

/** Six clocks per engine event. Frames, audio and keys are never recorded. */
export interface LatencyClocks {
  observeMs?: number
  transportMs?: number
  inferenceMs?: number
  dispatchMs?: number
  appResponseMs?: number
  feedbackMs?: number
}

export type ActionStatus =
  | 'planned'
  | 'awaiting-approval'
  | 'executing'
  | 'done'
  | 'skipped'
  | 'blocked'
  | 'error'

export type EngineEvent =
  | { type: 'session.state'; sessionId: string; state: SessionPhase; at: number }
  | {
      type: 'transcript'
      sessionId: string
      role: 'user' | 'assistant'
      text: string
      final: boolean
      at: number
    }
  | {
      type: 'thinking'
      sessionId: string
      turnId?: string
      phase: string
      active: boolean
      at: number
    }
  | {
      type: 'action'
      sessionId: string
      turnId?: string
      actionId: string
      action: Action
      status: ActionStatus
      mode: ExecutionMode
      risk?: RiskLevel
      detail?: string
      at: number
    }
  | {
      type: 'tool_call'
      sessionId: string
      turnId?: string
      callId: string
      name: string
      status: 'running' | 'success' | 'error'
      summary?: string
      args?: unknown
      result?: unknown
      error?: string
      startedAt: number
      durationMs?: number
    }
  | {
      type: 'annotation'
      sessionId: string
      turnId?: string
      annotation: Annotation
      clear?: boolean
      at: number
    }
  | { type: 'approval.request'; request: ApprovalRequest; at: number }
  | {
      type: 'approval.resolved'
      requestId: string
      decision: 'allow' | 'deny' | 'expired'
      scope?: ApprovalScope
      at: number
    }
  | {
      type: 'latency'
      sessionId: string
      turnId?: string
      clocks: LatencyClocks
      at: number
    }
  | {
      type: 'provider.status'
      providerId: string
      status: ProviderStatus
      detail?: string
      at: number
    }
  | {
      type: 'error'
      sessionId?: string
      code: string
      message: string
      recoverable: boolean
      at: number
    }
  | { type: 'session.done'; sessionId: string; summary?: string; at: number }
  | {
      type: 'budget'
      sessionId: string
      level: BudgetLevel
      reason?: string
      stats: BudgetStats
      at: number
    }
  | { type: 'egress'
      sessionId: string
      summary: EgressSummary
      at: number }
  | {
      type: 'provenance'
      sessionId: string
      turnId?: string
      actionId: string
      reason: string
      decision: 'requires-approval' | 'blocked'
      at: number
    }
