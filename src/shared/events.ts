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

export type ApprovalScope = 'once' | 'session'

/** Completion verification derived from the executed plan (TASK-26 P0-1). */
/** `rehearsed`: a dry run planned changes but sent nothing to the screen, so there is nothing to check. */
export type SessionDoneVerification = 'verified' | 'unverified' | 'asked' | 'stopped' | 'rehearsed'

/**
 * Action reason codes carried in `action.detail` / activity summaries
 * (TASK-26 P0-2):
 * - `repeat-no-change`: the same signature was re-proposed without a visible change
 * - `stale-target`: the observed target patch changed before dispatch
 * - `post-check-unverified`: the action ran but no visible change was confirmed
 * - `own-ui`: the point is on Freedive's own interactive controls and is never dispatched
 * - `excluded-app`: the point is on a window of an app the user excluded
 * - `teach-only`: the user asked where or how, so clicks, typing, keys and opening apps are not run
 * - `cut-short`: not run because the run was cut short (not a failure): you stopped, corrected or
 *   took over, the session limit was reached, or it waits for your whole sentence (early start)
 * - `interrupted`: you stopped it while it ran, so it may have run in part
 */
export type ActionReasonCode =
  | 'repeat-no-change'
  | 'stale-target'
  | 'post-check-unverified'
  | 'own-ui'
  | 'excluded-app'
  | 'teach-only'
  | 'cut-short'
  | 'interrupted'

/** Completion/error codes that renderers must handle safely even when unknown. */
export type ErrorCode = 'stuck' | 'invalid-plan' | 'budget-exceeded' | (string & {})

/** A translatable reference carried alongside the raw English fallback. */
export interface LocalizedTextRef {
  /** Dotted i18n key, e.g. `hud.reasonTypingRisky`. */
  key: string
  params?: Record<string, string | number>
}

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
  /** Model tokens in + out, when the provider reports them. */
  totalTokens: number
  /** Breakdown of prompt input tokens, output tokens, and provider-side cache hits. */
  totalInputTokens?: number
  totalOutputTokens?: number
  cachedInputTokens?: number
  startedAt: number
}

