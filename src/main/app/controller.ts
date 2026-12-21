import type { ControlPicker } from '../core/quick-pick'
import { CompatControlPicker } from '../providers/turn/compat-picker'
import { join } from 'node:path'
import { ServerSpeech, ServerTts, STT_SERVER_PRESETS, TTS_SERVER_DEFAULTS } from '../audio/server-speech'
import { GeminiControlPicker } from '../providers/turn/gemini-decisions'
import { OpenAiControlPicker } from '../providers/turn/openai-decisions'
import { isRealtimeProvider } from '@shared/provider-descriptors'
import type { Action } from '@shared/actions'
import { checkForUpdate } from './updates'
import type {
  ActivityEntry,
  AppState,
  BridgeEvent,
  DoctorReport,
  DoctorReportV2,
  LoginItem,
  PermissionKind,
  PermissionStatus,
  PlatformInfo,
  SessionStartInput,
  SettingsUpdateInput,
  ThemeMode
} from '@shared/bridge'
import { UNKNOWN_LAYERS, type ProviderStatusV2 } from '@shared/provider-status'
import { cloudVoice, type SettingsUpdateInputV2 } from '@shared/settings-v2'
import type {
  ApprovalDecision,
  BudgetStats,
  EgressSummary,
  EngineEvent
} from '@shared/events'
import type {
  FramePayload,
  Provider,
  ProviderConfig,
  ProviderDescriptor,
  ProviderRequest,
  ProviderResponse,
  ProviderStatusInfo,
  ProviderUsage,
  RealtimeEvent,
  RealtimeProvider,
  ToolResultInput
} from '@shared/provider'
import { AudioController } from '../audio/audio-controller'
import { LocalStt, type OnDeviceSpeech, type SttConsent } from '../audio/stt'
import { CloudTts, PlatformTts, TieredTts, type StreamingTts, type TtsVoiceOptions } from '../audio/tts'
import { isEchoTranscript, isStopPhrase } from '../audio/utterance'
import { rmsEnergy } from '../audio/vad'
import { needsHandApproval, parseVoiceApproval, VOICE_APPROVAL_ARM_MS } from '../audio/voice-approval'
import type { Bounds } from '../core/coordinates'
import { LocalDecider } from '../core/decision'
import { EventLog, maskSecrets } from '../core/event-log'
import {
  Orchestrator,
  type FrameSource
} from '../core/orchestrator'
import { buildRealtimeInstructions } from '../core/prompt'
import { effectiveMode, type FreediveSettings } from '../core/settings'
import { InputMonitor } from '../platform/monitor'
import type { PlatformDriver } from '../platform/types'
import { RealtimeResidentSession } from '../providers/realtime/resident-session'
import {
  checkProviderStatus,
  checkProviderStatusV2,
  createProvider,
  createRealtimeProvider,
  getProviderDescriptor,
  PROVIDER_DESCRIPTORS
} from '../providers/registry'
import type { FetchLike } from '../providers/http'
import { prewarmClaudeCli } from '../providers/cli/claude'
import { drainCliPool } from '../providers/cli/cli-pool'
import { prewarmAntigravity } from '../providers/cli/antigravity'
import { drainAntigravityAcp } from '../providers/cli/antigravity-acp'
import { drainCodexAppServer } from '../providers/cli/codex-app-server'
import { drainClaudeResident } from '../providers/cli/claude-resident'
import { drainAcpAgent, clearAcpAccountRefusals, isAcpAgentId, prewarmAcpAgent } from '../providers/cli/acp-agents'
import { prewarmCodex } from '../providers/cli/codex'
import type { ControlNames } from '../platform/control-names'
import type { BrowserControl } from '../browser/browser'
import { clearModelCatalogCache } from '../providers/cli/model-catalog'
import type { CliAuthStatus } from '../providers/cli/cli-runner'
import type { SettingsStore } from '../settings/store'
import { addNote, forgetNotes, forgetWorkflowNote, withMemory } from '../core/memory'
import { asksToClearMarks, asksToContinue, asksToHideNumbers, asksToRepeat, dictationSwitch, endsEarly, markColorRequest, parseLocalCommand } from '../core/local-commands'
import { startControlServer, type ControlServer } from './control-server'

const PROVIDER_STATUS_TTL_MS = 30_000
const PROVIDER_CHECK_ALL_CONCURRENCY = 4
/** TTS echo can arrive slightly after playback stops (room/speaker tail). */
export const TTS_ECHO_TAIL_MS = 1500
/** Stop idle screen capture/JPEG encoding after this much no user activity. */
export const IDLE_CAPTURE_STOP_MS = 30_000
/** "Keep listening" closes the mic after this long with no speech and no task: idle listening still costs (Skydive). */
export const IDLE_MIC_OFF_MS = 120_000
/** A task is running: the mic may be quiet while it works. */
const TASK_PHASES = new Set(['transcribing', 'thinking', 'acting', 'awaiting_approval', 'speaking'])

export interface CaptureControl {
  configure(options: { fps?: number; maxEdge?: number; frontOnly?: boolean }): void
  start?(): void
  stop?(): void
  invalidate?(): void
}

export interface AppControllerDeps {
  version: string
  store: SettingsStore
  driver: PlatformDriver
  frames: FrameSource
  capture?: CaptureControl
  stt?: LocalStt
  /** Apple's on-device speech recognition (macOS 26, helper built), asked before Whisper. */
  onDeviceSpeech?: OnDeviceSpeech
  /** Apple's on-device model naming controls ("마이크" → Microphone); macOS 26 with the helper built. */
  controlNames?: ControlNames
  /** The separate browser window for "browser click …" commands, made when first used. */
  browser?: () => BrowserControl
  /** Current download-consent policy for LocalStt (saved opt-in or native prompt hook). */
  getSttConsent?: () => SttConsent
  /** OS locale provider (BCP-47) for 'auto' STT language resolution; Electron supplies app.getLocale(). */
  getOsLocale?: () => string | undefined
  tts?: { speak(text: string, signal?: AbortSignal): Promise<void>; stop(): Promise<void> } | undefined
  broadcast: (event: BridgeEvent) => void
  platformInfo: () => PlatformInfo
  permissions: () => Promise<PermissionStatus[]>
  requestPermission: (kind: PermissionKind) => Promise<PermissionStatus>
  doctor: () => Promise<DoctorReport>
  doctorV2?: () => Promise<DoctorReportV2>
  setOverlayInteractive?: (interactive: boolean) => void
  setOverlayVisible?: (visible: boolean) => void
  showMainWindow?: () => void
  showPanel?: (focus?: boolean) => void
  hidePanel?: () => void
  resizePanel?: (height: number) => void
  openPermissionSettings?: (kind: PermissionKind) => Promise<PermissionStatus>
  browseCli?: (providerId?: string) => Promise<string | null>
  setTheme?: (theme: ThemeMode) => void
  /** Immediate hotkey re-registration; throws when the accelerator is unusable. */
  registerHotkey?: (hotkey: string) => void
  /** Opening at login (macOS, Windows); absent in tests and where it can't work. */
  loginItem?: { status(): LoginItem; set(enabled: boolean): LoginItem }
  /** Structured official login-status probe (TASK-25); absent => `unverified`. */
  cliLoginProbe?: (providerId: string, cliPath: string) => Promise<CliAuthStatus>
  /** Fired after any successful settings update (e.g. tray locale rebuild). */
  onSettingsChanged?: () => void
  /** Where the control endpoint is written while other apps may start tasks; absent in tests. */
  controlFile?: string
  fetchImpl?: FetchLike
  realtimeFactory?: (config: ProviderConfig, apiKey?: string) => RealtimeProvider
  /** Current Freedive own-UI bounds (HUD capsule/approval slot, panel, main) in display DIP. */
  ownUiRects?: () => Bounds[] | Promise<Bounds[]>
  /** Moves the panel to a top corner when the DIP point is on it; true when it moved. */
  movePanelAside?: (point: { x: number; y: number }) => boolean
  /** True while one of Freedive's own windows owns focus (ignore as takeover). */
  isOwnWindowFocused?: () => boolean
  /** Give focus back to the app behind Freedive before keyboard input. */
  refocusTarget?: () => Promise<boolean>
  /** Skydive's Keep focus: when a run ends, hand the keyboard back to the window refocusTarget took it from. */
  returnFocus?: () => void
  now?: () => number
  speakHook?: (text: string, signal: AbortSignal) => Promise<void> | void
}

interface ResidentContext {
  sessionId?: string
  providerId: string
  frames: FrameSource
  now: number
  broadcast: (event: BridgeEvent) => void
  /** Composed realtime instructions (provenance/safety, active app, rules). */
  instructions: () => string
  /** Optional output modalities for OpenAI Realtime (e.g. ['audio'] when TTS is enabled). */
  outputModalities?: () => Array<'text' | 'audio'> | undefined
  /** Optional voice name when outputModalities includes 'audio'. */
  voice?: () => string | undefined
  /** Invoked when server VAD detects user speech start while a voice action may be running. */
  onBargeIn?: () => void
  /** Track streamed PCM playback duration so echo suppression stays armed until speakers finish. */
  onAudioOutputBytes?: (byteLength: number, sampleRate: number) => void
  /** Invoked when the realtime server produces a voice-triggered `act` tool call directly. */
  onVoiceActions?: (plan: {
    actions: Action[]
    say?: string
    callId?: string
    userText?: string
    providerId: string
    resident: RealtimeResidentSession
  }) => void
  /** Invoked when the realtime server reports token/cache usage. */
  onUsage?: (usage: ProviderUsage) => void
  isActive: (sessionId?: string) => boolean
  setResident: (session: RealtimeResidentSession, sessionId: string) => void
  getResident: () => RealtimeResidentSession | undefined
}

interface ResidentProviderDeps {
  context: () => ResidentContext
}

/**
 * Resident realtime adapter (TASK-13 follow-up R6, `TASK-8` engine untouched).
 * Keeps one long-lived `RealtimeResidentSession` per orchestrator session:
 * mic audio forwarded from `audio.chunk`, frames sent on demand, server-VAD
 * barge-in via the resident epoch, tool-call `actions` routed back through
 * the orchestrator's normal `plan()` path so SafetyPolicy/approval/epoch all
 * apply unchanged. One-shot behaviour is preserved when no live resident
 * session exists (e.g. headless tests injecting a factory).
 */
class RealtimeResidentProviderAdapter implements Provider {
  readonly descriptor: ProviderDescriptor
  private lastFrameSentAt = 0
  private lastFrameKey: string | null = null
  private residentToolCall: { callId: string; resident: RealtimeResidentSession } | null = null
  private readonly RESIDENT_FRAME_INTERVAL_MS = 1000

  constructor(
    private readonly realtime: RealtimeProvider,
    private readonly deps: ResidentProviderDeps
  ) {
    this.descriptor = { ...realtime.descriptor }
  }

