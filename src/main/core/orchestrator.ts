// Guard and verification logic adapted from Opensky `controls/guard.js` and
// Freefall `server/dispatch.py`, `brain/loop.py` (MIT) — see THIRD_PARTY_NOTICES.md.
import type { Action, ScrollDirection } from '@shared/actions'
import type { DisplaySnapshot, OperationProgress, ProposalCommand, ProposalContext } from '@shared/bridge'
import type {
  ActionStatus,
  ApprovalDecision,
  ApprovalRequest,
  ApprovalScope,
  EngineEvent,
  ExecutionMode,
  LatencyClocks,
  SessionPhase
} from '@shared/events'
import type { Provider, ProviderResponse, TurnHistoryEntry } from '@shared/provider'
import { parseProposal } from '../mcp/proposal'
import { extractSay, validateActionPlan } from './action-validation'
import { SessionBudget, type BudgetStatus } from './budget'
import {
  applyDecisionRisk,
  LocalDecider,
  type DecisionInput,
  type DecisionLogEntry,
  type Decider
} from './decision'
import {
  canEarlyStart,
  isProvisionalPrefix,
  partitionEarlyActions,
  transcriptMatchesPartial
} from './early-start'
import { EgressTracker } from './egress'
import type { EventLog } from './event-log'
import { hasVisiblePatchChange, isFrameChanged, isStalePatch } from './frame-compare'
import { parseLocalCommand } from './local-commands'
import { buildTurnPrompt } from './prompt'
import { isSensitiveWindowTitle } from './risk'
import { evaluateAction, extractDomains, type PolicyContext, type PolicyDecision } from './safety-policy'
import { ACTION_SPEED_DELAYS, type FreediveSettings } from './settings'
import { TakeoverDetector } from './takeover'
import { operationDetails, requiresWindow } from './windows-input'

export interface DispatchResult {
  ok: boolean
  detail?: string
}

function sameDisplay(a: DisplaySnapshot, b?: DisplaySnapshot): boolean {
  return !!b && a.id === b.id && a.scaleFactor === b.scaleFactor &&
    a.bounds.x === b.bounds.x && a.bounds.y === b.bounds.y &&
    a.bounds.width === b.bounds.width && a.bounds.height === b.bounds.height &&
    a.workArea.x === b.workArea.x && a.workArea.y === b.workArea.y &&
    a.workArea.width === b.workArea.width && a.workArea.height === b.workArea.height
}

export interface DispatchContext {
  dryRun: boolean
  targetActive?: () => boolean
  display: DisplaySnapshot
  signal: AbortSignal
  onAnchor: (point: { x: number; y: number } | null) => void
}

export interface InputDriver {
  readonly id: string
  execute(action: Action, ctx: DispatchContext): Promise<DispatchResult>
  releaseKeys(signal?: AbortSignal): Promise<void>
}

export interface ObservedFrame {
  mimeType: 'image/jpeg' | 'image/png'
  dataBase64: string
  width: number
  height: number
  display: DisplaySnapshot
  capturedAt: number
}

export interface FrameDiff {
  /** Mean absolute grayscale difference, 0..255. */
  score: number
  /** Fraction of visibly changed pixels. */
  changedRatio: number
}

export interface FrameSource {
  snapshot(): Promise<ObservedFrame | null>
  /** Optional cropped target preview for the approval card (TASK-27 P1-3). */
  cropPreview?(action: Action): Promise<{ dataUrl: string; width: number; height: number } | null>
  primaryDisplay?(): DisplaySnapshot
  /**
   * Optional on-device frame comparison (TASK-26 §5.6): patch around a
   * normalized point when given, otherwise the whole frame. Without it the
   * orchestrator falls back to the legacy done-based verification.
   */
  diffFrames?(
    before: ObservedFrame,
    after: ObservedFrame,
    point?: { x: number; y: number }
  ): Promise<FrameDiff | null>
}

export interface PlatformAdapter {
  driver: InputDriver
  pointerPosition?(): { x: number; y: number } | null
  isSecureFieldFocused?(): Promise<boolean> | boolean
  activeApp?(): { name: string; title?: string } | null
}

export interface OrchestratorDeps {
  platform: PlatformAdapter
  beforeStep?: (step: Omit<OperationProgress, 'id' | 'stage'>, signal: AbortSignal) => Promise<DispatchContext['targetActive']>
  frames: FrameSource
  getProvider(providerId: string): Provider
  settings(): FreediveSettings
  emit(event: EngineEvent): void
  logger?: EventLog
  speak?: (text: string, signal: AbortSignal) => Promise<void> | void
  stopSpeaking?: () => Promise<void> | void
  now?: () => number
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>
  newId?: (prefix: string) => string
  onAlwaysAllow?: (signature: string) => void
  onProviderStatus?: (providerId: string, status: 'ready' | 'error', detail?: string) => void
  /**
   * Decision layer (TASK-8). Optional: when absent, the orchestrator uses a
   * local rule-based decider. Decisions never override SafetyPolicy.
   */
  decider?: Decider
  /**
   * Streaming early-start budget from settings v2 (TASK-13 wires this from
   * `streamingIntent.enabled`). Function form reads it lazily so a settings
   * toggle takes effect immediately. When absent, early start is disabled
   * (fail-closed) unless `earlyStart` is provided directly.
   */
  earlyStart?: boolean | (() => boolean)
}

export interface OrchestratorSnapshot {
  phase: SessionPhase
  sessionId?: string
  pendingApproval?: ApprovalRequest
  epoch: number
  mode: ExecutionMode
}

interface PendingApproval {
  request: ApprovalRequest
  timer: ReturnType<typeof setTimeout>
  resolve: (outcome: ApprovalOutcome) => void
}

interface ApprovalOutcome {
  allowed: boolean
  scope?: ApprovalScope
  reason: string
}

const DEFAULT_DISPLAY: DisplaySnapshot = {
  id: 0,
  name: 'Display',
  bounds: { x: 0, y: 0, width: 1280, height: 800 },
  workArea: { x: 0, y: 0, width: 1280, height: 800 },
  scaleFactor: 1,
  primary: true
}

const STALE_FRAME_AGE_MS = 1500
const APPROVAL_SETTLE_MS = 85
const POST_CHECK_SETTLE_MS = 120
const MAX_GUARD_FEEDBACK = 4

function isMutatingAction(action: Action): boolean {
  return (
    action.type !== 'say' &&
    action.type !== 'annotate' &&
    action.type !== 'done' &&
    action.type !== 'ask' &&
    action.type !== 'wait'
  )
}

function isCoordinateAction(action: Action): boolean {
  switch (action.type) {
    case 'click':
    case 'double-click':
    case 'right-click':
    case 'move':
    case 'drag':
      return true
    case 'scroll':
      return action.x !== undefined && action.y !== undefined
    default:
      return false
  }
}

/** Normalized target patch point: click target, or drag end (Freefall stale()). */
function guardTargetPoint(action: Action): { x: number; y: number } | null {
  switch (action.type) {
    case 'click':
    case 'double-click':
    case 'right-click':
      return { x: action.x, y: action.y }
    case 'drag':
      return { x: action.to.x, y: action.to.y }
    default:
      return null
  }
}

function guardSignature(action: Action): string {
  return JSON.stringify(action)
}

/** Action description for feedback without exposing typed text. */
function describeGuardAction(action: Action): string {
  switch (action.type) {
    case 'type':
      return `type (${action.text.length} chars)`
    case 'click':
    case 'double-click':
    case 'right-click':
    case 'move':
      return `${action.type} ${Math.round(action.x)},${Math.round(action.y)}`
    case 'drag':
      return `drag ${Math.round(action.from.x)},${Math.round(action.from.y)} → ${Math.round(action.to.x)},${Math.round(action.to.y)}`
    case 'scroll':
      return `scroll ${action.direction} ${action.amount}`
    case 'key':
      return `key ${action.keys.join('+')}`
    case 'open-app':
      return `open ${action.app}`
    default:
      return action.type
  }
}

function defaultSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted || ms <= 0) {
      resolve()
      return
    }
    const finish = (): void => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }
    const onAbort = (): void => {
      clearTimeout(timer)
      finish()
    }
    const timer = setTimeout(finish, ms)
    ;(timer as { unref?: () => void }).unref?.()
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export class Orchestrator {
  private phase: SessionPhase = 'idle'
  private sessionId: string | undefined
  private epoch = 0
  private abort = new AbortController()
  private pendingApproval: PendingApproval | undefined
  private sessionApproved = new Set<string>()
  private alwaysApproved = new Set<string>()
  private sessionApps = new Set<string>()
  private sessionDomains = new Set<string>()
  private egress: EgressTracker | undefined
  private budget: SessionBudget | undefined
  private lastBudgetLevel: string = 'ok'
  private history: TurnHistoryEntry[] = []
  /** Last scroll that actually ran in this session (local "again" window). */
  private lastScroll: { at: number; direction: ScrollDirection; amount: number } | null = null
  /** Mutating action signatures executed in the previous turn + repeat streak. */
  private guardPrevious: string[] = []
  private guardStreak = 0
  /** Internal feedback surfaced to the next planning prompt. */
  private turnFeedback: string[] = []
  private turnRunning = false
  private stopping?: Promise<void>
  private proposalActive = false
  private lastDisplay: DisplaySnapshot | undefined
  private idCounter = 0
  private readonly detector: TakeoverDetector
  private readonly emitter: (event: EngineEvent) => void
  private readonly decider: Decider
  /** Provisional early-start plan awaiting reconciliation with the final transcript. */
  private earlyStartState:
    | {
        turnId: string
        epoch: number
        partialText: string
        abort: AbortController
        promise: Promise<void>
      }
    | undefined

  constructor(private readonly deps: OrchestratorDeps) {
    const tolerance = 3
    this.detector = new TakeoverDetector({ tolerancePx: tolerance })
    this.emitter = (event) => {
      this.deps.logger?.append(event)
      this.deps.emit(event)
    }
    this.decider =
      deps.decider ??
      new LocalDecider({
        now: () => this.now(),
        onDecision: (entry) => this.emitDecisionDetail(entry)
      })
  }

  /** Whether streaming early start is currently allowed by configuration. */
  private earlyStartEnabled(): boolean {
    const setting = this.deps.earlyStart
    if (typeof setting === 'function') {
      try {
        return setting() === true
      } catch {
        return false
      }
    }
    return setting === true
  }

  /** Content-free decision event: question/backend/latency only, never transcript text. */
  private emitDecisionDetail(entry: DecisionLogEntry): void {
    const sessionId = this.sessionId
    if (!sessionId) return
    this.emit({
      type: 'decision.detail',
      sessionId,
      addressedToAgent: typeof entry.value === 'number' && entry.question === 'addressed_to_agent' ? entry.value : null,
      intentComplete: typeof entry.value === 'number' && entry.question === 'intent_complete' ? entry.value : null,
      target: entry.question === 'target' && typeof entry.value === 'string' ? entry.value : null,
      stepDone: typeof entry.value === 'number' && entry.question === 'step_done' ? entry.value : null,
      risk: typeof entry.value === 'number' && entry.question === 'risk' ? entry.value : null,
      needsReplan: entry.question === 'needs_replan' && typeof entry.value === 'boolean' ? entry.value : null,
      backend: entry.backend,
      latencyMs: entry.latencyMs,
      at: entry.at
    })
  }

  /** Compact decision verdict used by the legacy 'decision' event shape. */
  private emitLegacyDecision(
    sessionId: string,
    turnId: string,
    input: DecisionInput,
    answers: Awaited<ReturnType<Decider['decide']>>['answers']
  ): void {
    void input
    const addressed = answers.addressed_to_agent
    const risk = answers.risk
    const complete = answers.intent_complete
    let verdict: 'act' | 'ask' | 'ignore' = 'act'
    let reason = 'addressed to agent'
    if (addressed !== null && addressed < 0.5) {
      verdict = 'ignore'
      reason = 'not addressed to agent'
    } else if (risk !== null && risk >= 3) {
      verdict = 'ask'
      reason = 'high decision risk'
    } else if (complete !== null && complete < 0.5) {
      verdict = 'ask'
      reason = 'intent incomplete'
    }
    const score = Math.max(addressed ?? 0, risk === null ? 0 : risk / 4)
    this.emit({ type: 'decision', sessionId, turnId, verdict, reason, score, at: this.now() })
  }

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now()
  }

  private newId(prefix: string): string {
    if (this.deps.newId) return this.deps.newId(prefix)
    this.idCounter += 1
    return `${prefix}-${this.idCounter}`
  }

  private sleep(ms: number, signal: AbortSignal): Promise<void> {
    return this.deps.sleep ? this.deps.sleep(ms, signal) : defaultSleep(ms, signal)
  }

  private emit(event: EngineEvent): void {
    this.emitter(event)
  }

  private setPhase(state: SessionPhase, sessionId?: string): void {
    const id = sessionId ?? this.sessionId
    if (this.phase === state) return
    this.phase = state
    if (id) {
      this.emit({ type: 'session.state', sessionId: id, state, at: this.now() })
    }
  }

  private emitAction(
    sessionId: string,
    turnId: string,
    actionId: string,
    action: Action,
    status: ActionStatus,
    mode: ExecutionMode,
    risk?: PolicyDecision['risk'],
    detail?: string,
    postCheck?: 'verified' | 'unverified'
  ): void {
    const detailKey =
      detail === 'Dry run: input not injected'
        ? 'session.dryRunNotInjected'
        : detail === 'Recorded by dry-run driver'
          ? 'session.dryRunRecorded'
          : undefined
    this.emit({
      type: 'action',
      sessionId,
      turnId,
      actionId,
      action,
      status,
      mode,
      risk,
      detail,
      ...(detailKey ? { detailKey } : {}),
      ...(postCheck ? { postCheck } : {}),
      at: this.now()
    })
  }

  private pushFeedback(message: string): void {
    if (this.turnFeedback.includes(message)) return
    this.turnFeedback.push(message)
    if (this.turnFeedback.length > MAX_GUARD_FEEDBACK) {
      this.turnFeedback = this.turnFeedback.slice(-MAX_GUARD_FEEDBACK)
    }
  }

  private sensitiveTitleActive(): boolean {
    try {
      return isSensitiveWindowTitle(this.deps.platform.activeApp?.()?.title)
    } catch {
      return false
    }
  }

  private async diffFrames(
    before: ObservedFrame,
    after: ObservedFrame,
    point?: { x: number; y: number }
  ): Promise<FrameDiff | null> {
    const diff = this.deps.frames.diffFrames
    if (!diff) return null
    try {
      return await diff.call(this.deps.frames, before, after, point)
    } catch {
      return null
    }
  }

  private async safeSnapshot(): Promise<ObservedFrame | null> {
    const epoch = this.epoch
    try {
      const frame = await this.deps.frames.snapshot()
      if (epoch !== this.epoch) return null
      if (frame) this.lastDisplay = frame.display
      return frame
    } catch {
      return null
    }
  }

  /** True when the target patch changed since the reference frame (Freefall stale()). */
  private async isTargetStale(
    reference: ObservedFrame,
    latest: ObservedFrame,
    point: { x: number; y: number }
  ): Promise<boolean | null> {
    if (reference === latest) return false
    if (
      reference.display.id !== latest.display.id ||
      reference.width !== latest.width ||
      reference.height !== latest.height
    ) {
      return true
    }
    if (reference.dataBase64 === latest.dataBase64) return false
    const diff = await this.diffFrames(reference, latest, point)
    return diff ? isStalePatch(diff) : null
  }

  private async frameChanged(
    before: ObservedFrame,
    after: ObservedFrame | null,
    point: { x: number; y: number } | null
  ): Promise<boolean> {
    if (!after) return false
    if (
      before.display.id !== after.display.id ||
      before.width !== after.width ||
      before.height !== after.height
    ) {
      return true
    }
    if (before.dataBase64 === after.dataBase64) return false
    const diff = await this.diffFrames(before, after, point ?? undefined)
    if (!diff) return false
    return point ? hasVisiblePatchChange(diff) : isFrameChanged(diff)
  }

  private recordScroll(action: Action, ok: boolean, mode: ExecutionMode): void {
    if (!ok || mode !== 'drive' || action.type !== 'scroll') return
    this.lastScroll = { at: this.now(), direction: action.direction, amount: action.amount }
  }

  get snapshot(): OrchestratorSnapshot {
    const settings = this.deps.settings()
    return {
      phase: this.phase,
      sessionId: this.sessionId,
      pendingApproval: this.pendingApproval?.request,
      epoch: this.epoch,
      mode: settings.mode
    }
  }

  get currentPhase(): SessionPhase {
    return this.phase
  }

  get currentSessionId(): string | undefined {
    return this.sessionId
  }

  get approvedSignatures(): string[] {
    return [...new Set([...this.alwaysApproved, ...this.sessionApproved])]
  }

  get egressSummary(): ReturnType<EgressTracker['summary']> | undefined {
    if (!this.egress || !this.sessionId) return undefined
    return this.egress.summary(this.sessionId)
  }

  /** Record audio seconds sent to a realtime provider (no content is stored). */
  recordAudioEgress(providerId: string, seconds: number): void {
    this.egress?.recordAudio(providerId, seconds)
  }

  async startSession(input: { mode?: ExecutionMode } = {}): Promise<string> {
    if (this.stopping) await this.stopping
    // Starting a new session cancels anything still running in the old one.
    this.turnRunning = false
    this.proposalActive = false
    this.epoch += 1
    this.discardEarlyStartSilent()
    this.abort.abort()
    this.abort = new AbortController()
    if (this.pendingApproval) {
      this.settleApproval({ requestId: this.pendingApproval.request.id, allow: false }, false)
    }
    const sessionId = this.newId('session')
    this.sessionId = sessionId
    this.sessionApproved = new Set()
    this.alwaysApproved = new Set(this.deps.settings().alwaysAllowed)
    this.sessionApps = new Set()
    this.lastDisplay = undefined
    this.sessionDomains = new Set()
    this.history = []
    this.lastScroll = null
    this.guardPrevious = []
    this.guardStreak = 0
    this.turnFeedback = []
    this.lastBudgetLevel = 'ok'
    const startedAt = this.now()
    this.egress = new EgressTracker(startedAt)
    const settings = this.deps.settings()
    this.budget = new SessionBudget(
      {
        maxSessionMs: Math.round(settings.sessionBudgetMinutes * 60000),
        warnAtPercent: settings.warnAtPercent
      },
      startedAt,
      () => this.now()
    )
    this.detector.reset()
    this.phase = 'idle'
    this.emit({ type: 'session.state', sessionId, state: 'idle', at: startedAt })
    void input
    return sessionId
  }

  async sendText(text: string): Promise<void> {
    const trimmed = text.trim()
    if (!trimmed || this.stopping) return
    if (!this.sessionId) {
      await this.startSession()
    }
    const sessionId = this.sessionId
    if (!sessionId) return
    await this.submitText(sessionId, trimmed)
  }

  private proposalSettingsMatch(expected: ProposalContext): boolean {
    const current = this.deps.settings()
    return current.localCommands && current.mode === expected.mode && current.approvalMode === expected.approvalMode
  }

  async sendProposal(input: ProposalContext & { text: ProposalCommand }): Promise<boolean> {
    const plan = parseProposal(input?.text)
    if (!plan || input.sessionId !== this.sessionId) return false
    if (plan.actions.length > 1 && input.mode === 'drive' && !this.deps.beforeStep) return false
    const ready = (): boolean =>
      this.proposalSettingsMatch(input) && !this.stopping && !this.turnRunning && !this.pendingApproval && !this.earlyStartState &&
      (this.phase === 'idle' || this.phase === 'done')
    if (!ready()) return false
    const sessionId = this.sessionId ?? await this.startSession()
    if (sessionId !== this.sessionId || !ready()) return false
    const label = Array.isArray(plan.command) ? plan.command.join('\n') : plan.command.trim()
    void this.submitText(sessionId, label, plan.actions)
    return true
  }

  cancelProposal(): void {
    if (this.proposalActive) void this.stop('local command settings changed')
  }

  private async submitText(sessionId: string, text: string, proposal?: Action[]): Promise<void> {
    this.emit({
      type: 'transcript',
      sessionId,
      role: 'user',
      text,
      ...(proposal && { localOnly: true }),
      final: true,
      at: this.now()
    })
    await this.runTurn(text, proposal)
  }

  /** Abort the provisional early plan without emitting (epoch already bumped by caller). */
  private discardEarlyStartSilent(): void {
    const state = this.earlyStartState
    this.earlyStartState = undefined
    if (!state) return
    try {
      state.abort.abort()
    } catch {
      // ignore
    }
  }

  stop(reason = 'user'): Promise<void> {
    this.stopping ??= this.finishStop(reason).finally(() => { this.stopping = undefined })
    return this.stopping
  }

  private async finishStop(reason: string): Promise<void> {
    const sessionId = this.sessionId
    this.proposalActive = false
    this.epoch += 1
    this.discardEarlyStartSilent()
    this.abort.abort()
    this.abort = new AbortController()
    if (this.pendingApproval) {
      this.settleApproval({ requestId: this.pendingApproval.request.id, allow: false }, false)
    }
    this.detector.reset()
    try {
      await this.deps.stopSpeaking?.()
    } catch {
      // best effort
    }
    try {
      await this.deps.platform.driver.releaseKeys()
    } catch {
      // best effort
    }
    if (sessionId) {
      if (this.egress) {
        this.emit({
          type: 'egress',
          sessionId,
          summary: this.egress.summary(sessionId),
          at: this.now()
        })
      }
      this.phase = 'idle'
      this.emit({ type: 'session.state', sessionId, state: 'idle', at: this.now() })
      if (reason !== 'clear') {
        this.emit({
          type: 'session.done',
          sessionId,
          summary: `Stopped (${reason})`,
          verification: 'stopped',
          at: this.now()
        })
      }
    }
    this.sessionId = undefined
    this.pendingApproval = undefined
    this.turnRunning = false
    this.phase = 'idle'
  }

  /** Keep the stop controls active until the final transcript settles. */
  setListening(listening: boolean, transcribing = false): void {
    if (this.stopping) return
    if (listening && ['idle', 'done', 'transcribing'].includes(this.phase)) {
      this.setPhase('listening', this.sessionId)
    } else if (!listening && (this.phase === 'listening' || this.phase === 'transcribing')) {
      this.setPhase(transcribing ? 'transcribing' : 'idle', this.sessionId)
    }
  }

  async pause(reason: string): Promise<void> {
    const active: SessionPhase[] = ['thinking', 'acting', 'awaiting_approval', 'speaking']
    if (this.stopping || !active.includes(this.phase)) return
    this.proposalActive = false
    const sessionId = this.sessionId
    this.epoch += 1
    const pausedEpoch = this.epoch
    this.discardEarlyStartSilent()
    this.abort.abort()
    this.abort = new AbortController()
    if (this.pendingApproval) {
      this.settleApproval({ requestId: this.pendingApproval.request.id, allow: false }, false)
    }
    this.detector.reset()
    try {
      await this.deps.stopSpeaking?.()
    } catch {
      // best effort
    }
    try {
      await this.deps.platform.driver.releaseKeys()
    } catch {
      // best effort
    }
    if (pausedEpoch !== this.epoch) return
    if (sessionId) {
      this.emit({
        type: 'error',
        sessionId,
        code: 'session-paused',
        message: reason,
        recoverable: true,
        at: this.now()
      })
    }
    this.setPhase('paused', sessionId)
  }

  async resume(): Promise<void> {
    if (this.phase !== 'paused') return
    this.epoch += 1
    this.abort = new AbortController()
    this.turnRunning = false
    this.setPhase('idle', this.sessionId)
  }

  handleTakeover(reason: string): void {
    void this.pause(reason)
  }

  notifyPointerSample(sample: { x: number; y: number; at: number }): void {
    if (this.detector.samplePointer(sample)) {
      this.handleTakeover('Pointer moved by user')
    }
  }

  notifyKeys(pressed: readonly string[]): void {
    if (this.detector.sampleKeys(pressed)) {
      this.handleTakeover('Keyboard activity by user')
    }
  }

  respondToApproval(decision: ApprovalDecision): void {
    this.settleApproval(decision, false)
  }

  private settleApproval(decision: ApprovalDecision, timedOut: boolean): void {
    const pending = this.pendingApproval
    if (!pending || pending.request.id !== decision.requestId) return
    clearTimeout(pending.timer)
    this.pendingApproval = undefined
    const request = pending.request
    // A delayed timer must not extend an approval window.
    const expired = timedOut || this.now() >= request.expiresAt
    const scopeAllowed =
      decision.scope === undefined || request.scopes.includes(decision.scope)
    const allowed = !expired && decision.allow === true && scopeAllowed
    const scope = allowed ? decision.scope : undefined
    this.emit({
      type: 'approval.resolved',
      requestId: request.id,
      decision: expired ? 'expired' : allowed ? 'allow' : 'deny',
      scope,
      at: this.now()
    })
    pending.resolve({
      allowed,
      scope,
      reason: expired ? 'Approval expired' : allowed ? 'Approved' : 'Denied by user'
    })
  }

  private async awaitApproval(input: {
    sessionId: string
    turnId: string
    action: Action
    decision: PolicyDecision
    settings: FreediveSettings
    local: boolean
    isCurrent: () => boolean
  }): Promise<ApprovalOutcome> {
    let targetCrop: ApprovalRequest['targetCrop']
    if (!input.local) {
      try {
        targetCrop = (await this.deps.frames.cropPreview?.(input.action)) ?? undefined
      } catch {
        // A missing preview must never skip the approval.
      }
    }
    if (!input.isCurrent()) return { allowed: false, reason: 'Session stopped' }
    return new Promise<ApprovalOutcome>((resolve) => {
      const countdownMs = Math.round(input.settings.approvalCountdownSec * 1000)
      const createdAt = this.now()
      const request: ApprovalRequest = {
        id: this.newId('approval'),
        sessionId: input.sessionId,
        ...(this.proposalActive && { mcpProposal: true }),
        turnId: input.turnId,
        action: input.action,
        risk: input.decision.risk,
        reason: input.decision.reason,
        ...(input.decision.reasonKey ? { reasonKey: input.decision.reasonKey } : {}),
        ...(input.decision.reasonParams ? { reasonParams: input.decision.reasonParams } : {}),
        preview: input.decision.preview,
        ...(input.decision.previewKeys ? { previewKeys: input.decision.previewKeys } : {}),
        ...(targetCrop ? { targetCrop } : {}),
        scopes: input.decision.scopes,
        createdAt,
        countdownMs,
        expiresAt: createdAt + countdownMs
      }
      const timer = setTimeout(() => {
        this.settleApproval({ requestId: request.id, allow: false }, true)
      }, countdownMs)
      ;(timer as { unref?: () => void }).unref?.()
      this.pendingApproval = { request, timer, resolve }
      this.setPhase('awaiting_approval', input.sessionId)
      this.emit({ type: 'approval.request', request, at: createdAt })
    })
  }

  private emitBudget(status: BudgetStatus, sessionId: string): void {
    if (status.level === this.lastBudgetLevel) return
    this.lastBudgetLevel = status.level
    this.emit({
      type: 'budget',
      sessionId,
      level: status.level,
      reason: status.reason,
      stats: status.stats,
      at: this.now()
    })
  }

  /**
   * Handle one partial transcript while the user is still speaking.
   * Emits transcript.partial + decision events and, when the decision layer
   * clears the early-start gate (Drive mode, streamingIntent on, addressed
   * and intent-complete both >= 0.7), starts a provisional plan. Only
   * reversible actions execute; the plan is discarded via epoch bump when
   * the final transcript diverges or the user cancels. Never throws.
   */
  async handlePartialTranscript(text: string): Promise<void> {
    const trimmed = text.trim()
    if (!trimmed || this.stopping) return
    if (!this.sessionId) await this.startSession()
    const sessionId = this.sessionId
    if (!sessionId) return
    this.emit({ type: 'transcript.partial', sessionId, text: trimmed, at: this.now() })

    // On Windows the final transcript owns F8 and the single execution of each step.
    // A partial can still be displayed while the user is speaking.
    if (this.deps.beforeStep) return

    // A newer partial that no longer extends the provisional plan aborts it.
    const pendingEarly = this.earlyStartState
    if (pendingEarly && !isProvisionalPrefix(pendingEarly.partialText, trimmed)) {
      this.discardEarlyStart('partial changed direction')
      return
    }

    if (pendingEarly) return
    if (this.turnRunning) return
    if (!this.earlyStartEnabled()) return
    const settings = this.deps.settings()
    const epochBeforeDecide = this.epoch
    let answers: Awaited<ReturnType<Decider['decide']>>['answers']
    try {
      const result = await this.decider.decide(
        { text: trimmed, partial: true, planRunning: this.turnRunning },
        ['addressed_to_agent', 'intent_complete']
      )
      answers = result.answers
    } catch {
      return // fail-closed: no decision, no early start
    }
    if (this.epoch !== epochBeforeDecide) return
    if (!canEarlyStart({ enabled: true, mode: settings.mode, answers })) return

    const abort = new AbortController()
    const turnId = this.newId('turn')
    const epochAtStart = this.epoch
    const state = {
      turnId,
      epoch: epochAtStart,
      partialText: trimmed,
      abort,
      promise: Promise.resolve()
    }
    this.earlyStartState = state
    state.promise = this.executeEarlyPlan(trimmed, sessionId, turnId, epochAtStart, abort.signal)
    this.emit({
      type: 'session.earlyStart',
      sessionId,
      turnId,
      phase: 'started',
      reason: 'partial transcript confident',
      at: this.now()
    })
    await state.promise.catch(() => undefined)
    // The provisional execution finished cleanly while still the current
    // state: keep it registered so the final transcript can commit/discard
    // it (only clear if nobody replaced or discarded it meanwhile).
    void state
  }

  /** Discard the provisional early plan: bump epoch, abort, emit lifecycle event. */
  private discardEarlyStart(reason: string): void {
    const state = this.earlyStartState
    if (!state) return
    this.earlyStartState = undefined
    this.epoch += 1
    try {
      state.abort.abort()
    } catch {
      // ignore
    }
    const sessionId = this.sessionId
    if (sessionId) {
      this.emit({
        type: 'session.earlyStart',
        sessionId,
        turnId: state.turnId,
        phase: 'discarded',
        reason,
        at: this.now()
      })
    }
  }

  /** Execute only the reversible subset of a provisional plan through the normal safety path. */
  private async executeEarlyPlan(
    partialText: string,
    sessionId: string,
    turnId: string,
    epochAtStart: number,
    signal: AbortSignal
  ): Promise<void> {
    const settings = this.deps.settings()
    const local = settings.localCommands
      ? parseLocalCommand(partialText, {
          now: this.now(),
          platform: process.platform,
          lastScroll: this.lastScroll
        })
      : null
    let actions: Action[] = []
    if (local) {
      actions = validateActionPlan({ actions: local.actions }).actions
    } else {
      let frame: ObservedFrame | null = null
      try {
        frame = await this.deps.frames.snapshot()
      } catch {
        frame = null
      }
      if (this.epoch !== epochAtStart || signal.aborted) return
      if (frame) {
        this.lastDisplay = frame.display
      }
      const prompt = buildTurnPrompt({
        userText: partialText,
        activeApp: this.deps.platform.activeApp?.() ?? null,
        guard: settings.promptInjectionGuard,
        excludedApps: settings.excludedApps,
        mode: settings.mode,
        approvalMode: settings.approvalMode,
        feedback: this.turnFeedback,
        history: this.history
      })
      try {
        const provider = this.deps.getProvider(settings.providerId)
        const response = await provider.plan({
          sessionId,
          turnId,
          prompt,
          frame: frame
            ? { mimeType: frame.mimeType, dataBase64: frame.dataBase64, width: frame.width, height: frame.height }
            : undefined,
          display: frame
            ? { width: frame.display.bounds.width, height: frame.display.bounds.height, scaleFactor: frame.display.scaleFactor }
            : undefined,
          history: [...this.history],
          signal
        })
        if (this.epoch !== epochAtStart || signal.aborted) return
        const validation = validateActionPlan({ actions: response.actions, say: response.say })
        if (!validation.ok) return
        actions = validation.actions
        this.egress?.recordText(settings.providerId, partialText)
        if (frame) this.egress?.recordFrame(settings.providerId)
      } catch {
        return
      }
    }
    const { executable } = partitionEarlyActions(actions)
    for (const action of executable) {
      if (this.epoch !== epochAtStart || signal.aborted) return
      if (this.earlyStartState && this.earlyStartState.turnId !== turnId) return
      const actionId = this.newId('action')
      let secure = false
      if (action.type === 'type' && this.deps.platform.isSecureFieldFocused) {
        try {
          secure = await this.deps.platform.isSecureFieldFocused()
        } catch {
          secure = false
        }
      }
      const policyCtx: PolicyContext = {
        approvalMode: settings.approvalMode,
        executionMode: settings.mode,
        approved: new Set([...this.alwaysApproved, ...this.sessionApproved]),
        sessionApps: new Set(this.sessionApps),
        sessionDomains: new Set(this.sessionDomains),
        secureFieldFocused: secure,
        sensitiveTitle: action.type === 'type' ? this.sensitiveTitleActive() : false,
        promptInjectionGuard: settings.promptInjectionGuard
      }
      const decision = evaluateAction(action, policyCtx)
      this.emitAction(sessionId, turnId, actionId, action, 'planned', settings.mode, decision.risk, decision.reason)
      if (decision.effect === 'block') {
        this.emitAction(sessionId, turnId, actionId, action, 'blocked', settings.mode, decision.risk, decision.reason)
        continue
      }
      if (decision.effect === 'ask') {
        // Provisional plans never prompt for approval on a partial transcript.
        this.emitAction(
          sessionId,
          turnId,
          actionId,
          action,
          'skipped',
          settings.mode,
          decision.risk,
          'Deferred until final transcript'
        )
        continue
      }
      this.setPhase('acting', sessionId)
      this.emitAction(sessionId, turnId, actionId, action, 'executing', settings.mode, decision.risk)
      const display = this.lastDisplay ?? DEFAULT_DISPLAY
      try {
        this.detector.reset()
        try {
          const currentPointer = this.deps.platform.pointerPosition?.()
          if (currentPointer) this.detector.anchorAt(currentPointer)
        } catch {
          // pointer polling is best effort
        }
        const result = await this.deps.platform.driver.execute(action, {
          dryRun: settings.mode === 'dry-run',
          display,
          signal,
          onAnchor: (point) => {
            if (point) this.detector.anchorAt(point)
          }
        })
        if (this.epoch !== epochAtStart || signal.aborted) return
        this.emitAction(
          sessionId,
          turnId,
          actionId,
          action,
          result.ok ? 'done' : 'error',
          settings.mode,
          decision.risk,
          result.detail
        )
        this.recordScroll(action, result.ok, settings.mode)
      } catch (error) {
        if (this.epoch !== epochAtStart || signal.aborted) return
        this.emitAction(
          sessionId,
          turnId,
          actionId,
          action,
          'error',
          settings.mode,
          decision.risk,
          error instanceof Error ? error.message : String(error)
        )
      }
      if (action.type === 'open-app') this.sessionApps.add(action.app.trim().toLowerCase())
    }
  }

  private async runTurn(text: string, proposal?: Action[]): Promise<void> {
    if (this.turnRunning) {
      this.emit({
        type: 'error',
        sessionId: this.sessionId,
        code: 'turn-in-progress',
        message: 'A turn is already running. Stop it before sending another request.',
        recoverable: true,
        at: this.now()
      })
      return
    }
    // Final transcript arrived: reconcile any provisional early-start plan.
    // A matching final commits it (the final turn still runs through the
    // normal path so deferred actions get their approvals); a divergent
    // final bumps the epoch and discards everything provisional.
    if (this.earlyStartState) {
      const provisional = this.earlyStartState
      if (transcriptMatchesPartial(provisional.partialText, text)) {
        this.earlyStartState = undefined
        try {
          provisional.abort.abort()
        } catch {
          // ignore
        }
        if (this.sessionId) {
          this.emit({
            type: 'session.earlyStart',
            sessionId: this.sessionId,
            turnId: provisional.turnId,
            phase: 'committed',
            reason: 'final transcript matched partial',
            at: this.now()
          })
        }
      } else {
        this.discardEarlyStart('final transcript diverged from partial')
      }
    }
    this.turnRunning = true
    this.proposalActive = !!proposal
    const sessionId = this.sessionId ?? (await this.startSession())
    const settings = this.deps.settings()
    const epochAtStart = this.epoch
    const signal = this.abort.signal
    const isCurrent = (): boolean => this.epoch === epochAtStart && !signal.aborted && this.sessionId === sessionId
    const turnId = this.newId('turn')
    if (this.phase === 'transcribing') this.setPhase('thinking', sessionId)
    // Decision layer on the final text. Fail-closed: failures leave the
    // rule-based policy authoritative and never block the turn by themselves.
    let decisionAnswers: Awaited<ReturnType<Decider['decide']>>['answers'] | undefined
    try {
      const decided = await this.decider.decide(
        { text, partial: false, planRunning: false },
        ['addressed_to_agent', 'intent_complete', 'risk']
      )
      decisionAnswers = decided.answers
      if (this.epoch !== epochAtStart || signal.aborted) return
      this.emitLegacyDecision(sessionId, turnId, { text, partial: false }, decided.answers)
    } catch {
      decisionAnswers = undefined
    }
    if (this.epoch !== epochAtStart || signal.aborted) return
    // Feedback clock: from the plan being ready to the first thing the user sees or hears,
    // excluding time spent waiting on a human approval decision.
    let responseReadyAt = this.now()
    const clocks: LatencyClocks = {}
    const markFeedback = (): void => {
      if (clocks.feedbackMs === undefined) {
        clocks.feedbackMs = Math.max(0, this.now() - responseReadyAt)
      }
    }
    let assistantSay: string | undefined
    let planActions: Action[] = []
    let observedDisplay: DisplaySnapshot | undefined
    let executionMode: ExecutionMode = settings.mode
    // Reviewed local proposals never capture or compare desktop frames.
    const canVerify = !proposal && typeof this.deps.frames.diffFrames === 'function' && settings.mode === 'drive'
    let referenceFrame: ObservedFrame | null = null
    let turnBaseline: ObservedFrame | null = null
    const turnSignatures: string[] = []
    let repeatBlockedCount = 0
    let postCheckUnverifiedPending = false
    let postCheckVerifiedCount = 0
    let postCheckUnverifiedCount = 0
    let turnMoved = false
    try {
      const preBudget = this.budget?.evaluate()
      if (preBudget && preBudget.level === 'exceeded') {
        this.emitBudget(preBudget, sessionId)
        this.emit({
          type: 'error',
          sessionId,
          code: 'budget-exceeded',
          message: preBudget.reason ?? 'Session budget exceeded',
          recoverable: true,
          at: this.now()
        })
        this.setPhase('idle', sessionId)
        return
      }
      if (preBudget && preBudget.level === 'warn') this.emitBudget(preBudget, sessionId)

      this.setPhase('thinking', sessionId)

      const local = proposal ? { actions: proposal } : settings.localCommands
        ? parseLocalCommand(text, {
            now: this.now(),
            platform: process.platform,
            lastScroll: this.lastScroll
          })
        : null
      if (local) {
        planActions = validateActionPlan({ actions: local.actions }).actions
        clocks.observeMs = 0
        clocks.transportMs = 0
        clocks.inferenceMs = 0
        responseReadyAt = this.now()
      } else {
        const providerId = settings.providerId
        let frame: ObservedFrame | null = null
        try {
          frame = await this.deps.frames.snapshot()
        } catch {
          frame = null
        }
        if (this.epoch !== epochAtStart || signal.aborted) return
        if (frame) {
          this.lastDisplay = frame.display
          observedDisplay = frame.display
          referenceFrame = frame
          turnBaseline = frame
          clocks.observeMs = Math.max(0, this.now() - frame.capturedAt)
          this.egress?.recordFrame(providerId)
          this.budget?.recordFrame()
        }
        const prompt = buildTurnPrompt({
          userText: text,
          activeApp: this.deps.platform.activeApp?.() ?? null,
          guard: settings.promptInjectionGuard,
          excludedApps: settings.excludedApps,
          mode: settings.mode,
          approvalMode: settings.approvalMode,
          feedback: this.turnFeedback,
          history: this.history
        })
        // Feedback is shown once to the next planning request.
        this.turnFeedback = []
        const provider = this.deps.getProvider(providerId)
        this.budget?.recordRequest()
        this.egress?.recordText(providerId, text)
        const callId = this.newId('call')
        const startedAt = this.now()
        this.emit({
          type: 'tool_call',
          sessionId,
          turnId,
          callId,
          name: `provider:${providerId}`,
          status: 'running',
          summary: 'Planning next actions',
          startedAt
        })
        let response: ProviderResponse
        try {
          response = await provider.plan({
            sessionId,
            turnId,
            prompt,
            frame: frame
              ? {
                  mimeType: frame.mimeType,
                  dataBase64: frame.dataBase64,
                  width: frame.width,
                  height: frame.height
                }
              : undefined,
            display: frame
              ? {
                  width: frame.display.bounds.width,
                  height: frame.display.bounds.height,
                  scaleFactor: frame.display.scaleFactor
                }
              : undefined,
            history: [...this.history],
            signal
          })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          if (this.epoch !== epochAtStart || signal.aborted) {
            this.emit({
              type: 'tool_call',
              sessionId,
              turnId,
              callId,
              name: `provider:${providerId}`,
              status: 'error',
              error: 'Cancelled',
              startedAt,
              durationMs: this.now() - startedAt
            })
            return
          }
          this.emit({
            type: 'tool_call',
            sessionId,
            turnId,
            callId,
            name: `provider:${providerId}`,
            status: 'error',
            error: message,
            startedAt,
            durationMs: this.now() - startedAt
          })
          this.emit({
            type: 'error',
            sessionId,
            code: 'provider-error',
            message,
            recoverable: true,
            at: this.now()
          })
          this.setPhase('idle', sessionId)
          return
        }
        if (this.epoch !== epochAtStart || signal.aborted) return
        const duration = this.now() - startedAt
        clocks.transportMs = response.latency?.transportMs ?? 0
        clocks.inferenceMs = response.latency?.inferenceMs ?? duration
        this.emit({
          type: 'tool_call',
          sessionId,
          turnId,
          callId,
          name: `provider:${providerId}`,
          status: 'success',
          summary: `${response.actions.length} action${response.actions.length === 1 ? '' : 's'} planned`,
          startedAt,
          durationMs: duration
        })
        const validation = validateActionPlan({ actions: response.actions, say: response.say })
        if (!validation.ok) {
          this.emit({
            type: 'error',
            sessionId,
            code: 'invalid-plan',
            message: `Model returned an invalid plan: ${validation.errors.join('; ')}`,
            recoverable: true,
            at: this.now()
          })
          this.setPhase('idle', sessionId)
          return
        }
        planActions = validation.actions
        assistantSay = response.say ?? extractSay({ say: response.say })
        responseReadyAt = this.now()
      }

      if (this.epoch !== epochAtStart || signal.aborted) return

      if (assistantSay) {
        markFeedback()
        this.emit({
          type: 'transcript',
          sessionId,
          role: 'assistant',
          text: assistantSay,
          final: true,
          at: this.now()
        })
        if (settings.ttsEnabled && this.deps.speak) {
          this.setPhase('speaking', sessionId)
          try {
            await this.deps.speak(assistantSay, signal)
          } catch {
            // speech failures never block actions
          }
          if (this.epoch !== epochAtStart || signal.aborted) return
        }
      }

      const results: string[] = []
      let dispatchTotal = 0
      let doneSummary: string | undefined
      let hadFailure = false
      let completed = 0

      for (let index = 0; index < planActions.length; index += 1) {
        const action = planActions[index]
        if (!action) continue
        const actionId = this.newId('action')
        const skipAll = (detail: string, start = index): void => {
          hadFailure = true
          for (let rest = start; rest < planActions.length; rest += 1) {
            const pendingAction = planActions[rest]
            if (!pendingAction) continue
            this.emitAction(
              sessionId,
              turnId,
              rest === index ? actionId : this.newId('action'),
              pendingAction,
              'skipped',
              executionMode,
              undefined,
              detail
            )
          }
        }

        if (this.epoch !== epochAtStart || signal.aborted) {
          skipAll('Session stopped')
          break
        }

        const budgetStatus = this.budget?.evaluate()
        if (budgetStatus && budgetStatus.level === 'exceeded') {
          this.emitBudget(budgetStatus, sessionId)
          this.emit({
            type: 'error',
            sessionId,
            code: 'budget-exceeded',
            message: budgetStatus.reason ?? 'Session budget exceeded',
            recoverable: true,
            at: this.now()
          })
          skipAll('Session budget exceeded')
          break
        }
        if (budgetStatus && budgetStatus.level === 'warn') this.emitBudget(budgetStatus, sessionId)

        let secure = false
        if (action.type === 'type' && this.deps.platform.isSecureFieldFocused) {
          try {
            secure = await this.deps.platform.isSecureFieldFocused()
          } catch {
            secure = false
          }
        }
        if (!isCurrent()) return
        const policyCtx: PolicyContext = {
          mcpProposal: !!proposal,
          approvalMode: settings.approvalMode,
          executionMode: settings.mode,
          approved: new Set([...this.alwaysApproved, ...this.sessionApproved]),
          sessionApps: new Set(this.sessionApps),
          sessionDomains: new Set(this.sessionDomains),
          secureFieldFocused: secure,
          sensitiveTitle: action.type === 'type' ? this.sensitiveTitleActive() : false,
          promptInjectionGuard: settings.promptInjectionGuard
        }
        const policyDecision = evaluateAction(action, policyCtx)
        // Decision risk may only upgrade allow -> one-time ask. SafetyPolicy
        // block/pinned-ask always wins (applyDecisionRisk preserves both).
        const decision = decisionAnswers
          ? applyDecisionRisk(
              policyDecision,
              decisionAnswers,
              settings.approvalMode,
              policyCtx.approved.has(policyDecision.signature)
            )
          : policyDecision

        this.emitAction(
          sessionId,
          turnId,
          actionId,
          action,
          'planned',
          executionMode,
          decision.risk,
          decision.reason
        )

        if (decision.effect === 'block') {
          hadFailure = true
          this.emitAction(
            sessionId,
            turnId,
            actionId,
            action,
            'blocked',
            executionMode,
            decision.risk,
            decision.reason
          )
          results.push(`blocked: ${decision.reason}`)
          if (proposal) {
            skipAll('Previous step blocked', index + 1)
            break
          }
          continue
        }

        // Repeat guard (Freefall `_repeats`): after an identical turn that made
        // no visible change, the same mutating prefix is skipped outright.
        if (canVerify && isMutatingAction(action)) {
          const candidate = [...turnSignatures, guardSignature(action)]
          const repeatsPrevious =
            this.guardStreak >= 1 &&
            candidate.length <= this.guardPrevious.length &&
            candidate.every((value, index) => value === this.guardPrevious[index])
          if (repeatsPrevious) {
            repeatBlockedCount += 1
            hadFailure = true
            this.emitAction(
              sessionId,
              turnId,
              actionId,
              action,
              'skipped',
              executionMode,
              decision.risk,
              'repeat-no-change'
            )
            results.push(`skipped: repeat-no-change (${action.type})`)
            continue
          }
        }

        // A previous mutating action with no visible result blocks dependent
        // coordinate actions until the turn ends (Opensky Guard.after).
        if (canVerify && postCheckUnverifiedPending && isCoordinateAction(action)) {
          hadFailure = true
          this.emitAction(
            sessionId,
            turnId,
            actionId,
            action,
            'skipped',
            executionMode,
            decision.risk,
            'post-check-unverified'
          )
          results.push(`skipped: post-check-unverified (${action.type})`)
          continue
        }

        let approvedNow = false
        if (decision.effect === 'ask') {
          if (decision.scopeChange) {
            this.emit({
              type: 'provenance',
              sessionId,
              turnId,
              actionId,
              reason: decision.reason,
              decision: 'requires-approval',
              at: this.now()
            })
          }
          this.emitAction(
            sessionId,
            turnId,
            actionId,
            action,
            'awaiting-approval',
            executionMode,
            decision.risk,
            decision.reason
          )
          markFeedback()
          const outcome = await this.awaitApproval({
            sessionId, turnId, action, decision, settings, local: !!local, isCurrent
          })
          if (!isCurrent()) return
          if (!outcome.allowed) {
            hadFailure = true
            this.emitAction(
              sessionId,
              turnId,
              actionId,
              action,
              'skipped',
              executionMode,
              decision.risk,
              outcome.reason
            )
            results.push(`denied: ${action.type}`)
            if (proposal) {
              skipAll('Session stopped', index + 1)
              break
            }
            continue
          }
          if (proposal && !this.proposalSettingsMatch(settings)) {
            skipAll('Local command settings changed')
            break
          }
          approvedNow = true
          if (outcome.scope === 'session') this.sessionApproved.add(decision.signature)
          if (outcome.scope === 'always' && decision.scopes.includes('always')) {
            this.alwaysApproved.add(decision.signature)
            this.deps.onAlwaysAllow?.(decision.signature)
          }
        }

        const approvalPatchCheck =
          approvedNow && canVerify && isMutatingAction(action) && guardTargetPoint(action) !== null
        if (approvalPatchCheck) {
          // Let the approval surface settle before re-checking the target
          // patch (Opensky guard: 85 ms after approval).
          await this.sleep(APPROVAL_SETTLE_MS, signal)
        }
        if (this.epoch !== epochAtStart || signal.aborted) {
          skipAll('Session stopped')
          break
        }

        if (index > 0) {
          await this.sleep(ACTION_SPEED_DELAYS[settings.actionSpeed], signal)
        }
        if (this.epoch !== epochAtStart || signal.aborted) {
          skipAll('Session stopped')
          break
        }

        if (proposal && !this.proposalSettingsMatch(settings)) {
          skipAll('Local command settings changed')
          break
        }
        markFeedback()
        this.setPhase('acting', sessionId)
        const guarded = !!this.deps.beforeStep && executionMode === 'drive'
        const details = operationDetails(action)
        const checkDisplay = (guarded || !!proposal) && executionMode === 'drive' && !!details.point
        const selectedDisplay = checkDisplay ? this.deps.frames.primaryDisplay?.() : undefined
        let targetActive: DispatchContext['targetActive']
        if (this.deps.beforeStep && (proposal || executionMode === 'drive')) {
          try {
            targetActive = await this.deps.beforeStep({
              source: proposal ? 'mcp' : 'freedive', mode: executionMode,
              action: action.type, step: index + 1, total: planActions.length,
              ...details
            }, signal)
            if (guarded && requiresWindow(action.type) && !targetActive?.()) {
              throw new Error('Target window unavailable')
            }
          } catch (error) {
            const reason = error instanceof Error ? error.message : 'Operation controls unavailable'
            skipAll(reason)
            results.push(`cancelled: ${reason}`)
            doneSummary = reason
            break
          }
          const afterReview = this.budget?.evaluate()
          if (afterReview?.level === 'exceeded') {
            this.emitBudget(afterReview, sessionId)
            skipAll('Session budget exceeded')
            doneSummary = 'Session budget exceeded'
            break
          }
          if (signal.aborted || this.epoch !== epochAtStart || this.deps.settings().mode !== executionMode ||
            (proposal && !this.proposalSettingsMatch(settings))) {
            skipAll('Session or mode changed')
            break
          }
        }

        // F8 can arrive long after planning. Check provider targets against
        // the selected window immediately before dispatch.
        let preActionFrame: ObservedFrame | null = referenceFrame
        if (canVerify && isMutatingAction(action)) {
          const point = guardTargetPoint(action)
          if (
            point &&
            referenceFrame &&
            (guarded || approvedNow || this.now() - referenceFrame.capturedAt > STALE_FRAME_AGE_MS)
          ) {
            const latest = await this.safeSnapshot()
            if (this.epoch !== epochAtStart || signal.aborted) {
              skipAll('Session stopped')
              break
            }
            if (!latest && guarded) {
              skipAll('Cannot verify the selected target')
              break
            }
            if (latest) {
              const stale = await this.isTargetStale(referenceFrame, latest, point)
              if (!isCurrent()) return
              if (guarded && stale === null) {
                skipAll('Cannot verify the selected target')
                break
              }
              referenceFrame = latest
              preActionFrame = latest
              if (stale) {
                hadFailure = true
                this.emitAction(
                  sessionId,
                  turnId,
                  actionId,
                  action,
                  'skipped',
                  executionMode,
                  decision.risk,
                  'stale-target'
                )
                results.push(`skipped: stale-target (${action.type})`)
                this.pushFeedback(
                  'The target moved before this action ran. Look at the screen again before acting.'
                )
                if (guarded) {
                  skipAll('Previous target moved', index + 1)
                  break
                }
                continue
              }
            }
          }
          if (!preActionFrame) {
            preActionFrame = await this.safeSnapshot()
            if (this.epoch !== epochAtStart || signal.aborted) {
              skipAll('Session stopped')
              break
            }
            referenceFrame = preActionFrame
          }
          if (!turnBaseline) turnBaseline = preActionFrame
          turnSignatures.push(guardSignature(action))
        }

        const display = checkDisplay ? selectedDisplay : this.lastDisplay ?? DEFAULT_DISPLAY
        this.emitAction(
          sessionId,
          turnId,
          actionId,
          action,
          'executing',
          executionMode,
          decision.risk
        )
        const dispatchStart = this.now()
        try {
          if (!display) throw new Error('Primary display unavailable')
          if (checkDisplay && (!sameDisplay(display, this.deps.frames.primaryDisplay?.()) ||
              (!local && !sameDisplay(display, observedDisplay)))) {
            throw new Error('Primary display changed')
          }
          this.detector.reset()
          try {
            const currentPointer = this.deps.platform.pointerPosition?.()
            if (currentPointer) this.detector.anchorAt(currentPointer)
          } catch {
            // pointer polling is best effort
          }
          const result = await this.deps.platform.driver.execute(action, {
            dryRun: executionMode === 'dry-run',
            targetActive,
            display,
            signal,
            onAnchor: (point) => {
              if (point) this.detector.anchorAt(point)
            }
          })
          dispatchTotal += Math.max(0, this.now() - dispatchStart)
          if (this.epoch !== epochAtStart || signal.aborted) {
            this.emitAction(
              sessionId,
              turnId,
              actionId,
              action,
              'skipped',
              executionMode,
              decision.risk,
              'Cancelled mid-action'
            )
            results.push(`cancelled: ${action.type}`)
            skipAll('Session stopped', index + 1)
            break
          }
          if (result.ok) {
            // Post-check (Opensky Guard.after): sample after the action, wait
            // 120 ms if nothing changed yet, then resample before deciding.
            let postCheck: 'verified' | 'unverified' | undefined
            if (canVerify && isMutatingAction(action)) {
              const point = guardTargetPoint(action)
              let after: ObservedFrame | null = null
              if (preActionFrame) {
                after = await this.safeSnapshot()
                if (this.epoch !== epochAtStart || signal.aborted) {
                  this.emitAction(
                    sessionId,
                    turnId,
                    actionId,
                    action,
                    'skipped',
                    executionMode,
                    decision.risk,
                    'Cancelled mid-action'
                  )
                  results.push(`cancelled: ${action.type}`)
                  skipAll('Session stopped', index + 1)
                  break
                }
                let changed = await this.frameChanged(preActionFrame, after, point)
                if (!isCurrent()) return
                if (!changed) {
                  await this.sleep(POST_CHECK_SETTLE_MS, signal)
                  if (this.epoch !== epochAtStart || signal.aborted) {
                    this.emitAction(
                      sessionId,
                      turnId,
                      actionId,
                      action,
                      'skipped',
                      executionMode,
                      decision.risk,
                      'Cancelled mid-action'
                    )
                    results.push(`cancelled: ${action.type}`)
                    skipAll('Session stopped', index + 1)
                    break
                  }
                  after = await this.safeSnapshot()
                  if (!isCurrent()) return
                  changed = await this.frameChanged(preActionFrame, after, point)
                  if (!isCurrent()) return
                }
                postCheck = changed ? 'verified' : 'unverified'
              } else {
                postCheck = 'unverified'
              }
              if (after) referenceFrame = after
              if (postCheck === 'verified') {
                turnMoved = true
                postCheckVerifiedCount += 1
              } else {
                postCheckUnverifiedCount += 1
                postCheckUnverifiedPending = true
                hadFailure = true
                this.pushFeedback(
                  'No visible change after the previous action. Inspect the screen before continuing; do not repeat it.'
                )
              }
            }
            completed += 1
            this.emitAction(
              sessionId,
              turnId,
              actionId,
              action,
              'done',
              executionMode,
              decision.risk,
              result.detail ?? (executionMode === 'dry-run' ? 'Dry run: input not injected' : undefined),
              postCheck
            )
            results.push(
              `ok: ${action.type}${result.detail ? ` (${result.detail})` : ''}${postCheck === 'unverified' ? ' (post-check-unverified)' : ''}`
            )
            if (!proposal) this.recordScroll(action, true, executionMode)
          } else {
            this.emitAction(
              sessionId,
              turnId,
              actionId,
              action,
              'error',
              executionMode,
              decision.risk,
              result.detail ?? 'Action failed'
            )
            hadFailure = true
            results.push(`error: ${result.detail ?? action.type}`)
            if (proposal || guarded) {
              doneSummary = result.detail ?? 'Action failed'
              skipAll('Previous step failed', index + 1)
              break
            }
          }
        } catch (error) {
          hadFailure = true
          const message = error instanceof Error ? error.message : String(error)
          this.emitAction(
            sessionId,
            turnId,
            actionId,
            action,
            'error',
            executionMode,
            decision.risk,
            message
          )
          results.push(`error: ${message}`)
          if (proposal || guarded) {
            doneSummary = message
            skipAll('Previous step failed', index + 1)
            break
          }
        }

        if (action.type === 'open-app') this.sessionApps.add(action.app.trim().toLowerCase())
        if (action.type === 'type' && !proposal) {
          for (const domain of extractDomains(action.text)) this.sessionDomains.add(domain)
        }
        if (action.type === 'ask') {
          this.emit({
            type: 'transcript',
            sessionId,
            role: 'assistant',
            text: action.question,
            final: true,
            at: this.now()
          })
          if (settings.ttsEnabled && this.deps.speak) {
            this.setPhase('speaking', sessionId)
            try {
              await this.deps.speak(action.question, signal)
            } catch {
              // ignore speech errors
            }
          }
        }
        if (action.type === 'done') doneSummary = action.summary
      }

      if (this.epoch !== epochAtStart || signal.aborted) return

      const mutating = planActions.some(isMutatingAction)
      const mutatingPlanned = planActions.filter(isMutatingAction).length
      if (!proposal && mutating && executionMode === 'drive' && planActions.length > 0) {
        const observeStart = this.now()
        const after = await this.safeSnapshot()
        if (after && turnBaseline) {
          if (await this.frameChanged(turnBaseline, after, null)) turnMoved = true
        }
        if (this.epoch !== epochAtStart || signal.aborted || this.sessionId !== sessionId) return
        if (after) this.lastDisplay = after.display
        clocks.appResponseMs = Math.max(0, this.now() - observeStart)
      }

      // Repeat/stuck bookkeeping (Freefall `_after_repeat`): only turns that
      // actually reached the screen count, and only when nothing moved.
      if (canVerify && (turnSignatures.length > 0 || repeatBlockedCount > 0)) {
        if (repeatBlockedCount > 0 && repeatBlockedCount === mutatingPlanned) {
          hadFailure = true
          this.guardStreak += 1
          this.emit({
            type: 'error',
            sessionId,
            code: 'stuck',
            message: 'Freedive could not make progress — the same step kept repeating.',
            recoverable: true,
            at: this.now()
          })
        } else if (turnSignatures.length > 0) {
          const sameAsPrevious =
            turnSignatures.length === this.guardPrevious.length &&
            turnSignatures.every((value, index) => value === this.guardPrevious[index])
          if (sameAsPrevious && !turnMoved) {
            this.guardStreak += 1
          } else {
            this.guardStreak = 0
          }
          this.guardPrevious = turnSignatures
          if (this.guardStreak === 1) {
            const described = planActions.filter(isMutatingAction).map(describeGuardAction).join('; ')
            this.pushFeedback(
              `You wrote exactly the same actions as last turn: ${described}. They did not finish the task. Do something different, or say what is blocking you. The same actions again will be skipped.`
            )
          }
        }
      }

      clocks.dispatchMs = dispatchTotal
      markFeedback()
      this.emit({ type: 'latency', sessionId, turnId, clocks, at: this.now() })
      // Later provider requests include history, even when earlier commands ran locally.
      if (!proposal) {
        this.history.push(
          { role: 'user', text },
          { role: 'assistant', text: assistantSay ?? '', actions: planActions, results }
        )
        if (this.history.length > 12) this.history = this.history.slice(-12)
      }

      if (this.egress) {
        this.emit({
          type: 'egress',
          sessionId,
          summary: this.egress.summary(sessionId),
          at: this.now()
        })
      }
      const postBudget = this.budget?.evaluate()
      if (postBudget && postBudget.level !== 'ok') this.emitBudget(postBudget, sessionId)

      const askAction = planActions.find((action) => action.type === 'ask')
      const fallbackSummary =
        askAction && askAction.type === 'ask' ? askAction.question : assistantSay
      const summary = doneSummary ?? (proposal && completed !== planActions.length
        ? `Stopped after ${completed} of ${planActions.length} steps.`
        : fallbackSummary)
      const hasDone = planActions.some((action) => action.type === 'done')
      const hasAsk = planActions.some((action) => action.type === 'ask')
      const hasSay = planActions.some((action) => action.type === 'say') || Boolean(assistantSay)
      // Honest completion: mutating plans need an explicit done plus visible
      // post-check evidence when frame comparison is available.
      const verifiedEffects = canVerify
        ? postCheckVerifiedCount > 0 && postCheckUnverifiedCount === 0
        : true
      const verification = mutating
        ? hasDone && !hadFailure && verifiedEffects
          ? 'verified'
          : 'unverified'
        : hasDone && !hasAsk
          ? 'verified'
          : hasAsk || hasSay
            ? 'asked'
            : 'unverified'
      this.setPhase('done', sessionId)
      this.emit({
        type: 'session.done',
        sessionId,
        ...(summary !== undefined ? { summary } : {}),
        verification,
        at: this.now()
      })
    } finally {
      if (this.epoch === epochAtStart) {
        this.turnRunning = false
        this.proposalActive = false
      }
    }
  }
}
