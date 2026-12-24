import type {
  ActivityEntry,
  AppState,
  BridgeEvent,
  DoctorReport,
  PermissionKind,
  PermissionStatus,
  SettingsUpdateInput,
  SettingsView,
  ThemeMode,
  UpdateCheck
} from '@shared/bridge'
import type { Annotation } from '@shared/actions'
import type { ApprovalDecision, SessionPhase } from '@shared/events'
import type { SupportedLocale } from '@shared/locale'
import type { ProviderDescriptor, ProviderStatusInfo } from '@shared/provider'
import { create } from 'zustand'
import { getBridge } from '../bridge'
import { translate } from '../i18n'
import { currentRoute } from '../router'
import { useSetupStore } from './setup-store'
import { MicCapture } from '../lib/mic'
import { playPcm16Base64, stopPcm16Playback } from '../lib/playback'
import { rememberSpoken } from '../lib/recall'
import {
  applyBridgeEvent,
  initialSessionState,
  resetForNewSession,
  type SessionViewState
} from './reducer'

export type ScreenName = 'session' | 'activity' | 'providers' | 'recommended' | 'settings' | 'doctor'

export interface Toast {
  id: string
  message: string
  tone: 'info' | 'success' | 'error'
  /** On its way out: it fades for a moment before it is removed. */
  leaving?: boolean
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
  /** The speech model's first download (affectUI Model Pull); `startedAt` gives speed and time left. */
  sttDownload: { files: Array<{ name: string; loaded: number; total: number; done: boolean }>; startedAt: number } | null
  micActive: boolean
  /** The engine wants audio (it can listen while a task runs, to take corrections). */
  micOn: boolean
  /** The OS refused the microphone (the main window owns it; the panel shows why). */
  micBlocked: boolean
  /** The mic closed itself after a long quiet. */
  micIdle: boolean
  init(): Promise<void>
  setScreen(screen: ScreenName): void
  openProvider(providerId?: string): void
  updateSettings(patch: SettingsUpdateInput): Promise<void>
  setTheme(theme: ThemeMode): Promise<void>
  sendText(text: string): Promise<boolean>
  /** The text speaking now: Read aloud lights up the reply it belongs to. */
  speaking?: string
  /** Read a reply aloud, or stop it when it is the one speaking. */
  readAloud(text: string): void
  startSession(input: { text?: string; voice?: boolean }): Promise<void>
  stopSession(): Promise<void>
  /** Take over (pause, keep the task) or hand back (resume). */
  setPaused(paused: boolean): Promise<void>
  newSession(): Promise<void>
  setMode(mode: 'dry-run' | 'drive'): Promise<void>
  setApprovalMode(mode: 'risky-only' | 'ask' | 'full-access'): Promise<void>
  respondApproval(decision: ApprovalDecision): Promise<void>
  /** `hold`: the mic button is held down; a pause does not end the request. */
  startListening(hold?: boolean): Promise<void>
  /** Stop the mic and run what was heard; `discard` drops it instead. */
  stopListening(discard?: boolean): Promise<void>
  refreshProviders(): Promise<void>
  checkProvider(providerId: string): Promise<void>
  refreshPermissions(): Promise<void>
  requestPermission(kind: PermissionKind): Promise<void>
  refreshActivity(): Promise<void>
  runDoctor(): Promise<void>
  dismissToast(id: string): void
  dismissAnnotation(annotation: Annotation): void
  pushToast(message: string, tone?: Toast['tone']): void
  /** The last update check, shared by Settings › Advanced and the daily check. */
  update?: UpdateCheck | 'checking'
  /** Whether this copy can replace itself; without it an update is a link. */
  canInstallUpdate: boolean
  checkUpdate(): Promise<UpdateCheck>
  dismissOnboarding(): Promise<void>
  /** v0.2: steer the running session with a mid-flight instruction (barge-in). */
  steer(text: string): Promise<void>
  /** v0.2: clear the current step (quick-panel skip). */
  skipStep(): Promise<void>
}