export interface BudgetStats {
  elapsedMs: number
  frames: number
  requests: number
  inputTokens?: number
  outputTokens?: number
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
  /** Always-ask actions and destructive actions offer only 'once'. */
  scopes: ApprovalScope[]
  /** i18n-coded reason (TASK-27 D-07); `reason` stays the English fallback. */
  reasonKey?: string
  reasonParams?: Record<string, string | number>
  /** i18n-coded preview rows parallel to `preview`. */
  previewKeys?: LocalizedTextRef[]
  /** Cropped last observed frame around the target (≤240×108 display). */
  /** The screen round the target; `at` is where it will press, in 0–1 of the picture. */
  targetCrop?: { dataUrl: string; width: number; height: number; at?: { x: number; y: number } }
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
      /** i18n-coded detail (e.g. `session.dryRunNotInjected`). */
      detailKey?: string
      /** Post-action observation result (TASK-26 P1-2). */
      postCheck?: 'verified' | 'unverified'
      /** The control it was done to: the field typed into, or what kind of control was pressed and whether it was on. */
      onto?: { field?: string; role?: string; on?: boolean }
      /** Taken without the brain, as a step of the way that worked for this request before. */
      known?: true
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
  /** What a request in several steps still has to do, in the model's words; '' when nothing is left. For the screen only. */
  | { type: 'progress'; sessionId: string; left: string; at: number }
  /** Dictation mode turned on or off: every sentence is typed until it ends. */
  | { type: 'dictation'; sessionId: string; on: boolean; at: number }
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
      /** v2 structured status payload for progressive card updates (TASK-25 C-07). */
      statusV2?: import('./provider-status').ProviderStatusV2
      /** checkAll progress counters when emitted from a bulk check. */
      progress?: { completed: number; total: number }
    }
  | {
      type: 'error'
      sessionId?: string
      code: ErrorCode
      message: string
      recoverable: boolean
      at: number
    }
  | {
      type: 'session.done'
      sessionId: string
      summary?: string
      /** It ended on a question: the answers to pick from. */
      options?: string[]
      verification?: SessionDoneVerification
      at: number
    }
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
  // ---- v0.2 additions (TASK-7 draft; implemented by TASK-8/12/13) ----
  /** Screen frame captured early while the user is speaking (streaming intent). */
  | {
      type: 'streaming.frame'
      sessionId: string
      frameId: string
      at: number
      width: number
      height: number
      /** Downscaled preview for the HUD/minimap; the full frame stays in the engine. */
      previewBase64?: string
    }
  /** The engine opened or closed the microphone (renderer capture follows this). */
  /** `blocked`: the OS refused the microphone, so the panel can say why and where to allow it. */
  /** `idle`: closed after a long quiet with no task, not by you. */
  /** `music`: another app plays sound, so the microphone takes what the Mac plays out of what it hears. */
  | { type: 'mic'; listening: boolean; blocked?: boolean; idle?: boolean; music?: boolean; at: number }
  /** Live mic level stream (replaces 110ms polling of the full audio state). */
  | { type: 'audio.level'; sessionId: string; level: number; at: number }
  /** The local speech model's first download, file by file in bytes; null once it ends. */
  | { type: 'stt.download'; files: Array<{ name: string; loaded: number; total: number; done: boolean }> | null; at: number }
  /** Incremental transcript tokens (partial ASR / realtime deltas). */
  | {
      type: 'transcript.delta'
      sessionId: string
      role: 'user' | 'assistant'
      text: string
      at: number
    }
  /** Decision-model verdict for an input (ux-gap §5.6): addressed-to-agent? risky? */
  | {
      type: 'decision'
      sessionId: string
      turnId?: string
      verdict: 'act' | 'ask' | 'ignore'
      reason: string
      score: number
      at: number
    }
  /** User spoke over the agent mid-speech/action (barge-in, ux-gap §5.3). */
  | { type: 'session.steer'; sessionId: string; text: string; at: number }
  /** Barge-in from the HUD quick panel: skip the current step. */
  | { type: 'session.skipStep'; sessionId: string; at: number }
  /** Permission readiness changed (main window banner re-reads permissions). */
  | { type: 'permissions.changed'; permissions: unknown[]; at: number }
  // ---- TASK-8 engine additions (append-only) ----
  /** Partial (still-speaking) transcript from streaming STT; provisional, never executed directly. */
  | {
      type: 'transcript.partial'
      sessionId: string
      text: string
      at: number
    }
  /** Content-free decision-layer verdicts: 6 questions, backend and latency only (no transcript text). */
  | {
      type: 'decision.detail'
      sessionId: string
      turnId?: string
      addressedToAgent?: number | null
      intentComplete?: number | null
      target?: string | null
      stepDone?: number | null
      risk?: number | null
      needsReplan?: boolean | null
      backend: string
      latencyMs: number
      at: number
    }
  /** Early-start (provisional planning on a partial transcript) lifecycle. */
  | {
      type: 'session.earlyStart'
      sessionId: string
      turnId?: string
      /** Discarded: the sentence went on differently. Dropped: nothing came of it. */
      phase: 'started' | 'discarded' | 'committed' | 'dropped'
      reason?: string
      at: number
    }
  /**
   * Requests said while one was being done, each to be done after the one before it. `heard`: what was said last is one of them, or
   * about them, and no word on the request under way. `begins`: the one that is taken up now. `beside`: the turn of what was said
   * last, done at once beside the request under way (the volume).
   */
  | {
      type: 'session.queue'
      sessionId: string
      waiting: string[]
      heard?: true
      begins?: string
      beside?: string
      at: number
    }
  /** TTS playback generation changes (barge-in discards stale generations). */
  | {
      type: 'tts.state'
      sessionId?: string
      state: 'playing' | 'stopped' | 'interrupted'
      backend: string
      generation: number
      at: number
    }
  /**
   * Cloud TTS PCM chunk (24 kHz mono s16le, base64) streamed for renderer
   * playback. TASK-13 follow-up: main process emits, renderer owns the
   * player (TASK-12 wiring). Stop/barge-in discards stale chunks.
   */
  | {
      type: 'tts.audio'
      pcm16Base64: string
      sampleRate: number
      at: number
    }
  /**
   * Agent pointer beacon emitted immediately before a coordinate action is
   * dispatched in drive mode (TASK-35). Coordinates are normalized integers in
   * [0, 1000] on the active display; blocked, skipped and denied actions never
   * emit. A rehearsed (dry-run) action emits with `rehearsal: true`: the overlay
   * shows where it would have acted while the real pointer stays put. `click`
   * marks a click-like pulse; `ok` is reserved for optional follow-up result updates.
   */
  | {
      type: 'pointer'
      sessionId: string
      turnId?: string
      actionId?: string
      x: number
      y: number
      kind: 'move' | 'click' | 'drag' | 'scroll'
      click?: boolean
      /** How long the pointer glides to this click (ms). */
      glideMs?: number
      rehearsal?: boolean
      ok?: boolean
      at: number
    }