  private async ensureResident(sessionId: string, signal: AbortSignal): Promise<RealtimeResidentSession> {
    const ctx = this.deps.context()
    const existing = ctx.getResident()
    if (existing && existing.isConnected && existing.sessionId === sessionId && ctx.isActive(sessionId)) {
      return existing
    }
    if (existing) {
      existing.invalidate('session replaced')
      void existing.close().catch(() => undefined)
    }
    const outputModalities = ctx.outputModalities?.()
    const voice = ctx.voice?.()
    const resident = new RealtimeResidentSession(this.realtime, {
      sessionId,
      instructions: ctx.instructions(),
      ...(outputModalities ? { outputModalities } : {}),
      ...(voice ? { voice } : {}),
      onEvent: (event) => this.handleResidentEvent(ctx, resident, event, sessionId),
      onEgress: (kind, amount) => {
        // Egress accounting hook: controller records audio seconds via
        // recordAudioEgress in the audio.chunk path; frames are counted by
        // the orchestrator turn path.
        void kind
        void amount
      },
      minFrameIntervalMs: this.RESIDENT_FRAME_INTERVAL_MS,
      sampleFrame: async () => {
        if (!ctx.isActive(sessionId)) return null
        try {
          const frame = await ctx.frames.snapshot()
          if (!frame) return null
          return {
            mimeType: frame.mimeType,
            dataBase64: frame.dataBase64,
            width: frame.width,
            height: frame.height
          }
        } catch {
          return null
        }
      },
      prefetchIntervalMs: 350,
      now: () => this.deps.context().now
    })
    await resident.connect(signal)
    if (resident.isConnected) ctx.setResident(resident, sessionId)
    return resident
  }

  private handleResidentEvent(
    ctx: ResidentContext,
    resident: RealtimeResidentSession,
    event: RealtimeEvent,
    sessionId: string
  ): void {
    if (!ctx.isActive(sessionId)) return
    switch (event.type) {
      case 'transcript': {
        const id = ctx.sessionId ?? sessionId
        if (id) {
          ctx.broadcast({
            type: 'transcript',
            sessionId: id,
            role: event.role,
            text: event.text,
            final: event.final,
            at: ctx.now
          })
        }
        break
      }
      case 'speech': {
        const id = ctx.sessionId ?? sessionId
        if (id) {
          const byteLength = Math.floor((event.audioBase64.length * 3) / 4)
          ctx.onAudioOutputBytes?.(byteLength, event.sampleRate)
          ctx.broadcast({
            type: 'realtime.audio',
            sessionId: id,
            pcm16Base64: event.audioBase64,
            sampleRate: event.sampleRate
          })
        }
        break
      }
      case 'speech.done':
        // Natural stream end: let already-queued PCM finish playing instead of chopping mid-sentence.
        ctx.broadcast({ type: 'tts', action: 'stop', drain: true })
        break
      case 'status':
        if (event.status === 'speech_started') {
          // Server VAD already barged in inside RealtimeResidentSession; hard-cut
          // local playback immediately and interrupt any active external voice turn.
          ctx.broadcast({ type: 'tts', action: 'stop' })
          ctx.onBargeIn?.()
        }
        break
      case 'actions':
        // Voice-initiated tool calls arrive when mic audio was streamed & committed
        // on this socket (no text pendingTurn). Truly unsolicited server actions
        // without user speech are refused by `consumeVoiceTurn()`.
        if (!resident.hasPendingTurn && resident.consumeVoiceTurn() && ctx.onVoiceActions) {
          const userText = resident.latestUserTranscript
          ctx.onVoiceActions({
            actions: event.actions,
            ...(event.say !== undefined ? { say: event.say } : {}),
            ...(event.callId ? { callId: event.callId } : {}),
            ...(userText ? { userText } : {}),
            providerId: this.descriptor.id,
            resident
          })
        }
        break
      case 'usage':
        ctx.onUsage?.(event.usage)
        break
      default:
        break
    }
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const ctx = this.deps.context()
    // Respect frame throttling: dedupe identical frames and enforce the
    // resident interval so we don't flood the socket.
    let frameToSend: FramePayload | undefined = request.frame
    if (frameToSend) {
      const key = `${frameToSend.mimeType}:${frameToSend.width}x${frameToSend.height}:${frameToSend.dataBase64.length}:${frameToSend.dataBase64.slice(0, 24)}:${frameToSend.dataBase64.slice(-24)}`
      const now = ctx.now
      if (key === this.lastFrameKey && now - this.lastFrameSentAt < this.RESIDENT_FRAME_INTERVAL_MS) {
        frameToSend = undefined
      } else {
        this.lastFrameKey = key
        this.lastFrameSentAt = now
      }
    }
    // Connect (or reuse) the resident session for this orchestrator session.
    let resident: RealtimeResidentSession
    try {
      resident = await this.ensureResident(request.sessionId, request.signal)
    } catch (error) {
      // Resident could not be opened (provider/network/mock): keep the turn
      // contract by falling back to an honest one-shot connection.
      void error
      return this.planOneShot(request)
    }
    if (!resident.isConnected) return this.planOneShot(request)
    if (frameToSend) resident.sendFrame(frameToSend)
    const started = Date.now()
    const result = await resident.requestActions(request.prompt, { signal: request.signal })
    if (result.callId) {
      this.residentToolCall = { callId: result.callId, resident }
    }
    return {
      providerId: this.descriptor.id,
      actions: result.actions,
      ...(result.say !== undefined ? { say: result.say } : {}),
      ...(result.callId ? { callId: result.callId } : {}),
      latency: { inferenceMs: Math.max(0, Date.now() - started) }
    }
  }

  async submitToolResult(callId: string, result: ToolResultInput): Promise<void> {
    const ctx = this.deps.context()
    const pending = this.residentToolCall
    if (!pending || pending.callId !== callId) return
    this.residentToolCall = null
    if (!pending.resident.isConnected || !ctx.isActive(pending.resident.sessionId)) return
    pending.resident.submitToolResult(callId, result)
  }

  private planOneShot(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    return new Promise<ProviderResponse>((resolve, reject) => {
      let settled = false
      let live: import('@shared/provider').RealtimeSession | undefined
      const finish = (fn: () => void): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        request.signal.removeEventListener('abort', onAbort)
        void live?.close().catch(() => undefined)
        fn()
      }
      const timer = setTimeout(() => {
        finish(() => reject(new Error('Realtime provider timed out waiting for actions')))
      }, 30_000)
      ;(timer as { unref?: () => void }).unref?.()
      const onAbort = (): void => {
        finish(() => reject(new Error('Realtime request cancelled')))
      }
      if (request.signal.aborted) {
        onAbort()
        return
      }
      request.signal.addEventListener('abort', onAbort, { once: true })
      this.realtime
        .connect({
          sessionId: request.sessionId,
          turnId: request.turnId,
          instructions: this.deps.context().instructions(),
          signal: request.signal,
          onEvent: (event) => {
            if (settled) return
            switch (event.type) {
              case 'actions':
                finish(() =>
                  resolve({
                    providerId: this.descriptor.id,
                    actions: event.actions,
                    say: event.say,
                    ...(event.callId ? { callId: event.callId } : {}),
                    latency: { inferenceMs: Date.now() - started }
                  })
                )
                break
              case 'transcript': {
                const ctx = this.deps.context()
                const id = ctx.sessionId ?? request.sessionId
                if (id) {
                  ctx.broadcast({
                    type: 'transcript',
                    sessionId: id,
                    role: event.role,
                    text: event.text,
                    final: event.final,
                    at: ctx.now
                  })
                }
                break
              }
              case 'speech': {
                const ctx = this.deps.context()
                const id = ctx.sessionId ?? request.sessionId
                if (id) {
                  ctx.broadcast({
                    type: 'realtime.audio',
                    sessionId: id,
                    pcm16Base64: event.audioBase64,
                    sampleRate: event.sampleRate
                  })
                }
                break
              }
              case 'speech.done':
                this.deps.context().broadcast({ type: 'tts', action: 'stop', drain: true })
                break
              case 'error':
                if (!event.recoverable) finish(() => reject(new Error(event.message)))
                break
              default:
                break
            }
          }
        })
        .then((session) => {
          live = session
          if (settled) {
            void session.close().catch(() => undefined)
            return
          }
          if (request.frame) session.sendFrame(request.frame)
          session.sendText(request.prompt)
        })
        .catch((error: unknown) => {
          finish(() => reject(error instanceof Error ? error : new Error(String(error))))
        })
    })
  }

  /** Pre-connect the resident Realtime socket on voice start so early mic chunks aren't dropped. */
  async connect(sessionId: string): Promise<void> {
    await this.ensureResident(sessionId, new AbortController().signal)
  }

  /** Forward one mic chunk to the resident session (called from audio.chunk). */
  forwardAudio(pcm16: ArrayBuffer, sampleRate: number, sessionId?: string): boolean {
    const ctx = this.deps.context()
    if (!ctx.isActive(sessionId)) return false
    const resident = ctx.getResident()
    if (!resident?.isConnected) return false
    return resident.sendAudio(pcm16, sampleRate)
  }

  /** Barge-in: cancel server response and silence local playback. */
  bargeIn(): void {
    this.deps.context().getResident()?.bargeIn()
  }

  /** Invalidate on stop without closing the socket. */
  invalidate(reason?: string): void {
    this.deps.context().getResident()?.invalidate(reason)
  }
}

export interface BudgetView {
  level: 'ok' | 'warn' | 'exceeded'
  reason?: string
  stats?: BudgetStats
}

/**
 * Application controller shared by the Electron app and headless mode. It owns
 * the orchestrator, audio pipeline, activity feed, settings and the typed
 * bridge command handlers exposed to the renderer via IPC.
 */
function captureConfig(settings: FreediveSettings): { fps: number; maxEdge: number; frontOnly: boolean } {
  return { fps: settings.captureFps, maxEdge: settings.captureMaxEdge, frontOnly: settings.captureFrontOnly === true }
}

export class AppController {
  readonly orchestrator: Orchestrator
  readonly audio: AudioController
  private readonly store: SettingsStore
  private readonly deps: AppControllerDeps
  private readonly logger: EventLog
  private activity: ActivityEntry[] = []
  private lastEgress: EgressSummary | undefined
  private budget: BudgetView = { level: 'ok' }
  private providerStatuses = new Map<string, ProviderStatusInfo>()
  private providerStatusesV2 = new Map<string, ProviderStatusV2>()
  private providerStatusV2At = new Map<string, number>()
  private providerStatusV2InFlight = new Map<string, Promise<ProviderStatusV2>>()
  private backgroundStatusRefresh?: Promise<void>
  private readonly stt: LocalStt
  private readonly platformTts: PlatformTts | undefined
  private readonly inputMonitor: InputMonitor
  private idleCaptureTimer: ReturnType<typeof setTimeout> | undefined
  private idleMicTimer: ReturnType<typeof setTimeout> | undefined
  private captureRunning = false
  /** Long-lived realtime session (promise R6); lazily connected per session. */
  private residentRealtime: RealtimeResidentSession | undefined
  // Session id the resident socket was opened for (diagnostics / invalidation).
  private residentSessionId: string | undefined
  /** Read by tray/menu refresh paths; kept for future resident diagnostics. */
  get residentSession(): string | undefined {
    return this.residentSessionId
  }

