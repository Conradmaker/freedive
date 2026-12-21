// Guard and verification logic adapted from Opensky `controls/guard.js` and
// Freefall `server/dispatch.py`, `brain/loop.py` (MIT) — see THIRD_PARTY_NOTICES.md.
import { glideDuration } from './pointer-path'
import { ElementTable, hitAt, namedControl, type NumberedElement, type ScreenElement } from './element-table'
import { pickedAction, quickPickAction, quickPickable, quickPickPrompt, type ControlPicker, type PickedControl } from './quick-pick'
import { BLIND_LOOK_FEEDBACK, blindReady, blindStepRequest, groundedWithoutScreen } from './blind-step'
import type { ScrollAt, ScrollMotion } from './scroll-motion'
import { requestedName, wordPick, wordPickRequest } from './word-pick'
import type { Action, Annotation, ScrollDirection } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type {
  ActionSpeed,
  ActionStatus,
  ApprovalDecision,
  ApprovalRequest,
  ApprovalScope,
  EngineEvent,
  ExecutionMode,
  LatencyClocks,
  LocalizedTextRef,
  SessionDoneVerification,
  SessionPhase
} from '@shared/events'
import type {
  FramePayload,
  Provider,
  ProviderResponse,
  ProviderUsage,
  TurnHistoryEntry
} from '@shared/provider'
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
import { normalizedToDip, resolveActionPoint, type Bounds } from './coordinates'
import { isLikelyUrlOrDomain, standardFolder, type AppResolution } from '../platform/apps'
import { EgressTracker } from './egress'
import { maskSecrets, type EventLog } from './event-log'
import { hasVisiblePatchChange, isFrameChanged, isStalePatch, type NormalizedRect } from './frame-compare'
import { dictationRequest, dictationSwitch, asksToBeShown, asksToClearMarks, markColorRequest, paceRequest, asksToHideNumbers, asksToContinue, asksToRepeat, clickByLabels, clickTargetName, parseLaunchFirst, parseLocalCommand, type LocalCommandContext, type NumberedTarget } from './local-commands'
import { asksMemoryList, parseForget, parseRemember, parseRoutine, parseSaveLast, routineFor, withMemory } from './memory'
import { hitsOwnUi } from './own-ui'
import { isScreenFreeFollowUp } from './conversation'
import { buildSystemPrompt, buildTurnUserPrompt, HAS_DEICTIC } from './prompt'
import { assessAction, isSensitiveWindowTitle, parseKeyCombo } from './risk'
import {
  evaluateAction,
  extractTypedDomains,
  isPasteKeyCombo,
  isSystemAuthApp,
  scopeFromRequest,
  type PolicyContext,
  type PolicyDecision
} from './safety-policy'
import {
  compileWorkflow,
  learnWorkflowSteps,
  MAX_WORKFLOWS,
  parseWaitFor,
  parseWorkflowBindings,
  parseWorkflowCommand,
  WorkflowRegistry,
  workflowToNote
} from './workflows'

/**
 * Compacts long multi-step execution ledgers so 10–25 step trajectories stay
 * bounded in prompt tokens while preserving total progress counts.
 */
export function compactStepLedger(entries: readonly string[], keepTail = 8): string {
  if (entries.length === 0) return ''
  if (entries.length <= keepTail) return entries.join('\n')
  const omitted = entries.slice(0, entries.length - keepTail)
  const okCount = omitted.filter((line) => line.includes('ok:')).length
  const issueCount = omitted.length - okCount
  const header = `[Earlier ${omitted.length} steps compacted: ${okCount} ok, ${issueCount} skipped/error]`
  return [header, ...entries.slice(-keepTail)].join('\n')
}

const SELF_EXCLUDED_APPS = new Set(['freedive', 'electron'])

/**
 * Returns the matched excluded app name when the active foreground window belongs
 * to a user-excluded app (ignoring Freedive's own window so prompts can start there).
 */
export function matchExcludedApp(
  activeApp: { name: string; title?: string } | null | undefined,
  excludedApps: readonly string[]
): string | null {
  if (!activeApp || excludedApps.length === 0) return null
  const nameLower = activeApp.name.trim().toLowerCase()
  const titleLower = (activeApp.title ?? '').trim().toLowerCase()
  if (!nameLower || SELF_EXCLUDED_APPS.has(nameLower)) return null
  for (const raw of excludedApps) {
    const entry = raw.trim()
    const lower = entry.toLowerCase()
    if (!lower || SELF_EXCLUDED_APPS.has(lower)) continue
    if (nameLower === lower || nameLower.includes(lower) || (titleLower && titleLower.includes(lower))) {
      return entry
    }
  }
  return null
}
import { ACTION_SPEED_DELAYS, CLICK_GLIDE_MS, effectiveMode, type FreediveSettings } from './settings'
import { getProviderDescriptor } from '@shared/provider-descriptors'
import { withScheme } from '@shared/base-url'
import { TakeoverDetector } from './takeover'
import { LivePlan } from './action-stream'
import { browserCommand, browserMessage, type BrowserCommand } from '../browser/commands'
import type { BrowserApproval, BrowserControl } from '../browser/browser'

export interface DispatchResult {
  ok: boolean
  detail?: string
}

export interface DispatchContext {
  dryRun: boolean
  display: DisplaySnapshot
  signal: AbortSignal
  onAnchor: (point: { x: number; y: number } | null) => void
  /** Glide the pointer to a click over this long (0 or absent: jump). */
  glideMs?: number
}

export interface InputDriver {
  readonly id: string
  execute(action: Action, ctx: DispatchContext): Promise<DispatchResult>
  releaseKeys(signal?: AbortSignal): Promise<void>
  /** The pointer in display DIP, when the platform can read it. */
  pointerPosition?(): { x: number; y: number } | null
  /** Keys and mouse buttons held right now ('cmd', 'mouse-left', …), when the platform can read them. */
  pressedInputs?(): string[]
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
  /** Optional whole-frame diff metadata returned alongside a target-patch diff. */
  frameScore?: number
  frameChangedRatio?: number
  /** Optional normalized 0..1000 bounding box covering pixels that changed (Freefall diff box). */
  changedBox?: NormalizedRect
}

export interface SnapshotOptions {
  /** Never join an in-flight background poll captured before this call. */
  fresh?: boolean
  /** Reuse a cached frame captured within this window when nothing invalidated it. */
  reuseWithinMs?: number
  /** Skip JPEG + base64 encoding when the frame is only used for in-memory pixel diffs. */
  diffOnly?: boolean
}

export interface FrameSource {
  snapshot(options?: SnapshotOptions): Promise<ObservedFrame | null>
  /** Lazily JPEG-encode a `diffOnly` frame if promoted to a planner or tool-result payload. */
  encodeFrame?(frame: ObservedFrame): ObservedFrame
  /** Force the next snapshot to bypass the change gate (between autonomous steps). */
  invalidate?(): void
  /** Optional cropped target preview for the approval card (TASK-27 P1-3). */
  cropPreview?(action: Action): Promise<{ dataUrl: string; width: number; height: number } | null>
  /** Optional high-res region crop for `inspect{x,y,width,height}` (Freefall zoom-in). */
  cropRegion?(
    frame: ObservedFrame,
    rect: { x: number; y: number; width: number; height: number }
  ): Promise<ObservedFrame | null>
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
  /** Optional: did the pane under the wheel scroll that way (`scroll-motion.ts`, Opensky)? */
  scrollMotion?(before: ObservedFrame, after: ObservedFrame, at: ScrollAt): Promise<ScrollMotion>
}

export interface PlatformAdapter {
  driver: InputDriver
  pointerPosition?(): { x: number; y: number } | null
  isSecureFieldFocused?(): Promise<boolean> | boolean
  /** Metadata about the currently focused AX element (enables fast_path typing in SearchField/TextField). */
  focusedField?(): { role: string; label?: string; editable: boolean; secure: boolean } | null
  /** Name and title of the frontmost application. */
  activeApp?(): { name: string; title?: string } | null
  /** Live active-app refresh (<5ms via native AX helper) for security-sensitive checks. */
  refreshActiveApp?(): Promise<{ name: string; title?: string } | null>
  /** The last app in front other than Freedive, where keys go (macOS). */
  appBehindFreedive?(): string | null
  /** Background mode: lock the window in front for this session (or let it go). */
  lockTarget?(on: boolean): Promise<void>
  /** True while input goes to a locked background window, not the app in front. */
  inBackground?(): boolean
  /** Optional AX element grounding hints for the frontmost window. */
  visibleElements?(displayBounds?: { x: number; y: number; width: number; height: number }): ScreenElement[] | null
  /** Live async AX refresh (runs in parallel with screen capture so AX matches Step N). */
  refreshElements?(displayBounds?: { x: number; y: number; width: number; height: number }): Promise<ScreenElement[] | null>
  /** Direct native AXPress on a live element handle (instant background click without cursor hijack). */
  pressElement?(handle: string): Promise<boolean>
  /** Direct native AXFocus on a live element handle before typing. */
  focusElement?(handle: string): Promise<boolean>
  /** Freedive's own interactive window/HUD bounds in display DIP. */
  ownUiRects?(): Bounds[] | Promise<Bounds[]>
  /** Moves the panel to a top corner when the DIP point is on it; true when it moved. */
  movePanelAside?(point: { x: number; y: number }): boolean | Promise<boolean>
  /** Optional installed-app resolution for open-app (fail-open when absent). */
  resolveApp?(query: string): Promise<AppResolution> | AppResolution
  /**
   * Before keys or typing: if a Freedive window has focus (the panel after a
   * request, the card after Approve), give it back to the app behind. False
   * when Freedive still has it, so nothing is typed into Freedive.
   */
  refocusTarget?(): Promise<boolean>
}

interface OpenAppCheckFailure {
  ok: false
  reason: 'app-ambiguous' | 'app-not-found'
  candidates: string[]
}