let mic: MicCapture | undefined
/** Another app plays sound: the microphone takes it out of what it hears. */
let musicPlays = false
let fakeLevelTimer: ReturnType<typeof setInterval> | undefined
let activityRefreshTimer: ReturnType<typeof setTimeout> | undefined
let toastCounter = 0

function activeLocale(): SupportedLocale {
  const lang = typeof document !== 'undefined' ? document.documentElement.lang : 'en'
  return lang === 'ko' || lang === 'zh' || lang === 'ja' || lang === 'hi' ? lang : 'en'
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function isActivePhase(phase: SessionPhase): boolean {
  return !['idle', 'done', 'error', 'listening', 'paused'].includes(phase)
}

export const useAppStore = create<AppStore>()((set, get) => {
  const stopFakeLevel = (): void => {
    if (fakeLevelTimer !== undefined) {
      clearInterval(fakeLevelTimer)
      fakeLevelTimer = undefined
    }
  }

  const stopMic = (): void => {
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
        },
        // The mic went away mid-listen (AirPods switched off): keep listening on the new default input.
        () => {
          if (mic !== capture) return
          stopMic()
          void startMic()
        },
        // Still plugged in but silent to the last bit: stop and say so, never guess (Opensky VOICE-7, VOICE-8).
        () => {
          if (mic !== capture) return
          stopMic()
          get().pushToast(translate(activeLocale(), 'common', 'toastMicNoSound'), 'error')
          void getBridge().invoke('audio.stopListening').catch(() => undefined)
        },
        musicPlays
      )
      set({ micActive: true })
    } catch (error) {
      mic = undefined
      capture.stop()
      set({ micActive: false, micLevel: 0 })
      get().pushToast(
        translate(activeLocale(), 'common', 'toastMicUnavailable', { error: errorMessage(error) }),
        'error'
      )
      void getBridge().invoke('audio.stopListening', { blocked: true }).catch(() => undefined)
    }
  }

  // Only the primary window owns mic capture and PCM playback in Electron.
  // Overlay HUD and QuickPanel share the same event bus and would otherwise
  // open 3 simultaneous microphones and play 3x echoing audio streams.
  const ownsLocalAudio = (): boolean => {
    if (getBridge().kind === 'studio') return true
    const route = currentRoute().route
    return route !== 'overlay' && route !== 'panel'
  }

  const syncMic = (): void => {
    const shouldListen = get().micOn || get().phase === 'listening'
    if (getBridge().kind === 'studio') {
      if (shouldListen && fakeLevelTimer === undefined) {
        fakeLevelTimer = setInterval(() => {
          // Words and the breaths between them.
          set({ micLevel: Math.random() * Math.max(0.01, Math.sin(Date.now() / 260)) ** 2 * 0.8 })
        }, 110)
      } else if (!shouldListen) {
        stopFakeLevel()
        if (get().micLevel !== 0) set({ micLevel: 0 })
      }
      return
    }
    if (!ownsLocalAudio()) return
    if (shouldListen && !mic) void startMic()
    else if (!shouldListen && mic) stopMic()
  }

  const scheduleActivityRefresh = (): void => {
    if (activityRefreshTimer !== undefined) clearTimeout(activityRefreshTimer)
    activityRefreshTimer = setTimeout(() => {
      activityRefreshTimer = undefined
      void get().refreshActivity()
    }, 120)
  }

  const handleEvent = (event: BridgeEvent): void => {
    if (event.type === 'realtime.audio') {
      if (ownsLocalAudio()) playPcm16Base64(event.pcm16Base64, event.sampleRate)
      return
    }
    // Cloud TTS PCM chunks (24 kHz mono s16le) streamed from the main process
    // only when the user explicitly opted into a cloud voice.
    if (event.type === 'tts.audio') {
      if (ownsLocalAudio()) playPcm16Base64(event.pcm16Base64, event.sampleRate)
      if (get().ttsStatus !== 'playing') set({ ttsStatus: 'playing' })
      return
    }
    if (event.type === 'tts.state') {
      if (event.state !== 'playing' && ownsLocalAudio()) stopPcm16Playback()
    }
    if (event.type === 'mic') {
      set({ micOn: event.listening, micBlocked: event.blocked === true, micIdle: event.idle === true })
      musicPlays = event.music === true
      // A song began while the microphone was open the ordinary way: open it again without the song.
      if (event.listening && musicPlays && mic?.active && !mic.withoutMusic) stopMic()
      syncMic()
      return
    }
    // v0.2: engine-pushed mic level (shallow delta guard avoids 50 Hz no-op re-renders)
    if (event.type === 'audio.level') {
      const prev = get().micLevel
      if (event.level !== 0 && Math.abs(event.level - prev) < 0.015) return
      if (event.level === 0 && prev === 0) return
      set({ micLevel: event.level })
      return
    }
    if (event.type === 'stt.download') {
      const startedAt = get().sttDownload?.startedAt ?? event.at
      set({ sttDownload: event.files ? { files: event.files, startedAt } : null })
      return
    }
    if (event.type === 'updates.changed') {
      set({ canInstallUpdate: event.state.canInstall, update: event.state.update })
      return
    }
    if (event.type === 'settings.changed') {
      set({ settings: event.settings })
      // The other window may have changed it: the brain and its model are read from the v2 view.
      if (useSetupStore.getState().settingsV2) void useSetupStore.getState().refreshSettingsV2()
      return
    }
    // v0.2: permission readiness changed — re-read for the status banner
    if (event.type === 'permissions.changed') {
      void get().refreshPermissions()
      return
    }
    if (event.type === 'tts') {
      // Natural stream EOF (`drain: true`) lets already-scheduled WebAudio PCM finish
      // playing instead of hard-cutting speech mid-sentence; barge-in/stop cuts immediately.
      if (event.action === 'stop' && !event.drain && ownsLocalAudio()) stopPcm16Playback()
      set({
        ttsStatus: event.action === 'play' ? 'playing' : 'stopped',
        speaking: event.action === 'play' ? event.text : undefined
      })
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
    // An answer to an approval card is no request to come back to, nor is a dictated sentence.
    if (event.type === 'transcript' && event.role === 'user' && event.final && !get().pendingApproval && !get().dictating) rememberSpoken(event.text)
    const next = applyBridgeEvent(sessionStateFrom(get()), event)
    set(sessionPatch(next))
    if (next.phase !== previousPhase) syncMic()
    if (event.type === 'session.done' || event.type === 'approval.resolved' || event.type === 'error') {
      scheduleActivityRefresh()
    }
    if (event.type === 'error' && !event.recoverable) {
      get().pushToast(event.message, 'error')
    }
  }

  return {
    ...initialSessionState,
    canInstallUpdate: false,
    initialized: false,
    ready: false,
    bridgeKind: getBridge().kind,
    version: '0.3.0',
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
    sttDownload: null,
    micActive: false,
    micOn: false,
    micBlocked: false,
    micIdle: false,

    async init() {
      if (get().initialized) return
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
          phase: appState.phase,
          sessionId: appState.sessionId,
          pendingApproval: appState.pendingApproval,
          providers,
          permissions,
          ready: true
        })
      } catch (error) {
        get().pushToast(
          translate(activeLocale(), 'common', 'toastLoadStateFailed', { error: errorMessage(error) }),
          'error'
        )
        set({ ready: true })
      }
      // Only the main window renders Providers and Activity; skip redundant 16-provider
      // status + activity storms in the overlay and top QuickPanel windows.
      if (ownsLocalAudio()) {
        void get().refreshProviders()
        void get().refreshActivity()
      }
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
          translate(activeLocale(), 'common', 'toastSettingsSaveFailed', { error: errorMessage(error) }),
          'error'
        )
      }
    },

    async setTheme(theme) {
      await get().updateSettings({ theme })
    },

    async sendText(text) {
      const trimmed = text.trim()
      if (!trimmed) return false
      try {
        await getBridge().invoke('session.sendText', { text: trimmed })
        return true
      } catch (error) {
        get().pushToast(
          translate(activeLocale(), 'common', 'toastSendFailed', { error: errorMessage(error) }),
          'error'
        )
        return false
      }
    },

    readAloud(text) {
      const bridge = getBridge()
      void (get().speaking === text ? bridge.invoke('speech.stop') : bridge.invoke('speech.read', text)).catch(() => undefined)
    },

    async startSession(input) {
      try {
        await getBridge().invoke('session.start', input)
      } catch (error) {
        get().pushToast(
          translate(activeLocale(), 'common', 'toastStartSessionFailed', { error: errorMessage(error) }),
          'error'
        )
      }
    },

    async setPaused(paused) {
      const bridge = getBridge() as unknown as { invoke: (channel: string) => Promise<unknown> }
      await bridge.invoke(paused ? 'session.pause' : 'session.resume').catch(() => undefined)
    },

    async stopSession() {
      stopMic()
      stopPcm16Playback()
      try {
        await getBridge().invoke('session.stop', { reason: 'user' })
      } catch (error) {
        get().pushToast(
          translate(activeLocale(), 'common', 'toastStopFailed', { error: errorMessage(error) }),
          'error'
        )
      }
    },

    async newSession() {
      stopMic()
      stopPcm16Playback()
      try {
        await getBridge().invoke('session.stop', { reason: 'clear' })
      } catch {
        // ignore
      }
      const current = get()
      const reset = resetForNewSession(sessionStateFrom(current))
      set({ ...sessionPatch(reset), phase: 'idle', lastSummary: undefined })
    },

    async setMode(mode) {
      const outcome = await useSetupStore.getState().updateSettingsV2({ mode })
      if (outcome.view) {
        const nextMode = outcome.view.mode
        set((state) => ({
          settings: state.settings ? { ...state.settings, mode: nextMode } : state.settings,
          state: state.state ? { ...state.state, mode: nextMode } : state.state
        }))
      } else {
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
      const previous = get().pendingApproval
      set({ pendingApproval: undefined })
      try {
        await getBridge().invoke('approval.respond', decision)
      } catch (error) {
        if (previous && !get().pendingApproval) {
          set({ pendingApproval: previous })
        }
        get().pushToast(
          translate(activeLocale(), 'common', 'toastApprovalFailed', { error: errorMessage(error) }),
          'error'
        )
      }
    },

    async startListening(hold = false) {
      try {
        await getBridge().invoke('audio.startListening', hold ? { hold } : undefined)
      } catch (error) {
        get().pushToast(
          translate(activeLocale(), 'common', 'toastListeningFailed', { error: errorMessage(error) }),
          'error'
        )
      }
    },

    async stopListening(discard = false) {
      stopMic()
      if (discard) set({ partialTranscript: undefined })
      try {
        await getBridge().invoke('audio.stopListening', discard ? { discard } : undefined)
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
          translate(activeLocale(), 'common', 'toastCheckFailed', { error: errorMessage(error) }),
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
          translate(activeLocale(), 'common', 'toastDoctorFailed', { error: errorMessage(error) }),
          'error'
        )
      } finally {
        set({ doctorRunning: false })
      }
    },

    dismissToast(id) {
      set((state) => ({ toasts: state.toasts.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast)) }))
      setTimeout(() => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })), 180)
    },

    dismissAnnotation(annotation) {
      set((state) => ({ annotations: state.annotations.filter((shown) => shown !== annotation) }))
    },

    async checkUpdate() {
      set({ update: 'checking' })
      const update = await getBridge()
        .invoke('updates.check')
        .catch((): UpdateCheck => ({ status: 'failed' }))
      set({ update })
      return update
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
    pointer: state.pointer,
    partialTranscript: state.partialTranscript,
    decision: state.decision,
    streamingFrame: state.streamingFrame,
    ttsStatus: state.ttsStatus,
    resolvedApprovalId: state.resolvedApprovalId,
    dictating: state.dictating,
    left: state.left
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
    pointer: store.pointer,
    partialTranscript: store.partialTranscript,
    decision: store.decision,
    streamingFrame: store.streamingFrame,
    ttsStatus: store.ttsStatus,
    resolvedApprovalId: store.resolvedApprovalId,
    dictating: store.dictating,
    left: store.left
  }
}

export { isActivePhase }
