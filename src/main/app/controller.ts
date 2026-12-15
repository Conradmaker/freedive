import { join } from 'node:path'
import type { Action } from '@shared/actions'
import type {
  ActivityEntry,
  AppState,
  BridgeCommands,
  BridgeEvent,
  DoctorReport,
  PermissionKind,
  PermissionStatus,
  PlatformInfo,
  SessionStartInput,
  SettingsUpdateInput
} from '@shared/bridge'
import type {
  ApprovalDecision,
  BudgetStats,
  EgressSummary,
  EngineEvent
} from '@shared/events'
import type { Provider, ProviderConfig, ProviderStatusInfo, RealtimeProvider } from '@shared/provider'
import { AudioController } from '../audio/audio-controller'
import { LocalStt } from '../audio/stt'
import { PlatformTts } from '../audio/tts'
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
  tts?: { speak(text: string, signal?: AbortSignal): Promise<void>; stop(): Promise<void> } | undefined
  broadcast: (event: BridgeEvent) => void
  platformInfo: () => PlatformInfo
  permissions: () => Promise<PermissionStatus[]>
  requestPermission: (kind: PermissionKind) => Promise<PermissionStatus>
  doctor: () => Promise<DoctorReport>
  setOverlayInteractive?: (interactive: boolean) => void
  showMainWindow?: () => void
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

  constructor(deps: AppControllerDeps) {
    this.deps = deps
    this.store = deps.store
    this.logger = new EventLog(join(deps.store.dir, 'events.jsonl'))
    const tts = deps.tts ?? new PlatformTts()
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
        await tts.stop()
      },
      now: deps.now,
      onAlwaysAllow: (signature) => {
        const current = this.store.settings
        const alwaysAllowed = [...new Set([...current.alwaysAllowed, signature])].slice(0, 100)
        this.store.save({ ...current, alwaysAllowed })
      }
    })
    const stt = deps.stt ?? new LocalStt({ model: this.store.settings.sttModel })
    this.audio = new AudioController({
      stt,
      getSettings: () => this.store.settings,
      onProcessed: (seconds) => {
        this.orchestrator.recordAudioEgress(this.store.settings.providerId, seconds)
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
    const results: ProviderStatusInfo[] = []
    for (const descriptor of PROVIDER_DESCRIPTORS) {
      results.push(await this.checkProvider(descriptor.id))
    }
    return results
  }

  async checkProvider(providerId: string): Promise<ProviderStatusInfo> {
    const settings = this.store.settings
    const status = await checkProviderStatus(providerId, {
      config: {
        providerId,
        cliPath: settings.cliPath,
        baseUrl: settings.baseUrl
      },
      apiKey: this.store.resolveApiKey(providerId)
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

  private updateSettings(input: SettingsUpdateInput) {
    const { view, warnings } = this.store.update(input)
    const settings = this.store.settings
    this.deps.capture?.configure({ fps: settings.captureFps, maxEdge: settings.captureMaxEdge })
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
        await this.orchestrator.stop('interrupted')
        return undefined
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