export interface OrchestratorDeps {
  platform: PlatformAdapter
  frames: FrameSource
  /** Save a spoken "remember that …" line (memory.ts); false when it does not fit. */
  remember?(note: string): boolean
  /** Forget saved memory notes matching a spoken query; returns number removed. */
  forget?(query: string): number
  /** Permanently remove a saved workflow note from memory (called by `delete workflow`). */
  forgetWorkflow?(name: string): boolean
  /** Save the pacing a spoken "go faster" / "slow down" asked for. */
  setActionSpeed?(speed: ActionSpeed): void
  getProvider(providerId: string): Provider
  settings(): FreediveSettings
  emit(event: EngineEvent): void
  logger?: EventLog
  speak?: (text: string, signal: AbortSignal) => Promise<void> | void
  stopSpeaking?: () => Promise<void> | void
  now?: () => number
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>
  newId?: (prefix: string) => string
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
  /**
   * English labels an app would show for a spoken control name ("마이크" → Microphone), from the
   * on-device model; [] when unknown. Without it, "click X" matches exact labels only.
   */
  controlNames?: (name: string) => Promise<readonly string[]>
  /**
   * A decision model for the quick pick (Gemini Decisions), when the brain's own vendor offers one: asked
   * in place of the quick-pick prompt while it is available.
   */
  controlPicker?: (providerId: string) => ControlPicker | undefined
  /**
   * Maximum observe -> plan -> act iterations per user goal in Drive mode.
   * Defaults to 1 when omitted so unit-test harnesses stay single-turn;
   * AppController wires the autonomous multi-step cap (default 10).
   */
  maxSteps?: number | (() => number)
  /** Optional parameterized voice workflow registry (defaults to an internal registry). */
  workflows?: WorkflowRegistry
  /**
   * The separate browser window for "browser click Next" (Opensky): commands go there with no model, each
   * control shown on an approval card first. Absent where there is no window to open (CLI, tests).
   */
  browser?: () => BrowserControl | undefined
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

export interface ExternalPlanInput {
  providerId: string
  actions: Action[]
  say?: string
  callId?: string
  /** Optional user utterance associated with this voice-triggered realtime tool call. */
  userText?: string
  /** True when the Realtime/Live session already streams native voice audio (suppress duplicate local TTS). */
  nativeAudio?: boolean
  /** Submits the post-execution summary + fresh frame back on the same realtime socket. */
  submitToolResult?: (callId: string, result: import('@shared/provider').ToolResultInput) => Promise<void> | void
}

interface PendingTurnRequest {
  text: string
  correctionContext: string[]
  preplanned?: ExternalPlanInput
  resolve: () => void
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
const INPUT_ACTIONS = new Set(['click', 'double-click', 'triple-click', 'right-click', 'move', 'drag', 'scroll', 'type', 'key', 'open-app'])
/** True when an input action comes at or after `from`, so speech should not hold it up. */
const inputFollows = (actions: readonly Action[], from: number): boolean =>
  actions.slice(from).some((action) => INPUT_ACTIONS.has(action.type))
const APPROVAL_SETTLE_MS = 85
const HISTORY_TTL_MS = 30 * 60_000
const WAIT_FOR_CONTROL_MS = 4_000
const WAIT_FOR_CONTROL_POLL_MS = 150
const POST_CHECK_SETTLE_MS = 120
/**
 * A click that loads a page, or an app that launches, often paints nothing for a few
 * hundred ms; like Freefall (up to 1.5 s for the first change), keep looking
 * for about a second before telling the model nothing happened.
 */
const CLICK_CHECK_WAITS_MS = [POST_CHECK_SETTLE_MS, 250, 500]
/** Fast keyboard/scroll/typing inputs paint rapidly; check at 60 ms first, then 120 ms. */
const FAST_CHECK_WAITS_MS = [60, POST_CHECK_SETTLE_MS]
/** Consecutive steps where every mutating action was blocked/skipped/refused without running. */
const REFUSED_TURNS_LIMIT = 3
/** An app that opens with steps after it gets about five seconds to show its window (Opensky). */
const OPEN_APP_WAITS_MS = [...CLICK_CHECK_WAITS_MS, 1000, 1500, 1500]
/** How long the next step waits for an app it just opened to come to the front: 20 × 100 ms. */
const FRONT_APP_POLLS = 20
const FRONT_APP_POLL_MS = 100
/**
 * opendive `aefc06e` (adaptive settle): between steps, look again every 150 ms while the
 * screen still changes (a page loading), at most 4 times (about a second, like opendive's
 * 900 ms), instead of always waiting 150 ms. A still screen goes on at once.
 */
const SETTLE_LOOK_MS = 150
const SETTLE_LOOKS = 4
const MAX_GUARD_FEEDBACK = 4
/** Wait until user pointer/key input has been quiet this long before injecting. */
export const TAKEOVER_QUIET_MS = 200
/**
 * After Freedive's own keys, Windows can still report them down for a moment (GetAsyncKeyState sees
 * injected keys): not you taking over (Opensky 0.9.2 "You took control" right after Enter).
 */
const OWN_KEYS_SETTLE_MS = 150

/** Held by the person, these would join our input: Ctrl + Return sends, a click mid-drag drops. */
const HANDS_ON_INPUTS = new Set(['cmd', 'ctrl', 'alt', 'shift', 'mouse-left', 'mouse-right'])
/** How long to wait for them to let go before pausing (Opensky ACT-5 waits 5 s for a mouse button). */
const HANDS_ON_WAIT_MS = 3000

/** How long after a drawing "clear that" means the drawing, not something in the app. */
const MARKS_CLEAR_MS = 60_000

/** Browser commands are said or typed each time: a saved workflow never holds one (Opensky). */
const BROWSER_ONLY_SAID = 'Browser commands run only when you say or type them, not from a workflow.'

/** What the conversation shows for a browser command: never what is typed, nor a malformed command's words. */
function browserSaid(command: BrowserCommand): string {
  const scope = 'scope' in command && command.scope ? `in ${command.scope} > ` : ''
  switch (command.action) {
    case 'open': {
      const url = new URL(command.url)
      return `open browser ${url.origin}${url.pathname === '/' && !url.search ? '' : '/…'}`
    }
    case 'close':
      return 'close browser'
    case 'click':
      return `browser ${scope}click ${command.name}`
    case 'select':
      return `browser ${scope}select ${command.name} = ${command.text}`
    case 'type':
      return `browser ${scope}type ${command.name} = [${command.text.length} chars]`
    default:
      return 'browser …'
  }
}

/** What a "where is / how do I" request never does for the user: it points instead (Skydive's guide mode). */
const TEACH_SKIPS = new Set<Action['type']>(['click', 'double-click', 'triple-click', 'right-click', 'drag', 'type', 'key', 'open-app'])

function isMutatingAction(action: Action): boolean {
  return (
    action.type !== 'say' &&
    action.type !== 'annotate' &&
    action.type !== 'inspect' &&
    action.type !== 'done' &&
    action.type !== 'ask' &&
    action.type !== 'wait'
  )
}

/** True when an action can change which app or window holds focus (Opensky focus tracking). */
function movesFocus(action: Action): boolean {
  switch (action.type) {
    case 'click':
    case 'double-click':
    case 'triple-click':
    case 'right-click':
    case 'drag':
    case 'open-app':
      return true
    case 'key': {
      const combo = parseKeyCombo(action.keys)
      if (combo.key === 'escape') return true
      return combo.hasModifier && /^(?:tab|w|q|h|m|`)$/.test(combo.key)
    }
    default:
      return false
  }
}

function isCoordinateAction(action: Action): boolean {
  switch (action.type) {
    case 'click':
    case 'double-click':
    case 'triple-click':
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

/** Normalized points a coordinate action would touch (own-UI guard). */
function coordinateGuardPoints(action: Action): Array<{ x: number; y: number }> {
  switch (action.type) {
    case 'click':
    case 'double-click':
    case 'triple-click':
    case 'right-click':
    case 'move':
      return [{ x: action.x, y: action.y }]
    case 'drag':
      return [
        { x: action.from.x, y: action.from.y },
        { x: action.to.x, y: action.to.y }
      ]
    case 'scroll':
      return action.x !== undefined && action.y !== undefined
        ? [{ x: action.x, y: action.y }]
        : []
    default:
      return []
  }
}

interface PointerTarget {
  x: number
  y: number
  kind: 'move' | 'click' | 'drag' | 'scroll'
  click?: boolean
}

function normalizedPointerPoint(
  x: number,
  y: number
): { x: number; y: number } | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  return {
    x: Math.min(1000, Math.max(0, Math.round(x))),
    y: Math.min(1000, Math.max(0, Math.round(y)))
  }
}

/** Pointer beacon target for coordinate actions; null when there is no point. */
function pointerTargetFor(action: Action): PointerTarget | null {
  switch (action.type) {
    case 'click':
    case 'double-click':
    case 'triple-click':
    case 'right-click': {
      const point = normalizedPointerPoint(action.x, action.y)
      return point ? { ...point, kind: 'click', click: true } : null
    }
    case 'move': {
      const point = normalizedPointerPoint(action.x, action.y)
      return point ? { ...point, kind: 'move' } : null
    }
    case 'drag': {
      const point = normalizedPointerPoint(action.to.x, action.to.y)
      return point ? { ...point, kind: 'drag' } : null
    }
    case 'scroll': {
      if (action.x === undefined || action.y === undefined) return null
      const point = normalizedPointerPoint(action.x, action.y)
      return point ? { ...point, kind: 'scroll' } : null
    }
    default:
      return null
  }
}

/** Normalized target patch point: click target, or drag end (Freefall stale()). */
function guardTargetPoint(action: Action): { x: number; y: number } | null {
  switch (action.type) {
    case 'click':
    case 'double-click':
    case 'triple-click':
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

/** An action that showed no visible change earlier in this request (Opensky ACT-16 stall memory). */
export interface StalledAction {
  signature: string
  type: Action['type']
  /** Scroll direction and where it scrolled (30-unit cells; "" for the pointer's place). */
  scroll?: string
}

export function stalledAction(action: Action): StalledAction {
  return {
    signature: guardSignature(action),
    type: action.type,
    ...(action.type === 'scroll' ? { scroll: scrollCell(action) } : {})
  }
}

function scrollCell(action: Extract<Action, { type: 'scroll' }>): string {
  const cell = (value: number | undefined) => (value === undefined ? '' : String(Math.round(value / 30)))
  return `${action.direction}@${cell(action.x)},${cell(action.y)}`
}

/**
 * Why this action is not run again in the same request: the very action had no visible effect before; a scroll
 * the same way at the same place showed nothing (the end of the list, at any amount); or typing showed nothing
 * and no click since put the caret anywhere (it may have gone to another field: Opensky asks the person to
 * check the field first). A verified action clears the memory.
 */
export function stalledRepeat(
  action: Action,
  stalled: readonly StalledAction[],
  clickedSince: boolean
): 'same' | 'scroll' | 'type' | undefined {
  if (stalled.length === 0) return undefined
  const signature = guardSignature(action)
  // Moving a selection can change too few pixels to see; pressing it again is how lists are walked.
  const walks = action.type === 'key' && /^(?:up|down|left|right|arrow\w+|tab|pageup|pagedown|home|end)$/i.test(parseKeyCombo(action.keys).key)
  if (!walks && stalled.some((entry) => entry.signature === signature)) return 'same'
  if (action.type === 'scroll' && stalled.some((entry) => entry.scroll === scrollCell(action))) return 'scroll'
  if (action.type === 'type' && action.element === undefined && !clickedSince && stalled.some((entry) => entry.type === 'type')) return 'type'
  return undefined
}

const STALLED_FEEDBACK = {
  same: 'That exact action already had no visible effect in this request, so it was skipped. Do something different, or say what is blocking you.',
  scroll: 'Scrolling that way there already showed no change (likely the end), so it was skipped. Scroll elsewhere, the other way, or do something else.',
  type: 'The last typing showed no visible change, so the text may have gone to another place; it was not typed again. Click the field (a listed #N) first.'
} as const

/** Action description for feedback without exposing typed text. */
function describeGuardAction(action: Action): string {
  switch (action.type) {
    case 'type':
      return `type (${action.text.length} chars)`
    case 'click':
    case 'double-click':
    case 'triple-click':
    case 'right-click':
      return `${action.type}${action.label ? ` "${action.label}"` : ''} ${Math.round(action.x)},${Math.round(action.y)}`
    case 'inspect':
      return `inspect ${Math.round(action.x)},${Math.round(action.y)} ${Math.round(action.width)}×${Math.round(action.height)}`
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

function toFramePayload(frame: ObservedFrame): FramePayload {
  return {
    mimeType: frame.mimeType,
    dataBase64: frame.dataBase64,
    width: frame.width,
    height: frame.height
  }
}

const TERMINAL_OR_MESSENGER =
  /terminal|iterm|warp|kitty|alacritty|wezterm|hyper|powershell|cmd|bash|zsh|slack|discord|messages|kakaotalk|telegram|whatsapp|signal|mail|outlook|thunderbird/i
const SAFE_TEXT_FIELD_ROLE = /^(?:textfield|searchfield|combobox)$/i
const TYPED_BUFFER_TTL_MS = 5 * 60_000

/**
 * A click gets the name of the control under it, so clicking "Send" or "Delete" still asks (Freefall
 * `safety/gate.py`). The model's own name is kept beside it, never instead: it can add a question but
 * not take one away (Opensky ASK-8), and the card shows the control's real name first (ASK-4).
 */
export function withTargetLabel(
  action: Action,
  elements: ReadonlyArray<{ label: string; x: number; y: number; width?: number; height?: number }> | null
): Action {
  if (
    action.type !== 'click' &&
    action.type !== 'double-click' &&
    action.type !== 'triple-click' &&
    action.type !== 'right-click'
  ) {
    return action
  }
  if (!elements) return action
  // Exact AX bounding-box containment first (handles wide toolbar buttons accurately),
  // falling back to 30-unit center proximity when bounds are absent.
  let best: { label: string } | undefined = hitAt(action.x, action.y, elements)
  if (!best) {
    let bestDistance = 30 // in the 0–1000 grid: about 3% of the screen
    for (const element of elements) {
      const distance = Math.hypot(element.x - action.x, element.y - action.y)
      if (distance < bestDistance) {
        best = element
        bestDistance = distance
      }
    }
  }
  if (!best) return action
  const said = action.label?.trim()
  const same = !said || said.toLowerCase() === best.label.trim().toLowerCase()
  return { ...action, label: same ? best.label : `${best.label} (${said})` }
}

const UNREADABLE_PLAN = /did not contain a JSON action plan|invalid action plan/

/** "Ollama · llama3.2 · localhost:11434": which brain failed (Freefall 0.3.0). */
/**
 * What went wrong with the provider, from its own message (before the provider label is added, since
 * labels like "OpenAI (API key)" would match): the UI turns the code into a plain cause and next step.
 */
export function providerRecoveryHint(code: string): string | undefined {
  switch (code) {
    case 'auth':
      return 'Check your API key or sign-in status in Settings › Providers.'
    case 'rate-limit':
      return 'Provider rate limit reached. Wait a moment or switch to a faster model tier.'
    case 'timeout':
      return 'Provider timed out. Check your connection or try a lower-latency model.'
    default:
      return undefined
  }
}

export function providerErrorCode(message: string): string {
  // An answer that is not a plan, even when asked twice: the same plain cause as one that fails validation.
  if (UNREADABLE_PLAN.test(message)) return 'invalid-plan'
  if (/\bHTTP 40[13]\b|api key|unauthori[sz]ed|authenticat|not (logged|signed) in/i.test(message)) return 'provider-auth'
  if (/\bHTTP 429\b|rate.?limit|quota|usage limit|too many requests/i.test(message)) return 'provider-rate'
  // A model that cannot take the screenshot (OpenRouter answers 404, so before provider-model): LM Studio
  // "does not support images", Ollama "missing data required for image input", llama.cpp "image input is not supported",
  // vLLM "… is not a multimodal model".
  if (/image input|support images|image_url is only supported|not a multimodal model/i.test(message)) return 'provider-vision'
  if (/\bHTTP 404\b|no such model|model\b.*\b(not found|does not exist|not available)/i.test(message)) return 'provider-model'
  if (/timed out|timeout|aborted/i.test(message)) return 'provider-timeout'
  if (/fetch failed|ECONN|ENOTFOUND|EAI_AGAIN|network|socket hang up/i.test(message)) return 'provider-offline'
  if (/\bHTTP 5\d\d\b|overloaded/i.test(message)) return 'provider-busy'
  return 'provider-error'
}

/**
 * A brain call that failed for a passing reason (busy, a dropped connection, a rate blip, a resident
 * CLI that stopped): ms to wait before planning the same step once more, or undefined when asking again cannot
 * help (sign-in, a missing model, a used-up plan, a cancel). Freefall `blip_delay`: 1 s, before any action ran.
 */
export function transientRetryWait(message: string): number | undefined {
  if (/cancel|usage limit|quota|billing|insufficient|credit/i.test(message)) return undefined
  const code = providerErrorCode(message)
  if (code === 'provider-busy' || code === 'provider-offline' || code === 'provider-rate') return 1000
  // A timeout is not asked again: the CLI brains wait 90 s, so a second try could keep the person waiting minutes.
  if (code === 'provider-timeout') return undefined
  // A resident process that exited mid-step starts again on the next request.
  if (/\b(?:stopped|exited|crashed)\b|is not running|connection closed|EPIPE|ECONNRESET/i.test(message)) return 250
  return undefined
}

export function providerContext(settings: FreediveSettings): string {
  const entry = settings.providers?.[settings.providerId]
  let host = ''
  try {
    host = entry?.baseUrl ? new URL(withScheme(entry.baseUrl)).host : ''
  } catch {
    // an invalid address is reported by the provider itself
  }
  const label = getProviderDescriptor(settings.providerId)?.label ?? settings.providerId
  return [label, entry?.model, host].filter(Boolean).join(' · ')
}

/** A speculative plan is used only this soon after it started (the end-of-speech wait is 0.9 s). */
const PREFETCH_FRESH_MS = 4000

interface Prefetch {
  /** The request, normalized: the turn must say the same thing. */
  text: string
  providerId: string
  frame: ObservedFrame | null
  /** Planned without the screenshot (text-first step): the frame stays here, for the post-click check. */
  blind: boolean
  epoch: number
  at: number
  abort: AbortController
  promise: Promise<ProviderResponse>
  deltas: string[]
  listeners: Set<(delta: string) => void>
  /** The turn took this plan: whoever started it must not act on it too. */
  handedOff?: boolean
}

/** The one-click question asked at the pause, before the sentence was final (see `startEarlyPick`). */
interface EarlyPick {
  text: string
  /** The numbered controls it was asked about: the turn reuses the answer only for the same list. */
  controls: string
  epoch: number
  at: number
  promise: Promise<PickedControl | null>
  abort: AbortController
}

const EARLY_PICK_FRESH_MS = 3000

function controlsKey(elements: readonly NumberedElement[]): string {
  return JSON.stringify(elements.map((element) => [element.id, element.role, element.label, Math.round(element.x), Math.round(element.y)]))
}

/** Same words, ignoring case, spacing and end punctuation ("Open Mail." = "open mail"). */
function normalizeSaid(text: string): string {
  return text.toLowerCase().replace(/[\s.,!?。！？、]+/g, ' ').trim()
}

/** The user's pointer in [0, 1000] on `display`, or nothing when it is elsewhere. */
export function pointerOn(
  pointer: { x: number; y: number } | null | undefined,
  display: { bounds: { x: number; y: number; width: number; height: number } }
): { userPointer?: { x: number; y: number } } {
  if (!pointer) return {}
  const { x, y, width, height } = display.bounds
  const nx = ((pointer.x - x) / width) * 1000
  const ny = ((pointer.y - y) / height) * 1000
  if (nx < 0 || ny < 0 || nx > 1000 || ny > 1000) return {}
  return { userPointer: { x: nx, y: ny } }
}

/** Assistant history line: what it said, what it did (typed text as length only), and any notable outcomes. */
export function historyText(
  say: string | undefined,
  actions: readonly Action[],
  results?: readonly string[]
): string {
  const did = actions.filter((action) => action.type !== 'say').map(describeGuardAction).join('; ')
  const issues = (results ?? [])
    .filter((entry) => /^(?:error|blocked|skipped|denied|cancelled):|\(post-check-unverified\)/i.test(entry))
    .slice(0, 4)
    .join('; ')
  return [say, did && `Did: ${did}`, issues && `Issues: ${issues}`].filter(Boolean).join(' ')
}

/** Redacted tool-result summary sent back to a realtime session (no raw text). */
function summarizeToolResults(results: readonly string[], verification: string): string {
  const body = results
    .slice(0, 16)
    .map((entry) => entry.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('; ')
  return maskSecrets(`${body || 'No actions executed.'} Verification: ${verification}.`).slice(0, 800)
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
  private sessionApps = new Set<string>()
  private sessionDomains = new Set<string>()
  /** This session's requests in the user's own words, lowercase: the guard's source for what the user asked for. */
  private sessionRequestText = ''
  private egress: EgressTracker | undefined
  private budget: SessionBudget | undefined
  private lastBudgetLevel: string = 'ok'
  private history: TurnHistoryEntry[] = []
  /** When each history entry was written: an earlier request counts as context for half an hour (Freefall HISTORY_TTL_S). */
  private historyAt = new WeakMap<TurnHistoryEntry, number>()
  /** What the last request that did something ran, for "save what you just did as workflow X" (Opensky FLOW-9). */
  private ran: { seq: number; at: number; actions: Action[]; failed: boolean } | undefined
  /** The last thing Freedive said, for "what did you say?". */
  private lastSaid = ''
  /** Last scroll that actually ran in this session (local "again" window). */
  private lastScroll: { at: number; direction: ScrollDirection; amount: number } | null = null
  /** What the last "show numbers" put on screen ("click 3"). */
  private numbered: { at: number; targets: NumberedTarget[] } | null = null
  /** The numbers the prompt gave to the controls on screen (click{element: N}). */
  private readonly elementTable = new ElementTable()
  /** Mutating action signatures executed in the previous turn + repeat streak. */
  private guardPrevious: string[] = []
  private guardStreak = 0
  /** Internal feedback surfaced to the next planning prompt. */
  private turnFeedback: string[] = []
  private turnRunning = false
  private pausing = false
  private lastUserInputAt = 0
  private inputActivitySeq = 0
  private suppressPointerInput = false
  private suppressKeyInput = false
  /** Until then, keys seen are Freedive's own, still settling. */
  private ownKeysUntil = 0
  /** The last step that changed anything was Select All, so Delete would remove everything selected. */
  private selectedAll = false
  /** In-memory-only rolling typed text for split shell-command detection (never logged, 5 min TTL). */
  private recentTyped: { app: string; text: string; at: number } | null = null
  private lastChangedBox: NormalizedRect | null = null
  private lastOwnAnchor: { x: number; y: number } | null = null
  private pendingTurn: PendingTurnRequest | undefined
  private turnLoop: Promise<void> | undefined
  private activeTurn: { text: string; correctionContext: string[] } | undefined
  /** The request a takeover paused; "Hand back" runs it again. */
  private interrupted: { text: string; correctionContext: string[] } | undefined
  private lastDisplay: DisplaySnapshot | undefined
  private idCounter = 0
  private readonly detector: TakeoverDetector
  private readonly emitter: (event: EngineEvent) => void
  private readonly decider: Decider
  private readonly workflows: WorkflowRegistry
  private refocusedThisTurn = false
  /** Small LRU cache for on-device ControlNames translations ("마이크" -> ["Microphone"]), including 10s negative caching. */
  private readonly controlNamesCache = new Map<string, { names: readonly string[]; at: number }>()
  /** Where the action just before clicked, this step: a field clicked right before typing is already focused. */
  private justClicked: { x: number; y: number } | null = null
  /** Provisional early-start plan awaiting reconciliation with the final transcript. */
  private earlyStartState:
    | {
        turnId: string
        epoch: number
        partialText: string
        abort: AbortController
        promise: Promise<void>
        executedSignatures: string[]
        executedActions: Action[]
        say?: string
        allExecuted: boolean
      }
    | undefined

  constructor(private readonly deps: OrchestratorDeps) {
    // The Demo provider only rehearses, whoever builds the orchestrator.
    const readSettings = deps.settings
    this.deps = {
      ...deps,
      settings: () => {
        const settings = readSettings()
        return { ...settings, mode: effectiveMode(settings) }
      }
    }
    // 8 px tolerance eliminates trackpad palm/vibration jitter while keeping instant single-sample hand takeover.
    const tolerance = 8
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
    this.workflows = deps.workflows ?? new WorkflowRegistry()
  }

  private resolveMaxSteps(): number {
    const raw = typeof this.deps.maxSteps === 'function' ? this.deps.maxSteps() : this.deps.maxSteps
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return 1
    return Math.max(1, Math.min(25, Math.round(raw)))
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

  private speech: Promise<void> = Promise.resolve()

  /** Read aloud: a reply said again on request, after anything already speaking. */
  readAloud(text: string): void {
    if (text.trim()) void this.say(text.trim(), this.abort.signal)
  }

  /** Queue speech so sentences never overlap; callers decide whether to wait. */
  private say(text: string, signal: AbortSignal): Promise<void> {
    const speak = this.deps.speak
    if (!speak) return Promise.resolve()
    this.speech = this.speech.then(() => speak(text, signal)).catch(() => undefined)
    return this.speech
  }

  private sleep(ms: number, signal: AbortSignal): Promise<void> {
    return this.deps.sleep ? this.deps.sleep(ms, signal) : defaultSleep(ms, signal)
  }

  private anchorDetectorToCurrentPointer(): void {
    let point: { x: number; y: number } | null = null
    try {
      point = this.deps.platform.pointerPosition?.() ?? null
    } catch {
      point = null
    }
    if (!point) point = this.lastOwnAnchor
    this.detector.reset()
    this.recentTyped = null
    if (point) this.detector.anchorAt(point)
  }

  private async waitForQuietInput(signal: AbortSignal): Promise<boolean> {
    if (signal.aborted) return false
    if (this.lastUserInputAt <= 0) return true
    let seq = this.inputActivitySeq
    while (!signal.aborted) {
      const elapsed = this.now() - this.lastUserInputAt
      if (elapsed >= TAKEOVER_QUIET_MS) return true
      const before = this.now()
      await this.sleep(Math.max(1, TAKEOVER_QUIET_MS - elapsed), signal)
      if (signal.aborted) return false
      // No new input during the wait: with injected sleepers whose clock does
      // not advance, treat the requested quiet interval as elapsed.
      if (this.inputActivitySeq === seq && this.now() === before) return true
      if (this.inputActivitySeq === seq && this.now() - this.lastUserInputAt >= TAKEOVER_QUIET_MS) {
        return true
      }
      seq = this.inputActivitySeq
    }
    return false
  }

  /**
   * A click on a listed control, at that control's own centre and with its own label. `undefined` when
   * the action names no control; `null` when the control it names is no longer on screen.
   */
  private listedTarget(action: Action, onScreen: readonly ScreenElement[] | null): Action | null | undefined {
    if (action.type === 'annotate' && action.element !== undefined) {
      const target = this.elementTable.resolve(action.element, onScreen)
      if (!target) return null
      const { element: _element, ...rest } = action
      const annotation = rest.annotation.kind === 'point' ? { ...rest.annotation, label: target.label } : rest.annotation
      return { ...rest, annotation: { ...annotation, x: target.x, y: target.y } as typeof rest.annotation }
    }
    if (action.type === 'type' && action.element !== undefined) {
      const target = this.elementTable.resolve(action.element, onScreen)
      if (!target) return null
      const { element: _element, ...rest } = action
      return rest
    }
    if (
      action.type !== 'click' &&
      action.type !== 'double-click' &&
      action.type !== 'triple-click' &&
      action.type !== 'right-click'
    ) {
      return undefined
    }
    if (action.element === undefined) {
      // A click the model named: on the one control with that name, when its own place is off.
      const named = namedControl(action.label, onScreen)
      if (named) {
        if (Math.hypot(named.x - action.x, named.y - action.y) <= 12) return undefined
        return { ...action, x: named.x, y: named.y, label: named.label }
      }
      // Opensky proximity snap: when a coordinate click lands near a unique AX control
      // (5–18 grid units away, slightly off-center), snap to its center & adopt its real label.
      if (onScreen && onScreen.length > 0) {
        const nearby = onScreen
          .map((el) => ({ el, dist: Math.hypot(el.x - action.x, el.y - action.y) }))
          .filter((entry) => entry.dist > 5 && entry.dist <= 18)
          .sort((a, b) => a.dist - b.dist)
        if (nearby.length === 1 && nearby[0]) {
          const hit = nearby[0].el
          return { ...action, x: hit.x, y: hit.y, label: action.label || hit.label }
        }
      }
      return undefined
    }
    const { element, ...rest } = action
    // A number Freedive never gave (made up) still has its label to go by; without one it is refused.
    const target = this.elementTable.resolve(element, onScreen) ?? namedControl(action.label, onScreen)
    if (!target) return null
    return { ...rest, x: target.x, y: target.y, label: target.label }
  }

  private async executeDriverAction(
    action: Action,
    ctx: DispatchContext,
    axTarget?: ScreenElement
  ): Promise<DispatchResult> {
    // Every path resolves a listed control first; its placeholder (0, 0) must never be clicked.
    if ('element' in action && action.element !== undefined) {
      return { ok: false, detail: `control #${action.element} was not resolved` }
    }
    const coordinate = isCoordinateAction(action)
    // Only the action right before counts; every path out of here leaves it unset unless this one clicked.
    const clickedBefore = this.justClicked
    this.justClicked = null
    const previousPointer = this.suppressPointerInput
    const previousKey = this.suppressKeyInput
    this.suppressPointerInput = coordinate
    this.suppressKeyInput = coordinate || action.type === 'type' || action.type === 'key'
    try {
      // Freefall `act/focus.py`: keys go to the app in front, never to Freedive.
      // Skip redundant refocusTarget() round-trips on consecutive key/type actions when
      // nothing moved focus since our previous verified refocus in this step.
      if ((action.type === 'type' || action.type === 'key') && !ctx.dryRun && this.deps.platform.refocusTarget && !this.background()) {
        if (!this.refocusedThisTurn) {
          if (!(await this.deps.platform.refocusTarget())) {
            return { ok: false, detail: 'Freedive was in front, so nothing was typed. Click the app first.' }
          }
          this.refocusedThisTurn = true
        }
      }
      // Stop pressed while the app came back to the front: send nothing (Freefall 0.3.0).
      if (ctx.signal?.aborted) return { ok: false, detail: 'Stopped' }
      // Direct native AXPress fast path: always in Background mode, and also in foreground Fast pacing
      // (0ms glide) when the grounded control supports AXPress and no modifiers are held (Opensky centerButton).
      const preferAxPress = this.background() || this.deps.settings().actionSpeed === 'fast'
      if (
        action.type === 'click' &&
        !ctx.dryRun &&
        preferAxPress &&
        !action.modifiers?.length &&
        axTarget?.axHandle &&
        axTarget.pressable &&
        this.deps.platform.pressElement
      ) {
        const pressed = await this.deps.platform.pressElement(axTarget.axHandle).catch(() => false)
        if (pressed) return { ok: true, detail: 'ax-press' }
      }
      // Expressive `type{element, clear, submit}` (Freefall): focus target field, optionally clear, type, optionally submit.
      if (action.type === 'type' && !ctx.dryRun) {
        if (axTarget) {
          const focused =
            axTarget.axHandle && this.deps.platform.focusElement
              ? await this.deps.platform.focusElement(axTarget.axHandle).catch(() => false)
              : false
          // "click #19, type into #19": the field was clicked a moment ago. A second click on the same spot would
          // be read as a double-click, which selects a word that the typing then replaces.
          const clickedAlready =
            clickedBefore !== null && Math.hypot(clickedBefore.x - axTarget.x, clickedBefore.y - axTarget.y) <= 8
          if (!focused && !clickedAlready) {
            const clickRes = await this.deps.platform.driver.execute(
              { type: 'click', x: axTarget.x, y: axTarget.y, label: axTarget.label },
              { glideMs: this.glideFor({ type: 'click', x: axTarget.x, y: axTarget.y }, ctx.display), ...ctx }
            )
            if (!clickRes.ok) return clickRes
          }
          if (ctx.signal?.aborted) return { ok: false, detail: 'Stopped' }
        }
        if (action.clear) {
          const mod = process.platform === 'darwin' ? 'cmd' : 'ctrl'
          await this.deps.platform.driver.execute({ type: 'key', keys: [mod, 'a'] }, ctx)
          await this.deps.platform.driver.execute({ type: 'key', keys: ['backspace'] }, ctx)
          if (ctx.signal?.aborted) return { ok: false, detail: 'Stopped' }
        }
      }
      const glideMs = this.glideFor(action, ctx.display)
      const result = await this.deps.platform.driver.execute(action, { glideMs, ...ctx })
      if (result.ok && action.type === 'click' && !action.modifiers?.length) this.justClicked = { x: action.x, y: action.y }
      if (result.ok && action.type === 'type' && action.submit && !ctx.dryRun && !ctx.signal?.aborted) {
        await this.deps.platform.driver.execute({ type: 'key', keys: ['enter'] }, ctx)
      }
      if (isMutatingAction(action)) {
        const combo = action.type === 'key' ? parseKeyCombo(action.keys) : null
        this.selectedAll = combo !== null && combo.hasModifier && combo.key === 'a'
        if (movesFocus(action)) this.refocusedThisTurn = false
      }
      return result
    } finally {
      if (this.suppressKeyInput) this.ownKeysUntil = this.now() + OWN_KEYS_SETTLE_MS
      this.suppressPointerInput = previousPointer
      this.suppressKeyInput = previousKey
      // Own synthetic movement/keys are not user takeover; measure the next
      // user movement from where the agent left the pointer.
      this.anchorDetectorToCurrentPointer()
    }
  }

  private emit(event: EngineEvent): void {
    if (event.type === 'transcript' && event.role === 'assistant' && event.final) this.lastSaid = event.text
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
    postCheck?: 'verified' | 'unverified',
    explicitDetailKey?: string
  ): void {
    const detailKey =
      explicitDetailKey ??
      (detail === 'Dry run: input not injected'
        ? 'session.dryRunNotInjected'
        : detail === 'Recorded by dry-run driver'
          ? 'session.dryRunRecorded'
          : undefined)
    if (status === 'done' && mode === 'drive') {
      if (this.ran?.seq !== this.userTextSeq) this.ran = { seq: this.userTextSeq, at: this.now(), actions: [], failed: false }
      if (this.ran.actions.length < 40) this.ran.actions.push(action)
    }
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

  private emitPointer(
    sessionId: string,
    turnId: string,
    actionId: string,
    action: Action,
    mode: ExecutionMode
  ): void {
    const target = pointerTargetFor(action)
    // In the background the target window may be hidden: a pointer would land on the app in front.
    if (!target || this.background()) return
    this.emit({
      type: 'pointer',
      sessionId,
      turnId,
      actionId,
      x: target.x,
      y: target.y,
      kind: target.kind,
      // The overlay pointer arrives with the real one (Skydive "Mouse speed").
      ...(target.click ? { click: true, glideMs: this.glideFor(action, this.lastDisplay ?? DEFAULT_DISPLAY) } : {}),
      // Rehearsal shows where it would act; the real pointer does not move.
      ...(mode === 'dry-run' ? { rehearsal: true } : {}),
      at: this.now()
    })
  }

  /**
   * How long the pointer glides to this click: like a hand, longer for a longer way (pointer-path.ts),
   * up to the action speed's budget. Where the pointer is cannot be read: the budget.
   */
  private glideFor(action: Action, display: DisplaySnapshot): number {
    const budget = CLICK_GLIDE_MS[this.deps.settings().actionSpeed] ?? 0
    const target = pointerTargetFor(action)
    if (!budget || !target?.click) return budget
    const from = this.deps.platform.driver.pointerPosition?.() ?? null
    if (!from) return budget
    const to = normalizedToDip(target.x, target.y, display)
    return glideDuration(Math.hypot(to.x - from.x, to.y - from.y), budget)
  }

  private async checkInstalledApp(
    query: string
  ): Promise<{ ok: true } | OpenAppCheckFailure> {
    const trimmed = query.trim()
    if (!trimmed || isLikelyUrlOrDomain(trimmed) || standardFolder(trimmed)) return { ok: true }
    const driver = this.deps.platform.driver as InputDriver & {
      resolveApp?: (value: string) => Promise<AppResolution> | AppResolution
    }
    if (!this.deps.platform.resolveApp && !driver.resolveApp) return { ok: true }
    let resolution: AppResolution
    try {
      resolution = this.deps.platform.resolveApp
        ? await this.deps.platform.resolveApp(trimmed)
        : await driver.resolveApp!(trimmed)
    } catch {
      return { ok: true }
    }
    if (resolution.ok) return { ok: true }
    return {
      ok: false,
      reason: resolution.reason === 'ambiguous' ? 'app-ambiguous' : 'app-not-found',
      candidates: resolution.candidates.slice(0, 5)
    }
  }

  private pushOpenAppFeedback(query: string, failure: OpenAppCheckFailure): void {
    const candidates = failure.candidates.join(', ')
    if (failure.reason === 'app-ambiguous') {
      this.pushFeedback(
        `Multiple installed apps match "${query}": ${candidates}. Choose one or ask the user.`
      )
      return
    }
    if (candidates) {
      this.pushFeedback(
        `No installed app matches "${query}". Closest installed apps: ${candidates}. Choose one or ask the user.`
      )
      return
    }
    this.pushFeedback(
      `No installed app matches "${query}". Do not guess; ask the user or specify an installed app.`
    )
  }

  /**
   * Freedive's own interactive surfaces (HUD capsule/approval slot, Quick
   * Panel, main window) must never be hit by synthetic coordinates. This guard
   * runs before approval so no approval mode or remembered scope can bypass it.
   */
  private async ownUiHit(action: Action): Promise<{ x: number; y: number } | null> {
    const ownUiRects = this.deps.platform.ownUiRects
    if (!ownUiRects) return null
    const points = coordinateGuardPoints(action)
    if (points.length === 0) return null
    let rects: Bounds[]
    try {
      rects = await ownUiRects()
    } catch {
      return null
    }
    if (!Array.isArray(rects) || rects.length === 0) return null
    const display = this.lastDisplay ?? DEFAULT_DISPLAY
    const geometry = { bounds: display.bounds, scaleFactor: display.scaleFactor }
    return points.map((point) => resolveActionPoint(point, geometry, 'dip')).find((point) => hitsOwnUi(point, rects)) ?? null
  }

  /**
   * After an own-UI skip. Like Skydive's movable session window, the panel
   * steps aside when it covers the target, so the next look sees what was
   * under it; nothing is ever clicked blind.
   */
  private async ownUiFeedback(hit: { x: number; y: number }): Promise<string> {
    const moved = await Promise.resolve(this.deps.platform.movePanelAside?.(hit)).catch(() => false)
    return moved
      ? "Freedive moved its panel out of the way; look again and aim at what was under it."
      : "That point is on Freedive's own controls; choose a point in the app window."
  }

  private sensitiveTitleActive(appOverride?: { name: string; title?: string } | null): boolean {
    try {
      const app = appOverride !== undefined ? appOverride : this.deps.platform.activeApp?.()
      return isSensitiveWindowTitle(app?.title) || isSystemAuthApp(app)
    } catch {
      return false
    }
  }

  /**
   * After opening an app with more to do in it, wait (up to ~2 s) until it is the app in front: the next
   * step's screenshot, control list and typing are for it, not the app it left. It counts as in front when the
   * front app has its name, or the front app changed since before the open (a process name that differs
   * from the app's, "Code" for "Visual Studio Code").
   */
  private async waitForFrontApp(app: string, before: string | undefined, signal: AbortSignal): Promise<boolean> {
    const query = app.trim()
    if (!query || isLikelyUrlOrDomain(query) || standardFolder(query) || this.deps.platform.inBackground?.() === true) return true
    const names = [query.toLowerCase()]
    try {
      const resolution = await this.deps.platform.resolveApp?.(query)
      if (resolution?.ok) names.push(resolution.app.name.toLowerCase())
    } catch {
      // the name said is enough
    }
    const was = before?.trim().toLowerCase()
    for (let poll = 0; poll < FRONT_APP_POLLS && !signal.aborted; poll += 1) {
      const front = (await this.freshActiveApp())?.name?.trim().toLowerCase()
      if (front && (names.some((name) => front === name || front.includes(name) || name.includes(front)) || (was !== undefined && front !== was))) return true
      await this.sleep(FRONT_APP_POLL_MS, signal)
    }
    return false
  }

  /**
   * A workflow's "wait for Send": look at the controls every 150 ms for up to 4 s until one has that name
   * (Opensky `wait for`). With no control list on this platform there is nothing to wait on.
   */
  private async waitForControl(label: string, signal: AbortSignal): Promise<boolean> {
    const platform = this.deps.platform
    if (!platform.refreshElements && !platform.visibleElements) return true
    const want = label.toLowerCase().replace(/\s+/g, ' ').trim()
    const deadline = this.now() + WAIT_FOR_CONTROL_MS
    for (;;) {
      const bounds = this.lastDisplay?.bounds
      const elements = platform.refreshElements
        ? await platform.refreshElements(bounds).catch(() => null)
        : (platform.visibleElements?.(bounds) ?? null)
      if (signal.aborted) return false
      if (elements?.some((el) => el.label.toLowerCase().replace(/\s+/g, ' ').trim().includes(want))) return true
      if (this.now() >= deadline) return false
      await this.sleep(WAIT_FOR_CONTROL_POLL_MS, signal)
    }
  }

  /** Live active-app probe (<5ms via `freedive-ax`) to prevent stale activeApp() TOCTOU on security checks. */
  private async freshActiveApp(): Promise<{ name: string; title?: string } | null> {
    if (this.deps.platform.refreshActiveApp) {
      try {
        return await this.deps.platform.refreshActiveApp()
      } catch {
        // fall back to cached activeApp
      }
    }
    try {
      return this.deps.platform.activeApp?.() ?? null
    } catch {
      return null
    }
  }

  private consumeChangedBox(): NormalizedRect | null {
    const box = this.lastChangedBox
    this.lastChangedBox = null
    return box
  }

  private async diffFrames(
    before: ObservedFrame,
    after: ObservedFrame,
    point?: { x: number; y: number }
  ): Promise<FrameDiff | null> {
    // Frames from different displays are never comparable; a missing diff must
    // not be read as "no change" for cross-display evidence.
    if (before.display.id !== after.display.id) return null
    const diff = this.deps.frames.diffFrames
    if (!diff) return null
    try {
      const result = await diff.call(this.deps.frames, before, after, point)
      if (result?.changedBox) this.lastChangedBox = result.changedBox
      return result
    } catch {
      return null
    }
  }

  /** Cached on-device control-name lookup (max 64 entries, 10s negative cache) to avoid redundant 350–1500ms helper calls. */
  private async lookupControlNames(name: string): Promise<readonly string[]> {
    const fn = this.deps.controlNames
    if (!fn) return []
    const key = name.trim().toLowerCase()
    if (!key) return []
    const now = this.now()
    const cached = this.controlNamesCache.get(key)
    if (cached !== undefined && (cached.names.length > 0 || now - cached.at < 10_000)) {
      return cached.names
    }
    const names = await fn(name).catch(() => [] as string[])
    this.controlNamesCache.set(key, { names, at: now })
    if (this.controlNamesCache.size > 64) {
      const oldest = this.controlNamesCache.keys().next().value
      if (oldest !== undefined) this.controlNamesCache.delete(oldest)
    }
    return names
  }

  /** Lazily JPEG-encodes a `diffOnly` frame before sending it to a planner or Realtime tool response. */
  private ensureEncodedFrame(frame: ObservedFrame | null): ObservedFrame | null {
    if (!frame || frame.dataBase64) return frame
    return this.deps.frames.encodeFrame ? this.deps.frames.encodeFrame(frame) : frame
  }

  /** True when a change box is tiny (<2% screen area) and overlaps the prior tiny animated region (Freefall _already_changing). */
  private isTinyRepeatedChange(prev: NormalizedRect | null, curr: NormalizedRect | null): boolean {
    if (!curr) return false
    const area = curr.width * curr.height
    if (area >= 20_000) return false
    if (!prev) return false
    const margin = 16
    return (
      curr.x >= prev.x - margin &&
      curr.y >= prev.y - margin &&
      curr.x + curr.width <= prev.x + prev.width + margin &&
      curr.y + curr.height <= prev.y + prev.height + margin
    )
  }

  /** The screen for the next step: once it differs from the last look, looked at again until it stops changing. */
  private async settledSnapshot(
    previous: ObservedFrame | null,
    signal: AbortSignal,
    maxLooks = SETTLE_LOOKS
  ): Promise<ObservedFrame | null> {
    let frame = await this.safeSnapshot({ fresh: true, diffOnly: true })
    let lastTinyBox: NormalizedRect | null = null
    for (let look = 0; look < maxLooks && previous && frame && !signal.aborted; look += 1) {
      const diff = await this.diffFrames(previous, frame, undefined)
      if (diff !== null) {
        if (!isFrameChanged(diff)) break
        const box = diff.changedBox ?? null
        if (this.isTinyRepeatedChange(lastTinyBox, box)) break
        lastTinyBox = box && box.width * box.height < 20_000 ? box : null
      } else if (!(await this.frameChanged(previous, frame, null))) {
        break
      }
      await this.sleep(SETTLE_LOOK_MS, signal)
      previous = frame
      frame = await this.safeSnapshot({ fresh: true, diffOnly: true })
    }
    return this.ensureEncodedFrame(frame)
  }

  private async safeSnapshot(options?: SnapshotOptions): Promise<ObservedFrame | null> {
    try {
      const frame = await this.deps.frames.snapshot(options)
      if (frame) this.lastDisplay = frame.display
      return frame
    } catch {
      return null
    }
  }

  /** Dates the history entries written just now. */
  private stampHistory(): void {
    const now = this.now()
    for (const entry of this.history) if (!this.historyAt.has(entry)) this.historyAt.set(entry, now)
  }

  /** A request from more than half an hour ago is no longer context: "that one" means something on screen now. */
  private forgetOldHistory(): void {
    const now = this.now()
    this.history = this.history.filter((entry) => now - (this.historyAt.get(entry) ?? now) <= HISTORY_TTL_MS)
  }

  private activeAppName(): string | undefined {
    try {
      return this.deps.platform.activeApp?.()?.name
    } catch {
      return undefined
    }
  }

  private activeAppSignature(appOverride?: { name: string; title?: string } | null): string | null {
    try {
      const app = appOverride !== undefined ? appOverride : this.deps.platform.activeApp?.()
      if (!app?.name || SELF_EXCLUDED_APPS.has(app.name.trim().toLowerCase())) return null
      return `${app.name.trim().toLowerCase()}|${(app.title ?? '').trim()}`
    } catch {
      return null
    }
  }

  /** True when the target patch changed since the reference frame (Freefall stale()). */
  private async isTargetStale(
    reference: ObservedFrame,
    latest: ObservedFrame,
    point: { x: number; y: number },
    force = false
  ): Promise<boolean> {
    if (!force && this.now() - reference.capturedAt <= STALE_FRAME_AGE_MS) return false
    if (reference === latest) return false
    if (
      reference.display.id !== latest.display.id ||
      reference.width !== latest.width ||
      reference.height !== latest.height
    ) {
      return true
    }
    if (reference.dataBase64 && reference.dataBase64 === latest.dataBase64) return false
    const diff = await this.diffFrames(reference, latest, point)
    return isStalePatch(diff)
  }

  private async frameChanged(
    before: ObservedFrame,
    after: ObservedFrame | null,
    point: { x: number; y: number } | null,
    allowWholeFrameFallback = false
  ): Promise<boolean> {
    if (!after) return false
    if (
      before.display.id !== after.display.id ||
      before.width !== after.width ||
      before.height !== after.height
    ) {
      return true
    }
    if (before.dataBase64 && before.dataBase64 === after.dataBase64) return false
    const diff = await this.diffFrames(before, after, point ?? undefined)
    if (!diff) return false
    if (!point) return isFrameChanged(diff)
    if (hasVisiblePatchChange(diff)) return true
    // For post-check after clicks/drags, a visible change elsewhere on screen
    // (opening a modal, navigating, focusing another pane) also confirms the action.
    if (allowWholeFrameFallback && (diff.frameScore !== undefined || diff.frameChangedRatio !== undefined)) {
      return isFrameChanged({
        score: diff.frameScore ?? 0,
        changedRatio: diff.frameChangedRatio ?? 0
      })
    }
    return false
  }

  /** Where to look for a vertical scroll's motion: its own point, else the real pointer (a local "scroll down"). */
  private scrollCheckPoint(
    action: Action,
    point: { x: number; y: number } | null,
    frame: ObservedFrame
  ): ScrollAt | null {
    if (action.type !== 'scroll' || (action.direction !== 'up' && action.direction !== 'down')) return null
    if (!this.deps.frames.scrollMotion) return null
    const own = action.x !== undefined && action.y !== undefined ? normalizedPointerPoint(action.x, action.y) : null
    const at = point ?? own ?? pointerOn(this.deps.platform.driver.pointerPosition?.(), frame.display).userPointer
    return at ? { x: at.x, y: at.y, dy: action.direction === 'down' ? 1 : -1 } : null
  }

  private async scrollMotionOf(before: ObservedFrame, after: ObservedFrame, at: ScrollAt): Promise<ScrollMotion> {
    const check = this.deps.frames.scrollMotion
    if (!check || before.display.id !== after.display.id) return 'unknown'
    try {
      return await check.call(this.deps.frames, before, after, at)
    } catch {
      return 'unknown'
    }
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
    return [...this.sessionApproved]
  }

  get egressSummary(): ReturnType<EgressTracker['summary']> | undefined {
    if (!this.egress || !this.sessionId) return undefined
    return this.egress.summary(this.sessionId)
  }

  /** Record audio seconds sent to a realtime provider (no content is stored). */
  recordAudioEgress(providerId: string, seconds: number): void {
    this.egress?.recordAudio(providerId, seconds)
  }

  /** Record token & prompt-cache usage from a realtime session into egress & budget. */
  recordExternalTokens(usage: ProviderUsage | undefined): void {
    if (!usage) return
    this.egress?.recordTokens(usage)
    this.budget?.recordTokens(usage)
  }

  async startSession(input: { mode?: ExecutionMode } = {}): Promise<string> {
    // Starting a new session cancels anything still running in the old one. The one-click question about
    // the words being spoken now stays: the first request of a session opens it (still matched by words,
    // controls and a 3 s freshness).
    this.dropPlanPrefetch()
    this.epoch += 1
    if (this.earlyPick) this.earlyPick.epoch = this.epoch
    this.discardEarlyStartSilent()
    this.clearPendingTurn()
    this.activeTurn = undefined
    this.abort.abort()
    this.abort = new AbortController()
    if (this.pendingApproval) {
      this.settleApproval({ requestId: this.pendingApproval.request.id, allow: false }, false)
    }
    const sessionId = this.newId('session')
    this.sessionId = sessionId
    this.sessionApproved = new Set()
    this.sessionApps = new Set()
    this.sessionDomains = new Set()
    this.sessionRequestText = ''
    this.history = []
    this.lastSaid = ''
    this.lastScroll = null
    this.numbered = null
    this.elementTable.reset()
    this.guardPrevious = []
    this.guardStreak = 0
    this.turnFeedback = []
    this.lastBudgetLevel = 'ok'
    const startedAt = this.now()
    this.egress = new EgressTracker(startedAt)
    const settings = this.deps.settings()
    // Background mode: the window in front now is the one this session works in.
    await this.deps.platform.lockTarget?.(settings.backgroundMode === true)
    this.budget = new SessionBudget(
      {
        maxSessionMs: Math.round(settings.sessionBudgetMinutes * 60000),
        warnAtPercent: settings.warnAtPercent,
        ...(typeof settings.maxFramesPerSession === 'number' && settings.maxFramesPerSession > 0
          ? { maxFrames: settings.maxFramesPerSession }
          : {}),
        ...(typeof settings.maxRequestsPerSession === 'number' && settings.maxRequestsPerSession > 0
          ? { maxRequests: settings.maxRequestsPerSession }
          : {})
      },
      startedAt,
      () => this.now()
    )
    this.detector.reset()
    this.recentTyped = null
    this.phase = 'idle'
    this.emit({ type: 'session.state', sessionId, state: 'idle', at: startedAt })
    void input
    return sessionId
  }

  async sendText(text: string): Promise<void> {
    await this.dispatchUserText(text)
  }

  /** Mid-turn correction: abort/replan instead of rejecting with turn-in-progress. */
  async steer(text: string): Promise<void> {
    await this.dispatchUserText(text)
  }

  /** Dictation mode: on until "stop dictation"; 'first' types its first sentence with no space before it. */
  private dictating: 'first' | 'next' | undefined

  /** True while spoken dictation mode is active (keeps mic open across sentences). */
  get inDictation(): boolean {
    return this.dictating !== undefined
  }

  /** When Freedive last drew on screen, for "clear that". */
  private lastMarkAt = -Infinity
  /** The marks the last turn drew, so "make it red" can draw them again. */
  private lastMarks: { turnId: string | undefined; marks: Annotation[] } = { turnId: undefined, marks: [] }

  /** The last request sent to a turn, for "save that as routine …". */
  private lastRequest: string | undefined
  /** How the last turn ended (a saved workflow moves to its next step only after one that did not fail). */
  private lastTurnEnd: { verification: SessionDoneVerification; failed: boolean } | undefined
  /** Counts what the person says, so a workflow stops stepping once they say something new. */
  private userTextSeq = 0

  /** Freedive drew on screen within the last minute: "clear that" and "make it red" are about those marks. */
  get marksOnScreen(): boolean {
    return this.now() - this.lastMarkAt < MARKS_CLEAR_MS
  }

  /**
   * "open the safety settings" names exactly one control listed now: the request is complete, so speech may end
   * at the short pause instead of 0.9 s (Opensky ends a complete command at 260 ms). Uses the list read while
   * the user spoke; the turn reads it again before clicking.
   */
  wordPickReady(text: string): boolean {
    const settings = this.deps.settings()
    if (!settings.localCommands || browserCommand(text) !== undefined || !wordPickRequest(text) || this.sensitiveTitleActive()) return false
    if (matchExcludedApp(this.deps.platform.activeApp?.() ?? null, settings.excludedApps)) return false
    const bounds = this.lastDisplay?.bounds
    if (!bounds) return false
    return wordPick(text, this.deps.platform.visibleElements?.(bounds)) !== undefined
  }

  private async dispatchUserText(text: string): Promise<void> {
    const trimmed = text.trim()
    if (!trimmed) return
    this.userTextSeq += 1
    // A request after the session's time is spent starts a fresh session at once (Skydive ends a session at
    // its limit; the next request is a new one) instead of failing first and needing to be said again.
    // The conversation carries over, so "open it again" still knows what "it" is.
    if (!this.sessionId || this.lastBudgetLevel === 'exceeded' || this.budget?.evaluate().level === 'exceeded') {
      const carried = this.sessionId ? this.history : []
      await this.startSession()
      this.history = carried
    }
    const sessionId = this.sessionId
    if (!sessionId) return
    // "browser click Next": the separate browser window, never a model, a workflow or the history (Opensky).
    // Dictation types every sentence as said, these words included.
    const browser = this.dictating ? undefined : browserCommand(trimmed)
    this.emit({
      type: 'transcript',
      sessionId,
      role: 'user',
      text: browser ? browserSaid(browser) : trimmed,
      final: true,
      at: this.now()
    })
    if (browser) {
      await this.runBrowserCommand(browser, sessionId)
      return
    }
    // Dictation mode: every sentence is typed as said, until "stop dictation".
    const dictation = this.deps.settings().localCommands ? dictationSwitch(trimmed) : null
    if (dictation) {
      this.dictating = dictation.on ? 'first' : undefined
      this.emit({ type: 'dictation', sessionId, on: dictation.on, at: this.now() })
      this.emit({ type: 'transcript', sessionId, role: 'assistant', text: dictation.reply, final: true, at: this.now() })
      return
    }
    if (this.dictating) {
      const typed = dictationRequest(trimmed, this.dictating === 'first')
      this.dictating = 'next'
      await (this.turnLoop || this.turnRunning || this.activeTurn || this.pendingTurn ? this.enqueueSteer(typed) : this.submitTurn(typed, []))
      return
    }
    // "Clear that" right after Freedive drew something, or "hide numbers": the new sentence already
    // cleared the screen, so nothing is sent, and "click 3" no longer points at a number that is gone.
    const recentMarks = this.marksOnScreen
    if (this.deps.settings().localCommands && (asksToHideNumbers(trimmed) || (recentMarks && asksToClearMarks(trimmed)))) {
      this.lastMarkAt = -Infinity
      this.numbered = null
      return
    }
    // "Make it red" right after a mark: the new sentence cleared it, so it comes back in that color, at once.
    const color = recentMarks && this.deps.settings().localCommands ? markColorRequest(trimmed) : undefined
    if (color && this.lastMarks.marks.length > 0) {
      this.lastMarkAt = this.now()
      this.lastMarks.marks = this.lastMarks.marks.map((mark) => ({ ...mark, color }))
      for (const annotation of this.lastMarks.marks) this.emit({ type: 'annotation', sessionId, annotation, at: this.now() })
      return
    }
    // Paused because you took over: "keep going" hands back, as the button does.
    if (this.phase === 'paused' && this.interrupted && asksToContinue(trimmed)) {
      await this.resume()
      return
    }
    // Skydive's Memory: "remember that …" (or a routine, "when I say …"), plus hands-free list & forget.
    const remember = this.deps.remember
    const local = this.deps.settings().localCommands
    const memoryList = local ? asksMemoryList(trimmed) : null
    if (memoryList) {
      const saved = withMemory({ memory: this.deps.settings().memory }).split('\n').filter(Boolean)
      const reply =
        saved.length === 0
          ? memoryList.lang === 'ko'
            ? '기억해 둔 메모가 아직 없어요.'
            : 'I don’t have any saved notes yet.'
          : saved.join('; ')
      this.emit({ type: 'transcript', sessionId, role: 'assistant', text: reply, final: true, at: this.now() })
      return
    }
    const forgetReq = local && this.deps.forget ? parseForget(trimmed) : null
    if (forgetReq && this.deps.forget) {
      const removed = this.deps.forget(forgetReq.query)
      const reply =
        removed > 0
          ? forgetReq.lang === 'ko'
            ? `관련 기억 ${removed}개를 잊었어요.`
            : `Forgot ${removed} note${removed === 1 ? '' : 's'} matching “${forgetReq.query}”.`
          : forgetReq.lang === 'ko'
            ? `“${forgetReq.query}”와 일치하는 기억을 찾지 못했어요.`
            : `No saved note matched “${forgetReq.query}”.`
      this.emit({ type: 'transcript', sessionId, role: 'assistant', text: reply, final: true, at: this.now() })
      return
    }
    const memory = remember && local ? (parseSaveLast(trimmed, this.lastRequest) ?? parseRoutine(trimmed) ?? parseRemember(trimmed)) : null
    if (remember && memory) {
      const text = remember(memory.note) ? memory.saved : memory.full
      this.emit({ type: 'transcript', sessionId, role: 'assistant', text, final: true, at: this.now() })
      return
    }
    // "Go faster" / "slow down" changes the pacing at once, mid-task included.
    const pace = local && this.deps.setActionSpeed ? paceRequest(trimmed, this.deps.settings().actionSpeed) : null
    if (pace) {
      this.deps.setActionSpeed?.(pace.speed)
      this.emit({ type: 'transcript', sessionId, role: 'assistant', text: pace.reply, final: true, at: this.now() })
      return
    }
    // "What did you say?" gets the last reply again, at once; a task in progress carries on.
    if (this.lastSaid && this.deps.settings().localCommands && asksToRepeat(trimmed)) {
      const said = this.lastSaid
      this.emit({ type: 'transcript', sessionId, role: 'assistant', text: said, final: true, at: this.now() })
      if (this.deps.settings().ttsEnabled) void this.say(said, this.abort.signal)
      return
    }
    // Parameterized saved workflows ("save workflow ...", "run workflow ...", "list/delete workflow").
    let workflowGoal: string | undefined
    let workflowRun: { name: string; steps: string[] } | undefined
    if (local) {
      this.workflows.loadFromNotes(this.deps.settings().memory)
      const wfCmd = parseWorkflowCommand(trimmed)
      if (wfCmd) {
        if (wfCmd.kind === 'save' && wfCmd.steps.some((step) => browserCommand(step) !== undefined)) {
          this.emit({ type: 'transcript', sessionId, role: 'assistant', text: BROWSER_ONLY_SAID, final: true, at: this.now() })
          return
        }
        if (wfCmd.kind === 'save') {
          const saved = this.workflows.save(wfCmd.name, wfCmd.steps)
          if (saved) this.deps.remember?.(workflowToNote(saved))
          const reply = saved ? wfCmd.replySaved : wfCmd.replyFull
          this.emit({ type: 'transcript', sessionId, role: 'assistant', text: reply, final: true, at: this.now() })
          return
        }
        if (wfCmd.kind === 'learn') {
          const ko = wfCmd.lang === 'ko'
          const ran = this.ran && this.now() - this.ran.at <= HISTORY_TTL_MS ? this.ran : undefined
          const learned = ran && !ran.failed ? learnWorkflowSteps(ran.actions) : undefined
          let reply: string
          if (!ran) {
            reply = ko ? '저장할 방금 한 일이 없어요. 먼저 한 번 해 주세요.' : 'There is nothing I just did to save. Do it once first.'
          } else if (ran.failed) {
            reply = ko ? '방금 일은 끝까지 되지 않아 저장하지 않았어요.' : 'The last task did not finish, so I did not save it.'
          } else if (!learned?.ok) {
            const why = learned && !learned.ok ? learned.reason : ''
            reply = ko ? `워크플로우로 저장할 수 없어요(${why}).` : `I can't save that as a workflow (${why}).`
          } else {
            const saved = this.workflows.save(wfCmd.name, learned.steps)
            if (saved) this.deps.remember?.(workflowToNote(saved))
            const needs = learned.params.length > 0 ? learned.params.map((p) => `${p}=…`).join(' ') : ''
            reply = !saved
              ? ko
                ? `워크플로우가 가득 찼어요(최대 ${MAX_WORKFLOWS}개). 먼저 하나를 삭제해 주세요.`
                : `Workflow list is full (max ${MAX_WORKFLOWS}). Delete one first.`
              : ko
                ? `워크플로우 “${saved.name}”(${learned.steps.length}단계)을 저장했어요: ${learned.steps.join(' → ')}.${needs ? ` 입력한 글은 저장하지 않았어요. “${saved.name} 워크플로우 실행 ${needs}”로 실행하세요.` : ''}`
                : `Saved workflow “${saved.name}” (${learned.steps.length} step${learned.steps.length === 1 ? '' : 's'}): ${learned.steps.join(' → ')}.${needs ? ` What was typed is not saved: run it with “run workflow ${saved.name} with ${needs}”.` : ''}`
          }
          this.emit({ type: 'transcript', sessionId, role: 'assistant', text: reply, final: true, at: this.now() })
          return
        }
        if (wfCmd.kind === 'list') {
          const all = this.workflows.list()
          const reply =
            all.length === 0
              ? wfCmd.lang === 'ko'
                ? '저장된 워크플로우가 아직 없어요.'
                : 'No saved workflows yet.'
              : all
                  .map((w) =>
                    w.params.length > 0
                      ? `${w.name} (${w.params.join(', ')})`
                      : `${w.name} (${w.steps.length} steps)`
                  )
                  .join(', ')
          this.emit({ type: 'transcript', sessionId, role: 'assistant', text: reply, final: true, at: this.now() })
          return
        }
        if (wfCmd.kind === 'delete') {
          const deleted = this.workflows.delete(wfCmd.name)
          const deletedNote = this.deps.forgetWorkflow?.(wfCmd.name) ?? false
          const removed = deleted || deletedNote
          const reply = removed
            ? wfCmd.lang === 'ko'
              ? `워크플로우 “${wfCmd.name}”을 삭제했어요.`
              : `Deleted workflow “${wfCmd.name}”.`
            : wfCmd.lang === 'ko'
              ? `워크플로우 “${wfCmd.name}”을 찾지 못했어요.`
              : `Workflow “${wfCmd.name}” was not found.`
          this.emit({ type: 'transcript', sessionId, role: 'assistant', text: reply, final: true, at: this.now() })
          return
        }
        if (wfCmd.kind === 'run') {
          const def = this.workflows.get(wfCmd.name)
          if (!def) {
            this.emit({
              type: 'transcript',
              sessionId,
              role: 'assistant',
              text: `Workflow “${wfCmd.name}” was not found.`,
              final: true,
              at: this.now()
            })
            return
          }
          const bindings =
            Object.keys(wfCmd.bindings).length > 0
              ? wfCmd.bindings
              : parseWorkflowBindings(wfCmd.rawArgs, def.params)
          const compiled = compileWorkflow(def, bindings)
          if (!compiled.ok) {
            this.emit({
              type: 'transcript',
              sessionId,
              role: 'assistant',
              text: `Workflow “${def.name}” needs: ${compiled.missing.join(', ')}.`,
              final: true,
              at: this.now()
            })
            return
          }
          workflowGoal = compiled.goal
          workflowRun = { name: def.name, steps: compiled.steps }
        }
      }
    }
    // A routine's phrase runs what was saved with it.
    const request = workflowGoal ?? ((local && routineFor(this.deps.settings().memory ?? [], trimmed)) || trimmed)
    this.lastRequest = request
    if (this.turnLoop || this.turnRunning || this.activeTurn || this.pendingTurn) {
      await this.enqueueSteer(request)
      return
    }
    if (workflowRun) {
      await this.replayWorkflow(sessionId, workflowRun.name, workflowRun.steps)
      return
    }
    await this.submitTurn(request, [])
  }

  /**
   * Runs a saved workflow a step at a time: a step Freedive does on its own (open an app, a search, a key, a
   * named control on screen) runs at once with no model, and the first step that needs the model hands it
   * that step and the rest as one goal (Freefall replays a routine and gives the planner the rest on a miss;
   * Opensky replays saved steps). Every step still goes through the same turn, so safety and approvals apply.
   * A failed step, a refusal, or anything new the person says ends the replay.
   */
  private async replayWorkflow(sessionId: string, name: string, steps: readonly string[]): Promise<void> {
    const seq = this.userTextSeq
    const say = (text: string) => this.emit({ type: 'transcript', sessionId, role: 'assistant', text, final: true, at: this.now() })
    if (steps.some((step) => browserCommand(step) !== undefined)) {
      say(BROWSER_ONLY_SAID)
      return
    }
    for (let index = 0; index < steps.length; index += 1) {
      const step = steps[index] as string
      const awaited = parseWaitFor(step)
      if (awaited !== undefined) {
        const seen = await this.waitForControl(awaited, this.abort.signal)
        if (this.userTextSeq !== seq || this.sessionId !== sessionId) return
        if (!seen) {
          say(`Workflow “${name}” stopped at step ${index + 1}: “${awaited}” did not appear.`)
          return
        }
        continue
      }
      const local = await this.runsLocally(step)
      if (!local) {
        if (this.userTextSeq !== seq || this.sessionId !== sessionId) return
        // The model gets the steps up to the next one Freedive surely does itself ("open Mail", "press cmd+n"):
        // that one and what follows go back to replay with no model (Opensky replays step by step).
        let end = index + 1
        while (end < steps.length && !(await this.runsLocally(steps[end] as string, { screen: false }))) end += 1
        const part = steps.slice(index, end).map((text, offset) => `${index + offset + 1}. ${text}`).join(' ')
        const done = `Continue saved workflow "${name}"; steps 1-${index} are already done.`
        const goal =
          end === steps.length
            ? index === 0
              ? `Run saved workflow "${name}" in order: ${part}`
              : `${done} Now do in order: ${part}`
            : `${index === 0 ? `Run saved workflow "${name}".` : done} Now do only ${end - index === 1 ? 'step' : 'steps'} ${part}, then stop: Freedive does step ${end + 1} and on.`
        this.lastTurnEnd = undefined
        this.lastRequest = goal
        await this.submitTurn(goal, [])
        if (end === steps.length) return
        if (this.userTextSeq !== seq || this.sessionId !== sessionId) return
        const handed = this.lastTurnEnd as { verification: SessionDoneVerification; failed: boolean } | undefined
        if (!handed || handed.failed || handed.verification === 'stopped') {
          if (handed) say(`Workflow “${name}” stopped at step ${index + 1}: ${step}`)
          return
        }
        index = end - 1
        continue
      }
      if (this.userTextSeq !== seq || this.sessionId !== sessionId) return
      this.lastTurnEnd = undefined
      this.lastRequest = step
      const frontBefore = local.opens && index + 1 < steps.length ? (await this.freshActiveApp())?.name : undefined
      await this.submitTurn(step, [])
      if (this.userTextSeq !== seq || this.sessionId !== sessionId) return
      const end = this.lastTurnEnd as { verification: SessionDoneVerification; failed: boolean } | undefined
      if (!end || end.failed || end.verification === 'stopped') {
        // Stopped, cut short or refused: the next steps are not done on a screen that is not what they expect.
        if (end) say(`Workflow “${name}” stopped at step ${index + 1}: ${step}`)
        return
      }
      // "open Slack" then "type …": the typing waits until Slack is in front.
      if (local.opens && index + 1 < steps.length) await this.waitForFrontApp(local.opens, frontBefore, this.abort.signal)
      if (this.userTextSeq !== seq || this.sessionId !== sessionId) return
    }
    say(`Workflow “${name}” done (${steps.length} step${steps.length === 1 ? '' : 's'}).`)
  }

  /**
   * Said words that never reach the model as they are: a workflow command, a memory command, or a routine's
   * phrase (it runs what was saved with it). Planning them ahead was a wasted call, and on a one-session CLI
   * brain it held the brain the real request was about to need.
   */
  private answeredBeforeTurn(text: string): boolean {
    const settings = this.deps.settings()
    if (!settings.localCommands) return false
    return Boolean(
      parseWorkflowCommand(text) ||
        asksMemoryList(text) ||
        parseForget(text) ||
        parseRoutine(text) ||
        parseRemember(text) ||
        routineFor(settings.memory ?? [], text)
    )
  }

  /** Whether Freedive does this request on its own, with no model: the same checks the turn makes first. */
  private async runsLocally(text: string, options: { screen?: boolean } = {}): Promise<{ opens?: string } | null> {
    if (parseWaitFor(text) !== undefined) return {}
    const settings = this.deps.settings()
    if (!settings.localCommands) return null
    const context = { now: this.now(), platform: process.platform, lastScroll: this.lastScroll, ...this.screenContext() }
    const local = parseLocalCommand(text, context)
    if (local) {
      let opens: string | undefined
      for (const action of local.actions) {
        if (action.type !== 'open-app') continue
        if (!(await this.checkInstalledApp(action.app)).ok) return null
        opens ??= action.app
      }
      return opens ? { opens } : {}
    }
    const compound = settings.mode === 'drive' ? parseLaunchFirst(text) : null
    if (compound) {
      if (!(await this.checkInstalledApp(compound.app)).ok) return null
      return parseLocalCommand(compound.rest, { ...context, frontApp: compound.app }) !== null ? { opens: compound.app } : null
    }
    // A control picked by name depends on the screen at that moment; ahead of time only fixed commands count.
    return options.screen !== false && this.wordPickReady(text) ? {} : null
  }

  /**
   * Executes a pre-planned action bundle received directly from a live Realtime
   * voice session (`act` tool call) through the full SafetyPolicy, approval,
   * own-UI, refocus, post-check, and tool-result pipeline — eliminating the
   * duplicate local STT -> text -> second-LLM roundtrip.
   */
  /** Interrupt an active voice/action turn when server-VAD detects user barge-in. */
  interruptVoiceTurn(): void {
    if (!this.turnRunning && !this.activeTurn && !this.pendingApproval) return
    if (this.phase === 'awaiting_approval' || this.phase === 'paused') return
    this.interruptActiveTurnForSteer()
  }

  async executeExternalPlan(plan: ExternalPlanInput): Promise<void> {
    if (this.phase === 'paused') return
    if (!this.sessionId) await this.startSession()
    const label = plan.userText?.trim() || '[realtime voice]'
    if (this.pendingApproval) {
      // Never bypass an open approval card; tell Realtime to wait for the user's answer.
      if (plan.callId && plan.submitToolResult) {
        try {
          await plan.submitToolResult(plan.callId, {
            summary: 'Waiting for user approval on the previous action.'
          })
        } catch {
          // best effort
        }
      }
      return
    }
    if (this.turnRunning || this.pendingTurn) {
      // Voice barge-in produced a fresh Realtime tool call: supersede the in-flight turn
      // cleanly instead of rejecting with a dead-end "Busy" error.
      const previous = this.pendingTurn
      this.pendingTurn = undefined
      if (previous) previous.resolve()
      this.interruptActiveTurnForSteer()
    }
    await new Promise<void>((resolve) => {
      this.pendingTurn = { text: label, correctionContext: [], preplanned: plan, resolve }
      this.ensureTurnLoop()
    })
  }

  private submitTurn(text: string, correctionContext: string[]): Promise<void> {
    const previous = this.pendingTurn
    if (previous) previous.resolve()
    return new Promise<void>((resolve) => {
      this.pendingTurn = { text, correctionContext, resolve }
      this.ensureTurnLoop()
    })
  }

  private enqueueSteer(text: string): Promise<void> {
    const context: string[] = []
    if (this.pendingTurn) {
      context.push(...this.pendingTurn.correctionContext)
      context.push(`superseded correction: ${this.pendingTurn.text}`)
    } else if (this.activeTurn) {
      context.push(...this.activeTurn.correctionContext)
      context.push(`interrupted request: ${this.activeTurn.text}`)
    }
    const previous = this.pendingTurn
    this.pendingTurn = undefined
    if (previous) previous.resolve()
    const request: PendingTurnRequest = {
      text,
      correctionContext: context.slice(-8),
      resolve: () => undefined
    }
    const promise = new Promise<void>((resolve) => {
      request.resolve = resolve
    })
    this.pendingTurn = request
    this.interruptActiveTurnForSteer()
    this.ensureTurnLoop()
    return promise
  }

  private interruptActiveTurnForSteer(): void {
    if (!this.turnRunning && !this.activeTurn && !this.pendingApproval) return
    this.epoch += 1
    this.discardEarlyStartSilent()
    this.abort.abort()
    this.abort = new AbortController()
    if (this.pendingApproval) {
      this.settleApproval({ requestId: this.pendingApproval.request.id, allow: false }, false)
    }
    this.detector.reset()
    this.recentTyped = null
    try {
      void Promise.resolve(this.deps.stopSpeaking?.()).catch(() => undefined)
    } catch {
      // best effort
    }
    try {
      void Promise.resolve(this.deps.platform.driver.releaseKeys()).catch(() => undefined)
    } catch {
      // best effort
    }
  }

  private ensureTurnLoop(): void {
    if (this.turnLoop) return
    this.turnLoop = (async () => {
      try {
        while (this.pendingTurn) {
          const next = this.pendingTurn
          this.pendingTurn = undefined
          this.activeTurn = { text: next.text, correctionContext: next.correctionContext }
          try {
            await this.runTurn(next.text, next.correctionContext, next.preplanned)
          } catch {
            // Individual turns emit their own errors; a turn must not stall the queue.
          } finally {
            this.activeTurn = undefined
            next.resolve()
          }
        }
      } finally {
        this.turnLoop = undefined
      }
    })()
  }

  private clearPendingTurn(): void {
    const pending = this.pendingTurn
    this.pendingTurn = undefined
    pending?.resolve()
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

  async stop(reason = 'user'): Promise<void> {
    const sessionId = this.sessionId
    if (this.dictating && sessionId) this.emit({ type: 'dictation', sessionId, on: false, at: this.now() })
    this.dictating = undefined
    this.cancelPrefetch()
    this.epoch += 1
    this.discardEarlyStartSilent()
    this.clearPendingTurn()
    this.activeTurn = undefined
    this.abort.abort()
    this.abort = new AbortController()
    if (this.pendingApproval) {
      this.settleApproval({ requestId: this.pendingApproval.request.id, allow: false }, false)
    }
    this.detector.reset()
    this.recentTyped = null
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

  /** Reflect microphone listening in the session phase when ready for input. */
  /** The user started talking: open the quick pick's connection now (it would cost ~0.1 s on the pick). */
  speechStarted(): void {
    const settings = this.deps.settings()
    const picker = this.deps.controlPicker?.(settings.providerId)
    if (picker?.available) picker.warm?.()
    // A resident CLI (Codex app-server) starts and primes a thread while the person talks.
    if (getProviderDescriptor(settings.providerId)?.kind !== 'realtime') {
      try {
        this.deps.getProvider(settings.providerId).warm?.()
      } catch {
        // no key or no CLI: the request reports it
      }
    }
    // Read the controls on screen now, while the user talks: the macOS probe fills its list in the
    // background, and before the first frame there was no display to read it for, so the first request
    // after launch found no control by name ("설정 열어줘" opened System Settings, measured 12-20).
    const bounds = this.lastDisplay?.bounds
    if (bounds) {
      if (this.deps.platform.refreshElements) void this.deps.platform.refreshElements(bounds).catch(() => null)
      else this.deps.platform.visibleElements?.(bounds)
      return
    }
    void this.safeSnapshot()
      .then((frame) => {
        if (!frame) return
        this.lastDisplay ??= frame.display
        if (this.deps.platform.refreshElements) void this.deps.platform.refreshElements(frame.display.bounds).catch(() => null)
        else this.deps.platform.visibleElements?.(frame.display.bounds)
      })
      .catch(() => undefined)
  }

  setListening(listening: boolean): void {
    if (
      listening &&
      (this.phase === 'idle' || this.phase === 'done' || this.phase === 'error')
    ) {
      this.setPhase('listening', this.sessionId)
    } else if (!listening && this.phase === 'listening') {
      this.setPhase('idle', this.sessionId)
    }
  }

  async pause(reason: string): Promise<void> {
    const active: SessionPhase[] = ['thinking', 'acting', 'awaiting_approval', 'speaking']
    if (!active.includes(this.phase) || this.pausing) return
    this.pausing = true
    try {
      const sessionId = this.sessionId
      const cut = this.pendingTurn ?? this.activeTurn
      this.interrupted = cut && { text: cut.text, correctionContext: cut.correctionContext }
      this.epoch += 1
      this.discardEarlyStartSilent()
      this.clearPendingTurn()
      this.activeTurn = undefined
      this.abort.abort()
      this.abort = new AbortController()
      if (this.pendingApproval) {
        this.settleApproval({ requestId: this.pendingApproval.request.id, allow: false }, false)
      }
      this.detector.reset()
    this.recentTyped = null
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
      this.setPhase('paused', sessionId)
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
    } finally {
      this.pausing = false
    }
  }

  async resume(): Promise<void> {
    if (this.phase !== 'paused') return
    this.epoch += 1
    this.discardEarlyStartSilent()
    this.clearPendingTurn()
    this.activeTurn = undefined
    this.abort = new AbortController()
    this.detector.reset()
    this.recentTyped = null
    this.lastUserInputAt = 0
    this.inputActivitySeq = 0
    this.turnRunning = false
    this.setPhase('idle', this.sessionId)
    // Handing back means carry on, as Skydive retakes the pointer: rerun the paused request, looking afresh.
    const interrupted = this.interrupted
    this.interrupted = undefined
    if (interrupted) {
      const note = 'resumed after the user took over: the screen may have changed, look again before acting'
      void this.submitTurn(interrupted.text, [...interrupted.correctionContext, note].slice(-8))
    }
  }

  /** Controls for "show numbers" and the list "click 3" refers to. */
  /** What instant commands need from the screen: controls, the numbers shown and the app keys go to. */
  private screenContext(): Pick<LocalCommandContext, 'elements' | 'numbered' | 'frontApp' | 'userPointer'> {
    const bounds = this.lastDisplay?.bounds
    const ptr = this.lastDisplay
      ? pointerOn(this.deps.platform.driver.pointerPosition?.(), this.lastDisplay).userPointer ?? null
      : null
    return {
      elements: bounds ? (this.deps.platform.visibleElements?.(bounds) ?? null) : null,
      numbered: this.numbered,
      frontApp: this.deps.platform.appBehindFreedive?.() ?? null,
      userPointer: ptr
    }
  }

  /** Waits while the person holds a modifier or mouse button; false when they still do after HANDS_ON_WAIT_MS. */
  private async waitForHandsOff(signal: AbortSignal): Promise<boolean> {
    const held = (): boolean =>
      (this.deps.platform.driver.pressedInputs?.() ?? []).some((input) => HANDS_ON_INPUTS.has(input))
    for (let waited = 0; held(); waited += 50) {
      if (waited >= HANDS_ON_WAIT_MS || signal.aborted) return false
      await this.sleep(50, signal)
    }
    return true
  }

  handleTakeover(reason: string): void {
    if (this.pausing) return
    void this.pause(reason)
  }

  private isTakeoverActive(): boolean {
    // Never treat user pointer/key movement during `awaiting_approval` as a
    // takeover: the user must be able to move the cursor to click Approve or
    // press approval shortcuts without cancelling the pending card.
    // In the background the person keeps working elsewhere; Esc still stops.
    return !this.background() && (this.phase === 'thinking' || this.phase === 'acting' || this.phase === 'speaking')
  }

  private background(): boolean {
    return this.deps.platform.inBackground?.() === true
  }

  notifyPointerSample(sample: { x: number; y: number; at: number }): void {
    if (this.suppressPointerInput) return
    this.lastUserInputAt = this.now()
    this.inputActivitySeq += 1
    if (!this.isTakeoverActive()) return
    if (this.detector.samplePointer(sample)) {
      this.handleTakeover('Pointer moved by user')
    }
  }

  notifyKeys(inputs: readonly string[]): void {
    // Drop only the kind of input Freedive is making right now: a click while it types is yours,
    // and the rest of the sentence must not go where you clicked (Opensky 0.9.2).
    const ownKeys = this.suppressKeyInput || this.now() < this.ownKeysUntil
    const pressed = inputs.filter((input) => (input.startsWith('mouse-') ? !this.suppressPointerInput : !ownKeys))
    if (pressed.length === 0 && inputs.length > 0) return
    if (pressed.length > 0) {
      this.lastUserInputAt = this.now()
      this.inputActivitySeq += 1
    }
    if (!this.isTakeoverActive()) return
    if (this.detector.sampleKeys(pressed)) {
      this.handleTakeover('Keyboard activity by user')
    }
  }

  respondToApproval(decision: ApprovalDecision): void {
    this.settleApproval(decision, false)
  }

  private settleApproval(decision: ApprovalDecision, expired: boolean): void {
    const pending = this.pendingApproval
    if (!pending || pending.request.id !== decision.requestId) return
    clearTimeout(pending.timer)
    this.pendingApproval = undefined
    const request = pending.request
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

  /**
   * One browser window command (Opensky `runBrowser`): what Freedive was doing stops first; the window checks
   * the control, the user approves it on the card by hand, and the window acts once. Replies are fixed
   * messages: nothing from the page, the address or what was typed.
   */
  private async runBrowserCommand(command: BrowserCommand, sessionId: string): Promise<void> {
    const reply = (text: string): void => {
      if (this.sessionId === sessionId) this.emit({ type: 'transcript', sessionId, role: 'assistant', text, final: true, at: this.now() })
    }
    if (command.action === 'invalid') return reply(browserMessage('refused'))
    const browser = this.deps.browser?.()
    if (!browser) return reply(browserMessage('unavailable'))
    if (this.turnRunning || this.activeTurn || this.pendingApproval || this.pendingTurn) {
      this.clearPendingTurn()
      this.interruptActiveTurnForSteer()
      await this.turnLoop?.catch(() => undefined)
    }
    const signal = this.abort.signal
    const epoch = this.epoch
    const current = (): boolean => !signal.aborted && this.epoch === epoch && this.sessionId === sessionId
    try {
      if (command.action === 'open') await browser.open(command.url, { signal })
      else if (command.action === 'close') browser.close()
      else {
        await browser.perform(command, {
          signal,
          check: current,
          approve: async (proposal) => current() && (await this.approveBrowserStep(sessionId, proposal)) && current()
        })
      }
      if (current()) reply(command.action === 'open' ? `Opened ${new URL(command.url).host} in a separate window.` : 'Done')
    } catch (error) {
      if (!current()) return
      reply(browserMessage((error as { code?: unknown } | undefined)?.code))
    } finally {
      if (this.phase === 'awaiting_approval' && !this.pendingApproval) this.setPhase('idle', sessionId)
    }
  }

  /** The card for one browser control: always asked, by hand only, and only once. */
  private async approveBrowserStep(sessionId: string, proposal: BrowserApproval): Promise<boolean> {
    if (proposal.signal.aborted) return false
    const host = new URL(proposal.origin).host
    const action: Action =
      proposal.action === 'type'
        ? { type: 'type', text: proposal.text ?? '' }
        : { type: 'click', x: 0, y: 0, label: proposal.action === 'select' ? `${proposal.name}: ${proposal.text ?? ''}` : proposal.name }
    const preview = [`Browser window: ${host}`, `Control: ${proposal.name}`]
    const previewKeys: LocalizedTextRef[] = [
      { key: 'hud.previewBrowserSite', params: { site: host } },
      { key: 'hud.previewBrowserControl', params: { name: proposal.name } }
    ]
    if (proposal.scope) {
      preview.push(`In: ${proposal.scope}`)
      previewKeys.push({ key: 'hud.previewBrowserScope', params: { scope: proposal.scope } })
    }
    if (proposal.action === 'type') {
      const count = proposal.text?.length ?? 0
      preview.push(`Types ${count} character${count === 1 ? '' : 's'}`)
      previewKeys.push({ key: 'hud.previewTypePlain', params: { count } })
    }
    const crop =
      proposal.frame && proposal.frameWidth && proposal.frameHeight
        ? { dataUrl: proposal.frame, width: proposal.frameWidth, height: proposal.frameHeight }
        : null
    const decision: PolicyDecision = {
      effect: 'ask',
      risk: 'risky',
      reason: `In the separate browser window on ${host}. Check the control before you allow it.`,
      reasonKey: 'hud.reasonBrowser',
      reasonParams: { site: host },
      preview,
      previewKeys,
      scopes: ['once'],
      pinned: true,
      scopeChange: false,
      signature: `browser:${proposal.action}`
    }
    const settle = (): void => {
      if (this.pendingApproval) this.settleApproval({ requestId: this.pendingApproval.request.id, allow: false }, false)
    }
    // The window gave up (the page changed, Stop): the card goes too.
    proposal.signal.addEventListener('abort', settle, { once: true })
    try {
      const outcome = await this.awaitApproval({
        sessionId,
        turnId: this.newId('turn'),
        action,
        decision,
        settings: this.deps.settings(),
        crop
      })
      return outcome.allowed && !proposal.signal.aborted
    } finally {
      proposal.signal.removeEventListener('abort', settle)
    }
  }

  private async awaitApproval(input: {
    sessionId: string
    turnId: string
    action: Action
    decision: PolicyDecision
    settings: FreediveSettings
    /** A picture of the target from elsewhere (the browser window); null for none. Omitted: crop the screen. */
    crop?: ApprovalRequest['targetCrop'] | null
  }): Promise<ApprovalOutcome> {
    let targetCrop: ApprovalRequest['targetCrop'] = input.crop ?? undefined
    if (input.crop === undefined) {
      try {
        const crop = await this.deps.frames.cropPreview?.(input.action)
        if (crop) targetCrop = crop
      } catch {
        targetCrop = undefined
      }
    }
    return new Promise<ApprovalOutcome>((resolve) => {
      const countdownMs = Math.round(input.settings.approvalCountdownSec * 1000)
      const createdAt = this.now()
      const request: ApprovalRequest = {
        id: this.newId('approval'),
        sessionId: input.sessionId,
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
    if (!trimmed) return
    if (!this.sessionId) await this.startSession()
    const sessionId = this.sessionId
    if (!sessionId) return
    this.emit({ type: 'transcript.partial', sessionId, text: trimmed, at: this.now() })
    // Browser words never reach a model, the names helper or an early plan, even half said.
    if (browserCommand(trimmed) !== undefined) {
      this.dropPlanPrefetch()
      this.discardEarlyStart('browser command')
      return
    }
    this.askControlName(trimmed)

    // A newer partial that no longer extends the provisional plan aborts it.
    const pendingEarly = this.earlyStartState
    if (pendingEarly && !isProvisionalPrefix(pendingEarly.partialText, trimmed)) {
      this.discardEarlyStart('partial changed direction')
      return
    }

    if (pendingEarly) return
    if (this.turnRunning) return
    if (!this.earlyStartEnabled()) return
    if (this.answeredBeforeTurn(trimmed)) return
    const settings = this.deps.settings()
    // Never fire speculative abortable LLM calls on providers whose abort tears down a resident
    // process (e.g. Claude stream-json): a mid-sentence change would trigger a ~5s cold restart.
    try {
      const desc = this.deps.getProvider(settings.providerId).descriptor
      if (desc.abortDestructive || desc.kind === 'realtime') return
    } catch {
      return
    }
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
    const state: NonNullable<Orchestrator['earlyStartState']> = {
      turnId,
      epoch: epochAtStart,
      partialText: trimmed,
      abort,
      promise: Promise.resolve(),
      executedSignatures: [],
      executedActions: [],
      allExecuted: false
    }
    this.earlyStartState = state
    state.promise = this.executeEarlyPlan(trimmed, sessionId, turnId, epochAtStart, abort.signal, state)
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
    signal: AbortSignal,
    state: NonNullable<Orchestrator['earlyStartState']>
  ): Promise<void> {
    const settings = this.deps.settings()
    const local = settings.localCommands
      ? parseLocalCommand(partialText, {
          now: this.now(),
          platform: process.platform,
          lastScroll: this.lastScroll,
          ...this.screenContext()
        })
      : null
    // A number pick asks first, and a partial transcript never asks: the final turn does it.
    if (local?.confirm || asksToBeShown(partialText)) return
    if (local?.numbered) this.numbered = { at: this.now(), targets: local.numbered }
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
      // The same request the final turn would send: if the sentence ends here, the turn takes it.
      const activeApp = this.deps.platform.activeApp?.() ?? null
      const entry = this.startPrefetch(partialText, frame, activeApp, settings, epochAtStart)
      this.prefetch?.abort.abort()
      this.prefetch = entry
      signal.addEventListener('abort', () => {
        if (!entry.handedOff) entry.abort.abort()
      }, { once: true })
      try {
        const response = await entry.promise
        if (entry.handedOff || this.epoch !== epochAtStart || signal.aborted) return
        // It came back before the sentence ended: act on its safe part now, and plan again at the end.
        if (this.prefetch === entry) this.prefetch = undefined
        const validation = validateActionPlan({ actions: response.actions, say: response.say })
        if (!validation.ok) return
        actions = validation.actions
        state.say = response.say ?? extractSay({ say: response.say })
      } catch {
        return
      }
    }
    const { executable, deferred } = partitionEarlyActions(actions)
    let executedCount = 0
    for (const planned of executable) {
      if (this.epoch !== epochAtStart || signal.aborted) return
      const listed = this.listedTarget(planned, this.deps.platform.visibleElements?.(this.lastDisplay?.bounds) ?? null)
      // A control that is gone: the final turn plans again from the new list.
      if (listed === null) continue
      const action = listed ?? planned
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
      const activeAppEarly = this.deps.platform.activeApp?.() ?? null
      const policyCtx: PolicyContext = {
        approvalMode: settings.approvalMode,
        executionMode: settings.mode,
        approved: new Set(this.sessionApproved),
        sessionApps: new Set(this.sessionApps),
        sessionDomains: new Set(this.sessionDomains),
        secureFieldFocused: secure,
        sensitiveTitle: action.type === 'type' ? this.sensitiveTitleActive() : false,
        systemAuthApp: isSystemAuthApp(activeAppEarly),
        promptInjectionGuard: settings.promptInjectionGuard,
        afterSelectAll: this.selectedAll,
        requestText: this.sessionRequestText
      }
      const decision = evaluateAction(action, policyCtx)
      this.emitAction(sessionId, turnId, actionId, action, 'planned', settings.mode, decision.risk, decision.reason)
      const ownUi = await this.ownUiHit(action)
      if (ownUi) {
        if (this.epoch !== epochAtStart || signal.aborted) return
        this.emitAction(sessionId, turnId, actionId, action, 'skipped', settings.mode, decision.risk, 'own-ui')
        this.pushFeedback(await this.ownUiFeedback(ownUi))
        continue
      }
      if (decision.effect === 'block') {
        this.emitAction(sessionId, turnId, actionId, action, 'blocked', settings.mode, decision.risk, decision.reason, undefined, decision.reasonKey)
        continue
      }
      if (action.type === 'open-app') {
        const appCheck = await this.checkInstalledApp(action.app)
        if (this.epoch !== epochAtStart || signal.aborted) return
        if (!appCheck.ok) {
          this.emitAction(
            sessionId,
            turnId,
            actionId,
            action,
            'skipped',
            settings.mode,
            decision.risk,
            appCheck.reason
          )
          this.pushOpenAppFeedback(action.app, appCheck)
          continue
        }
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
          // It waits for your whole sentence: the final turn asks for it again.
          'cut-short'
        )
        continue
      }
      if (settings.mode === 'drive' && isMutatingAction(action)) {
        const quiet = await this.waitForQuietInput(signal)
        if (!quiet || this.epoch !== epochAtStart || signal.aborted) return
      }
      this.setPhase('acting', sessionId)
      this.emitAction(sessionId, turnId, actionId, action, 'executing', settings.mode, decision.risk)
      const display = this.lastDisplay ?? DEFAULT_DISPLAY
      try {
        this.anchorDetectorToCurrentPointer()
        this.emitPointer(sessionId, turnId, actionId, action, settings.mode)
        const result = await this.executeDriverAction(action, {
          dryRun: settings.mode === 'dry-run',
          display,
          signal,
          onAnchor: (point) => {
            if (point) {
              this.lastOwnAnchor = point
              this.detector.anchorAt(point)
            }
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
        if (result.ok) {
          state.executedSignatures.push(guardSignature(action))
          state.executedActions.push(action)
          executedCount += 1
        }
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
    if (this.epoch === epochAtStart && !signal.aborted) {
      state.allExecuted =
        actions.length > 0 &&
        deferred.length === 0 &&
        executedCount > 0 &&
        executedCount === executable.length
    }
  }

  /** The controls on screen with their numbers; none while a sensitive window is in front. */
  /** The controls on screen now, read fresh (a first request takes one frame for the display's bounds). */
  /** The front window's controls, read now; none for a sensitive window or an app the user excluded. */
  private async freshElements(excludedApps: readonly string[]): Promise<ScreenElement[] | null> {
    if (this.sensitiveTitleActive()) return null
    if (matchExcludedApp(this.deps.platform.activeApp?.() ?? null, excludedApps)) return null
    let bounds = this.lastDisplay?.bounds
    if (!bounds) {
      const frame = await this.safeSnapshot({ reuseWithinMs: 250 })
      if (!frame) return null
      this.lastDisplay = frame.display
      bounds = frame.display.bounds
    }
    await this.deps.platform.refreshElements?.(bounds).catch(() => null)
    return this.deps.platform.visibleElements?.(bounds) ?? null
  }

  private numberedElements(frame: ObservedFrame | null): NumberedElement[] | undefined {
    if (this.sensitiveTitleActive()) return undefined
    const visible = this.deps.platform.visibleElements?.(frame?.display.bounds)
    return visible && visible.length > 0 ? this.elementTable.number(visible) : undefined
  }

  /**
   * The quick pick beside the full plan (see `quick-pick.ts`): text only, a few hundred tokens. Resolves
   * to the one click it chose, or undefined when it chose none, failed, or was called off.
   */
  private startQuickPick(
    provider: Provider,
    text: string,
    elements: readonly NumberedElement[],
    activeApp: { name: string; title?: string } | null,
    ids: { sessionId: string; turnId: string },
    signal: AbortSignal
  ): { promise: Promise<Action | undefined>; abort: AbortController } {
    // Asked at the pause already, about the same controls: that answer, ~50 ms sooner.
    const early = this.takeEarlyPick(text, elements)
    if (early) {
      signal.addEventListener('abort', () => early.abort.abort(), { once: true })
      return { promise: early.promise.then((picked) => pickedAction(picked, elements)), abort: early.abort }
    }
    const abort = new AbortController()
    signal.addEventListener('abort', () => abort.abort(), { once: true })
    this.budget?.recordRequest()
    this.egress?.recordText(provider.descriptor.id, text)
    const picker = this.deps.controlPicker?.(provider.descriptor.id)
    if (picker?.available) {
      const promise = picker
        .pick(text, elements, abort.signal)
        .then((picked) => pickedAction(picked, elements))
        .catch(() => undefined)
      return { promise, abort }
    }
    const promise = provider
      .plan({ sessionId: ids.sessionId, turnId: `${ids.turnId}-pick`, prompt: quickPickPrompt(text, elements, activeApp), signal: abort.signal })
      .then((response) => {
        this.egress?.recordTokens(response.usage)
        this.budget?.recordTokens(response.usage)
        return quickPickAction(validateActionPlan({ actions: response.actions }).actions, elements)
      })
      .catch(() => undefined)
    return { promise, abort }
  }

  /**
   * Captures a frame and refreshes live AX elements so the element list sent
   * to the planner matches the current step's screenshot.
   * - On Step 0 (`afterSettle: false`), capture and AX run in parallel (~0 ms extra latency).
   * - On Step N+1 (`afterSettle: true`), AX refreshes AFTER `settledSnapshot` finishes
   *   so controls reflect the settled page rather than pre-navigation Step N DOM.
   */
  private async observeWithElements(
    frameTask: Promise<ObservedFrame | null>,
    options?: { afterSettle?: boolean; skipAxRefresh?: boolean }
  ): Promise<ObservedFrame | null> {
    const refresh = this.deps.platform.refreshElements
    if (options?.afterSettle) {
      const frame = await frameTask
      if (frame && refresh && !this.sensitiveTitleActive()) {
        await refresh(frame.display.bounds).catch(() => null)
      }
      return frame
    }
    const knownBounds = this.lastDisplay?.bounds
    const parallelAx =
      !options?.skipAxRefresh && refresh && knownBounds && !this.sensitiveTitleActive()
        ? refresh(knownBounds).catch(() => null)
        : null
    const [frame] = await Promise.all([frameTask, parallelAx])
    if (frame && refresh && !this.sensitiveTitleActive()) {
      const sameBounds =
        knownBounds &&
        knownBounds.x === frame.display.bounds.x &&
        knownBounds.y === frame.display.bounds.y &&
        knownBounds.width === frame.display.bounds.width &&
        knownBounds.height === frame.display.bounds.height
      if (!sameBounds) {
        await refresh(frame.display.bounds).catch(() => null)
      }
    }
    return frame
  }

  /**
   * Builds both the combined prompt and the split static-system / dynamic-user
   * parts so providers can cache the static rulebook across turns.
   */
  private stepPrompts(
    stepGoalText: string,
    frame: ObservedFrame | null,
    activeApp: { name: string; title?: string } | null,
    settings: FreediveSettings,
    correctionContext: readonly string[],
    firstStep: boolean,
    precomputedElements?: readonly NumberedElement[],
    blind = false
  ): { prompt: string; systemPrompt: string; userPrompt: string } {
    const uiElements = precomputedElements ?? this.numberedElements(frame)
    const pointer = firstStep && frame ? pointerOn(this.deps.platform.driver.pointerPosition?.(), frame.display) : {}
    let pointerElement: NumberedElement | undefined
    if (pointer.userPointer && uiElements && uiElements.length > 0 && HAS_DEICTIC.test(stepGoalText)) {
      const { x, y } = pointer.userPointer
      pointerElement = hitAt(x, y, uiElements)
      if (!pointerElement) {
        let bestDist = 30
        for (const el of uiElements) {
          const dist = Math.hypot(el.x - x, el.y - y)
          if (dist < bestDist) {
            bestDist = dist
            pointerElement = el
          }
        }
      }
    }
    const input = {
      userText: stepGoalText,
      activeApp,
      guard: settings.promptInjectionGuard,
      excludedApps: settings.excludedApps,
      mode: settings.mode,
      approvalMode: settings.approvalMode,
      platform: process.platform,
      feedback: this.turnFeedback,
      history: this.history,
      customInstructions: withMemory(settings),
      ...(uiElements && uiElements.length > 0 ? { uiElements } : {}),
      ...(correctionContext.length > 0 ? { correctionContext } : {}),
      // Only before Freedive moves the pointer itself: then it is still the user's.
      ...pointer,
      ...(pointerElement ? { pointerElement } : {}),
      ...(blind ? { noScreenshot: true } : {})
    }
    const systemPrompt = buildSystemPrompt(input)
    const userPrompt = buildTurnUserPrompt(input)
    return {
      prompt: `${systemPrompt}\n\n${userPrompt}`,
      systemPrompt,
      userPrompt
    }
  }

  private prefetch: Prefetch | undefined

  /**
   * Speech paused and its words so far are a whole request: start planning now, while Freedive still
   * waits to be sure the sentence is over (0.9 s). If the final transcript is the same sentence, the
   * turn takes this plan instead of starting over; if the user goes on, it is dropped. Only with
   * "start while speaking" on, for turn-based models, and never for an instant command.
   */
  async prefetchPlan(text: string): Promise<void> {
    const trimmed = text.trim()
    if (browserCommand(trimmed) !== undefined) {
      this.dropPlanPrefetch()
      return
    }
    this.askControlName(trimmed)
    this.startEarlyPick(trimmed)
    // Already planning this very sentence (from the words heard while speaking): keep that one.
    if (this.prefetch && this.prefetch.text === normalizeSaid(trimmed) && this.prefetch.epoch === this.epoch) return
    this.dropPlanPrefetch()
    if (!trimmed || !this.sessionId || this.turnRunning || this.pendingApproval || !this.earlyStartEnabled()) return
    const settings = this.deps.settings()
    if (settings.mode !== 'drive' || this.dictating) return
    if (settings.localCommands && parseLocalCommand(trimmed, { now: this.now(), platform: process.platform, lastScroll: this.lastScroll, frontApp: this.deps.platform.appBehindFreedive?.() ?? null })) return
    if (this.answeredBeforeTurn(trimmed)) return
    // A realtime model hears the speech itself; abort-destructive resident CLIs (Claude) must not
    // be torn down by speculative mid-sentence prefetches.
    const desc = this.deps.getProvider(settings.providerId).descriptor
    if (desc.kind === 'realtime' || desc.abortDestructive) return
    const epoch = this.epoch
    try {
      const decided = await this.decider.decide({ text: trimmed, partial: true, planRunning: false }, ['addressed_to_agent', 'intent_complete'])
      if (!canEarlyStart({ enabled: true, mode: settings.mode, answers: decided.answers })) return
    } catch {
      return
    }
    if (this.epoch !== epoch || this.turnRunning) return
    const activeApp = this.deps.platform.activeApp?.() ?? null
    if (matchExcludedApp(activeApp, settings.excludedApps)) return
    const frame = await this.observeWithElements(this.safeSnapshot())
    if (this.epoch !== epoch || this.turnRunning) return
    this.prefetch = this.startPrefetch(trimmed, frame, activeApp, settings, epoch)
  }

  /** Send the planning request for `text` on `frame` now, and keep it for the turn that says the same. */
  private startPrefetch(
    text: string,
    frame: ObservedFrame | null,
    activeApp: { name: string; title?: string } | null,
    settings: FreediveSettings,
    epoch: number
  ): Prefetch {
    const provider = this.deps.getProvider(settings.providerId)
    const abort = new AbortController()
    const elements = this.numberedElements(frame)
    const blind = this.textFirst(text, provider, elements, settings)
    const prompts = this.stepPrompts(text, frame, activeApp, settings, [], true, elements, blind)
    const sent = blind ? null : frame
    const entry: Prefetch = { text: normalizeSaid(text), providerId: settings.providerId, frame, blind, epoch, at: this.now(), abort, deltas: [], listeners: new Set(), promise: Promise.resolve(undefined as never) }
    entry.promise = provider.plan({
      sessionId: this.sessionId ?? 'session',
      turnId: this.newId('turn'),
      prompt: prompts.prompt,
      systemPrompt: prompts.systemPrompt,
      userPrompt: prompts.userPrompt,
      frame: sent ? { mimeType: sent.mimeType, dataBase64: sent.dataBase64, width: sent.width, height: sent.height } : undefined,
      display: frame ? { width: frame.display.bounds.width, height: frame.display.bounds.height, scaleFactor: frame.display.scaleFactor } : undefined,
      history: [...this.history],
      signal: abort.signal,
      onText: (delta) => {
        entry.deltas.push(delta)
        for (const listener of entry.listeners) listener(delta)
      }
    })
    entry.promise.catch(() => undefined)
    // What was sent is counted even if the plan is dropped.
    this.budget?.recordRequest()
    if (sent) this.budget?.recordFrame()
    this.egress?.recordText(settings.providerId, text)
    if (sent) this.egress?.recordFrame(settings.providerId)
    return entry
  }

  /** "마이크 눌러" heard while speaking: ask the on-device model now, so the turn finds the answer ready. */
  private askControlName(text: string): void {
    if (!this.deps.controlNames || !this.deps.settings().localCommands) return
    const names = new Set<string>()
    const click = clickTargetName(text, this.screenContext())
    if (click) names.add(click)
    // "밝은 테마로 바꿔줘", "안전 설정 열어줘": the word pick at the end of speech asks the same name. Asked only then,
    // the on-device model's ~0.35 s came after the user stopped, before a click that needs no brain.
    const named = wordPickRequest(text) ? requestedName(text) : undefined
    if (named) names.add(named)
    for (const name of names) void this.deps.controlNames(name).catch(() => [])
  }

  /** The user went on speaking: drop the speculative plan. */
  cancelPrefetch(): void {
    this.dropPlanPrefetch()
    this.cancelEarlyPick()
  }

  private dropPlanPrefetch(): void {
    const entry = this.prefetch
    this.prefetch = undefined
    entry?.abort.abort()
  }

  private earlyPick: EarlyPick | undefined

  /**
   * "로그인 눌러줘" heard at the 120 ms pause: ask the decision model which control now, while the end of
   * speech is still being confirmed (Freefall acts on partial speech the same way). The turn takes the
   * answer when the final words and the controls are the same; measured about 50 ms sooner per click.
   * Text only, the words the turn would send anyway; off with streaming early start.
   */
  private startEarlyPick(text: string): void {
    if (!text || this.turnRunning || this.pendingApproval || this.dictating || !this.earlyStartEnabled()) return
    const settings = this.deps.settings()
    if (settings.mode !== 'drive') return
    const provider = this.deps.getProvider(settings.providerId)
    if (provider.descriptor.kind === 'realtime') return
    const picker = this.deps.controlPicker?.(settings.providerId)
    if (!picker?.available) return
    if (settings.localCommands && parseLocalCommand(text, { now: this.now(), platform: process.platform, lastScroll: this.lastScroll, ...this.screenContext() })) return
    const visible = this.sensitiveTitleActive() ? undefined : this.deps.platform.visibleElements?.(this.lastDisplay?.bounds)
    const elements = visible && visible.length > 0 ? this.elementTable.number(visible) : undefined
    if (!elements || !quickPickable(text, elements)) return
    const said = normalizeSaid(text)
    const controls = controlsKey(elements)
    if (this.earlyPick && this.earlyPick.text === said && this.earlyPick.controls === controls && this.earlyPick.epoch === this.epoch) return
    this.cancelEarlyPick()
    const abort = new AbortController()
    this.budget?.recordRequest()
    this.egress?.recordText(provider.descriptor.id, text)
    const promise = picker.pick(text, elements, abort.signal).catch(() => null)
    this.earlyPick = { text: said, controls, epoch: this.epoch, at: this.now(), promise, abort }
  }

  private cancelEarlyPick(): void {
    const entry = this.earlyPick
    this.earlyPick = undefined
    entry?.abort.abort()
  }

  /** The early answer for exactly these words and controls, still fresh, or undefined (and dropped). */
  private takeEarlyPick(text: string, elements: readonly NumberedElement[]): EarlyPick | undefined {
    const entry = this.earlyPick
    this.earlyPick = undefined
    if (!entry) return undefined
    if (entry.text === normalizeSaid(text) && entry.controls === controlsKey(elements) && entry.epoch === this.epoch && this.now() - entry.at < EARLY_PICK_FRESH_MS) {
      return entry
    }
    entry.abort.abort()
    return undefined
  }

  /** The speculative plan for exactly this request, still fresh, or undefined. */
  /**
   * A turn's first step goes without the screenshot (text-first step, `blind-step.ts`): for a brain the picture
   * slows down, when the screen's controls are listed and the request is to do something with them.
   */
  private textFirst(
    text: string,
    provider: Provider,
    elements: readonly NumberedElement[] | undefined,
    settings: FreediveSettings
  ): boolean {
    return (
      provider.descriptor.textFirst === true &&
      settings.mode === 'drive' &&
      !this.sensitiveTitleActive() &&
      blindReady(elements) &&
      blindStepRequest(text)
    )
  }

  private takePrefetch(text: string, providerId: string): Prefetch | undefined {
    const entry = this.prefetch
    this.prefetch = undefined
    if (!entry) return undefined
    if (entry.text === normalizeSaid(text) && entry.providerId === providerId && entry.epoch === this.epoch && this.now() - entry.at < PREFETCH_FRESH_MS) {
      return entry
    }
    entry.abort.abort()
    return undefined
  }

  /** Sites and apps the user names ("유튜브 다시 열어줘") are theirs to open: no scope question for them. */
  private addRequestScope(text: string): void {
    this.sessionRequestText = `${this.sessionRequestText} ${text.toLowerCase()}`.slice(-4000)
    const scope = scopeFromRequest(text)
    for (const domain of scope.domains) this.sessionDomains.add(domain)
    for (const app of scope.apps) this.sessionApps.add(app)
  }

  private async runTurn(
    text: string,
    correctionContext: readonly string[] = [],
    preplanned?: ExternalPlanInput
  ): Promise<void> {
    // The queue guarantees a single active turn; treat an unexpected nested
    // call as a no-op rather than rejecting a legitimate steering request.
    if (this.turnRunning) return
    this.forgetOldHistory()
    // Final transcript arrived: reconcile any provisional early-start plan.
    // A matching final commits it (skipping already-executed reversible actions
    // so nothing runs twice, or finishing immediately if everything already ran);
    // a divergent final bumps the epoch and discards everything provisional.
    let committedEarly: NonNullable<Orchestrator['earlyStartState']> | undefined
    if (this.earlyStartState) {
      const provisional = this.earlyStartState
      if (transcriptMatchesPartial(provisional.partialText, text)) {
        committedEarly = provisional
        this.earlyStartState = undefined
        // Its plan is still on the way for these very words: the turn takes it instead of asking again.
        if (this.prefetch && this.prefetch.text === normalizeSaid(text)) this.prefetch.handedOff = true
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
        // The plan started at the pause for these very words is not the stale partial's ("…lighter loop"
        // heard mid-speech, "…lighter look." at the pause): keep it through the discard's new epoch, or
        // the turn throws it away and asks again (0.7 s and a second brain call, measured live).
        const pausePlan = this.prefetch?.text === normalizeSaid(text) ? this.prefetch : undefined
        this.discardEarlyStart('final transcript diverged from partial')
        if (pausePlan && this.prefetch === pausePlan) pausePlan.epoch = this.epoch
      }
    }
    this.turnRunning = true
    let toolProvider: Provider | undefined
    let toolCallId: string | undefined
    let externalSubmitToolResult: ExternalPlanInput['submitToolResult']
    let toolResultSummary = 'cancelled by user'
    let toolResultFrame: FramePayload | undefined
    let toolContinueResponse: boolean | undefined
    // Consolidate multi-step progress into a single conversation history entry at turn end
    // so stepLedger isn't duplicated in prompts and prior user turns aren't evicted after 6 steps.
    const turnHistoryActions: Action[] = []
    const turnHistoryResults: string[] = []
    let turnHistorySay: string | undefined
    let recordedAnyStep = false
    const flushTurnHistory = (): void => {
      if (!recordedAnyStep) return
      recordedAnyStep = false
      this.history.push(
        { role: 'user', text },
        {
          role: 'assistant',
          text: historyText(turnHistorySay, turnHistoryActions, turnHistoryResults),
          actions: turnHistoryActions,
          results: turnHistoryResults
        }
      )
      this.stampHistory()
      if (this.history.length > 12) this.history = this.history.slice(-12)
    }
    try {
      const sessionId = this.sessionId ?? (await this.startSession())
      this.addRequestScope(text)
      const settings = this.deps.settings()
      const epochAtStart = this.epoch
      const signal = this.abort.signal
      const turnId = this.newId('turn')
      this.anchorDetectorToCurrentPointer()
      // Decision layer on the final text. Fail-closed: failures leave the
      // rule-based policy authoritative and never block the turn by themselves.
      let decisionAnswers: Awaited<ReturnType<Decider['decide']>>['answers'] | undefined
      try {
        const decided = await this.decider.decide(
          { text, partial: false, planRunning: false },
          ['addressed_to_agent', 'intent_complete', 'risk']
        )
        decisionAnswers = decided.answers
        this.emitLegacyDecision(sessionId, turnId, { text, partial: false }, decided.answers)
      } catch {
        decisionAnswers = undefined
      }
      if (this.epoch !== epochAtStart || signal.aborted) {
        return
      }
      // If early-start already completed the entire reversible plan for the exact
      // same request, commit without firing a duplicate model call or action.
      if (
        committedEarly?.allExecuted &&
        normalizeSaid(committedEarly.partialText) === normalizeSaid(text)
      ) {
        const now = this.now()
        this.history.push(
          { role: 'user', text },
          {
            role: 'assistant',
            text: historyText(committedEarly.say, committedEarly.executedActions),
            actions: committedEarly.executedActions,
            results: committedEarly.executedActions.map((a) => `ok: ${a.type} (early-start)`)
          }
        )
        this.stampHistory()
        if (this.history.length > 12) this.history = this.history.slice(-12)
        this.emit({
          type: 'latency',
          sessionId,
          turnId,
          clocks: { observeMs: 0, transportMs: 0, inferenceMs: 0, dispatchMs: 0, feedbackMs: 0 },
          at: now
        })
        this.setPhase('done', sessionId)
        this.emit({
          type: 'session.done',
          sessionId,
          ...(committedEarly.say !== undefined ? { summary: committedEarly.say } : {}),
          verification: 'verified',
          at: now
        })
        return
      }
      const skipEarlySignatures = committedEarly ? [...committedEarly.executedSignatures] : []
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
      let executionMode: ExecutionMode = settings.mode
      const canVerify = typeof this.deps.frames.diffFrames === 'function' && settings.mode === 'drive'
      let referenceFrame: ObservedFrame | null = null
      let turnBaseline: ObservedFrame | null = null
      let turnSignatures: string[] = []
      let repeatBlockedCount = 0
      // The last mutating action with no visible result this step, if any.
      let unverified: Action['type'] | undefined
      // The first action this step that was blocked, failed or lost its target: what follows was planned on
      // top of it, so no later input runs (Freefall dispatch stops the turn; Opensky Guard refuses the rest).
      let chainBroken: string | undefined
      // An action earlier in this reply visibly changed the screen: later coordinates were read off the old one.
      let batchMoved = false
      // An app this reply opened, not yet seen in front: keys and typing wait for it (Freefall `_app_check`).
      let pendingFront: { app: string; before: string | undefined } | null = null
      let postCheckVerifiedCount = 0
      let postCheckUnverifiedCount = 0
      let turnMoved = false
      // Streaming providers fill livePlan while the loop already runs its first actions.
      let livePlan: LivePlan | undefined
      // Calls off the rest of a streaming reply (Freefall dispatch interrupts the model on a deny or failure).
      let cutPlan: (() => void) | undefined
      let planCut = false
      let streaming: Promise<ProviderResponse> | undefined
      // This step was planned without the screenshot (text-first step).
      let blindStep = false
      let lastSummary: string | undefined
      let lastVerification: SessionDoneVerification = 'unverified'
      let turnFailed = false
      let reachedStepLimit = false
    let local = !preplanned && settings.localCommands
      ? parseLocalCommand(text, {
          now: this.now(),
          platform: process.platform,
          lastScroll: this.lastScroll,
          ...this.screenContext()
        })
      : null
    // "마이크 눌러줘" with "Microphone" on screen: the on-device model names it, Freedive matches the label.
    if (!preplanned && !local && settings.localCommands && this.deps.controlNames) {
      const context = this.screenContext()
      const name = clickTargetName(text, context)
      if (name && context.elements) {
        local = clickByLabels(await this.lookupControlNames(name), context)
        if (this.epoch !== epochAtStart || signal.aborted) return
        // The plan started while speaking is not needed now.
        if (local) this.cancelPrefetch()
      }
    }
    // "switch to dark mode" is no app: a listed control or the model takes it instead of failing at once.
    for (const action of local?.actions ?? []) {
      if (action.type === 'open-app' && !(await this.checkInstalledApp(action.app)).ok) local = null
    }
    // "switch to the light theme" with "Light" listed: one click, no model (Freefall/open-skydive Live resolvers
    // match the accessibility table first). Only when exactly one control fits; "show" and teaching stay with the model.
    let step0ElementsFreshAt = 0
    if (!preplanned && !local && settings.localCommands && wordPickRequest(text)) {
      const elements = await this.freshElements(settings.excludedApps)
      if (this.epoch !== epochAtStart || signal.aborted) return
      if (elements) step0ElementsFreshAt = this.now()
      if (elements && elements.length > 0) {
        let picked = wordPick(text, elements)
        const name = picked ? undefined : requestedName(text)
        if (name && this.deps.controlNames) {
          const names = await this.lookupControlNames(name)
          if (this.epoch !== epochAtStart || signal.aborted) return
          picked = wordPick(text, elements, { names })
        }
        if (picked) {
          const target = picked.element
          // "turn off Wi-Fi" when its switch already reads off: say so, click nothing (Opensky checks AX state).
          local = picked.already
            ? {
                actions: [{ type: 'done', summary: `“${target.label}” is already ${target.on ? 'on' : 'off'}.` }],
                description: `“${target.label}” is already ${target.on ? 'on' : 'off'} (word pick)`
              }
            : {
                actions: [{ type: 'click', x: target.x, y: target.y, label: target.label }],
                description: `Click “${target.label}” (word pick)`,
                confirm: true,
                wordPick: true
              }
          this.cancelPrefetch()
        }
      }
    }
    // Compound "open <App> and <rest>" fast pre-launch (Open-Skydive `launch_first`):
    // opens the verified app immediately without spending a full 2-3 s LLM round-trip just to launch it.
    let turnGoalText = text
    let prelaunchedLedger: string | undefined
    if (!preplanned && !local && settings.localCommands && settings.mode === 'drive') {
      const compound = parseLaunchFirst(text)
      if (compound) {
        const installed = await this.checkInstalledApp(compound.app)
        if (this.epoch !== epochAtStart || signal.aborted) return
        if (installed.ok) {
          const openAction: Action = { type: 'open-app', app: compound.app }
          const openDecision = evaluateAction(openAction, {
            approvalMode: settings.approvalMode,
            executionMode: settings.mode,
            approved: new Set(this.sessionApproved),
            sessionApps: new Set(this.sessionApps),
            sessionDomains: new Set(this.sessionDomains),
            secureFieldFocused: false,
            sensitiveTitle: false,
            systemAuthApp: isSystemAuthApp(this.deps.platform.activeApp?.() ?? null),
            promptInjectionGuard: settings.promptInjectionGuard,
            requestText: this.sessionRequestText
          })
          if (openDecision.effect === 'allow') {
            this.cancelPrefetch()
            this.setPhase('acting', sessionId)
            const actionId = this.newId('action')
            this.emitAction(sessionId, turnId, actionId, openAction, 'executing', settings.mode, openDecision.risk)
            const frontBefore = (await this.freshActiveApp())?.name
            const display = this.lastDisplay ?? {
              id: 0,
              name: 'default',
              bounds: { x: 0, y: 0, width: 1280, height: 800 },
              workArea: { x: 0, y: 0, width: 1280, height: 800 },
              scaleFactor: 1,
              primary: true
            }
            const opened = await this.executeDriverAction(openAction, {
              dryRun: false,
              signal,
              display,
              onAnchor: () => undefined
            })
            if (this.epoch !== epochAtStart || signal.aborted) return
            this.emitAction(
              sessionId,
              turnId,
              actionId,
              openAction,
              opened.ok ? 'done' : 'error',
              settings.mode,
              openDecision.risk,
              opened.detail
            )
            if (opened.ok) {
              this.sessionApps.add(compound.app.trim().toLowerCase())
              // The rest is done in that app: its first look waits until it is in front.
              await this.waitForFrontApp(compound.app, frontBefore, signal)
              if (this.epoch !== epochAtStart || signal.aborted) return
              this.deps.frames.invalidate?.()
              turnGoalText = compound.rest
              prelaunchedLedger = `- Step 0 (pre-launch): ok: open-app (${compound.app})`
              // If the remainder itself is a local command (e.g. "open Chrome and search for Tokyo"), run it with 0 LLM calls!
              const restLocal = parseLocalCommand(compound.rest, {
                now: this.now(),
                platform: process.platform,
                lastScroll: this.lastScroll,
                ...this.screenContext(),
                frontApp: compound.app
              })
              if (restLocal) {
                local = restLocal
              }
            }
          }
        }
      }
    }
    if (local?.numbered) this.numbered = { at: this.now(), targets: local.numbered }
    const teaching = !preplanned && !local && asksToBeShown(turnGoalText)
    const maxSteps = local || preplanned ? 1 : this.resolveMaxSteps()
    const stepLedger: string[] = prelaunchedLedger ? [prelaunchedLedger] : []
    let noChangeStreak = 0
    let stalled: StalledAction[] = []
    let failStreak = 0
    let refusedStreak = 0
    let lastStepFastOnly = false
    let lastStepKeyOrTypeOnly = false
    let lastStepMoved = false
    let pendingInspectFrame: ObservedFrame | null = null
      for (let stepIndex = 0; stepIndex < maxSteps; stepIndex += 1) {
        if (this.epoch !== epochAtStart || signal.aborted) return
        const currentSettings = this.deps.settings()
        executionMode = currentSettings.mode
        const stepTurnId = stepIndex === 0 ? turnId : this.newId('turn')
        assistantSay = undefined
        planActions = []
        livePlan = undefined
        cutPlan = undefined
        planCut = false
        streaming = undefined
        blindStep = false
        // The last look at the screen, for the settle check before this step's screenshot.
        const lastLook = referenceFrame as ObservedFrame | null
        const inspectFrame: ObservedFrame | null = pendingInspectFrame
        pendingInspectFrame = null
        this.lastChangedBox = null
        this.refocusedThisTurn = false
        this.justClicked = null
        referenceFrame = null
        turnBaseline = null
        turnSignatures = []
        repeatBlockedCount = 0
        unverified = undefined
        chainBroken = undefined
        batchMoved = false
        pendingFront = null
        postCheckVerifiedCount = 0
        postCheckUnverifiedCount = 0
        turnMoved = false
        toolProvider = undefined
        toolCallId = undefined
        toolResultFrame = undefined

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

        if (stepIndex > 0) this.deps.frames.invalidate?.()

        this.setPhase('thinking', sessionId)

        if (local && stepIndex === 0) {
          planActions = validateActionPlan({ actions: local.actions }).actions
          clocks.observeMs = 0
          clocks.transportMs = 0
          clocks.inferenceMs = 0
          responseReadyAt = this.now()
        } else if (preplanned && stepIndex === 0) {
          const activeApp = await this.freshActiveApp()
          if (this.epoch !== epochAtStart || signal.aborted) return
          const blockedExcludedApp = matchExcludedApp(activeApp, currentSettings.excludedApps)
          if (blockedExcludedApp) {
            toolCallId = preplanned.callId
            externalSubmitToolResult = preplanned.submitToolResult
            toolResultSummary = `Paused: "${blockedExcludedApp}" is in Excluded apps.`
            this.emit({
              type: 'error',
              sessionId,
              code: 'excluded-app',
              message: `Paused: "${blockedExcludedApp}" is in Excluded apps. Switch windows or update Settings › Privacy.`,
              recoverable: true,
              at: this.now()
            })
            this.setPhase('idle', sessionId)
            return
          }
          const frame = await this.observeWithElements(this.safeSnapshot({ reuseWithinMs: 250 }))
          if (this.epoch !== epochAtStart || signal.aborted) return
          if (frame) {
            this.lastDisplay = frame.display
            referenceFrame = frame
            turnBaseline = frame
            clocks.observeMs = Math.max(0, this.now() - frame.capturedAt)
          }
          const validation = validateActionPlan({ actions: preplanned.actions, say: preplanned.say })
          if (!validation.ok) {
            toolCallId = preplanned.callId
            externalSubmitToolResult = preplanned.submitToolResult
            toolResultSummary = 'model returned an invalid plan'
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
          assistantSay = preplanned.say ?? extractSay({ say: preplanned.say })
          toolCallId = preplanned.callId
          externalSubmitToolResult = preplanned.submitToolResult
          clocks.transportMs = 0
          clocks.inferenceMs = 0
          responseReadyAt = this.now()
        } else {
          const providerId = currentSettings.providerId
          const activeApp = await this.freshActiveApp()
          if (this.epoch !== epochAtStart || signal.aborted) return
          const blockedExcludedApp = matchExcludedApp(activeApp, currentSettings.excludedApps)
          if (blockedExcludedApp) {
            this.emit({
              type: 'error',
              sessionId,
              code: 'excluded-app',
              message: `Paused: "${blockedExcludedApp}" is in Excluded apps. Switch windows or update Settings › Privacy.`,
              recoverable: true,
              at: this.now()
            })
            this.setPhase('idle', sessionId)
            return
          }
          // Pure conversational follow-ups ("why did you do that?", "방금 뭐 했어?")
          // skip screen capture, AX probing, and image upload (Opensky `app/conversation.js`).
          const screenFree = stepIndex === 0 && !prelaunchedLedger && isScreenFreeFollowUp(turnGoalText, this.history)
          // Planning may already be under way from the pause before speech ended: same words, same screen.
          const prefetched = stepIndex === 0 && !screenFree && !prelaunchedLedger ? this.takePrefetch(turnGoalText, providerId) : undefined
          const canReuseVerifiedFastFrame: boolean =
            stepIndex > 0 &&
            lastStepKeyOrTypeOnly &&
            lastStepMoved &&
            lastLook !== null &&
            this.now() - lastLook.capturedAt <= 180
          const frame: ObservedFrame | null = screenFree
            ? null
            : inspectFrame
              ? inspectFrame
              : prefetched
                ? prefetched.frame
                : canReuseVerifiedFastFrame
                  ? await this.observeWithElements(
                      Promise.resolve(this.ensureEncodedFrame(lastLook)),
                      { afterSettle: true }
                    )
                  : await this.observeWithElements(
                      stepIndex > 0
                        ? this.settledSnapshot(lastLook, signal, lastStepFastOnly ? 2 : SETTLE_LOOKS)
                        : this.safeSnapshot({ reuseWithinMs: 200 }),
                      stepIndex > 0
                        ? { afterSettle: true }
                        : {
                            skipAxRefresh:
                              step0ElementsFreshAt > 0 && this.now() - step0ElementsFreshAt < 500
                          }
                    )
          if (this.epoch !== epochAtStart || signal.aborted) {
            prefetched?.abort.abort()
            return
          }
          const stepElements = screenFree ? undefined : this.numberedElements(frame)
          // Text-first step: planned from the control list, the screenshot kept here for the post-click check.
          blindStep =
            stepIndex === 0 &&
            maxSteps > 1 &&
            !screenFree &&
            !inspectFrame &&
            (prefetched ? prefetched.blind : this.textFirst(turnGoalText, this.deps.getProvider(providerId), stepElements, currentSettings))
          if (frame) {
            this.lastDisplay = frame.display
            // Keep the full-screen frame as referenceFrame when sending an inspect zoom crop,
            // so post-check diffs still compare full-screen frames.
            referenceFrame = inspectFrame ? (lastLook ?? frame) : frame
            turnBaseline = referenceFrame
            clocks.observeMs = Math.max(0, this.now() - frame.capturedAt)
            if (!prefetched && !blindStep) {
              this.egress?.recordFrame(providerId)
              this.budget?.recordFrame()
            }
          } else if (screenFree) {
            clocks.observeMs = 0
          }
          const ledgerTail = compactStepLedger(stepLedger, 8)
          const stepGoalText =
            stepIndex === 0 && !ledgerTail
              ? turnGoalText
              : ledgerTail
                ? `Continue working toward the user's goal: ${turnGoalText}\nSteps completed so far:\n${ledgerTail}`
                : `Continue working toward the user's goal: ${turnGoalText}`
          const prompts = this.stepPrompts(
            stepGoalText,
            frame,
            activeApp,
            currentSettings,
            stepIndex === 0 ? correctionContext : [],
            stepIndex === 0,
            stepElements,
            blindStep
          )
          // Feedback is shown once to the next planning request.
          this.turnFeedback = []
          const provider = this.deps.getProvider(providerId)
          if (!prefetched) {
            this.budget?.recordRequest()
            this.egress?.recordText(providerId, stepGoalText)
          }
          // One click on a listed control may be the whole request: ask that short question beside the plan.
          // Skip quick pick when a prefetched stream has already started delivering deltas.
          const pickFrom =
            stepIndex === 0 &&
            !(prefetched && prefetched.deltas.length > 0) &&
            (provider.descriptor.kind === 'turn' || this.deps.controlPicker?.(providerId)?.available)
              ? stepElements
              : undefined
          const quick = pickFrom && quickPickable(text, pickFrom)
            ? this.startQuickPick(provider, text, pickFrom, activeApp, { sessionId, turnId: stepTurnId }, signal)
            : undefined
          // The full plan is called off when the quick pick answers first.
          const planAbort = new AbortController()
          signal.addEventListener('abort', () => planAbort.abort(), { once: true })
          const callId = this.newId('call')
          const startedAt = this.now()
          this.emit({
            type: 'tool_call',
            sessionId,
            turnId: stepTurnId,
            callId,
            name: `provider:${providerId}`,
            status: 'running',
            summary: stepIndex === 0 ? 'Planning next actions' : `Planning step ${stepIndex + 1}`,
            startedAt
          })
          let response: ProviderResponse
          try {
            let retried = false
            let live = new LivePlan()
            // The speculative plan: replay what it has written so far, then follow it live.
            const fromPrefetch = (into: LivePlan, entry: Prefetch): Promise<ProviderResponse> => {
              for (const delta of entry.deltas) into.push(delta)
              entry.listeners.add((delta) => into.push(delta))
              planAbort.signal.addEventListener('abort', () => entry.abort.abort(), { once: true })
              return entry.promise
            }
            const ask = (into: LivePlan, use = prompts): Promise<ProviderResponse> => prefetched && into === live && !retried ? fromPrefetch(into, prefetched) : provider.plan({
              sessionId,
              turnId: stepTurnId,
              prompt: provider.descriptor.kind === 'realtime' ? use.userPrompt : use.prompt,
              systemPrompt: use.systemPrompt,
              userPrompt: use.userPrompt,
              frame: frame && !blindStep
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
              signal: planAbort.signal,
              onText: (delta) => into.push(delta)
            })
            let planning = ask(live)
            let first: ProviderResponse | undefined
            const picked: Promise<ProviderResponse> = quick
              ? quick.promise.then((action) => (action ? { providerId, actions: [action] } : new Promise<never>(() => undefined)))
              : new Promise<never>(() => undefined)
            try {
              first = await Promise.race([planning, live.started.then(() => undefined), picked])
              const quickWon = first !== undefined && quick !== undefined && first.actions.length === 1 && (await Promise.race([picked, Promise.resolve(undefined)])) === first
              if (quickWon) {
                planAbort.abort()
                planning.catch(() => undefined)
              } else {
                quick?.abort.abort()
              }
            } catch (error) {
              quick?.abort.abort()
              // Before any action ran, nothing is lost by asking once more (Freefall 0.3.0): a plan that could not
              // be read, or a passing failure (busy, dropped, a resident CLI that stopped) after a short wait.
              // Otherwise the person had to say it all again, ~5-10 s.
              const failure = error instanceof Error ? error.message : String(error)
              const wait = UNREADABLE_PLAN.test(failure) ? 0 : transientRetryWait(failure)
              if (signal.aborted || wait === undefined) throw error
              retried = true
              this.emit({ type: 'tool_call', sessionId, turnId: stepTurnId, callId, name: `provider:${providerId}`, status: 'error', error: `${failure} (asking once more)`, startedAt, durationMs: this.now() - startedAt })
              if (wait > 0) await this.sleep(wait, signal)
              if (signal.aborted) throw error
              live = new LivePlan()
              planning = ask(live)
              first = await Promise.race([planning, live.started.then(() => undefined)])
            }
            // A whole reply that cannot run, before any action did: say what was wrong once (Opensky codex.js
            // correction round) instead of ending the request.
            const firstCheck = first ? validateActionPlan({ actions: first.actions, say: first.say }) : undefined
            if (first && firstCheck && !firstCheck.ok && !signal.aborted) {
              retried = true
              const fix = this.stepPrompts(
                stepGoalText,
                frame,
                activeApp,
                currentSettings,
                [
                  ...(stepIndex === 0 ? correctionContext : []),
                  `Your last reply could not run, so nothing ran: ${firstCheck.errors.slice(0, 3).join('; ')}. Reply again with a valid plan.`
                ],
                stepIndex === 0,
                stepElements,
                blindStep
              )
              live = new LivePlan()
              planning = ask(live, fix)
              first = await Promise.race([planning, live.started.then(() => undefined)])
            }
            if (first) {
              response = first
            } else {
              // First action is ready: start acting now and settle the rest after the loop.
              livePlan = live
              cutPlan = () => {
                planCut = true
                planAbort.abort()
                live.end()
              }
              streaming = planning.then(
                (full) => {
                  live.end(validateActionPlan({ actions: full.actions }).actions)
                  return full
                },
                (error: unknown) => {
                  live.end()
                  throw error
                }
              )
              streaming.catch(() => undefined)
              response = { providerId, actions: live.actions, say: live.say }
            }
            toolProvider = provider
            this.egress?.recordTokens(response.usage)
            this.budget?.recordTokens(response.usage)
            if (response.callId) toolCallId = response.callId
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            if (this.epoch !== epochAtStart || signal.aborted) {
              this.emit({
                type: 'tool_call',
                sessionId,
                turnId: stepTurnId,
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
              turnId: stepTurnId,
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
              code: providerErrorCode(message),
              message: `${message} (${providerContext(currentSettings)})`,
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
            turnId: stepTurnId,
            callId,
            name: `provider:${providerId}`,
            status: 'success',
            summary: `${response.actions.length} action${response.actions.length === 1 ? '' : 's'} planned`,
            startedAt,
            durationMs: duration
          })
          const validation = validateActionPlan({ actions: response.actions, say: response.say })
          if (!validation.ok) {
            toolResultSummary = 'model returned an invalid plan'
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
          planActions = livePlan ? livePlan.actions : validation.actions
          assistantSay = response.say ?? extractSay({ say: response.say })
          responseReadyAt = this.now()
        }

        if (this.epoch !== epochAtStart || signal.aborted) return

        const moreStepsLikely =
          executionMode === 'drive' &&
          !local &&
          !preplanned &&
          currentSettings.providerId !== 'demo' &&
          stepIndex + 1 < maxSteps &&
          !planActions.some((a) => a.type === 'done' || a.type === 'ask')

        // A text-first step that found nothing to do from the list says nothing yet: it looks first.
        if (assistantSay && !(blindStep && !planActions.some(isMutatingAction) && (!livePlan || livePlan.isEnded))) {
          markFeedback()
          this.emit({
            type: 'transcript',
            sessionId,
            role: 'assistant',
            text: assistantSay,
            final: true,
            at: this.now()
          })
          if (currentSettings.ttsEnabled && this.deps.speak && !preplanned?.nativeAudio) {
            this.setPhase('speaking', sessionId)
            // Talk while acting, like Skydive: wait only when nothing follows, no streamed actions are still coming,
            // and the multi-step turn is actually concluding rather than transitioning to Step N+1.
            const speech = this.say(assistantSay, signal)
            if (!inputFollows(planActions, 0) && !moreStepsLikely && (!livePlan || livePlan.isEnded)) await speech
            if (this.epoch !== epochAtStart || signal.aborted) return
          }
        }

        const results: string[] = []
        let dispatchTotal = 0
        let doneSummary: string | undefined
        let hadFailure = false
        let focusClickUnverified = false
        let userDenied = false
        let mutatingExecuted = 0
        // The question ran out with no answer: nothing was done, but nobody said no (Opensky ASK-2).
        let noAnswer = false
        let stuckTriggered = false
        // A text-first step the control list could not ground: the next step brings the screenshot.
        let blindLook = false
        // Propagate verified AX text/search-field role from a focus click to the immediately
        // following batched `type` / `key(Enter)` so safe search typing isn't over-prompted.
        let lastClickedFieldRole: string | undefined

        // Once the chain broke, the rest of the reply was planned on top of it and would only be skipped:
        // stop the stream instead of waiting for the model to finish writing it.
        const stopBrokenStream = (): void => {
          if (chainBroken && livePlan && !livePlan.isEnded) cutPlan?.()
        }
        for (let index = 0; index < planActions.length || (stopBrokenStream(), await livePlan?.has(index)); index += 1) {
          const planned = planActions[index]
          if (!planned) continue
          // Named after the control under it, so the card and the safety check both see "Send".
          const onScreen = this.deps.platform.visibleElements?.(this.lastDisplay?.bounds) ?? null
          const listed = this.listedTarget(planned, onScreen)
          const axTarget =
            planned.type === 'click' || planned.type === 'type'
              ? planned.element !== undefined
                ? this.elementTable.resolve(planned.element, onScreen)
                : planned.type === 'click'
                  ? planned.label
                    ? namedControl(planned.label, onScreen)
                    : hitAt(planned.x, planned.y, onScreen)
                  : undefined
              : undefined
          const action = withTargetLabel(listed ?? planned, onScreen)
          if (stepIndex === 0 && skipEarlySignatures.length > 0) {
            const earlyIdx = skipEarlySignatures.indexOf(guardSignature(action))
            if (earlyIdx !== -1) {
              skipEarlySignatures.splice(earlyIdx, 1)
              results.push(`ok: ${action.type} (early-start)`)
              turnMoved = true
              continue
            }
          }
          const actionId = this.newId('action')
          // "[open-app Missing, type hello]" typed into the app in front; "[click Delete (blocked), click OK]" pressed OK.
          if (chainBroken && isMutatingAction(action)) {
            hadFailure = true
            this.emitAction(sessionId, turnId, actionId, action, 'skipped', executionMode, undefined, 'after-failure')
            results.push(`skipped: after-failure (${action.type})`)
            continue
          }
          if (listed === null) {
            chainBroken ??= `control #${(planned as { element?: number }).element} was gone`
            hadFailure = true
            this.emitAction(sessionId, turnId, actionId, planned, 'skipped', executionMode, undefined, 'stale-target')
            results.push(`skipped: stale-target (${planned.type})`)
            this.pushFeedback(
              `Control #${(planned as { element?: number }).element} is no longer on screen. Look at the new list before acting.`
            )
            continue
          }
          const skipAll = (detail: string, from = index): void => {
            hadFailure = true
            for (let rest = from; rest < planActions.length; rest += 1) {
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
          skipAll('cut-short')
          break
        }

        // Planned without the screenshot: a coordinate or a crop would be a guess. Stop and look.
        if (blindStep && !groundedWithoutScreen(planned, planActions[index - 1])) {
          skipAll('needs-screenshot')
          results.push(`skipped: needs-screenshot (${planned.type})`)
          blindLook = true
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
          skipAll('cut-short')
          break
        }
        if (budgetStatus && budgetStatus.level === 'warn') this.emitBudget(budgetStatus, sessionId)

        let secure = false
        const needsSecureCheck =
          action.type === 'type' || (action.type === 'key' && isPasteKeyCombo(action.keys))
        if (needsSecureCheck && this.deps.platform.isSecureFieldFocused) {
          try {
            secure = await this.deps.platform.isSecureFieldFocused()
          } catch {
            secure = false
          }
        }
        const activeAppNow = isMutatingAction(action)
          ? await this.freshActiveApp()
          : (this.deps.platform.activeApp?.() ?? null)
        if (this.epoch !== epochAtStart || signal.aborted) {
          skipAll('cut-short')
          break
        }
        const activeAppKey = (activeAppNow?.name ?? '').trim().toLowerCase()
        const recentTypedText =
          this.recentTyped &&
          this.recentTyped.app === activeAppKey &&
          this.now() - this.recentTyped.at <= TYPED_BUFFER_TTL_MS
            ? this.recentTyped.text
            : undefined
        const focused =
          action.type === 'type' || action.type === 'key'
            ? this.deps.platform.focusedField?.() ?? null
            : null
        const focusedIsSafeField =
          focused !== null &&
          focused.editable &&
          !focused.secure &&
          SAFE_TEXT_FIELD_ROLE.test(focused.role)
        const clickedIsSafeField =
          lastClickedFieldRole !== undefined && SAFE_TEXT_FIELD_ROLE.test(lastClickedFieldRole)
        const clickedIsSearchField =
          lastClickedFieldRole !== undefined && /^search\s*field$/i.test(lastClickedFieldRole)
        const isSafeApp = Boolean(activeAppKey) && !TERMINAL_OR_MESSENGER.test(activeAppKey)
        const safeSearchField =
          (action.type === 'type' || action.type === 'key') &&
          isSafeApp &&
          ((axTarget !== undefined && /^search\s*field$/i.test(axTarget.role)) ||
            clickedIsSearchField ||
            (focused !== null && focused.editable && !focused.secure && /^search\s*field$/i.test(focused.role)))
        const safeTextField =
          action.type === 'type' &&
          ((axTarget !== undefined && SAFE_TEXT_FIELD_ROLE.test(axTarget.role)) ||
            clickedIsSafeField ||
            focusedIsSafeField) &&
          isSafeApp
        const policyCtx: PolicyContext = {
          approvalMode: currentSettings.approvalMode,
          executionMode: currentSettings.mode,
          approved: new Set(this.sessionApproved),
          sessionApps: new Set(this.sessionApps),
          sessionDomains: new Set(this.sessionDomains),
          secureFieldFocused: secure,
          sensitiveTitle:
            action.type === 'type' || action.type === 'key'
              ? this.sensitiveTitleActive(activeAppNow)
              : false,
          systemAuthApp: isSystemAuthApp(activeAppNow),
          promptInjectionGuard: currentSettings.promptInjectionGuard,
          afterSelectAll: this.selectedAll,
          requestText: this.sessionRequestText,
          ...(recentTypedText ? { recentTypedText } : {}),
          ...(safeTextField ? { safeTextField: true } : {}),
          ...(safeSearchField ? { safeSearchField: true } : {})
        }
        const evaluated = evaluateAction(action, policyCtx)
        const isSafeNamedClick =
          !local?.numbered &&
          local?.actions.length === 1 &&
          action.type === 'click' &&
          assessAction(action).risk === 'safe'
        const allowWithoutNumberPick =
          isSafeNamedClick &&
          (currentSettings.approvalMode === 'full-access' ||
            (Boolean(local?.wordPick) && currentSettings.approvalMode === 'risky-only'))
        const policyDecision: PolicyDecision =
          // Numbered picks ("click 3") always ask even in full-access; exact CLICK_NAMED asks in risky-only;
          // unambiguous safe single-click wordPick runs hands-free in risky-only & full-access (still asks in ask mode).
          local?.confirm && index === 0 && evaluated.effect === 'allow' && !allowWithoutNumberPick
            ? {
                ...evaluated,
                effect: 'ask',
                reason: 'Clicking by number or name always asks: speech can mishear it',
                reasonKey: 'hud.reasonNumberPick',
                scopes: ['once']
              }
            : evaluated
        // Decision risk may only upgrade allow -> one-time ask. SafetyPolicy
        // block/pinned-ask always wins (applyDecisionRisk preserves both).
        const decision = decisionAnswers
          ? applyDecisionRisk(
              policyDecision,
              decisionAnswers,
              currentSettings.approvalMode,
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

        const ownUi = await this.ownUiHit(action)
        if (ownUi) {
          if (this.epoch !== epochAtStart || signal.aborted) {
            skipAll('cut-short')
            break
          }
          hadFailure = true
          this.emitAction(
            sessionId,
            turnId,
            actionId,
            action,
            'skipped',
            executionMode,
            decision.risk,
            'own-ui'
          )
          results.push(`skipped: own-ui (${action.type})`)
          this.pushFeedback(await this.ownUiFeedback(ownUi))
          continue
        }

        if (teaching && TEACH_SKIPS.has(action.type)) {
          this.emitAction(sessionId, turnId, actionId, action, 'skipped', executionMode, decision.risk, 'teach-only')
          results.push(`skipped: ${action.type} (the user asked where or how, not for it to be done)`)
          this.pushFeedback('The user asked where or how: point at the control with annotate and say the next step. Do not click, type, press keys or open apps for them.')
          continue
        }

        if (decision.effect === 'block') {
          hadFailure = true
          if (isMutatingAction(action)) chainBroken ??= `${action.type} was blocked`
          this.emitAction(
            sessionId,
            turnId,
            actionId,
            action,
            'blocked',
            executionMode,
            decision.risk,
            decision.reason,
            undefined,
            decision.reasonKey
          )
          results.push(`blocked: ${decision.reason}`)
          continue
        }

        if (action.type === 'open-app') {
          const appCheck = await this.checkInstalledApp(action.app)
          if (this.epoch !== epochAtStart || signal.aborted) {
            skipAll('cut-short')
            break
          }
          if (!appCheck.ok) {
            hadFailure = true
            chainBroken ??= `"${action.app}" did not open`
            this.emitAction(
              sessionId,
              turnId,
              actionId,
              action,
              'skipped',
              executionMode,
              decision.risk,
              appCheck.reason
            )
            results.push(
              `${appCheck.reason}: ${appCheck.candidates.join(', ') || action.app}`
            )
            this.pushOpenAppFeedback(action.app, appCheck)
            continue
          }
        }

        // Stall memory (Opensky ACT-16): what showed nothing earlier in this request is not tried again as is.
        const stall = canVerify && isMutatingAction(action)
          ? stalledRepeat(
              action,
              stalled,
              planActions.slice(0, index).some((a) => a.type === 'click' || a.type === 'double-click' || a.type === 'triple-click')
            )
          : undefined
        if (stall) {
          hadFailure = true
          this.emitAction(sessionId, turnId, actionId, action, 'skipped', executionMode, decision.risk, 'stalled')
          results.push(`skipped: no effect before (${action.type})`)
          this.pushFeedback(STALLED_FEEDBACK[stall])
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
        // coordinate actions until the turn ends (Opensky Guard.after). After an
        // app that did not visibly open, keys and typing too: they would go to the
        // app in front before it (Freefall 7b05b12, "add 2 and 2" typed into Finder).
        const keyInput = action.type === 'type' || action.type === 'key'
        if (canVerify && unverified && (isCoordinateAction(action) || (unverified === 'open-app' && keyInput))) {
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

        // The app opened earlier in this reply may still be coming up: its window drawing counts as a change,
        // but keys sent now go to the app in front before it ("open Notes and type hi" typed into Finder).
        if (keyInput && pendingFront && executionMode !== 'dry-run') {
          const opened = pendingFront
          pendingFront = null
          if (!(await this.waitForFrontApp(opened.app, opened.before, signal))) {
            if (this.epoch !== epochAtStart || signal.aborted) {
              skipAll('cut-short', index)
              break
            }
            hadFailure = true
            chainBroken ??= `"${opened.app}" is not in front`
            this.emitAction(sessionId, turnId, actionId, action, 'skipped', executionMode, decision.risk, 'not-in-front')
            results.push(`skipped: not-in-front (${action.type})`)
            this.pushFeedback(
              `"${opened.app}" did not come to the front, so nothing was typed. Look at the screen and bring it forward (click its window) before typing.`
            )
            continue
          }
        }

        let approvedNow = false
        let appBeforeApproval: string | null = null
        if (decision.effect === 'ask') {
          this.refocusedThisTurn = false
          appBeforeApproval = this.activeAppSignature(activeAppNow)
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
            decision.reason,
            undefined,
            decision.reasonKey
          )
          markFeedback()
          const outcome = await this.awaitApproval({ sessionId, turnId: stepTurnId, action, decision, settings: currentSettings })
          if (!outcome.allowed) {
            userDenied = true
            noAnswer = outcome.reason === 'Approval expired'
            this.emitAction(sessionId, turnId, actionId, action, 'skipped', executionMode, decision.risk, outcome.reason)
            results.push(`denied: ${action.type}`)
            // The rest was planned on top of this step: without it, none of it runs.
            skipAll('cut-short', index + 1)
            break
          }
          approvedNow = true
          if (outcome.scope === 'session') this.sessionApproved.add(decision.signature)
        }

        const approvalPatchCheck =
          approvedNow && canVerify && isMutatingAction(action) && guardTargetPoint(action) !== null
        if (approvalPatchCheck) {
          // Let the approval surface settle before re-checking the target
          // patch (Opensky guard: 85 ms after approval).
          await this.sleep(APPROVAL_SETTLE_MS, signal)
        }
        if (this.epoch !== epochAtStart || signal.aborted) {
          skipAll('cut-short')
          break
        }
        // Post-approval foreground-app guard (Iter 71): if the active application
        // switched to a different app while the user was reviewing the approval card,
        // refuse rather than firing the approved input into the wrong app.
        if (approvedNow && isMutatingAction(action) && action.type !== 'open-app' && appBeforeApproval) {
          const appAfterApproval = this.activeAppSignature(await this.freshActiveApp())
          if (this.epoch !== epochAtStart || signal.aborted) {
            skipAll('cut-short')
            break
          }
          const beforeName = appBeforeApproval.split('|')[0]
          const afterName = appAfterApproval?.split('|')[0]
          if (beforeName && afterName && beforeName !== afterName) {
            hadFailure = true
            this.emitAction(sessionId, turnId, actionId, action, 'skipped', executionMode, decision.risk, 'stale-target')
            results.push(`skipped: stale-target (${action.type})`)
            this.pushFeedback(
              `The active application changed from "${beforeName}" to "${afterName}" while waiting for approval. Look at the screen again before acting.`
            )
            continue
          }
        }
        // Post-approval secure-field re-check: if focus moved into a password field while
        // the user was reviewing the approval card, hard-block typing or pasting.
        if (approvedNow && needsSecureCheck && this.deps.platform.isSecureFieldFocused) {
          let secureAfter = false
          try {
            secureAfter = await this.deps.platform.isSecureFieldFocused()
          } catch {
            secureAfter = false
          }
          if (secureAfter) {
            hadFailure = true
            this.emitAction(
              sessionId,
              turnId,
              actionId,
              action,
              'blocked',
              executionMode,
              'destructive',
              action.type === 'key'
                ? 'Pasting into a secure password field is blocked'
                : 'Typing into a secure password field is blocked',
              undefined,
              'hud.reasonSecureFieldBlocked'
            )
            results.push(`blocked: ${action.type} (secure field)`)
            continue
          }
        }
        // Post-approval AX identity re-verification (Iter 49): if the approved action
        // targeted a numbered control, confirm it is still on screen before clicking.
        if (approvedNow && 'element' in planned && planned.element !== undefined) {
          const freshAx = this.deps.platform.refreshElements
            ? await this.deps.platform.refreshElements(this.lastDisplay?.bounds).catch(() => null)
            : (this.deps.platform.visibleElements?.(this.lastDisplay?.bounds) ?? null)
          if (this.epoch !== epochAtStart || signal.aborted) {
            skipAll('cut-short')
            break
          }
          if (freshAx && !this.elementTable.resolve(planned.element, freshAx)) {
            hadFailure = true
            this.emitAction(sessionId, turnId, actionId, action, 'skipped', executionMode, decision.risk, 'stale-target')
            results.push(`skipped: stale-target (${action.type})`)
            this.pushFeedback(
              `Control #${planned.element} disappeared while waiting for approval. Look at the new screen before acting.`
            )
            continue
          }
        }

        if (index > 0 && isMutatingAction(action)) {
          await this.sleep(ACTION_SPEED_DELAYS[currentSettings.actionSpeed], signal)
        }
        if (this.epoch !== epochAtStart || signal.aborted) {
          skipAll('cut-short')
          break
        }
        // Never act into keys or a mouse button the person is holding (Opensky ACT-5).
        if (executionMode === 'drive' && isMutatingAction(action) && !this.background() && !(await this.waitForHandsOff(signal))) {
          skipAll('cut-short')
          this.handleTakeover('Keys or mouse button held by user')
          break
        }

        // Stale-target guard (Freefall `stale()`): when the reference frame is
        // older than 1.5 s — or right after approval — compare the target patch
        // on a fresh capture first. Skip pre-click screenshot check when a live
        // AX element just confirmed the control's exact position (unless after approval).
        const resolvedLiveAxElement =
          'element' in planned && planned.element !== undefined && listed !== undefined && listed !== null && onScreen !== null
        let preActionFrame: ObservedFrame | null = referenceFrame
        if (canVerify && isMutatingAction(action)) {
          const point = guardTargetPoint(action)
          // [click "Compose", click "To" at x,y]: the second point was read off the screen before the first
          // changed it. Compare its spot with the screen the reply was planned on, not the one just checked
          // (Freefall `stale()`; Opensky pauses any click after a change in the same batch).
          const plannedOn = batchMoved && !resolvedLiveAxElement ? turnBaseline : null
          if (
            point &&
            referenceFrame &&
            (approvedNow || plannedOn || (!resolvedLiveAxElement && this.now() - referenceFrame.capturedAt > STALE_FRAME_AGE_MS))
          ) {
            const latest = await this.safeSnapshot({ fresh: true, diffOnly: true })
            if (this.epoch !== epochAtStart || signal.aborted) {
              skipAll('cut-short')
              break
            }
            if (latest) {
              const stale = await this.isTargetStale(plannedOn ?? referenceFrame, latest, point, approvedNow || plannedOn !== null)
              referenceFrame = latest
              preActionFrame = latest
              if (stale) {
                hadFailure = true
                // What was meant to follow it (typing into the field it would have clicked) is not done either.
                chainBroken ??= 'stale-target'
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
                  plannedOn
                    ? 'An earlier action in your reply changed the screen where this one would land, so it did not run. Plan it from the new screen.'
                    : 'The target moved before this action ran. Look at the screen again before acting.'
                )
                continue
              }
            }
          }
          if (!preActionFrame) {
            preActionFrame = await this.safeSnapshot({ reuseWithinMs: 180 })
            if (this.epoch !== epochAtStart || signal.aborted) {
              skipAll('cut-short')
              break
            }
            referenceFrame = preActionFrame
          }
          if (!turnBaseline) turnBaseline = preActionFrame
          turnSignatures.push(guardSignature(action))
        }

        if (executionMode === 'drive' && isMutatingAction(action)) {
          const quiet = await this.waitForQuietInput(signal)
          if (this.epoch !== epochAtStart || signal.aborted) {
            skipAll('cut-short')
            break
          }
          if (!quiet) {
            skipAll('cut-short')
            break
          }
        }

        markFeedback()
        this.setPhase('acting', sessionId)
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
        const appBefore = canVerify && isMutatingAction(action) ? this.activeAppSignature() : null
        const frontBeforeOpen = action.type === 'open-app' ? this.activeAppName() : undefined
        const display = this.lastDisplay ?? DEFAULT_DISPLAY
        try {
          if (isMutatingAction(action)) mutatingExecuted += 1
          this.anchorDetectorToCurrentPointer()
          this.emitPointer(sessionId, turnId, actionId, action, executionMode)
          const result = await this.executeDriverAction(action, {
            dryRun: executionMode === 'dry-run',
            display,
            signal,
            onAnchor: (point) => {
              if (point) {
                this.lastOwnAnchor = point
                this.detector.anchorAt(point)
              }
            }
          }, axTarget)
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
              // It may have run in part (half the text typed): not "not run".
              'interrupted'
            )
            results.push(`cancelled: ${action.type}`)
            skipAll('cut-short', index + 1)
            break
          }
          if (result.ok) {
            if (action.type === 'open-app' && executionMode !== 'dry-run') pendingFront = { app: action.app, before: frontBeforeOpen }
            // Post-check (Opensky Guard.after): sample after the action and, while
            // nothing changed yet, wait and resample (120 ms; a click up to ~1 s).
            let postCheck: 'verified' | 'unverified' | undefined
            if (canVerify && isMutatingAction(action)) {
              const point = guardTargetPoint(action)
              let after: ObservedFrame | null = null
              // Enter (and typing that submits) loads a page or sends a form like a click does: a 120 ms look
              // missed the new page and cost a whole extra brain step to "check" it (TASK-54).
              const submits =
                (action.type === 'key' && /^(?:enter|return|numpadenter)$/i.test(parseKeyCombo(action.keys).key)) ||
                (action.type === 'type' && action.submit === true)
              if (preActionFrame) {
                const slow =
                  action.type === 'click' ||
                  action.type === 'double-click' ||
                  action.type === 'triple-click' ||
                  action.type === 'open-app' ||
                  submits
                const waits =
                  action.type === 'open-app' && inputFollows(planActions, index + 1)
                    ? OPEN_APP_WAITS_MS
                    : slow
                      ? CLICK_CHECK_WAITS_MS
                      : FAST_CHECK_WAITS_MS
                const beforeToggleOn =
                  action.type === 'click' && axTarget?.on !== undefined ? axTarget.on : undefined
                // A scroll counts only when the content under the wheel moved that way: a clock or a video elsewhere
                // made a scroll at the end of a page read as done, and the brain scrolled again (Opensky).
                const scrollAt = this.scrollCheckPoint(action, point, preActionFrame)
                let toggleFlipped = false
                let toggleStillUnchanged = false
                let changed = false
                for (const wait of [0, ...waits]) {
                  if (wait) await this.sleep(wait, signal)
                  if (this.epoch !== epochAtStart || signal.aborted) break
                  after = await this.safeSnapshot({ fresh: true, diffOnly: true })
                  const appAfter = this.activeAppSignature()
                  const appSwitched = appBefore !== null && appAfter !== null && appAfter !== appBefore
                  let pixelChanged = false
                  if (!appSwitched) {
                    const motion = scrollAt && after ? await this.scrollMotionOf(preActionFrame, after, scrollAt) : 'unknown'
                    pixelChanged = motion === 'unknown' ? await this.frameChanged(preActionFrame, after, point, true) : motion === 'moved'
                  }
                  if (
                    beforeToggleOn !== undefined &&
                    !appSwitched &&
                    !pixelChanged &&
                    this.deps.platform.refreshElements
                  ) {
                    const refreshed = await this.deps.platform
                      .refreshElements(this.lastDisplay?.bounds)
                      .catch(() => null)
                    const afterToggle = refreshed?.find(
                      (el) =>
                        (axTarget?.axHandle && el.axHandle === axTarget.axHandle) ||
                        (el.role === axTarget?.role &&
                          el.label === axTarget?.label &&
                          Math.hypot(el.x - axTarget.x, el.y - axTarget.y) <= 25)
                    )
                    if (afterToggle?.on !== undefined) {
                      if (afterToggle.on !== beforeToggleOn) {
                        toggleFlipped = true
                        toggleStillUnchanged = false
                      } else {
                        toggleStillUnchanged = true
                      }
                    }
                  }
                  changed = appSwitched || toggleFlipped || pixelChanged
                  if (changed) break
                }
                if (this.epoch !== epochAtStart || signal.aborted) {
                  // It ran; only its check was cut off.
                  this.emitAction(sessionId, turnId, actionId, action, 'done', executionMode, decision.risk)
                  results.push(`ok: ${action.type}`)
                  skipAll('cut-short', index + 1)
                  break
                }
                postCheck = changed ? 'verified' : 'unverified'
                if (postCheck === 'unverified' && toggleStillUnchanged && axTarget) {
                  this.pushFeedback(
                    `Toggle "${axTarget.label}" is still ${beforeToggleOn ? 'on' : 'off'}. Try clicking its switch or label directly.`
                  )
                }
              } else {
                postCheck = 'unverified'
              }
              if (after) referenceFrame = after
              if (postCheck === 'verified') {
                stalled = []
                batchMoved = true
                turnMoved = true
                postCheckVerifiedCount += 1
                // Batched [click SearchField, type "lo-fi", done]: if a preceding focus-click produced
                // no diff because the field was already focused, a verified `type` right after confirms it worked.
                if (focusClickUnverified && action.type === 'type') {
                  focusClickUnverified = false
                  postCheckUnverifiedCount = Math.max(0, postCheckUnverifiedCount - 1)
                }
              } else {
                const isFocusClickBeforeType =
                  action.type === 'click' && planActions[index + 1]?.type === 'type'
                postCheckUnverifiedCount += 1
                unverified = action.type
                if (!isFocusClickBeforeType && stalled.length < 3) stalled.push(stalledAction(action))
                if (isFocusClickBeforeType) {
                  focusClickUnverified = true
                } else {
                  hadFailure = true
                  this.pushFeedback(
                    action.type === 'click' || action.type === 'double-click' || action.type === 'triple-click'
                      ? 'No visible change after the previous click. Use inspect{x,y,width,height} to zoom into the target, pick a listed #N control, or try a keyboard shortcut instead of repeating the same point.'
                      : submits
                        ? // Freefall: in web pages and in the background Return may not submit the form.
                          'No visible change after pressing Return: it may not submit here. Click the Search, Send or Submit button, or click the field first and press Return again.'
                        : 'No visible change after the previous action. Inspect the screen before continuing; do not repeat it.'
                  )
                }
              }
            }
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
            const resultDetail =
              action.type === 'type' || action.type === 'key' ? undefined : result.detail
            results.push(
              `ok: ${action.type}${resultDetail ? ` (${resultDetail})` : ''}${postCheck === 'unverified' ? ' (post-check-unverified)' : ''}`
            )
            this.recordScroll(action, true, executionMode)
            if (action.type === 'open-app' && this.background()) {
              this.pushFeedback(
                `Opened "${action.app}" while in Background mode; it may remain behind the active window, so do not open it again.`
              )
            }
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
            chainBroken ??= `${action.type} failed`
            results.push(
              `error: ${
                action.type === 'type' || action.type === 'key'
                  ? `${action.type} failed`
                  : (result.detail ?? action.type)
              }`
            )
          }
        } catch (error) {
          hadFailure = true
          chainBroken ??= `${action.type} failed`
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
          results.push(
            `error: ${action.type === 'type' || action.type === 'key' ? `${action.type} failed` : message}`
          )
        }

        if (action.type === 'click' || action.type === 'double-click') {
          lastClickedFieldRole =
            axTarget && SAFE_TEXT_FIELD_ROLE.test(axTarget.role) && !/secure/i.test(axTarget.role)
              ? axTarget.role
              : undefined
        } else if (action.type === 'open-app' || action.type === 'scroll') {
          lastClickedFieldRole = undefined
        } else if (
          action.type === 'key' &&
          !/^(?:enter|return|numpadenter)$/i.test(parseKeyCombo(action.keys).key)
        ) {
          lastClickedFieldRole = undefined
        }
        if (action.type === 'open-app') this.sessionApps.add(action.app.trim().toLowerCase())
        if (action.type === 'type') {
          for (const domain of extractTypedDomains(action.text)) this.sessionDomains.add(domain)
          if (executionMode === 'drive') {
            const appKey = (this.deps.platform.activeApp?.()?.name ?? '').trim().toLowerCase()
            const prev =
              this.recentTyped &&
              this.recentTyped.app === appKey &&
              this.now() - this.recentTyped.at <= TYPED_BUFFER_TTL_MS
                ? this.recentTyped.text
                : ''
            this.recentTyped = {
              app: appKey,
              text: `${prev}${action.text}`.slice(-400),
              at: this.now()
            }
            if (action.submit || /[\r\n]/.test(action.text)) this.recentTyped = null
          }
        }
        if (action.type === 'key' && /^(?:enter|return|numpadenter)$/i.test(parseKeyCombo(action.keys).key)) {
          this.recentTyped = null
        }
        if (action.type === 'inspect') {
          this.emit({
            type: 'annotation',
            sessionId,
            turnId: stepTurnId,
            annotation: {
              kind: 'box',
              x: action.x,
              y: action.y,
              width: action.width,
              height: action.height,
              label: 'Inspect',
              ttlMs: 3500
            },
            at: this.now()
          })
          const sourceFrame: ObservedFrame | null = referenceFrame ?? turnBaseline
          const cropped: ObservedFrame | null =
            sourceFrame && this.deps.frames.cropRegion
              ? await this.deps.frames.cropRegion(sourceFrame, action).catch(() => null)
              : null
          if (cropped) {
            pendingInspectFrame = cropped
            this.pushFeedback(
              `Zoomed into region (${action.x},${action.y} ${action.width}×${action.height}). The next image is that magnified region; keep action coordinates on the full 0–1000 screen.`
            )
          } else {
            this.pushFeedback(
              `Region zoom (${action.x},${action.y} ${action.width}×${action.height}) was unavailable; continue with the full screen.`
            )
          }
        }
        if (action.type === 'annotate') {
          this.lastMarkAt = this.now()
          if (this.lastMarks.turnId !== stepTurnId) this.lastMarks = { turnId: stepTurnId, marks: [] }
          this.lastMarks.marks.push(action.annotation)
          this.emit({
            type: 'annotation',
            sessionId,
            turnId: stepTurnId,
            annotation: action.annotation,
            at: this.now()
          })
        }
        if (action.type === 'say') {
          this.emit({
            type: 'transcript',
            sessionId,
            role: 'assistant',
            text: action.text,
            final: true,
            at: this.now()
          })
          if (currentSettings.ttsEnabled && this.deps.speak && !preplanned?.nativeAudio) {
            this.setPhase('speaking', sessionId)
            const speech = this.say(action.text, signal)
            if (!inputFollows(planActions, index + 1) && !moreStepsLikely) await speech
          }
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
          if (currentSettings.ttsEnabled && this.deps.speak && !preplanned?.nativeAudio) {
            this.setPhase('speaking', sessionId)
            try {
              await this.say(action.question, signal)
            } catch {
              // ignore speech errors
            }
          }
        }
        if (action.type === 'done') doneSummary = action.summary
      }
      if (focusClickUnverified) hadFailure = true

      if (streaming) {
        try {
          const full = await streaming
          this.egress?.recordTokens(full.usage)
          this.budget?.recordTokens(full.usage)
          // Some models write `say` after the actions; voice it now.
          if (!assistantSay && full.say) {
            assistantSay = full.say
            this.emit({ type: 'transcript', sessionId, role: 'assistant', text: full.say, final: true, at: this.now() })
            if (currentSettings.ttsEnabled && this.deps.speak) void this.say(full.say, signal)
          }
        } catch (error) {
          if (this.epoch !== epochAtStart || signal.aborted) return
          if (!planCut) {
            const message = error instanceof Error ? error.message : String(error)
            this.emit({ type: 'error', sessionId, code: providerErrorCode(message), message: `${message} (${providerContext(currentSettings)})`, recoverable: true, at: this.now() })
            this.setPhase('idle', sessionId)
            return
          }
        }
      }

      if (this.epoch !== epochAtStart || signal.aborted) return

      const mutating = planActions.some(isMutatingAction)
      const mutatingPlanned = planActions.filter(isMutatingAction).length
      const lastActionType = planActions[planActions.length - 1]?.type
      if (mutating && executionMode === 'drive' && planActions.length > 0) {
        const observeStart = this.now()
        // Reuse the fresh post-check frame when post-check already observed a change
        // after the last mutating action, eliminating a redundant 0 ms full-screen capture.
        const canReusePostCheck: boolean =
          canVerify &&
          referenceFrame !== null &&
          referenceFrame !== turnBaseline &&
          turnMoved &&
          !toolCallId &&
          lastActionType !== 'wait'
        const after: ObservedFrame | null = canReusePostCheck
          ? referenceFrame
          : await this.safeSnapshot({ fresh: true, diffOnly: !toolCallId })
        if (after) {
          referenceFrame = after
          if (!canReusePostCheck && turnBaseline && (await this.frameChanged(turnBaseline, after, null))) {
            turnMoved = true
          }
          if (toolCallId) {
            const encoded = this.ensureEncodedFrame(after)
            if (encoded) toolResultFrame = toFramePayload(encoded)
          }
        }
        clocks.appResponseMs = Math.max(0, this.now() - observeStart)
      } else if (toolCallId && executionMode === 'drive') {
        const after = await this.safeSnapshot({ fresh: true })
        if (after) {
          referenceFrame = after
          const encoded = this.ensureEncodedFrame(after)
          if (encoded) toolResultFrame = toFramePayload(encoded)
        }
      }

      // Repeat/stuck bookkeeping (Freefall `_after_repeat`): only turns that
      // actually reached the screen count, and only when nothing moved.
      if (canVerify && (turnSignatures.length > 0 || repeatBlockedCount > 0)) {
        if (repeatBlockedCount > 0 && repeatBlockedCount === mutatingPlanned) {
          hadFailure = true
          stuckTriggered = true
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
      this.emit({ type: 'latency', sessionId, turnId: stepTurnId, clocks, at: this.now() })
      recordedAnyStep = true
      turnHistoryActions.push(...planActions)
      turnHistoryResults.push(...results)
      if (assistantSay) turnHistorySay = assistantSay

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
      lastSummary = noAnswer
        ? 'Stopped: no answer to the question.'
        : userDenied
          ? 'Stopped after approval was denied.'
          : (doneSummary ?? fallbackSummary)
      const hasAsk = planActions.some((action) => action.type === 'ask')
      // A text-first step that did nothing never ends the turn ("done" unseen is a guess): it looks, then acts.
      if (blindStep && mutatingExecuted === 0 && !hasAsk && !userDenied) blindLook = true
      if (blindLook) this.pushFeedback(BLIND_LOOK_FEEDBACK)
      const hasDone =
        !blindLook && (planActions.some((action) => action.type === 'done') || (Boolean(local) && !hadFailure))
      // Honest completion: mutating plans need an explicit done plus visible
      // post-check evidence when frame comparison is available.
      const verifiedEffects = canVerify
        ? postCheckVerifiedCount > 0 && postCheckUnverifiedCount === 0
        : true
      // Opendive `aefc06e` finish_on_success: a done sent with the last action ends the task
      // without another model call, but only once the screen confirms it; otherwise look again.
      const confirmedDone = hasDone && (!mutating || (!hadFailure && verifiedEffects))
      const hasSay = planActions.some((action) => action.type === 'say') || Boolean(assistantSay)

      // Track concise per-step progress for subsequent steps and trip a clean
      // circuit breaker after 3 consecutive mutating steps with no visible change.
      const stepBrief = results.slice(0, 4).join(', ') || 'no actions'
      const box = turnMoved ? this.consumeChangedBox() : null
      const changeSuffix = turnMoved
        ? box
          ? ` (screen changed @ ${box.x},${box.y} ${box.width}×${box.height})`
          : ' (screen changed)'
        : ''
      stepLedger.push(`- Step ${stepIndex + 1}: ${stepBrief}${changeSuffix}`)
      if (canVerify && mutatingPlanned > 0) {
        noChangeStreak = turnMoved ? 0 : noChangeStreak + 1
        if (noChangeStreak >= 3 && !stuckTriggered && !confirmedDone && !hasAsk) {
          stuckTriggered = true
          hadFailure = true
          const stuckMsg = 'Stopped after 3 consecutive steps with no visible screen change.'
          this.emit({
            type: 'error',
            sessionId,
            code: 'stuck',
            message: stuckMsg,
            recoverable: true,
            at: this.now()
          })
          lastSummary = stuckMsg
        }
      }
      // localdive: three failing steps in a row means retrying will not help.
      failStreak = hadFailure && !hasDone ? failStreak + 1 : 0
      if (failStreak >= 3 && !stuckTriggered) {
        stuckTriggered = true
        lastSummary = 'Stopped after 3 failed steps in a row.'
        this.emit({ type: 'error', sessionId, code: 'stuck', message: lastSummary, recoverable: true, at: this.now() })
      }
      // Opensky REFUSED_TURNS_LIMIT: stop after 3 consecutive steps where every planned
      // mutating action was blocked or skipped before executing anything.
      refusedStreak = mutatingPlanned > 0 && mutatingExecuted === 0 && !userDenied ? refusedStreak + 1 : 0
      if (refusedStreak >= REFUSED_TURNS_LIMIT && !stuckTriggered && !confirmedDone && !hasAsk) {
        stuckTriggered = true
        hadFailure = true
        lastSummary = `Stopped after ${REFUSED_TURNS_LIMIT} consecutive steps where all planned actions were refused or skipped.`
        this.emit({ type: 'error', sessionId, code: 'stuck', message: lastSummary, recoverable: true, at: this.now() })
      }
      const mutatingActions = planActions.filter(isMutatingAction)
      lastStepFastOnly =
        !hadFailure &&
        mutatingExecuted > 0 &&
        mutatingActions.every((a) => a.type === 'key' || a.type === 'scroll' || a.type === 'type')
      // Smooth scrolling can still have momentum animation, so only immediate key/type steps
      // skip settledSnapshot and reuse the verified post-check frame within 180 ms.
      lastStepKeyOrTypeOnly =
        !hadFailure &&
        mutatingExecuted > 0 &&
        mutatingActions.every((a) => a.type === 'key' || a.type === 'type')
      lastStepMoved = turnMoved
      if (hadFailure) turnFailed = true
      lastVerification = userDenied || stuckTriggered
        ? 'stopped'
        : mutating
        ? executionMode === 'dry-run'
          ? 'rehearsed'
          : hasDone && !hadFailure && verifiedEffects
          ? 'verified'
          : 'unverified'
        : hasDone && !hasAsk
          ? 'verified'
          : hasAsk || hasSay
            ? 'asked'
            : 'unverified'
      if (toolCallId) {
        let summary = summarizeToolResults(results, lastVerification)
        if (preplanned) {
          const refreshedAx = this.deps.platform.refreshElements
            ? await this.deps.platform.refreshElements(this.lastDisplay?.bounds).catch(() => null)
            : this.deps.platform.visibleElements?.(this.lastDisplay?.bounds) ?? null
          if (refreshedAx && refreshedAx.length > 0) {
            const labels = refreshedAx
              .slice(0, 20)
              .map((el) => `[${el.role}] "${el.label}"`)
              .join(', ')
            summary = `${summary}\nVisible controls: ${labels}`
          }
          // Continue voice-initiated multi-step chains when the model did not emit a confirmed done/ask
          // and the user did not deny or stall; single-step done closes quietly (Opensky silent close).
          toolContinueResponse =
            !confirmedDone &&
            !hasAsk &&
            !userDenied &&
            !stuckTriggered &&
            (mutatingPlanned > 0 || hadFailure || this.turnFeedback.length > 0)
        }
        toolResultSummary = summary
      }

      const shouldContinue =
        !local &&
        !preplanned &&
        executionMode === 'drive' &&
        currentSettings.providerId !== 'demo' &&
        !confirmedDone &&
        !hasAsk &&
        !userDenied &&
        !stuckTriggered &&
        (mutatingPlanned > 0 || this.turnFeedback.length > 0)

      if (shouldContinue && stepIndex + 1 < maxSteps) {
        if (toolProvider?.submitToolResult && toolCallId) {
          try {
            // For Gemini Live text-driven multi-step loops, mark intermediate toolResponse
            // SILENT so the server does not collide with Step N+1's explicit `sendText` turn.
            await toolProvider.submitToolResult(toolCallId, {
              summary: toolResultSummary,
              ...(toolResultFrame ? { frame: toolResultFrame } : {}),
              ...(toolProvider.descriptor.id === 'gemini-live' ? { continueResponse: false } : {})
            })
          } catch {
            // best effort
          }
          toolCallId = undefined
        }
        continue
      }
      if (shouldContinue && stepIndex + 1 >= maxSteps) {
        reachedStepLimit = true
      }
      break
      }

      flushTurnHistory()

      if (this.epoch !== epochAtStart || signal.aborted) return
      // For voice-triggered Realtime tool calls, submit the tool result BEFORE emitting
      // session.done so multi-step continuation flags are set before listeners react.
      const preplannedSubmit = externalSubmitToolResult
      if (preplannedSubmit && toolCallId) {
        const submitId = toolCallId
        toolCallId = undefined
        try {
          await preplannedSubmit(submitId, {
            summary: toolResultSummary,
            ...(toolResultFrame ? { frame: toolResultFrame } : {}),
            ...(toolContinueResponse !== undefined ? { continueResponse: toolContinueResponse } : {})
          })
        } catch {
          // Tool-result delivery is best effort; the turn outcome stays authoritative.
        }
      }
      // Out of steps: say so, not the last step's narration ("Scrolling down").
      const finalSummary = reachedStepLimit ? `Stopped after reaching the ${maxSteps}-step limit.` : lastSummary
      this.lastTurnEnd = { verification: reachedStepLimit ? 'stopped' : lastVerification, failed: turnFailed }
      if (this.ran?.seq === this.userTextSeq && (turnFailed || reachedStepLimit || lastVerification === 'stopped')) this.ran.failed = true
      this.setPhase('done', sessionId)
      this.emit({
        type: 'session.done',
        sessionId,
        ...(finalSummary !== undefined ? { summary: finalSummary } : {}),
        // Out of steps is not done: it stopped before finishing.
        verification: reachedStepLimit ? 'stopped' : lastVerification,
        at: this.now()
      })
    } finally {
      flushTurnHistory()
      const submitFn = externalSubmitToolResult ?? toolProvider?.submitToolResult?.bind(toolProvider)
      if (submitFn && toolCallId) {
        try {
          await submitFn(toolCallId, {
            summary: toolResultSummary,
            ...(toolResultFrame ? { frame: toolResultFrame } : {}),
            ...(toolContinueResponse !== undefined ? { continueResponse: toolContinueResponse } : {})
          })
        } catch {
          // Tool-result delivery is best effort; the turn outcome stays authoritative.
        }
      }
      this.turnRunning = false
    }
  }
}