  constructor(deps: AppControllerDeps) {
    this.deps = deps
    this.store = deps.store
    this.logger = new EventLog(join(deps.store.dir, 'events.jsonl'))
    // TTS chain: platform voices from settings by default. The cloud tier is
    // constructed ONLY on explicit opt-in (settings.ttsMode === 'cloud') with
    // a stored/env OpenAI key — never automatically, so users are never
    // billed silently. PCM chunks are forwarded as tts.audio bridge events.
    const initialSettings = deps.store.settings
    const platformTts = deps.tts ? undefined : new PlatformTts(undefined, this.ttsVoiceOptions(initialSettings))
    this.platformTts = platformTts
    const cloudTts = deps.tts ? null : this.buildCloudTts()
    const tts = deps.tts ?? new TieredTts({ platform: platformTts, cloud: cloudTts })
    this.defaultTieredTts = deps.tts ? undefined : (tts as TieredTts)
    this.cloudTts = cloudTts
    this.orchestrator = new Orchestrator({
      platform: {
        driver: deps.driver,
        pointerPosition: () => deps.driver.pointerPosition?.() ?? null,
        isSecureFieldFocused: () => deps.driver.isSecureFieldFocused?.() ?? false,
        focusedField: () => deps.driver.focusedField?.() ?? null,
        activeApp: () => deps.driver.activeApp?.() ?? null,
        ...(deps.driver.refreshActiveApp ? { refreshActiveApp: () => deps.driver.refreshActiveApp!() } : {}),
        ...(deps.driver.appBehindFreedive ? { appBehindFreedive: () => deps.driver.appBehindFreedive!() } : {}),
        visibleElements: (bounds) => deps.driver.visibleElements?.(bounds) ?? null,
        ...(deps.driver.refreshElements ? { refreshElements: (bounds) => deps.driver.refreshElements!(bounds) } : {}),
        ...(deps.driver.pressElement ? { pressElement: (handle) => deps.driver.pressElement!(handle) } : {}),
        ...(deps.driver.focusElement ? { focusElement: (handle) => deps.driver.focusElement!(handle) } : {}),
        lockTarget: async (on) => deps.driver.lockTarget?.(on),
        inBackground: () => Boolean(deps.driver.backgroundTarget?.()),
        ...(deps.ownUiRects ? { ownUiRects: () => deps.ownUiRects!() } : {}),
        ...(deps.movePanelAside ? { movePanelAside: (point) => deps.movePanelAside!(point) } : {}),
        ...(deps.refocusTarget ? { refocusTarget: () => deps.refocusTarget!() } : {})
      },
      frames: deps.frames.invalidate
        ? deps.frames
        : {
            snapshot: (options) => deps.frames.snapshot(options),
            ...(deps.frames.cropPreview ? { cropPreview: (a) => deps.frames.cropPreview!(a) } : {}),
            ...(deps.frames.cropRegion ? { cropRegion: (f, r) => deps.frames.cropRegion!(f, r) } : {}),
            ...(deps.frames.diffFrames
              ? { diffFrames: (b, a, p) => deps.frames.diffFrames!(b, a, p) }
              : {}),
            ...(deps.frames.encodeFrame ? { encodeFrame: (f) => deps.frames.encodeFrame!(f) } : {}),
            invalidate: () => deps.capture?.invalidate?.()
          },
      getProvider: (providerId) => this.resolveProvider(providerId),
      controlPicker: (providerId) => this.controlPicker(providerId),
      settings: () => this.store.settings,
      emit: (event) => this.handleEvent(event),
      logger: this.logger,
      speak: async (text, signal) => {
        this.beginTts(text)
        deps.broadcast({ type: 'tts', action: 'play', text })
        try {
          if (deps.speakHook) await deps.speakHook(text, signal)
          // Resolve the current tier at call time so cloud opt-in/out applies
          // immediately on settings change (defaultTieredTts is swapped then).
          else await (this.defaultTieredTts ?? tts).speak(text, signal)
          // Natural stream EOF: drain queued PCM smoothly unless aborted by barge-in/stop.
          deps.broadcast({ type: 'tts', action: 'stop', ...(signal.aborted ? {} : { drain: true }) })
        } finally {
          this.endTts(text)
        }
      },
      stopSpeaking: async () => {
        deps.broadcast({ type: 'tts', action: 'stop' })
        // TieredTts barge-in discards stale generations before stopping backends.
        const currentTts = this.defaultTieredTts ?? tts
        if (currentTts instanceof TieredTts) await currentTts.bargeIn()
        else await tts.stop()
      },
      now: deps.now,
      // Local decider only — the structured (BYOK) backend is never constructed
      // automatically, so decision evaluation never triggers paid calls.
      decider: new LocalDecider({ now: () => this.now() }),
      // Streaming early-start follows the v2 streamingIntent toggle lazily.
      earlyStart: () => this.store.settings.streamingIntentEnabled === true,
      ...(deps.controlNames ? { controlNames: (name: string) => deps.controlNames!.english(name) } : {}),
      ...(deps.browser ? { browser: () => this.browserWindow() } : {}),
      maxSteps: () => this.store.settings.maxStepsPerTurn ?? 10,
      remember: (note) => {
        const memory = this.store.settings.memory ?? []
        const next = addNote(memory, note)
        if (next === null) return false
        if (next !== memory) void this.updateSettingsV2({ memory: next })
        return true
      },
      forget: (query) => {
        const memory = this.store.settings.memory ?? []
        const { next, removed } = forgetNotes(memory, query)
        if (removed > 0) void this.updateSettingsV2({ memory: next })
        return removed
      },
      forgetWorkflow: (name) => {
        const memory = this.store.settings.memory ?? []
        const { next, removed } = forgetWorkflowNote(memory, name)
        if (removed) void this.updateSettingsV2({ memory: next })
        return removed
      },
      setActionSpeed: (actionSpeed) => void this.updateSettingsV2({ actionSpeed })
    })
    this.inputMonitor = new InputMonitor(
      deps.driver,
      {
        onPointer: (point) => this.orchestrator.notifyPointerSample(point),
        onKeys: (pressed) => this.orchestrator.notifyKeys(pressed),
        shouldIgnore: () => {
          // Never trigger takeover while waiting for the user to click Approve/Deny
          // on the overlay card or while Freedive owns focus.
          if (this.orchestrator.currentPhase === 'awaiting_approval') {
            return true
          }
          try {
            return this.deps.isOwnWindowFocused?.() === true
          } catch {
            return false
          }
        }
      },
      50,
      () => this.now()
    )
    const stt =
      deps.stt ??
      new LocalStt({
        model: this.store.settings.sttModel,
        language: this.store.settings.sttLanguage ?? 'auto',
        osLocale: () => deps.getOsLocale?.(),
        consent: this.resolveSttConsent(),
        engine: this.store.settings.sttEngine ?? 'auto',
        server: this.sttServer(this.store.settings),
        ...(deps.onDeviceSpeech ? { onDevice: deps.onDeviceSpeech } : {})
      })
    // When callers pass a pre-built LocalStt (Electron main wires doctorReport to it),
    // still attach the on-device speech engine, sttEngine and configured STT server so
    // AppleSpeech (freedive-speech) and server STT are never silently dropped.
    if (deps.stt && typeof stt.updateOptions === 'function') {
      stt.updateOptions({
        engine: this.store.settings.sttEngine ?? 'auto',
        server: this.sttServer(this.store.settings),
        ...(deps.onDeviceSpeech ? { onDevice: deps.onDeviceSpeech } : {})
      })
    }
    this.stt = stt
    stt.onDownload = (files) => this.deps.broadcast({ type: 'stt.download', files, at: this.now() })
    this.audio = new AudioController({
      stt,
      getSettings: () => this.store.settings,
      onLevel: (level) => {
        this.emitMicLevelThrottled(level)
      },
      onProcessed: () => {
        // Audio egress is recorded only where chunks are actually forwarded
        // to a provider (forwardResidentAudio). Local STT/BYOK text turns
        // never send microphone audio off-device.
      },
      shouldIgnoreTranscript: (text) => this.shouldIgnoreVoiceTranscript(text),
      // At the first pause, planning starts; the turn takes that plan if the sentence ends there.
      // Also trigger crisp non-echo barge-in in `auto` mode instead of waiting out the full 900ms silence.
      onPausedTranscript: (text) => {
        if (this.isTtsWindowActive() && (this.store.settings.bargeInMode ?? 'auto') !== 'off') {
          void this.stopSpeaking()
        }
        void this.orchestrator.prefetchPlan(text).catch(() => undefined)
      },
      onPauseResumed: () => this.orchestrator.cancelPrefetch(),
      isInstant: (text) => {
        if (!this.store.settings.localCommands) return false
        const command = parseLocalCommand(text)
        if (command) return endsEarly(command)
        // Whole-sentence phrases handled here; "다시"/"keep going" only while paused, where it means resume.
        if (asksToHideNumbers(text) || asksToRepeat(text) || dictationSwitch(text)) return true
        if (this.orchestrator.currentPhase === 'paused' && asksToContinue(text)) return true
        // Right after a drawing, "clear that" and "make it red" change only the marks.
        if (this.orchestrator.marksOnScreen && (asksToClearMarks(text) || markColorRequest(text) !== undefined)) return true
        // "open the safety settings" with one Safety control listed: complete, and clicked with no model.
        // Not for someone who speaks slowly: a pause for thought must not cut the sentence.
        return !this.store.settings.slowSpeech && this.orchestrator.wordPickReady(text)
      },
      // Partial transcripts feed the orchestrator's streaming-intent path
      // (provisional planning only; fail-closed when streamingIntent is off).
      // Non-echo partial transcripts also cut TTS immediately in `auto` barge-in mode.
      onPartialTranscript: (text) => {
        if (this.isTtsWindowActive() && (this.store.settings.bargeInMode ?? 'auto') !== 'off') {
          void this.stopSpeaking()
        }
        void this.orchestrator.handlePartialTranscript(text)
      },
      // Raw VAD speech-start cannot tell echo from a real interruption, so
      // only "always" mode barges in immediately; auto waits for the echo
      // filter on transcripts and skips warming/AX probes on its own TTS echo.
      onSpeechStart: () => {
        this.armIdleMic(true)
        const bargeMode = this.store.settings.bargeInMode ?? 'auto'
        if (bargeMode === 'always') {
          void this.stopSpeaking()
          this.orchestrator.speechStarted()
        } else if (!this.isTtsWindowActive()) {
          this.orchestrator.speechStarted()
        }
      },
      // Smart barge-in on sustained clear voice (~180 ms above noise floor):
      // active in `always` mode (auto mode intentionally waits for transcript
      // echo-overlap filtering so loudspeaker TTS never self-interrupts).
      onSustainedVoice: () => {
        if (this.isTtsWindowActive() && (this.store.settings.bargeInMode ?? 'auto') === 'always') {
          void this.stopSpeaking()
        }
      },
      onTranscript: (text) => {
        // "Keep listening" leaves the mic open for the next correction.
        if (!this.store.settings.autoListen) this.setMic(false)
        if (this.isTtsWindowActive() && (this.store.settings.bargeInMode ?? 'auto') !== 'off') {
          void this.stopSpeaking()
        }
        // Safe voice approval/denial while an approval card is open (Opensky `controls/answer.js`):
        // prevents "yes"/"확인" from steering into a denial, while destructive/unlabeled actions
        // still require a manual click (`needsHandApproval`).
        const pending = this.orchestrator.snapshot.pendingApproval
        if (this.orchestrator.currentPhase === 'awaiting_approval' && pending) {
          const answer = parseVoiceApproval(text)
          if (answer === 'deny') {
            this.orchestrator.respondToApproval({ requestId: pending.id, allow: false })
            return
          }
          if (answer === 'approve' || answer === 'approve-session') {
            if (this.now() - pending.createdAt >= VOICE_APPROVAL_ARM_MS && !needsHandApproval(pending)) {
              const scope =
                answer === 'approve-session' && pending.scopes.includes('session') ? 'session' : 'once'
              this.orchestrator.respondToApproval({ requestId: pending.id, allow: true, scope })
            }
            return
          }
        }
        void this.orchestrator.steer(text)
      },
      // Whole-utterance stop word ("stop", "정지", "やめて", ...) only stops
      // the running task; it never reaches a provider as a new request.
      onStopPhrase: () => {
        this.setMic(false, false, true)
        void this.stopSpeaking()
        void this.orchestrator.stop('voice')
      },
      onError: (message) => {
        this.deps.broadcast({
          type: 'error',
          code: 'stt-error',
          message,
          recoverable: true,
          at: this.now()
        })
      }
    })
  }

