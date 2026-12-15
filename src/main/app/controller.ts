import { join } from 'node:path'
import type { Action } from '@shared/actions'
import type {
  ActivityEntry,
  AppState,
  BridgeCommands,
  BridgeEvent,
  DoctorReport,
  DoctorReportV2,
  PermissionKind,
  PermissionStatus,
  PlatformInfo,
  SessionStartInput,
  SettingsUpdateInput,
  ThemeMode
} from '@shared/bridge'
import type { ProviderStatusV2 } from '@shared/provider-status'
import type { SettingsUpdateInputV2 } from '@shared/settings-v2'
import type {
  ApprovalDecision,
  BudgetStats,
  EgressSummary,
  EngineEvent
} from '@shared/events'
import type { Provider, ProviderConfig, ProviderStatusInfo, RealtimeProvider } from '@shared/provider'
import { AudioController } from '../audio/audio-controller'
import { LocalStt } from '../audio/stt'
import { PlatformTts, TieredTts, type TtsVoiceOptions } from '../audio/tts'
import { LocalDecider } from '../core/decision'
import { EventLog } from '../core/event-log'
import {
  Orchestrator,
  type FrameSource
} from '../core/orchestrator'
import type { FreediveSettings } from '../core/settings'
import type { PlatformDriver } from '../platform/types'
import { RealtimeTurnProvider } from '../providers/realtime/turn-adapter'
import {
  checkProviderStatus,
  checkProviderStatusV2,
  createProvider,
  createRealtimeProvider,
  getProviderDescriptor,
  PROVIDER_DESCRIPTORS
} from '../providers/registry'
import type { FetchLike } from '../providers/http'
import type { SettingsStore } from '../settings/store'

export interface CaptureControl {
  configure(options: { fps?: number; maxEdge?: number }): void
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
  showMainWindow?: () => void
  showPanel?: () => void
  hidePanel?: () => void
  openPermissionSettings?: (kind: PermissionKind) => Promise<PermissionStatus>
  browseCli?: (providerId?: string) => Promise<string | null>
  setTheme?: (theme: ThemeMode) => void
  /** Immediate hotkey re-registration; throws when the accelerator is unusable. */
  registerHotkey?: (hotkey: string) => void
  /** TASK-8 owns CLI env sanitize + login probes; registry defaults stay safe. */
  cliLoginProbe?: (providerId: string, cliPath: string) => Promise<{ loggedIn: boolean; detail?: string }>
  fetchImpl?: FetchLike
  realtimeFactory?: (config: ProviderConfig, apiKey?: string) => RealtimeProvider
  now?: () => number
  speakHook?: (text: string, signal: AbortSignal) => Promise<void> | void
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
  private readonly stt: LocalStt
  private readonly platformTts: PlatformTts | undefined

