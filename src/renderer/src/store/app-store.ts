import type {
  ActivityEntry,
  AppState,
  BridgeEvent,
  DoctorReport,
  OperationProgress,
  PermissionKind,
  PermissionStatus,
  ProposalCommand,
  ProposalContext,
  SettingsUpdateInput,
  SettingsView,
  ThemeMode
} from '@shared/bridge'
import type { ApprovalDecision, SessionPhase } from '@shared/events'
import type { ProviderDescriptor, ProviderStatusInfo } from '@shared/provider'
import { create } from 'zustand'
import { getBridge } from '../bridge'
import { translate } from '../i18n'
import { useSetupStore } from './setup-store'
import { MicCapture } from '../lib/mic'
import { playPcm16Base64, stopPcm16Playback } from '../lib/playback'
import { currentRoute } from '../router'
import {
  applyBridgeEvent,
  initialSessionState,
  resetForNewSession,
  type SessionViewState
} from './reducer'

export type ScreenName = 'session' | 'providers' | 'settings' | 'doctor'

export interface Toast {
  id: string
  message: string
  tone: 'info' | 'success' | 'error'
}

export interface AppStore extends SessionViewState {
  initialized: boolean
  ready: boolean
  bridgeKind: 'electron' | 'studio'
  version: string
  state?: AppState
  settings?: SettingsView
  providers: ProviderDescriptor[]
  statuses: Record<string, ProviderStatusInfo>
  permissions: PermissionStatus[]
  activity: ActivityEntry[]
  toasts: Toast[]
  doctor?: DoctorReport
  doctorRunning: boolean
  screen: ScreenName
  /** Provider selected via an error deep link; ProvidersScreen focuses it once. */
  providerFocusId?: string
  micLevel: number
  micActive: boolean
  proposal?: ProposalCommand
  operation?: OperationProgress
  conversationRevision: number
  sendProposal(text: ProposalCommand, context: ProposalContext): Promise<boolean>
  dismissProposal(): void
  init(): Promise<void>
  setScreen(screen: ScreenName): void
  openProvider(providerId?: string): void
  updateSettings(patch: SettingsUpdateInput): Promise<void>
  setTheme(theme: ThemeMode): Promise<void>
  sendText(text: string): Promise<void>
  startSession(input: { text?: string; voice?: boolean }): Promise<void>
  stopSession(): Promise<void>
  newSession(): Promise<void>
  setMode(mode: 'dry-run' | 'drive'): Promise<void>
  setApprovalMode(mode: 'risky-only' | 'ask' | 'full-access'): Promise<void>
  respondApproval(decision: ApprovalDecision): Promise<void>
  startListening(): Promise<void>
  stopListening(): Promise<void>
  refreshProviders(): Promise<void>
  checkProvider(providerId: string): Promise<void>
  refreshPermissions(): Promise<void>
  requestPermission(kind: PermissionKind): Promise<void>
  refreshActivity(): Promise<void>
  runDoctor(): Promise<void>
  dismissToast(id: string): void
  pushToast(message: string, tone?: Toast['tone']): void
  dismissOnboarding(): Promise<void>
  /** v0.2: steer the running session with a mid-flight instruction (barge-in). */
  steer(text: string): Promise<void>
  /** v0.2: clear the current step (quick-panel skip). */
  skipStep(): Promise<void>
}

let mic: MicCapture | undefined
let fakeLevelTimer: ReturnType<typeof setInterval> | undefined
let activityRefreshTimer: ReturnType<typeof setTimeout> | undefined
let toastCounter = 0

function isActivePhase(phase: SessionPhase): boolean {
  return !['idle', 'done', 'error', 'listening', 'paused'].includes(phase)
}