  /** Open or close the mic; the renderer captures audio while this says so. */
  private setMic(listening: boolean, blocked = false, discard = false, idle = false): void {
    if (listening) {
      this.audio.startListening()
      this.deps.controlNames?.warm()
      // The speech model loads while the user starts to talk, not after.
      ;(this.stt as Partial<LocalStt>).warm?.()
    } else this.audio.stopListening(discard)
    this.armIdleMic(listening)
    this.orchestrator.setListening(listening)
    this.deps.broadcast({ type: 'mic', listening, ...(blocked ? { blocked } : {}), ...(idle ? { idle } : {}), at: this.now() })
  }

  /** Restart the quiet-mic countdown while the mic is open; at its end, close it unless a task is running. */
  private armIdleMic(open: boolean): void {
    clearTimeout(this.idleMicTimer)
    this.idleMicTimer = undefined
    if (!open) return
    this.idleMicTimer = setTimeout(() => {
      if (TASK_PHASES.has(this.orchestrator.currentPhase)) this.armIdleMic(true)
      else this.setMic(false, false, false, true)
    }, IDLE_MIC_OFF_MS)
    ;(this.idleMicTimer as { unref?: () => void }).unref?.()
  }

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now()
  }

  // --- TTS speaking-tail tracking for echo self-barge-in prevention ---
  private readonly activeTtsTexts: string[] = []
  private recentTts: Array<{ text: string; endedAt: number }> = []
  private ttsTailUntil = 0
  /** Estimated wall-clock time when queued streamed PCM (Realtime/Cloud/Server TTS) finishes playing. */
  private pcmPlaybackEndAt = 0

  private recordPcmPlayback(byteLength: number, sampleRate: number): void {
    if (byteLength <= 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) return
    const durationMs = (byteLength / 2 / sampleRate) * 1000
    const now = this.now()
    this.pcmPlaybackEndAt = Math.max(now, this.pcmPlaybackEndAt) + durationMs
    this.ttsTailUntil = Math.max(this.ttsTailUntil, this.pcmPlaybackEndAt + TTS_ECHO_TAIL_MS)
  }

  private beginTts(text: string): void {
    const trimmed = text.trim()
    if (trimmed) this.activeTtsTexts.push(trimmed)
  }

  private endTts(text: string): void {
    const trimmed = text.trim()
    const now = this.now()
    const playbackEnd = Math.max(now, this.pcmPlaybackEndAt)
    if (trimmed) {
      const index = this.activeTtsTexts.lastIndexOf(trimmed)
      if (index >= 0) this.activeTtsTexts.splice(index, 1)
      this.recentTts.push({ text: trimmed, endedAt: playbackEnd })
      if (this.recentTts.length > 6) this.recentTts = this.recentTts.slice(-6)
    }
    this.ttsTailUntil = Math.max(this.ttsTailUntil, playbackEnd + TTS_ECHO_TAIL_MS)
  }

  private isTtsWindowActive(): boolean {
    if (this.activeTtsTexts.length > 0) return true
    const now = this.now()
    return now <= this.ttsTailUntil || this.recentTts.some((entry) => now - entry.endedAt <= TTS_ECHO_TAIL_MS)
  }

  private recentSpokenTexts(): string[] {
    const now = this.now()
    const recent = this.recentTts
      .filter((entry) => now - entry.endedAt <= TTS_ECHO_TAIL_MS)
      .map((entry) => entry.text)
    return [...recent, ...this.activeTtsTexts]
  }

  private shouldIgnoreVoiceTranscript(text: string): boolean {
    // While paused after user takeover, allow voice "keep going"/"계속해" (resume)
    // and stop words through instead of deadlocking voice resume!
    if (this.orchestrator.currentPhase === 'paused') {
      return !(asksToContinue(text) || isStopPhrase(text))
    }
    if (!this.isTtsWindowActive()) return false
    const mode = this.store.settings.bargeInMode ?? 'auto'
    if (mode === 'off') return !isStopPhrase(text)
    if (mode === 'always') return false
    return isEchoTranscript(text, this.recentSpokenTexts())
  }

  private ttsVoiceOptions(settings: FreediveSettings): TtsVoiceOptions {
    return {
      language: settings.ttsLanguage ?? 'auto',
      ...(settings.ttsVoiceId ? { voiceId: settings.ttsVoiceId } : {}),
      ...(settings.ttsRate !== undefined ? { rate: settings.ttsRate } : {})
    }
  }

  private async stopSpeaking(): Promise<void> {
    this.pcmPlaybackEndAt = 0
    // Tell the renderer to silence any queued PCM (platform/cloud/realtime)
    // before stopping main-process generations — barge-in must cut audio that
    // is already scheduled, not only future chunks.
    this.deps.broadcast({ type: 'tts', action: 'stop' })
    try {
      const tiered = this.orchestratorSpeakingTts()
      if (tiered) await tiered.bargeIn()
    } catch {
      // Barge-in is best effort; stopping must never throw into the audio path.
    }
    try {
      this.residentRealtime?.bargeIn()
    } catch {
      // Resident barge-in is best effort too.
    }
  }

  private lastLevelBroadcastAt = -Infinity
  private lastLevelBroadcastValue = -1
  private lastWarmRequestAt = -Infinity

  /** Throttle mic level broadcasts to <=16 Hz (60 ms) to avoid 150 IPC/sec floods across 3 windows. */
  private emitMicLevelThrottled(level: number): void {
    const now = this.now()
    const rounded = Math.max(0, Math.min(1, level))
    if (rounded > 0 && now - this.lastLevelBroadcastAt < 60 && Math.abs(rounded - this.lastLevelBroadcastValue) < 0.08) {
      return
    }
    if (rounded === 0 && this.lastLevelBroadcastValue === 0) return
    this.lastLevelBroadcastAt = now
    this.lastLevelBroadcastValue = rounded
    this.deps.broadcast({
      type: 'audio.level',
      sessionId: this.orchestrator.currentSessionId ?? 'idle',
      level: rounded,
      at: now
    })
  }

  /** Forward one accepted mic chunk to the resident session (egress accounted). Returns true when sent. */
  private forwardResidentAudio(pcm16Base64: string, sampleRate: number): boolean {
    if (!isRealtimeProvider(this.store.settings.providerId)) return false
    if (!this.residentRealtime?.isConnected) return false
    // Push-to-talk / auto-listen gate: only forward while capture is allowed.
    if (!this.audio.canCapture()) return false
    try {
      const buffer = Buffer.from(pcm16Base64, 'base64')
      const pcm16 = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
      const sent = this.residentRealtime.sendAudio(pcm16, sampleRate)
      if (sent) {
        const sampleCount = Math.floor(buffer.byteLength / 2)
        if (sampleCount > 0) {
          const int16 = new Int16Array(pcm16, 0, sampleCount)
          const rms = rmsEnergy(int16)
          // Reset the 2-minute idle mic cutoff whenever active voice audio flows on Realtime.
          if (rms >= 0.015) this.armIdleMic(true)
          this.emitMicLevelThrottled(Math.min(1, rms * 4))
        }
        const seconds = sampleRate > 0 ? pcm16.byteLength / 2 / sampleRate : 0
        if (seconds > 0) this.orchestrator.recordAudioEgress(this.store.settings.providerId, seconds)
      }
      return sent
    } catch {
      // Dropped chunk; local STT path is unaffected.
      return false
    }
  }

  /**
   * The active TTS chain when it is the default TieredTts. Custom injected
   * TTS stubs (tests/e2e) are left alone — their speakHook path stays in charge.
   */
  private orchestratorSpeakingTts(): TieredTts | undefined {
    return this.deps.tts ? undefined : this.defaultTieredTts
  }

  private defaultTieredTts: TieredTts | undefined
  private cloudTts: StreamingTts | null = null

  /**
   * Build the cloud tier only when the user explicitly opted in
   * (ttsMode === 'cloud') AND an OpenAI key exists (stored or env). Returns
   * null otherwise; construction or key errors never enable billing.
   */
  private buildCloudTts(): StreamingTts | null {
    const settings = this.store.settings
    if (settings.ttsMode === 'server') return this.buildServerTts(settings)
    if (settings.ttsMode !== 'cloud') return null
    const apiKey = this.store.resolveApiKey('openai')
    if (!apiKey) return null
    try {
      return new CloudTts({
        apiKey,
        voice: cloudVoice(settings.ttsCloudVoice),
        onAudioChunk: (pcm16) => {
          this.recordPcmPlayback(pcm16.byteLength, 24000)
          this.deps.broadcast({
            type: 'tts.audio',
            pcm16Base64: Buffer.from(pcm16).toString('base64'),
            sampleRate: 24000,
            at: this.now()
          })
        }
      })
    } catch {
      return null
    }
  }

  /** Reading aloud through the person's own speech server (Kokoro, speaches, LocalAI). */
  private buildServerTts(settings: FreediveSettings): StreamingTts | null {
    const preset = TTS_SERVER_DEFAULTS
    const apiKey = this.store.resolveApiKey(preset.keyId)
    const tts = new ServerTts({
      baseUrl: settings.ttsServerBaseUrl || preset.baseUrl,
      model: settings.ttsServerModel || preset.model,
      voice: settings.ttsServerVoice || preset.voice,
      ...(apiKey ? { apiKey } : {}),
      ...(this.deps.fetchImpl ? { fetchImpl: this.deps.fetchImpl } : {}),
      onAudioChunk: (pcm16) => {
        this.recordPcmPlayback(pcm16.byteLength, 24000)
        this.deps.broadcast({
          type: 'tts.audio',
          pcm16Base64: Buffer.from(pcm16).toString('base64'),
          sampleRate: 24000,
          at: this.now()
        })
      }
    })
    tts.warm()
    return tts
  }

  private resolveSttConsent(): SttConsent {
    if (this.deps.getSttConsent) {
      try {
        return this.deps.getSttConsent()
      } catch {
        return false
      }
    }
    return this.store.settings.sttConsent === true
  }

  private sttServerKey = ''
  private sttServerCache: ServerSpeech | null = null

  /** The transcription server the person picked, or null; the same one while nothing about it changed. */
  private sttServer(settings: FreediveSettings): ServerSpeech | null {
    if (settings.sttEngine !== 'server') return null
    const preset = STT_SERVER_PRESETS[settings.sttServerPreset ?? 'openai']
    const baseUrl = settings.sttServerBaseUrl || preset.baseUrl
    const model = settings.sttServerModel || preset.model
    const apiKey = preset.keyId ? this.store.resolveApiKey(preset.keyId) : undefined
    const key = JSON.stringify([baseUrl, model, apiKey ?? ''])
    if (key !== this.sttServerKey || !this.sttServerCache) {
      this.sttServerKey = key
      this.sttServerCache = new ServerSpeech({ baseUrl, model, ...(apiKey ? { apiKey } : {}) })
    }
    return this.sttServerCache
  }

  /** Push STT/TTS runtime options from the latest persisted settings. */
  private applyAudioSettings(): void {
    const settings = this.store.settings
    try {
      this.stt.updateOptions({
        model: settings.sttModel,
        language: settings.sttLanguage ?? 'auto',
        consent: this.resolveSttConsent(),
        engine: settings.sttEngine ?? 'auto',
        server: this.sttServer(settings)
      })
    } catch {
      // STT option application must never break settings persistence.
    }
    try {
      this.platformTts?.updateOptions(this.ttsVoiceOptions(settings))
    } catch {
      // best effort
    }
    // Cloud opt-in/out takes effect immediately: rebuild the cloud tier
    // (and the enclosing TieredTts) whenever the explicit mode or the
    // OpenAI key availability flips. Injected test/e2e TTS stays untouched.
    if (!this.deps.tts) {
      try {
        const nextCloud = this.buildCloudTts()
        const hadCloud = this.cloudTts !== null
        if ((nextCloud !== null) !== hadCloud || nextCloud === null) {
          if (nextCloud !== null || hadCloud) {
            this.cloudTts = nextCloud
            this.defaultTieredTts = new TieredTts({ platform: this.platformTts, cloud: nextCloud })
          }
        } else if (nextCloud !== null) {
          // Voice/rate may have changed; swap in a fresh instance.
          this.cloudTts = nextCloud
          this.defaultTieredTts = new TieredTts({ platform: this.platformTts, cloud: nextCloud })
        }
      } catch {
        // best effort; platform tier remains available
      }
    }
  }

  private clearIdleCaptureTimer(): void {
    if (this.idleCaptureTimer !== undefined) clearTimeout(this.idleCaptureTimer)
    this.idleCaptureTimer = undefined
  }

  private isCaptureNeeded(): boolean {
    const snapshot = this.orchestrator.snapshot
    return Boolean(
      snapshot.sessionId ||
        this.orchestrator.currentSessionId ||
        snapshot.pendingApproval ||
        snapshot.phase === 'awaiting_approval' ||
        this.audio?.isListening
    )
  }

  private syncIdleCaptureTimer(): void {
    this.clearIdleCaptureTimer()
    if (!this.deps.capture || !this.captureRunning) return
    if (this.isCaptureNeeded()) return
    this.idleCaptureTimer = setTimeout(() => {
      this.idleCaptureTimer = undefined
      if (!this.captureRunning) return
      if (this.isCaptureNeeded()) {
        this.syncIdleCaptureTimer()
        return
      }
      this.deps.capture?.stop?.()
      this.captureRunning = false
    }, IDLE_CAPTURE_STOP_MS)
    ;(this.idleCaptureTimer as { unref?: () => void }).unref?.()
  }

  /** Ensure capture is running after activity; invalidate when resuming. */
  private wakeCapture(invalidate = false): void {
    const capture = this.deps.capture
    if (!capture) return
    if (!this.captureRunning) {
      const settings = this.store.settings
      capture.configure(captureConfig(settings))
      capture.invalidate?.()
      capture.start?.()
      this.captureRunning = true
    } else if (invalidate) {
      capture.invalidate?.()
    }
    this.syncIdleCaptureTimer()
  }

  private syncCaptureForState(invalidate = false): void {
    if (this.isCaptureNeeded()) this.wakeCapture(invalidate)
    else this.syncIdleCaptureTimer()
  }

  start(): void {
    const settings = this.store.settings
    if (this.deps.capture && !this.captureRunning) {
      this.deps.capture.configure(captureConfig(settings))
      this.deps.capture.start?.()
      this.captureRunning = true
    }
    this.inputMonitor.start()
    this.syncIdleCaptureTimer()
    void this.syncControl()
  }

  private control: Promise<ControlServer | undefined> = Promise.resolve(undefined)
  private lastDone?: { summary?: string; verification?: string; at: number }

  /** Open or close the endpoint for other apps (MCP `freedive_run`) to follow the setting. */
  private syncControl(): Promise<void> {
    const file = this.deps.controlFile
    const wanted = Boolean(file && this.store.settings.allowControl)
    this.control = this.control.then(async (open) => {
      if (Boolean(open) === wanted) return open
      open?.close()
      if (!wanted) return undefined
      return startControlServer(file!, {
        run: (text) => void this.invoke('session.sendText', [{ text }]),
        status: () => ({ phase: this.orchestrator.currentPhase, last: this.lastDone ?? null }),
        stop: () => this.invoke('session.stop', [{ reason: 'user' }]).then(() => undefined)
      }).catch(() => undefined)
    })
    return this.control.then(() => undefined)
  }

  /** Made on the first browser command; one per app. */
  private browserControl: BrowserControl | undefined
  private browserWindow(): BrowserControl | undefined {
    this.browserControl ??= this.deps.browser?.()
    return this.browserControl
  }

  dispose(): void {
    this.browserControl?.close()
    clearTimeout(this.idleMicTimer)
    this.closeControl()
    this.clearIdleCaptureTimer()
    this.inputMonitor.stop()
    this.deps.capture?.stop?.()
    this.captureRunning = false
    this.audio.stopListening()
    try {
      void this.residentRealtime?.close().catch(() => undefined)
    } catch {
      // best effort
    }
    this.residentRealtime = undefined
    this.residentSessionId = undefined
    drainCliPool()
    drainAntigravityAcp()
    drainCodexAppServer()
    drainAcpAgent()
    drainClaudeResident()
    void this.providerCache?.provider.dispose?.().catch(() => undefined)
    this.providerCache = null
    this.realtimeAdapterCache = null
    this.deps.controlNames?.close()
    ;(this.deps.onDeviceSpeech as { close?: () => void } | undefined)?.close?.()
    this.deps.driver.dispose?.()
  }

  /** Start a warm Claude CLI spare, or the resident Antigravity connection, for the active provider. */
  private prewarmActiveCli(): void {
    const settings = this.store.settings
    try {
      if (settings.providerId === 'cli-claude') prewarmClaudeCli({ cliPath: settings.cliPath, model: settings.model })
      else if (settings.providerId === 'cli-antigravity') prewarmAntigravity({ cliPath: settings.cliPath, model: settings.model })
      else if (settings.providerId === 'cli-codex')
        prewarmCodex({ cliPath: settings.cliPath, model: settings.model, ...(settings.fastReplies ? { serviceTier: 'priority' } : {}) })
      else if (isAcpAgentId(settings.providerId)) prewarmAcpAgent(settings.providerId, { cliPath: settings.cliPath, model: settings.model })
    } catch {
      // Missing or misconfigured CLI must never break settings or session start.
    }
  }

  private refreshCliPrewarm(previousProvider: string): void {
    const settings = this.store.settings
    if (previousProvider === 'cli-claude' && settings.providerId !== 'cli-claude') {
      drainCliPool()
      drainClaudeResident()
    }
    if (previousProvider === 'cli-antigravity' && settings.providerId !== 'cli-antigravity') drainAntigravityAcp()
    if (previousProvider === 'cli-codex' && settings.providerId !== 'cli-codex') drainCodexAppServer()
    if (isAcpAgentId(previousProvider) && settings.providerId !== previousProvider) drainAcpAgent(previousProvider)
    // Chosen again: ask the agent again (the person may have signed in another way).
    if (isAcpAgentId(settings.providerId) && settings.providerId !== previousProvider) clearAcpAccountRefusals()
    this.prewarmActiveCli()
  }

  private prewarmResidentRealtime(): void {
    if (!isRealtimeProvider(this.store.settings.providerId)) return
    if (this.residentRealtime?.isConnected) return
    const sessionId = this.orchestrator.currentSessionId
    if (!sessionId) return
    const providerId = this.store.settings.providerId
    if (!this.deps.realtimeFactory && !this.store.resolveApiKey(providerId)) return
    try {
      const provider = this.resolveProvider(providerId)
      if (provider instanceof RealtimeResidentProviderAdapter) {
        void provider.connect(sessionId).catch(() => undefined)
      }
    } catch {
      // Best effort; normal plan() turn path still handles connection errors cleanly.
    }
  }

  private async startSessionWithPrewarm(
    options?: Parameters<Orchestrator['startSession']>[0]
  ): Promise<string> {
    const sessionId = await this.orchestrator.startSession(options)
    this.prewarmActiveCli()
    const providerId = this.store.settings.providerId
    if (providerId !== 'demo' && !isRealtimeProvider(providerId)) {
      try {
        this.resolveProvider(providerId).warm?.()
      } catch {
        // Unconfigured API key or CLI binary must not disrupt session startup.
      }
    }
    return sessionId
  }

  private realtimeInstructions(): string {
    const settings = this.store.settings
    return buildRealtimeInstructions({
      activeApp: this.deps.driver.activeApp?.() ?? null,
      guard: settings.promptInjectionGuard,
      excludedApps: settings.excludedApps,
      mode: settings.mode,
      approvalMode: settings.approvalMode,
      customInstructions: withMemory(settings)
    })
  }

  private realtimePromptKey(settings: FreediveSettings): string {
    return JSON.stringify([
      settings.promptInjectionGuard,
      settings.excludedApps,
      settings.mode,
      settings.approvalMode
    ])
  }

  private resetResident(reason: string): void {
    const resident = this.residentRealtime
    this.residentRealtime = undefined
    this.residentSessionId = undefined
    if (!resident) return
    try {
      resident.invalidate(reason)
    } catch {
      // best effort
    }
    void resident.close().catch(() => undefined)
  }

  /** Reconnect the resident socket when its session instructions become stale. */
  private refreshResidentForSettings(previousPromptKey: string, previousProvider: string): void {
    const settings = this.store.settings
    if (previousProvider !== settings.providerId && (isRealtimeProvider(previousProvider) || isRealtimeProvider(settings.providerId))) {
      this.resetResident('provider changed')
      return
    }
    if (
      isRealtimeProvider(settings.providerId) &&
      this.realtimePromptKey(settings) !== previousPromptKey
    ) {
      this.resetResident('prompt settings changed')
    }
  }

  /** Gemini / OpenAI Decisions for the quick pick, with the vendor's key on its own endpoint. */
  private picker: { key: string; picker: GeminiControlPicker } | null = null
  private openaiPickerCache: { key: string; picker: OpenAiControlPicker } | null = null
  private compatPickerCache: { key: string; picker: CompatControlPicker } | undefined
  private controlPicker(providerId: string): ControlPicker | undefined {
    const mode = this.store.settings.decider ?? 'auto'
    if (mode === 'off') return undefined
    if (mode === 'compat') return this.compatPicker()
    if (mode === 'openai' || (mode === 'auto' && providerId === 'openai' && !this.store.settings.baseUrl)) {
      const key = this.store.resolveApiKey('openai')
      if (!key) return undefined
      if (this.openaiPickerCache?.key !== key) {
        this.openaiPickerCache = {
          key,
          picker: new OpenAiControlPicker({ apiKey: key, fetchImpl: this.deps.fetchImpl })
        }
      }
      return this.openaiPickerCache.picker
    }
    // 'auto': Gemini Decisions when Gemini is the brain on Google's own endpoint; 'gemini': with the Gemini key, whatever the brain.
    if (mode === 'auto' && (providerId !== 'gemini' || this.store.settings.baseUrl)) return undefined
    const key = this.store.resolveApiKey('gemini')
    if (!key) return undefined
    if (this.picker?.key !== key) this.picker = { key, picker: new GeminiControlPicker({ apiKey: key, fetchImpl: this.deps.fetchImpl }) }
    return this.picker.picker
  }

  /** The person's OpenAI-compatible model (Ollama, LM Studio, Groq …) as the fast-click decider. */
  private compatPicker(): ControlPicker | undefined {
    const entry = this.store.settings.providers?.['openai-compatible'] ?? {}
    const baseUrl = entry.baseUrl?.trim()
    const model = entry.model?.trim()
    if (!baseUrl || !model) return undefined
    const key = this.store.resolveApiKey('openai-compatible') ?? ''
    const cacheKey = JSON.stringify([baseUrl, model, key])
    if (this.compatPickerCache?.key !== cacheKey) {
      this.compatPickerCache = {
        key: cacheKey,
        picker: new CompatControlPicker({ baseUrl, model, ...(key ? { apiKey: key } : {}), fetchImpl: this.deps.fetchImpl })
      }
    }
    return this.compatPickerCache.picker
  }

  private providerCache: { key: string; provider: Provider } | null = null
  private realtimeAdapterCache: { key: string; adapter: RealtimeResidentProviderAdapter } | null = null

  private resolveProvider(providerId: string): Provider {
    const settings = this.store.settings
    const apiKey = this.store.resolveApiKey(providerId)
    const config: ProviderConfig = {
      providerId,
      model: settings.model,
      baseUrl: settings.baseUrl,
      cliPath: settings.cliPath,
      apiKey,
      ...(settings.fastReplies ? { serviceTier: 'priority' } : {})
    }
    if (isRealtimeProvider(providerId)) {
      // Cache the adapter per config so frame-dedupe state and active tool-call tracking survive across steps.
      const rtKey = JSON.stringify([providerId, config.model ?? '', config.baseUrl ?? '', apiKey ?? ''])
      if (this.realtimeAdapterCache?.key === rtKey) return this.realtimeAdapterCache.adapter
      const realtime = this.deps.realtimeFactory
        ? this.deps.realtimeFactory(config, apiKey)
        : createRealtimeProvider(config, apiKey)
      const adapter = new RealtimeResidentProviderAdapter(realtime, {
        context: () => ({
          sessionId: this.orchestrator.currentSessionId,
          providerId: this.store.settings.providerId,
          frames: this.deps.frames,
          now: this.now(),
          broadcast: (event) => this.deps.broadcast(event),
          instructions: () => this.realtimeInstructions(),
          outputModalities: () =>
            providerId === 'openai-realtime' && this.store.settings.ttsEnabled ? ['audio'] : undefined,
          voice: () =>
            providerId === 'openai-realtime' && this.store.settings.ttsEnabled
              ? cloudVoice(this.store.settings.ttsCloudVoice)
              : undefined,
          onBargeIn: () => {
            this.pcmPlaybackEndAt = 0
            this.orchestrator.interruptVoiceTurn()
          },
          onAudioOutputBytes: (bytes, rate) => this.recordPcmPlayback(bytes, rate),
          onVoiceActions: (plan) => {
            const nativeAudio =
              plan.providerId === 'gemini-live' ||
              (plan.providerId === 'openai-realtime' && this.store.settings.ttsEnabled)
            void this.orchestrator.executeExternalPlan({
              providerId: plan.providerId,
              actions: plan.actions,
              ...(plan.say !== undefined ? { say: plan.say } : {}),
              ...(plan.callId ? { callId: plan.callId } : {}),
              ...(plan.userText ? { userText: plan.userText } : {}),
              ...(nativeAudio ? { nativeAudio: true } : {}),
              submitToolResult: (callId, result) => {
                plan.resident.submitToolResult(callId, result)
              }
            })
          },
          onUsage: (usage) => {
            this.orchestrator.recordExternalTokens(usage)
          },
          isActive: (sessionId) =>
            this.store.settings.providerId === providerId &&
            (!sessionId || sessionId === this.orchestrator.currentSessionId),
          setResident: (session, sessionId) => {
            this.residentRealtime = session
            this.residentSessionId = sessionId
          },
          getResident: () => this.residentRealtime
        })
      })
      this.realtimeAdapterCache = { key: rtKey, adapter }
      return adapter
    }
    // Cache non-realtime provider instances so TLS warm() timestamps and OpenRouter
    // mandatoryReasoning fallbacks persist across turns instead of resetting every step.
    const cacheKey = JSON.stringify([
      providerId,
      config.model ?? '',
      config.baseUrl ?? '',
      config.cliPath ?? '',
      apiKey ?? '',
      Boolean(settings.fastReplies)
    ])
    if (this.providerCache?.key === cacheKey) return this.providerCache.provider
    if (this.providerCache) {
      void this.providerCache.provider.dispose?.().catch(() => undefined)
    }
    const provider = createProvider({
      config,
      apiKey,
      fetchImpl: this.deps.fetchImpl,
      env: process.env
    })
    this.providerCache = { key: cacheKey, provider }
    return provider
  }

  private describeAction(action: Action): string {
    switch (action.type) {
      case 'type':
        return `Type ${action.text.length} characters`
      case 'key':
        return `Key ${action.keys.join('+')}`
      case 'open-app':
        return `Open ${action.app}`
      case 'click':
      case 'double-click':
      case 'triple-click':
      case 'right-click':
        return action.label ? `${action.type} “${action.label}”` : `${action.type} at ${Math.round(action.x)},${Math.round(action.y)}`
      case 'scroll':
        return `Scroll ${action.direction}`
      case 'move':
        return `move at ${Math.round(action.x)},${Math.round(action.y)}`
      case 'drag':
        return `Drag ${Math.round(action.from.x)},${Math.round(action.from.y)} to ${Math.round(action.to.x)},${Math.round(action.to.y)}`
      case 'wait':
        return `Wait ${action.ms} ms`
      case 'say':
        return `Say “${action.text.slice(0, 60)}”`
      case 'annotate':
        return `Annotate (${action.annotation.kind})`
      case 'inspect':
        return `Inspect region (${Math.round(action.x)},${Math.round(action.y)} ${Math.round(action.width)}×${Math.round(action.height)})`
      case 'ask':
        return `Ask: ${action.question.slice(0, 80)}`
      case 'done':
        return action.summary ? `Done: ${action.summary.slice(0, 100)}` : 'Done'
    }
  }

  private pushActivity(entry: Omit<ActivityEntry, 'id' | 'at'>): void {
    this.activity.push({ ...entry, id: `entry-${this.activity.length + 1}`, at: this.now() })
    if (this.activity.length > 300) this.activity = this.activity.slice(-300)
  }

  private handleEvent(event: EngineEvent): void {
    const sessionId = this.orchestrator.currentSessionId ?? ''
    switch (event.type) {
      case 'approval.request':
        // TASK-18: approval alone must not make the fullscreen overlay
        // interactive; the renderer hit-tests pointer position instead.
        this.wakeCapture(false)
        break
      case 'approval.resolved':
        this.pushActivity({
          sessionId,
          type: 'approval',
          summary: `Approval ${event.decision}${event.scope ? ` (${event.scope})` : ''}`
        })
        break
      case 'egress':
        this.lastEgress = event.summary
        break
      case 'budget':
        this.budget = { level: event.level, reason: event.reason, stats: event.stats }
        if (event.level !== 'ok') {
          this.pushActivity({
            sessionId: event.sessionId,
            type: 'budget',
            summary: event.reason ?? `Budget ${event.level}`
          })
        }
        break
      case 'transcript':
        if (event.role === 'user' && event.final) {
          this.pushActivity({
            sessionId: event.sessionId,
            type: 'transcript',
            summary: event.text.slice(0, 160)
          })
        }
        break
      case 'action':
        if (['done', 'blocked', 'error', 'skipped'].includes(event.status)) {
          this.pushActivity({
            sessionId: event.sessionId,
            type: `action.${event.status}`,
            summary: `${this.describeAction(event.action)} · ${event.status}${event.detail ? ` — ${event.detail}` : ''}`,
            mode: event.mode
          })
        }
        break
      case 'session.done':
        this.lastDone = { summary: event.summary, verification: event.verification, at: event.at }
        if (this.store.settings.keepFocus !== false) this.deps.returnFocus?.()
        // Keep the mic open for true hands-free conversation when:
        // - Keep listening (`autoListen`) is enabled (bounded by the 2-min idle timer & stop/Esc),
        // - Freedive just asked a question (`verification === 'asked'`),
        // - Dictation mode is active, or
        // - A live Realtime voice chain is continuing into its next step.
        if (this.audio.isListening) {
          const keepMicOpen =
            this.store.settings.autoListen ||
            event.verification === 'asked' ||
            this.orchestrator.inDictation ||
            Boolean(this.residentRealtime?.isConnected && this.residentRealtime.isVoiceChainActive)
          if (keepMicOpen) this.armIdleMic(true)
          else this.setMic(false)
        }
        this.pushActivity({
          sessionId: event.sessionId,
          type: 'session',
          summary: event.summary ?? 'Session ended'
        })
        break
      case 'error': {
        if (this.store.settings.keepFocus !== false) this.deps.returnFocus?.()
        const message = maskSecrets(event.message)
        this.pushActivity({
          sessionId: event.sessionId ?? sessionId,
          type: 'error',
          summary: message
        })
        this.deps.broadcast({ ...event, message })
        if (event.code === 'session-paused') {
          this.setMic(false)
          this.syncIdleCaptureTimer()
        }
        return
      }
      default:
        break
    }
    this.deps.broadcast(event)
  }

  getState(): AppState {
    const settings = this.store.settings
    const snapshot = this.orchestrator.snapshot
    return {
      version: this.deps.version,
      platform: this.deps.platformInfo(),
      phase: snapshot.phase,
      sessionId: snapshot.sessionId,
      mode: effectiveMode(settings),
      approvalMode: settings.approvalMode,
      providerId: settings.providerId,
      model: settings.model,
      onboardingComplete: settings.onboardingComplete,
      settings: this.store.view(),
      pendingApproval: snapshot.pendingApproval,
      activeProvider: getProviderDescriptor(settings.providerId)
    }
  }

  getEgress(): EgressSummary | undefined {
    return this.lastEgress
  }

  getBudget(): BudgetView {
    return this.budget
  }

  async providerStatusesAll(): Promise<ProviderStatusInfo[]> {
    return Promise.all(PROVIDER_DESCRIPTORS.map((descriptor) => this.checkProvider(descriptor.id)))
  }

  private providerStatusContext(providerId: string) {
    const settings = this.store.settings
    const entry = settings.providers?.[providerId] ?? {}
    const source = this.store.apiKeySource(providerId)
    return {
      config: {
        providerId,
        model: entry.model,
        cliPath: entry.cliPath,
        baseUrl: entry.baseUrl
      } as ProviderConfig,
      apiKey: this.store.resolveApiKey(providerId),
      authSource: source === 'none' ? undefined : source,
      fetchImpl: this.deps.fetchImpl,
      cliLoginProbe: this.deps.cliLoginProbe,
      catalogDir: this.store.dir
    }
  }

  private invalidateProviderStatusV2(providerId?: string): void {
    if (providerId) {
      this.providerStatusesV2.delete(providerId)
      this.providerStatusV2At.delete(providerId)
      return
    }
    this.providerStatusesV2.clear()
    this.providerStatusV2At.clear()
  }

  async checkProvider(providerId: string): Promise<ProviderStatusInfo> {
    const ctx = this.providerStatusContext(providerId)
    const status = await checkProviderStatus(providerId, {
      config: ctx.config,
      apiKey: ctx.apiKey
    })
    this.providerStatuses.set(providerId, status)
    this.deps.broadcast({
      type: 'provider.status',
      providerId,
      status: status.status,
      detail: status.detail,
      at: this.now()
    })
    return status
  }

  /** Cached status if within TTL, otherwise run a single-flight check. */
  async checkProviderV2Cached(providerId: string): Promise<ProviderStatusV2> {
    const cached = this.freshCachedStatusV2(providerId)
    if (cached) return cached
    return this.runProviderCheckV2(providerId)
  }

  private freshCachedStatusV2(providerId: string): ProviderStatusV2 | undefined {
    const cached = this.providerStatusesV2.get(providerId)
    const checkedAt = this.providerStatusV2At.get(providerId)
    if (!cached || checkedAt === undefined) return undefined
    return this.now() - checkedAt < PROVIDER_STATUS_TTL_MS ? cached : undefined
  }

  private runProviderCheckV2(
    providerId: string,
    progressCounter?: { completed: number; total: number },
    options?: { modelCatalogRefresh?: boolean }
  ): Promise<ProviderStatusV2> {
    const existing = this.providerStatusV2InFlight.get(providerId)
    if (existing) return existing
    const promise = (async (): Promise<ProviderStatusV2> => {
      const ctx = {
        ...this.providerStatusContext(providerId),
        ...(options?.modelCatalogRefresh ? { modelCatalogRefresh: true } : {})
      }
      const status = await checkProviderStatusV2(providerId, ctx)
      this.providerStatusesV2.set(providerId, status)
      this.providerStatusV2At.set(providerId, this.now())
      // Keep the v1 map coherent for TASK-12 screens that still read it.
      const legacy: ProviderStatusInfo = {
        providerId,
        status:
          status.health === 'ready'
            ? 'ready'
            : status.health === 'not-configured'
              ? 'not-configured'
              : status.health === 'unauthenticated'
                ? 'unauthenticated'
                : status.health === 'unreachable'
                  ? 'missing-cli'
                  : 'error',
        detail: status.detail,
        version: status.version
      }
      this.providerStatuses.set(providerId, legacy)
      if (progressCounter) progressCounter.completed += 1
      this.deps.broadcast({
        type: 'provider.status',
        providerId,
        status: legacy.status,
        detail: legacy.detail,
        at: this.now(),
        statusV2: status,
        ...(progressCounter
          ? { progress: { completed: progressCounter.completed, total: progressCounter.total } }
          : {})
      })
      return status
    })().finally(() => {
      this.providerStatusV2InFlight.delete(providerId)
    })
    this.providerStatusV2InFlight.set(providerId, promise)
    return promise
  }

  /** Force a single provider check (shares any in-flight request). */
  async checkProviderV2(providerId: string): Promise<ProviderStatusV2> {
    return this.runProviderCheckV2(providerId)
  }

  /** Manual catalog refresh: bypass the 24h CLI model cache, then re-check. */
  async refreshProviderModelsV2(providerId: string): Promise<ProviderStatusV2> {
    clearModelCatalogCache()
    return this.runProviderCheckV2(providerId, undefined, { modelCatalogRefresh: true })
  }

  /** Cached-first snapshot for immediate render; triggers background refresh when stale. */
  providerStatusesSnapshotV2(): ProviderStatusV2[] {
    const statuses = PROVIDER_DESCRIPTORS.map((descriptor) => {
      const cached = this.providerStatusesV2.get(descriptor.id)
      if (cached) return cached
      return {
        providerId: descriptor.id,
        health: 'unknown' as const,
        layers: UNKNOWN_LAYERS,
        checkedAt: 0
      }
    })
    const needsRefresh = PROVIDER_DESCRIPTORS.some(
      (descriptor) => !this.freshCachedStatusV2(descriptor.id)
    )
    if (needsRefresh) void this.refreshProviderStatusesInBackground()
    return statuses
  }

  private refreshProviderStatusesInBackground(): Promise<void> {
    if (this.backgroundStatusRefresh) return this.backgroundStatusRefresh
    this.backgroundStatusRefresh = (async () => {
      const stale = PROVIDER_DESCRIPTORS.map((descriptor) => descriptor.id).filter(
        (providerId) => !this.freshCachedStatusV2(providerId)
      )
      await this.runProviderChecksWithConcurrency(stale)
    })()
      .catch(() => undefined)
      .finally(() => {
        this.backgroundStatusRefresh = undefined
      })
    return this.backgroundStatusRefresh
  }

  private async runProviderChecksWithConcurrency(providerIds: string[]): Promise<ProviderStatusV2[]> {
    const results = new Map<string, ProviderStatusV2>()
    const counter = { completed: 0, total: providerIds.length }
    let nextIndex = 0
    const worker = async (): Promise<void> => {
      while (nextIndex < providerIds.length) {
        const index = nextIndex
        nextIndex += 1
        const providerId = providerIds[index]!
        const before = counter.completed
        const status = await this.runProviderCheckV2(providerId, counter)
        results.set(providerId, status)
        if (counter.completed === before) {
          // Joined an in-flight check started elsewhere: count it here so the
          // progress event still advances.
          counter.completed += 1
          this.deps.broadcast({
            type: 'provider.status',
            providerId,
            status:
              status.health === 'ready'
                ? 'ready'
                : status.health === 'not-configured'
                  ? 'not-configured'
                  : status.health === 'unauthenticated'
                    ? 'unauthenticated'
                    : status.health === 'unreachable'
                      ? 'missing-cli'
                      : 'error',
            detail: status.detail,
            at: this.now(),
            statusV2: status,
            progress: { completed: counter.completed, total: counter.total }
          })
        }
      }
    }
    const workers = Array.from(
      { length: Math.min(PROVIDER_CHECK_ALL_CONCURRENCY, Math.max(1, providerIds.length)) },
      () => worker()
    )
    await Promise.all(workers)
    return providerIds.map((providerId) => results.get(providerId)!).filter(Boolean)
  }

  async providerStatusesAllV2(): Promise<ProviderStatusV2[]> {
    return this.runProviderChecksWithConcurrency(PROVIDER_DESCRIPTORS.map((descriptor) => descriptor.id))
  }

  private async updateSettings(input: SettingsUpdateInput) {
    const previousHotkey = this.store.settings.hotkey
    const previousActive = this.store.settings.providerId
    const previousPromptKey = this.realtimePromptKey(this.store.settings)
    const { warnings } = await this.store.update(input)
    const settings = this.store.settings
    this.refreshResidentForSettings(previousPromptKey, previousActive)
    // Background mode turned off mid-session: stop sending input to the locked window now.
    if (settings.backgroundMode !== true) void this.deps.driver.lockTarget?.(false)
    this.refreshCliPrewarm(previousActive)
    this.invalidateStatusesForSettingsChange(
      previousActive,
      input.providerId,
      undefined,
      input.apiKey !== undefined,
      input.model !== undefined || input.baseUrl !== undefined || input.cliPath !== undefined
    )
    this.settingsChanged()
    this.applyAudioSettings()
    this.deps.capture?.configure(captureConfig(settings))
    this.syncCaptureForState(false)
    if (settings.hotkey !== previousHotkey && this.deps.registerHotkey) {
      try {
        this.deps.registerHotkey(settings.hotkey)
      } catch {
        // Roll back: re-register the previous accelerator and restore settings.
        try {
          this.deps.registerHotkey(previousHotkey)
        } catch {
          // ignore — the previous registration is still the best effort
        }
        const rolled = await this.store.update({ hotkey: previousHotkey })
        warnings.push('hotkey could not be registered; keeping the previous shortcut')
        return { view: rolled.view, warnings: [...warnings, ...rolled.warnings] }
      }
    }
    // Fresh: a new shortcut that registered clears "taken".
    return { view: this.store.view(), warnings }
  }

  private invalidateStatusesForSettingsChange(
    previousActive: string,
    nextActive: string | undefined,
    patchedProviderId: string | undefined,
    touchedKey: boolean,
    touchedActiveFields: boolean
  ): void {
    if (nextActive && nextActive !== previousActive) {
      this.invalidateProviderStatusV2(previousActive)
      this.invalidateProviderStatusV2(nextActive)
    } else if (nextActive) {
      this.invalidateProviderStatusV2(nextActive)
    }
    if (patchedProviderId) this.invalidateProviderStatusV2(patchedProviderId)
    if (touchedKey) this.invalidateProviderStatusV2(patchedProviderId ?? this.store.settings.providerId)
    if (touchedActiveFields) this.invalidateProviderStatusV2(previousActive)
  }

  private async updateSettingsV2(input: SettingsUpdateInputV2) {
    const previousHotkey = this.store.settings.hotkey
    const previousActive = this.store.settings.providerId
    const previousPromptKey = this.realtimePromptKey(this.store.settings)
    const { view, warnings, apiKey } = await this.store.updateV2(input)
    const settings = this.store.settings
    this.refreshResidentForSettings(previousPromptKey, previousActive)
    // Background mode turned off mid-session: stop sending input to the locked window now.
    if (settings.backgroundMode !== true) void this.deps.driver.lockTarget?.(false)
    this.refreshCliPrewarm(previousActive)
    this.invalidateStatusesForSettingsChange(
      previousActive,
      input.providerId,
      input.provider?.providerId,
      input.apiKey !== undefined,
      input.provider?.model !== undefined ||
        input.provider?.baseUrl !== undefined ||
        input.provider?.cliPath !== undefined
    )
    this.settingsChanged()
    this.applyAudioSettings()
    this.deps.capture?.configure(captureConfig(settings))
    this.syncCaptureForState(false)
    if (settings.hotkey !== previousHotkey && this.deps.registerHotkey) {
      try {
        this.deps.registerHotkey(settings.hotkey)
      } catch {
        try {
          this.deps.registerHotkey(previousHotkey)
        } catch {
          // ignore
        }
        const rolled = await this.store.updateV2({ hotkey: previousHotkey })
        warnings.push('hotkey could not be registered; keeping the previous shortcut')
        return {
          view: rolled.view,
          warnings: [...warnings, ...rolled.warnings],
          ...(rolled.apiKey ? { apiKey: rolled.apiKey } : {})
        }
      }
    }
    if (input.theme !== undefined) this.deps.setTheme?.(input.theme)
    return { view, warnings, ...(apiKey ? { apiKey } : {}) }
  }

  /** Tell the tray and every window (the panel and overlay keep their own copy of the settings). */
  private closeControl(): void {
    void this.control.then((open) => open?.close())
    this.control = Promise.resolve(undefined)
  }

  private settingsChanged(): void {
    void this.syncControl()
    this.deps.onSettingsChanged?.()
    this.deps.broadcast({ type: 'settings.changed', settings: this.store.view(), at: this.now() })
  }

  async invoke(channel: string, args: unknown[]): Promise<unknown> {
    switch (channel) {
      case 'app.getState':
        return this.getState()
      case 'settings.get':
        return this.store.view()
      case 'settings.update': {
        const { view } = await this.updateSettings((args[0] ?? {}) as SettingsUpdateInput)
        return view
      }
      case 'session.start': {
        const input = (args[0] ?? {}) as SessionStartInput
        const patch: SettingsUpdateInput = {}
        if (input.mode) patch.mode = input.mode
        if (input.providerId) patch.providerId = input.providerId
        if (Object.keys(patch).length > 0) await this.updateSettings(patch)
        const sessionId = await this.startSessionWithPrewarm({ mode: input.mode })
        this.wakeCapture(true)
        if (input.voice) {
          this.setMic(true)
          // Prewarm Realtime socket immediately on Ctrl+Space voice start so Turn 1 streams
          // directly to OpenAI Realtime / Gemini Live instead of falling back to local STT.
          this.prewarmResidentRealtime()
        }
        if (input.text && input.text.trim()) {
          void this.orchestrator.sendText(input.text)
        }
        return { sessionId }
      }
      case 'session.stop': {
        const input = (args[0] ?? {}) as { reason?: string }
        // Stop means stop: what was being said is dropped, not run as the next task.
        this.setMic(false, false, true)
        await this.stopSpeaking()
        // Close the resident socket cleanly instead of leaving an invalidated WebSocket open.
        this.resetResident('session stopped')
        await this.orchestrator.stop(input.reason ?? 'user')
        this.syncIdleCaptureTimer()
        return undefined
      }
      case 'session.pause': {
        const input = (args[0] ?? {}) as { reason?: string }
        await this.orchestrator.pause(input.reason ?? 'user')
        this.setMic(false)
        this.syncIdleCaptureTimer()
        return undefined
      }
      case 'session.resume': {
        await this.orchestrator.resume()
        this.wakeCapture(true)
        return undefined
      }
      case 'session.warm': {
        // First-keystroke speculative prewarm (Opensky `bar.js:341`): overlap CLI/TLS/capture
        // startup with typing so pressing Enter starts planning with near-zero cold-start lag.
        const now = this.now()
        if (now - this.lastWarmRequestAt < 3000) return undefined
        this.lastWarmRequestAt = now
        this.prewarmActiveCli()
        const providerId = this.store.settings.providerId
        if (isRealtimeProvider(providerId)) {
          this.prewarmResidentRealtime()
        } else if (providerId !== 'demo') {
          try {
            this.resolveProvider(providerId).warm?.()
          } catch {
            // Unconfigured API key or CLI must never disrupt typing.
          }
        }
        this.wakeCapture(false)
        return undefined
      }
      case 'session.sendText': {
        const input = (args[0] ?? {}) as { text: string }
        this.wakeCapture(false)
        void this.orchestrator.sendText(input.text)
        return undefined
      }
      case 'session.setMode': {
        const input = (args[0] ?? {}) as { mode: 'dry-run' | 'drive' }
        await this.updateSettings({ mode: input.mode })
        return undefined
      }
      case 'session.setApprovalMode': {
        const input = (args[0] ?? {}) as { mode: 'ask' | 'risky-only' | 'full-access' }
        await this.updateSettings({ approvalMode: input.mode })
        return undefined
      }
      case 'approval.respond':
        this.orchestrator.respondToApproval((args[0] ?? {}) as ApprovalDecision)
        return undefined
      case 'audio.startListening':
        if (!this.orchestrator.currentSessionId) await this.startSessionWithPrewarm()
        this.setMic(true)
        this.prewarmResidentRealtime()
        this.wakeCapture(true)
        return undefined
      case 'audio.stopListening': {
        const input = args[0] as { blocked?: boolean; discard?: boolean } | undefined
        this.setMic(false, input?.blocked === true, input?.discard === true)
        this.syncIdleCaptureTimer()
        return undefined
      }
      case 'audio.chunk': {
        const chunk = (args[0] ?? {}) as { pcm16Base64: string; sampleRate: number }
        // Single-path voice routing: when a live Realtime WebSocket is actively connected
        // (and not awaiting local approval/pause), stream PCM directly to the server and
        // skip duplicate local Whisper/AppleSpeech transcription (cuts latency & cost in half).
        // During approval/pause, NEVER leak local approval/resume voice ("yes"/"keep going")
        // into the live Realtime socket (prevents spurious extra AI turns).
        const phase = this.orchestrator.currentPhase
        const localOnlyVoice = phase === 'awaiting_approval' || phase === 'paused'
        if (
          !localOnlyVoice &&
          isRealtimeProvider(this.store.settings.providerId) &&
          this.residentRealtime?.isConnected
        ) {
          const sent = this.forwardResidentAudio(chunk.pcm16Base64, chunk.sampleRate)
          if (sent) {
            this.wakeCapture(false)
            return undefined
          }
        }
        const result = await this.audio.handleChunk(chunk.pcm16Base64, chunk.sampleRate)
        if (result.accepted) this.wakeCapture(false)
        if (!localOnlyVoice) this.forwardResidentAudio(chunk.pcm16Base64, chunk.sampleRate)
        return undefined
      }
      case 'audio.level':
        return undefined
      case 'speech.read':
        this.orchestrator.readAloud(String(args[0] ?? ''))
        return undefined
      case 'speech.stop':
        await this.stopSpeaking()
        return undefined
      case 'audio.interrupt':
        await this.stopSpeaking()
        this.resetResident('interrupted')
        await this.orchestrator.stop('interrupted')
        this.syncIdleCaptureTimer()
        return undefined
      case 'session.steer': {
        const input = (args[0] ?? {}) as { text?: string; sessionId?: string }
        const text = (input.text ?? '').trim()
        // Barge-in: user steering always cuts current speech first.
        await this.stopSpeaking()
        if (text) {
          if (!this.orchestrator.currentSessionId) await this.startSessionWithPrewarm()
          const sessionId = this.orchestrator.currentSessionId ?? input.sessionId ?? ''
          this.handleEvent({ type: 'session.steer', sessionId, text, at: this.now() })
          this.wakeCapture(false)
          void this.orchestrator.steer(text)
        }
        return undefined
      }
      case 'session.skipStep': {
        const input = (args[0] ?? {}) as { sessionId?: string }
        await this.stopSpeaking()
        const sessionId = this.orchestrator.currentSessionId ?? input.sessionId ?? ''
        if (sessionId) this.handleEvent({ type: 'session.skipStep', sessionId, at: this.now() })
        await this.orchestrator.stop('skipped')
        this.syncIdleCaptureTimer()
        return undefined
      }
      case 'providers.list':
        return PROVIDER_DESCRIPTORS
      case 'providers.status':
        return this.providerStatusesAll()
      case 'providers.check':
        return this.checkProvider(String(args[0] ?? ''))
      case 'permissions.get':
        return this.deps.permissions()
      case 'permissions.request':
        return this.deps.requestPermission(args[0] as PermissionKind)
      case 'activity.list':
        return [...this.activity].reverse()
      case 'history.clear':
        this.logger.clear()
        return undefined
      case 'overlay.setInteractive':
        this.deps.setOverlayInteractive?.(Boolean(args[0]))
        return undefined
      case 'overlay.setVisible':
        this.deps.setOverlayVisible?.(Boolean(args[0]))
        return undefined
      case 'updates.check':
        return checkForUpdate(this.deps.version)
      case 'login.get':
        return this.deps.loginItem?.status() ?? { available: false, enabled: false }
      case 'login.set':
        return this.deps.loginItem?.set(args[0] === true) ?? { available: false, enabled: false }
      case 'window.showMain':
        this.deps.showMainWindow?.()
        this.wakeCapture(true)
        return undefined
      case 'doctor.run':
        return this.deps.doctor()
      // --- v2 surface (TASK-13); v1 above stays live for TASK-12 screens ---
      case 'settings.getV2':
        return this.store.viewV2()
      case 'settings.updateV2':
        return this.updateSettingsV2((args[0] ?? {}) as SettingsUpdateInputV2)
      case 'providers.statusV2':
        return this.providerStatusesSnapshotV2()
      case 'providers.checkV2':
        return this.checkProviderV2(String(args[0] ?? ''))
      case 'providers.checkAllV2':
        return this.providerStatusesAllV2()
      case 'providers.refreshModelsV2':
        return this.refreshProviderModelsV2(String(args[0] ?? ''))
      case 'doctor.runV2':
        return this.deps.doctorV2 ? this.deps.doctorV2() : this.deps.doctor()
      case 'permissions.openSettings':
        return this.deps.openPermissionSettings
          ? this.deps.openPermissionSettings(args[0] as PermissionKind)
          : this.deps.requestPermission(args[0] as PermissionKind)
      case 'permissions.changed':
        return this.deps.permissions()
      case 'cli.browse':
        return this.deps.browseCli ? this.deps.browseCli(args[0] as string | undefined) : null
      case 'panel.show': {
        const opts = (args[0] ?? {}) as { focus?: boolean }
        this.deps.showPanel?.(opts.focus !== false)
        this.wakeCapture(true)
        return undefined
      }
      case 'panel.hide':
        this.deps.hidePanel?.()
        return undefined
      case 'panel.resize':
        this.deps.resizePanel?.(Number(args[0]) || 0)
        return undefined
      case 'panel.showMain':
        this.deps.showMainWindow?.()
        this.wakeCapture(true)
        return undefined
      case 'window.setTheme':
        this.deps.setTheme?.(args[0] as ThemeMode)
        return undefined
      case 'locale':
        return this.store.settings.locale ?? 'auto'
      default:
        throw new Error(`Unknown bridge command: ${channel}`)
    }
  }
}

export type Settings = FreediveSettings