  constructor(deps: AppControllerDeps) {
    this.deps = deps
    this.store = deps.store
    this.logger = new EventLog(join(deps.store.dir, 'events.jsonl'))
    // Default TTS chain: platform voices from settings. The cloud tier is
    // intentionally not constructed here — CloudTts construction requires an
    // explicit user cloud-voice selection plus a BYOK key, and no settings
    // field expresses that selection yet. Auto-enabling it would bill users.
    const initialSettings = deps.store.settings
    const platformTts = deps.tts ? undefined : new PlatformTts(undefined, this.ttsVoiceOptions(initialSettings))
    this.platformTts = platformTts
    const tts = deps.tts ?? new TieredTts({ platform: platformTts, cloud: null })
    this.defaultTieredTts = deps.tts ? undefined : (tts as TieredTts)
    this.orchestrator = new Orchestrator({
      platform: {
        driver: deps.driver,
        pointerPosition: () => deps.driver.pointerPosition?.() ?? null,
        isSecureFieldFocused: () => deps.driver.isSecureFieldFocused?.() ?? false,
        activeApp: () => deps.driver.activeApp?.() ?? null
      },
      frames: deps.frames,
      getProvider: (providerId) => this.resolveProvider(providerId),
      settings: () => this.store.settings,
      emit: (event) => this.handleEvent(event),
      logger: this.logger,
      speak: async (text, signal) => {
        deps.broadcast({ type: 'tts', action: 'play', text })
        if (deps.speakHook) await deps.speakHook(text, signal)
        else await tts.speak(text, signal)
        deps.broadcast({ type: 'tts', action: 'stop' })
      },
      stopSpeaking: async () => {
        deps.broadcast({ type: 'tts', action: 'stop' })
        // TieredTts barge-in discards stale generations before stopping backends.
        if (tts instanceof TieredTts) await tts.bargeIn()
        else await tts.stop()
      },
      now: deps.now,
      // Local decider only — the structured (BYOK) backend is never constructed
      // automatically, so decision evaluation never triggers paid calls.
      decider: new LocalDecider({ now: () => this.now() }),
      // Streaming early-start follows the v2 streamingIntent toggle lazily.
      earlyStart: () => this.store.settings.streamingIntentEnabled === true,
      onAlwaysAllow: (signature) => {
        const current = this.store.settings
        const alwaysAllowed = [...new Set([...current.alwaysAllowed, signature])].slice(0, 100)
        this.store.save({ ...current, alwaysAllowed })
      }
    })
    const stt =
      deps.stt ??
      new LocalStt({
        model: this.store.settings.sttModel,
        language: this.store.settings.sttLanguage ?? 'auto',
        osLocale: () => deps.getOsLocale?.()
      })
    this.stt = stt
    this.audio = new AudioController({
      stt,
      getSettings: () => this.store.settings,
      onProcessed: (seconds) => {
        this.orchestrator.recordAudioEgress(this.store.settings.providerId, seconds)
      },
      // Partial transcripts feed the orchestrator's streaming-intent path
      // (provisional planning only; fail-closed when streamingIntent is off).
      onPartialTranscript: (text) => {
        void this.orchestrator.handlePartialTranscript(text)
      },
      // User speech start = barge-in: stop current speech immediately.
      onSpeechStart: () => {
        void this.stopSpeaking()
      },
      onTranscript: (text) => {
        this.audio.stopListening()
        this.orchestrator.setListening(false)
        void this.orchestrator.sendText(text)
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

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now()
  }

  private ttsVoiceOptions(settings: FreediveSettings): TtsVoiceOptions {
    return {
      language: settings.ttsLanguage ?? 'auto',
      ...(settings.ttsVoiceId ? { voiceId: settings.ttsVoiceId } : {}),
      ...(settings.ttsRate !== undefined ? { rate: settings.ttsRate } : {})
    }
  }

  private async stopSpeaking(): Promise<void> {
    try {
      const tiered = this.orchestratorSpeakingTts()
      if (tiered) await tiered.bargeIn()
    } catch {
      // Barge-in is best effort; stopping must never throw into the audio path.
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

  /** Push STT/TTS runtime options from the latest persisted settings. */
  private applyAudioSettings(): void {
    const settings = this.store.settings
    try {
      this.stt.updateOptions({
        model: settings.sttModel,
        language: settings.sttLanguage ?? 'auto'
      })
    } catch {
      // STT option application must never break settings persistence.
    }
    try {
      this.platformTts?.updateOptions(this.ttsVoiceOptions(settings))
    } catch {
      // best effort
    }
  }

  start(): void {
    const settings = this.store.settings
    this.deps.capture?.configure({ fps: settings.captureFps, maxEdge: settings.captureMaxEdge })
    this.deps.capture?.start?.()
  }

  dispose(): void {
    this.deps.capture?.stop?.()
    this.audio.stopListening()
  }

  private resolveProvider(providerId: string): Provider {
    const settings = this.store.settings
    const apiKey = this.store.resolveApiKey(providerId)
    const config: ProviderConfig = {
      providerId,
      model: settings.model,
      baseUrl: settings.baseUrl,
      cliPath: settings.cliPath,
      apiKey
    }
    if (providerId === 'openai-realtime') {
      const realtime = this.deps.realtimeFactory
        ? this.deps.realtimeFactory(config, apiKey)
        : createRealtimeProvider(config, apiKey)
      return new RealtimeTurnProvider(realtime, {
        onSpeech: (audioBase64, sampleRate) => {
          if (!this.orchestrator.currentSessionId) return
          this.deps.broadcast({
            type: 'realtime.audio',
            sessionId: this.orchestrator.currentSessionId ?? '',
            pcm16Base64: audioBase64,
            sampleRate
          })
        },
        onSpeechDone: () => {
          this.deps.broadcast({ type: 'tts', action: 'stop' })
        },
        onTranscript: (event) => {
          const sessionId = this.orchestrator.currentSessionId
          if (!sessionId) return
          this.deps.broadcast({
            type: 'transcript',
            sessionId,
            role: event.role,
            text: event.text,
            final: event.final,
            at: this.now()
          })
        }
      })
    }
    return createProvider({
      config,
      apiKey,
      fetchImpl: this.deps.fetchImpl,
      env: process.env
    })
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
      case 'right-click':
        return `${action.type} at ${Math.round(action.x)},${Math.round(action.y)}`
      case 'scroll':
        return `Scroll ${action.direction}`
      case 'say':
        return `Say “${action.text.slice(0, 60)}”`
      case 'annotate':
        return `Annotate (${action.annotation.kind})`
      case 'ask':
        return `Ask: ${action.question.slice(0, 80)}`
      case 'done':
        return action.summary ? `Done: ${action.summary.slice(0, 100)}` : 'Done'
      default:
        return action.type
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
        this.deps.setOverlayInteractive?.(true)
        break
      case 'approval.resolved':
        this.deps.setOverlayInteractive?.(false)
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
        this.pushActivity({
          sessionId: event.sessionId,
          type: 'session',
          summary: event.summary ?? 'Session ended'
        })
        break
      case 'error':
        this.pushActivity({
          sessionId: event.sessionId ?? sessionId,
          type: 'error',
          summary: event.message
        })
        break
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
      mode: settings.mode,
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
    return {
      config: {
        providerId,
        model: entry.model,
        cliPath: entry.cliPath,
        baseUrl: entry.baseUrl
      } as ProviderConfig,
      apiKey: this.store.resolveApiKey(providerId),
      authSource: this.store.apiKeySource(providerId) === 'none' ? undefined : this.store.apiKeySource(providerId),
      fetchImpl: this.deps.fetchImpl,
      cliLoginProbe: this.deps.cliLoginProbe
    }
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

  async checkProviderV2(providerId: string): Promise<ProviderStatusV2> {
    const ctx = this.providerStatusContext(providerId)
    const status = await checkProviderStatusV2(providerId, ctx)
    this.providerStatusesV2.set(providerId, status)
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
    this.deps.broadcast({
      type: 'provider.status',
      providerId,
      status: legacy.status,
      detail: legacy.detail,
      at: this.now()
    })
    return status
  }

  async providerStatusesAllV2(): Promise<ProviderStatusV2[]> {
    return Promise.all(PROVIDER_DESCRIPTORS.map((descriptor) => this.checkProviderV2(descriptor.id)))
  }

  private updateSettings(input: SettingsUpdateInput) {
    const previousHotkey = this.store.settings.hotkey
    const { view, warnings } = this.store.update(input)
    const settings = this.store.settings
    this.applyAudioSettings()
    this.deps.capture?.configure({ fps: settings.captureFps, maxEdge: settings.captureMaxEdge })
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
        const rolled = this.store.update({ hotkey: previousHotkey })
        warnings.push('hotkey could not be registered; keeping the previous shortcut')
        return { view: rolled.view, warnings: [...warnings, ...rolled.warnings] }
      }
    }
    return { view, warnings }
  }

  private updateSettingsV2(input: SettingsUpdateInputV2) {
    const previousHotkey = this.store.settings.hotkey
    const { view, warnings } = this.store.updateV2(input)
    const settings = this.store.settings
    this.applyAudioSettings()
    this.deps.capture?.configure({ fps: settings.captureFps, maxEdge: settings.captureMaxEdge })
    if (settings.hotkey !== previousHotkey && this.deps.registerHotkey) {
      try {
        this.deps.registerHotkey(settings.hotkey)
      } catch {
        try {
          this.deps.registerHotkey(previousHotkey)
        } catch {
          // ignore
        }
        const rolled = this.store.updateV2({ hotkey: previousHotkey })
        warnings.push('hotkey could not be registered; keeping the previous shortcut')
        return { view: rolled.view, warnings: [...warnings, ...rolled.warnings] }
      }
    }
    if (input.theme !== undefined) this.deps.setTheme?.(input.theme)
    return { view, warnings }
  }

  async invoke(channel: string, args: unknown[]): Promise<unknown> {
    switch (channel) {
      case 'app.getState':
        return this.getState()
      case 'settings.get':
        return this.store.view()
      case 'settings.update': {
        const { view } = this.updateSettings((args[0] ?? {}) as SettingsUpdateInput)
        return view
      }
      case 'session.start': {
        const input = (args[0] ?? {}) as SessionStartInput
        const patch: SettingsUpdateInput = {}
        if (input.mode) patch.mode = input.mode
        if (input.providerId) patch.providerId = input.providerId
        if (Object.keys(patch).length > 0) this.updateSettings(patch)
        const sessionId = await this.orchestrator.startSession({ mode: input.mode })
        if (input.voice) {
          this.audio.startListening()
          this.orchestrator.setListening(true)
        }
        if (input.text && input.text.trim()) {
          void this.orchestrator.sendText(input.text)
        }
        return { sessionId }
      }
      case 'session.stop': {
        const input = (args[0] ?? {}) as { reason?: string }
        this.audio.stopListening()
        await this.stopSpeaking()
        await this.orchestrator.stop(input.reason ?? 'user')
        return undefined
      }
      case 'session.sendText': {
        const input = (args[0] ?? {}) as { text: string }
        void this.orchestrator.sendText(input.text)
        return undefined
      }
      case 'session.setMode': {
        const input = (args[0] ?? {}) as { mode: 'dry-run' | 'drive' }
        this.updateSettings({ mode: input.mode })
        return undefined
      }
      case 'session.setApprovalMode': {
        const input = (args[0] ?? {}) as { mode: 'ask' | 'risky-only' | 'full-access' }
        this.updateSettings({ approvalMode: input.mode })
        return undefined
      }
      case 'approval.respond':
        this.orchestrator.respondToApproval((args[0] ?? {}) as ApprovalDecision)
        return undefined
      case 'audio.startListening':
        if (!this.orchestrator.currentSessionId) await this.orchestrator.startSession()
        this.audio.startListening()
        this.orchestrator.setListening(true)
        return undefined
      case 'audio.stopListening':
        this.audio.stopListening()
        this.orchestrator.setListening(false)
        return undefined
      case 'audio.chunk': {
        const chunk = (args[0] ?? {}) as { pcm16Base64: string; sampleRate: number }
        await this.audio.handleChunk(chunk.pcm16Base64, chunk.sampleRate)
        return undefined
      }
      case 'audio.level':
        return undefined
      case 'audio.interrupt':
        await this.stopSpeaking()
        await this.orchestrator.stop('interrupted')
        return undefined
      case 'session.steer': {
        const input = (args[0] ?? {}) as { text?: string; sessionId?: string }
        const text = (input.text ?? '').trim()
        // Barge-in: user steering always cuts current speech first.
        await this.stopSpeaking()
        if (text) {
          if (!this.orchestrator.currentSessionId) await this.orchestrator.startSession()
          const sessionId = this.orchestrator.currentSessionId ?? input.sessionId ?? ''
          this.handleEvent({ type: 'session.steer', sessionId, text, at: this.now() })
          void this.orchestrator.sendText(text)
        }
        return undefined
      }
      case 'session.skipStep': {
        const input = (args[0] ?? {}) as { sessionId?: string }
        await this.stopSpeaking()
        const sessionId = this.orchestrator.currentSessionId ?? input.sessionId ?? ''
        if (sessionId) this.handleEvent({ type: 'session.skipStep', sessionId, at: this.now() })
        await this.orchestrator.stop('skipped')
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
      case 'overlay.setInteractive':
        this.deps.setOverlayInteractive?.(Boolean(args[0]))
        return undefined
      case 'window.showMain':
        this.deps.showMainWindow?.()
        return undefined
      case 'doctor.run':
        return this.deps.doctor()
      // --- v2 surface (TASK-13); v1 above stays live for TASK-12 screens ---
      case 'settings.getV2':
        return this.store.viewV2()
      case 'settings.updateV2':
        return this.updateSettingsV2((args[0] ?? {}) as SettingsUpdateInputV2)
      case 'providers.statusV2':
        return this.providerStatusesAllV2()
      case 'providers.checkV2':
        return this.checkProviderV2(String(args[0] ?? ''))
      case 'providers.checkAllV2':
        return this.providerStatusesAllV2()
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
      case 'panel.show':
        this.deps.showPanel?.()
        return undefined
      case 'panel.hide':
        this.deps.hidePanel?.()
        return undefined
      case 'panel.showMain':
        this.deps.showMainWindow?.()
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

export type BridgeInvoke = <K extends keyof BridgeCommands>(
  channel: K,
  ...args: BridgeCommands[K]['args']
) => Promise<BridgeCommands[K]['result']>

export type Settings = FreediveSettings