export const useAppStore = create<AppStore>()((set, get) => {
  // A session broadcast or local stop can overtake the initial app snapshot.
  let listeningDuringInit: boolean | undefined

  const stopFakeLevel = (): void => {
    if (fakeLevelTimer !== undefined) {
      clearInterval(fakeLevelTimer)
      fakeLevelTimer = undefined
    }
  }

  const stopMic = (): void => {
    if (!get().ready) listeningDuringInit = false
    stopFakeLevel()
    if (mic) {
      mic.stop()
      mic = undefined
    }
    if (get().micActive || get().micLevel !== 0) {
      set({ micActive: false, micLevel: 0 })
    }
  }

  const startMic = async (): Promise<void> => {
    if (mic) return
    const capture = new MicCapture()
    mic = capture
    try {
      await capture.start(
        (pcm16Base64, sampleRate) => {
          void getBridge().invoke('audio.chunk', { pcm16Base64, sampleRate }).catch(() => undefined)
        },
        (level) => {
          set({ micLevel: level })
        }
      )
      if (mic === capture && capture.active) set({ micActive: true })
    } catch (error) {
      if (mic !== capture) return
      stopMic()
      get().pushToast(
        `Microphone unavailable: ${error instanceof Error ? error.message : String(error)}`,
        'error'
      )
      void getBridge().invoke('audio.stopListening').catch(() => undefined)
    }
  }

  const syncMic = (): void => {
    const shouldListen = get().phase === 'listening'
    if (!get().ready) {
      listeningDuringInit = shouldListen
      return
    }
    if (getBridge().kind === 'studio') {
      if (shouldListen && fakeLevelTimer === undefined) {
        fakeLevelTimer = setInterval(() => {
          set({ micLevel: 0.18 + Math.random() * 0.42 })
        }, 110)
      } else if (!shouldListen) {
        stopFakeLevel()
        if (get().micLevel !== 0) set({ micLevel: 0 })
      }
      return
    }
    // All three Windows renderers receive the same listening broadcasts.
    // The main window owns the device, including while minimized.
    const { route } = currentRoute()
    const auxiliary = route === 'panel' || route === 'overlay'
    const os = get().state?.platform?.os
    if (shouldListen && !(auxiliary && (!os || os === 'windows'))) {
      void startMic()
    } else if (mic) stopMic()
  }

  const scheduleActivityRefresh = (): void => {
    if (activityRefreshTimer !== undefined) clearTimeout(activityRefreshTimer)
    activityRefreshTimer = setTimeout(() => {
      activityRefreshTimer = undefined
      void get().refreshActivity()
    }, 120)
  }

  const handleEvent = (event: BridgeEvent): void => {
    if (event.type === 'operation.progress') {
      set({ operation: event.progress })
      return
    }
    if (event.type === 'mcp.proposal') {
      if (get().settings?.localCommands && !get().proposal) set({ proposal: event.command })
      return
    }
    if (event.type === 'realtime.audio') {
      playPcm16Base64(event.pcm16Base64, event.sampleRate)
      return
    }
    // Cloud TTS PCM chunks (24 kHz mono s16le) streamed from the main process
    // only when the user explicitly opted into a cloud voice.
    if (event.type === 'tts.audio') {
      playPcm16Base64(event.pcm16Base64, event.sampleRate)
      set({ ttsStatus: 'playing' })
      return
    }
    if (event.type === 'tts.state') {
      if (event.state !== 'playing') stopPcm16Playback()
    }
    // v0.2: engine-pushed mic level (preferred over local polling)
    if (event.type === 'audio.level') {
      set({ micLevel: event.level })
      return
    }
    // v0.2: permission readiness changed — re-read for the status banner
    if (event.type === 'permissions.changed') {
      void get().refreshPermissions()
      return
    }
    // v0.2: barge-in steer — surface as a toast; the timeline entry arrives via transcript
    if (event.type === 'session.steer') {
      const next = applyBridgeEvent(sessionStateFrom(get()), event)
      set(sessionPatch(next))
      const lang = typeof document !== 'undefined' ? document.documentElement.lang : 'en'
      const locale = lang === 'ko' || lang === 'zh' || lang === 'ja' || lang === 'hi' ? lang : 'en'
      get().pushToast(translate(locale, 'session', 'steerToast'), 'info')
      return
    }
    if (event.type === 'tts') {
      if (event.action === 'stop') stopPcm16Playback()
      set({ ttsStatus: event.action === 'play' ? 'playing' : 'stopped' })
      return
    }
    if (event.type === 'provider.status') {
      if (event.statusV2) {
        useSetupStore
          .getState()
          .applyProviderStatusEvent(event.providerId, event.statusV2, event.progress)
      } else if (event.progress) {
        useSetupStore
          .getState()
          .applyProviderStatusEvent(event.providerId, undefined, event.progress)
      }
      set((state) => {
        const current = state.statuses[event.providerId]
        return {
          statuses: {
            ...state.statuses,
            [event.providerId]: {
              ...(current ?? { providerId: event.providerId }),
              providerId: event.providerId,
              status: event.status,
              detail: event.detail
            }
          }
        }
      })
      return
    }
    const previousPhase = get().phase
    const next = applyBridgeEvent(sessionStateFrom(get()), event)
    if (event.type === 'session.done' && event.verification === 'stopped' && event.sessionId === get().sessionId) {
      set({ ...sessionPatch(next), proposal: undefined, conversationRevision: get().conversationRevision + 1 })
    } else {
      set(sessionPatch(next))
    }
    if (next.phase !== previousPhase || (!get().ready && event.type === 'session.state')) syncMic()
    if (event.type === 'session.done' || event.type === 'approval.resolved' || event.type === 'error') {
      scheduleActivityRefresh()
    }
    if (event.type === 'error' && !event.recoverable) {
      get().pushToast(event.message, 'error')
    }
  }

  return {
    ...initialSessionState,
    initialized: false,
    ready: false,
    bridgeKind: getBridge().kind,
    version: '0.2.0',
    state: undefined,
    settings: undefined,
    providers: [],
    statuses: {},
    permissions: [],
    activity: [],
    toasts: [],
    doctor: undefined,
    doctorRunning: false,
    screen: 'session',
    providerFocusId: undefined,
    micLevel: 0,
    micActive: false,
    conversationRevision: 0,
    dismissProposal: () => set({ proposal: undefined }),
    async sendProposal(text, context) {
      try {
        return await getBridge().invoke('session.sendProposal', { text, ...context })
      } catch {
        return false
      }
    },

    async init() {
      if (get().initialized) return
      listeningDuringInit = undefined
      set({ initialized: true })
      const bridge = getBridge()
      bridge.onEvent(handleEvent)
      try {
        const [appState, providers, permissions] = await Promise.all([
          bridge.invoke('app.getState'),
          bridge.invoke('providers.list'),
          bridge.invoke('permissions.get')
        ])
        set({
          state: appState,
          settings: appState.settings,
          version: appState.version,
          phase: listeningDuringInit === undefined ? appState.phase : get().phase,
          sessionId: listeningDuringInit === undefined ? appState.sessionId : get().sessionId,
          pendingApproval: appState.pendingApproval,
          providers,
          permissions,
          ready: true
        })
        if (listeningDuringInit ?? (bridge.kind === 'electron' && appState.platform?.os === 'windows')) {
          syncMic()
        }
      } catch (error) {
        get().pushToast(
          `Could not load app state: ${error instanceof Error ? error.message : String(error)}`,
          'error'
        )
        set({ ready: true })
      }
      void get().refreshProviders()
      void get().refreshActivity()
    },

    setScreen(screen) {
      set({ screen, ...(screen === 'providers' ? {} : { providerFocusId: undefined }) })
    },

    openProvider(providerId) {
      set({ screen: 'providers', providerFocusId: providerId })
    },

    async updateSettings(patch) {
      try {
        const settings = await getBridge().invoke('settings.update', patch)
        set((state) => ({
          settings,
          proposal: settings.localCommands ? state.proposal : undefined,
          state: state.state
            ? {
                ...state.state,
                settings,
                mode: settings.mode,
                approvalMode: settings.approvalMode,
                providerId: settings.providerId,
                model: settings.model,
                onboardingComplete: settings.onboardingComplete
              }
            : state.state
        }))
      } catch (error) {
        get().pushToast(
          `Settings were not saved: ${error instanceof Error ? error.message : String(error)}`,
          'error'
        )
      }
    },

    async setTheme(theme) {
      await get().updateSettings({ theme })
    },

    async sendText(text) {
      const trimmed = text.trim()
      if (!trimmed) return
      try {
        await getBridge().invoke('session.sendText', { text: trimmed })
      } catch (error) {
        get().pushToast(
          `Could not send: ${error instanceof Error ? error.message : String(error)}`,
          'error'
        )
      }
    },

    async startSession(input) {
      try {
        await getBridge().invoke('session.start', input)
      } catch (error) {
        get().pushToast(
          `Could not start session: ${error instanceof Error ? error.message : String(error)}`,
          'error'
        )
      }
    },

    async stopSession() {
      stopMic()
      try {
        await getBridge().invoke('session.stop', { reason: 'user' })
      } catch (error) {
        get().pushToast(
          `Could not stop: ${error instanceof Error ? error.message : String(error)}`,
          'error'
        )
      }
    },

    async newSession() {
      stopMic()
      try {
        await getBridge().invoke('session.stop', { reason: 'clear' })
      } catch {
        // ignore
      }
      const current = get()
      const reset = resetForNewSession(sessionStateFrom(current))
      set({
        ...sessionPatch(reset), phase: 'idle', lastSummary: undefined, sessionId: undefined,
        proposal: undefined, conversationRevision: current.conversationRevision + 1
      })
    },

    async setMode(mode) {
      const outcome = await useSetupStore.getState().updateSettingsV2({ mode })
      if (outcome.view) {
        const nextMode = outcome.view.mode
        set((state) => ({
          settings: state.settings ? { ...state.settings, mode: nextMode } : state.settings,
          state: state.state ? { ...state.state, mode: nextMode } : state.state
        }))
      } else if (!useSetupStore.getState().settingsV2) {
        await get().updateSettings({ mode })
      }
    },

    async setApprovalMode(mode) {
      const outcome = await useSetupStore.getState().updateSettingsV2({ approvalMode: mode })
      if (outcome.view) {
        const nextMode = outcome.view.approvalMode
        set((state) => ({
          settings: state.settings ? { ...state.settings, approvalMode: nextMode } : state.settings,
          state: state.state ? { ...state.state, approvalMode: nextMode } : state.state
        }))
      } else {
        await get().updateSettings({ approvalMode: mode })
      }
    },

    async respondApproval(decision) {
      if (get().pendingApproval?.id !== decision.requestId) return
      set({ pendingApproval: undefined })
      try {
        await getBridge().invoke('approval.respond', decision)
      } catch (error) {
        get().pushToast(
          `Could not send approval: ${error instanceof Error ? error.message : String(error)}`,
          'error'
        )
      }
    },

    async startListening() {
      try {
        await getBridge().invoke('audio.startListening')
      } catch (error) {
        get().pushToast(
          `Could not start listening: ${error instanceof Error ? error.message : String(error)}`,
          'error'
        )
      }
    },

    async stopListening() {
      stopMic()
      try {
        await getBridge().invoke('audio.stopListening')
      } catch {
        // ignore
      }
    },

    async refreshProviders() {
      try {
        const list = await getBridge().invoke('providers.status')
        set({ statuses: Object.fromEntries(list.map((status) => [status.providerId, status])) })
      } catch {
        // provider status is best effort
      }
    },

    async checkProvider(providerId) {
      try {
        const status = await getBridge().invoke('providers.check', providerId)
        set((state) => ({ statuses: { ...state.statuses, [providerId]: status } }))
      } catch (error) {
        get().pushToast(
          `Check failed: ${error instanceof Error ? error.message : String(error)}`,
          'error'
        )
      }
    },

    async refreshPermissions() {
      try {
        const permissions = await getBridge().invoke('permissions.get')
        set({ permissions })
      } catch {
        // ignore
      }
    },

    async requestPermission(kind) {
      try {
        await getBridge().invoke('permissions.request', kind)
      } catch {
        // ignore
      }
      await get().refreshPermissions()
    },

    async refreshActivity() {
      try {
        const activity = await getBridge().invoke('activity.list')
        set({ activity })
      } catch {
        // ignore
      }
    },

    async runDoctor() {
      set({ doctorRunning: true })
      try {
        const doctor = await getBridge().invoke('doctor.run')
        set({ doctor })
      } catch (error) {
        get().pushToast(
          `Doctor failed: ${error instanceof Error ? error.message : String(error)}`,
          'error'
        )
      } finally {
        set({ doctorRunning: false })
      }
    },

    dismissToast(id) {
      set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }))
    },

    pushToast(message, tone = 'info') {
      toastCounter += 1
      const id = `toast-${toastCounter}`
      set((state) => ({ toasts: [...state.toasts.slice(-3), { id, message, tone }] }))
      setTimeout(() => {
        get().dismissToast(id)
      }, 4200)
    },

    async dismissOnboarding() {
      // App gates the wizard on the canonical v2 flag (TASK-17 hydration
      // fix), so the v1 write alone would leave setup-store stale and the
      // wizard mounted. Update v2 (canonical) and the v1 mirror together.
      await useSetupStore.getState().updateSettingsV2({ onboardingComplete: true })
      await get().updateSettings({ onboardingComplete: true })
    },

    async steer(text) {
      await getBridge()
        .invoke('session.steer', { text })
        .catch(() => undefined)
    },

    async skipStep() {
      await getBridge()
        .invoke('session.skipStep')
        .catch(() => undefined)
    }
  }
})

function sessionPatch(state: SessionViewState): SessionViewState {
  return {
    phase: state.phase,
    sessionId: state.sessionId,
    timeline: state.timeline,
    pendingApproval: state.pendingApproval,
    thinking: state.thinking,
    latencyHistory: state.latencyHistory,
    budget: state.budget,
    egress: state.egress,
    lastSummary: state.lastSummary,
    lastVerification: state.lastVerification,
    annotations: state.annotations,
    partialTranscript: state.partialTranscript,
    decision: state.decision,
    streamingFrame: state.streamingFrame,
    ttsStatus: state.ttsStatus,
    resolvedApprovalId: state.resolvedApprovalId
  }
}

function sessionStateFrom(store: AppStore): SessionViewState {
  return {
    phase: store.phase,
    sessionId: store.sessionId,
    timeline: store.timeline,
    pendingApproval: store.pendingApproval,
    thinking: store.thinking,
    latencyHistory: store.latencyHistory,
    budget: store.budget,
    egress: store.egress,
    lastSummary: store.lastSummary,
    lastVerification: store.lastVerification,
    annotations: store.annotations,
    partialTranscript: store.partialTranscript,
    decision: store.decision,
    streamingFrame: store.streamingFrame,
    ttsStatus: store.ttsStatus,
    resolvedApprovalId: store.resolvedApprovalId
  }
}

export { isActivePhase }
