import type { RunRecord } from './runs'
import type {
  ActionSpeed,
  ApprovalDecision,
  ApprovalMode,
  ApprovalRequest,
  EngineEvent,
  ExecutionMode,
  SessionPhase
} from './events'
import type { LocalePreference } from './locale'
import type { ProviderDescriptor, ProviderStatusInfo } from './provider'

export type ThemeMode = 'light' | 'dark' | 'system'

export type PermissionKind = 'screen' | 'accessibility' | 'microphone'

export type PermissionState =
  | 'granted'
  | 'denied'
  | 'not-determined'
  | 'restricted'
  | 'unavailable'

export interface PermissionStatus {
  kind: PermissionKind
  status: PermissionState
  canRequest: boolean
  detail?: string
  settingsHint?: string
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface DisplaySnapshot {
  id: number
  name?: string
  bounds: Rect
  workArea: Rect
  scaleFactor: number
  primary: boolean
}

export interface PlatformInfo {
  os: 'macos' | 'windows' | 'linux'
  arch: string
  release: string
  inputDriver: string
  captureDriver: string
  displays: DisplaySnapshot[]
  activeDisplayId?: number
  capabilities: {
    voice: boolean
    localStt: boolean
    tts: boolean
    accessibility: boolean
    passwordFieldDetection: boolean
  }
}

export interface SettingsView {
  theme: ThemeMode
  /** 'full' reduces all motion, 'on' keeps it, 'system' follows the OS. */
  reducedMotion: 'system' | 'full' | 'on'
  locale: LocalePreference
  providerId: string
  model?: string
  baseUrl?: string
  mode: ExecutionMode
  approvalMode: ApprovalMode
  actionSpeed: ActionSpeed
  /** Voice barge-in policy while TTS is playing (default auto). */
  bargeInMode?: BargeInMode
  /** Persistent consent for downloading local speech models. */
  sttConsent?: boolean
  hotkey: string
  /** Another app holds the shortcut, so pressing it does nothing. Never saved: checked at launch. */
  hotkeyTaken?: boolean
  /** Push-to-talk is the default: listen only while the hotkey is held. */
  pushToTalk: boolean
  /** Explicit opt-in for continuous listening. Off by default. */
  autoListen: boolean
  captureFps: number
  captureMaxEdge: number
  /** Send only the front window; the rest of the screen is blacked out (macOS). */
  captureFrontOnly?: boolean
  /** Act in the window that was in front when the task began, while the person works elsewhere (macOS). */
  backgroundMode?: boolean
  approvalCountdownSec: number
  ttsEnabled: boolean
  onboardingComplete: boolean
  localCommands: boolean
  learnNames?: boolean
  promptInjectionGuard: boolean
  excludedApps: string[]
  sessionBudgetMinutes: number
  warnAtPercent: number
  /** Whether an API key is currently stored for the selected provider. */
  hasApiKey: boolean
}

export interface SettingsUpdateInput
  extends Partial<Omit<SettingsView, 'hasApiKey'>> {
  /** Write-only. `null` clears the stored key. Never returned by settings.get. */
  apiKey?: string | null
  cliPath?: string | null
}

export interface AppState {
  version: string
  platform: PlatformInfo
  phase: SessionPhase
  sessionId?: string
  mode: ExecutionMode
  approvalMode: ApprovalMode
  providerId: string
  model?: string
  onboardingComplete: boolean
  settings: SettingsView
  pendingApproval?: ApprovalRequest
  activeProvider?: ProviderDescriptor
  /** Middle answer time (ms) measured on this computer, by `provider/model` (empty model: the provider's default). */
  modelSpeeds?: Record<string, number>
}

export interface SessionStartInput {
  text?: string
  voice?: boolean
  mode?: ExecutionMode
  providerId?: string
}

export interface ActivityEntry {
  id: string
  sessionId: string
  at: number
  type: string
  summary: string
  providerId?: string
  mode?: ExecutionMode
}

export interface DoctorCheck {
  id: string
  label: string
  status: 'ok' | 'warn' | 'error'
  detail: string
}

export interface DoctorReport {
  ok: boolean
  checks: DoctorCheck[]
  platform: PlatformInfo
}

export interface RealtimeAudioBridgeEvent {
  type: 'realtime.audio'
  sessionId: string
  pcm16Base64: string
  sampleRate: number
}

export interface TtsBridgeEvent {
  type: 'tts'
  sessionId?: string
  action: 'play' | 'stop'
  text?: string
  /**
   * True when the audio stream reached natural EOF (let queued PCM finish playing cleanly).
   * Omit or false for barge-in / user stop, which hard-cuts queued WebAudio immediately.
   */
  drain?: boolean
}

/** Settings changed in any window: the panel and overlay windows keep their copy (theme, motion, budget) current. */
export interface SettingsChangedBridgeEvent {
  type: 'settings.changed'
  settings: SettingsView
  at: number
}

export interface UpdateBridgeEvent {
  type: 'updates.changed'
  state: UpdateState
}

export type BridgeEvent = UpdateBridgeEvent | EngineEvent | RealtimeAudioBridgeEvent | TtsBridgeEvent | SettingsChangedBridgeEvent

export interface BridgeCommands {
  'app.getState': { args: []; result: AppState }
  'settings.get': { args: []; result: SettingsView }
  'settings.update': { args: [input: SettingsUpdateInput]; result: SettingsView }
  'session.start': { args: [input: SessionStartInput]; result: { sessionId: string } }
  'session.stop': { args: [input?: { sessionId?: string; reason?: string }]; result: void }
  'session.pause': { args: [input?: { sessionId?: string; reason?: string }]; result: void }
  'session.resume': { args: []; result: void }
  /** First-keystroke speculative prewarm (Opensky `bar.js`): warm CLI/TLS/Realtime while typing. */
  'session.warm': { args: []; result: void }
  'session.sendText': {
    args: [input: { sessionId?: string; text: string }]
    result: void
  }
  'session.setMode': { args: [input: { mode: ExecutionMode }]; result: void }
  'session.setApprovalMode': { args: [input: { mode: ApprovalMode }]; result: void }
  'approval.respond': { args: [decision: ApprovalDecision]; result: void }
  /** `hold`: the mic button is held down, so only letting go ends the request. */
  'audio.startListening': { args: [input?: { sessionId?: string; hold?: boolean }]; result: void }
  'audio.stopListening': { args: [input?: { blocked?: boolean; discard?: boolean }]; result: void }
  'audio.chunk': {
    args: [chunk: { sessionId?: string; pcm16Base64: string; sampleRate: number }]
    result: void
  }
  'audio.level': { args: [level: number]; result: void }
  'audio.interrupt': { args: []; result: void }
  /** Read aloud: say a reply again (after any speech already playing); `speech.stop` cuts it off. */
  'speech.read': { args: [text: string]; result: void }
  'speech.stop': { args: []; result: void }
  'providers.list': { args: []; result: ProviderDescriptor[] }
  'providers.status': { args: []; result: ProviderStatusInfo[] }
  'providers.check': { args: [providerId: string]; result: ProviderStatusInfo }
  'permissions.get': { args: []; result: PermissionStatus[] }
  'permissions.request': { args: [kind: PermissionKind]; result: PermissionStatus }
  'activity.list': { args: []; result: ActivityEntry[] }
  /** The requests that ended, newest first. */
  'runs.list': { args: []; result: RunRecord[] }
  'runs.forget': { args: [id: string]; result: void }
  /** An installed app's own icon as a data URL; null when it has none here. */
  'apps.icon': { args: [name: string]; result: string | null }
  'overlay.setInteractive': { args: [interactive: boolean]; result: void }
  'overlay.setVisible': { args: [visible: boolean]; result: void }
  'window.showMain': { args: []; result: void }
  'doctor.run': { args: []; result: DoctorReport }
}

export type BridgeCommandName = keyof BridgeCommands

/** Opening at login: `available` is false where it can't work (Linux, a development build), and then it isn't shown. */
export interface LoginItem {
  available: boolean
  enabled: boolean
  /** Linux: a startup file Freedive didn't make is in the way; Freedive leaves it alone and names it. */
  blockedBy?: string
}

/** `url` is the release's page. A copy that can't replace itself (`installable` absent) links there. */
export type UpdateCheck =
  | { status: 'current' }
  | { status: 'failed' }
  | { status: 'available'; version: string; url: string; installable?: boolean }
  | { status: 'downloading'; version: string; url: string; percent: number }
  /** Installed when Freedive quits, or right away with a restart. */
  | { status: 'ready'; version: string; url: string }

export interface UpdateState {
  /** Whether this copy can put a newer version in its own place. */
  canInstall: boolean
  update?: UpdateCheck
}

import type { ProviderStatusV2 } from './provider-status'
import type {
  BargeInMode,
  SettingsUpdateInputV2,
  SettingsUpdateResultV2,
  SettingsViewV2
} from './settings-v2'

// Re-exported so renderer code can import everything bridge-shaped from one module.
export type { BargeInMode, ProviderStatusV2, SettingsUpdateInputV2, SettingsUpdateResultV2, SettingsViewV2 }

/**
 * v0.2 bridge surface (TASK-7 draft). The v0.1 `BridgeCommands` above stays
 * live until TASK-12/13 swap the implementations; new code should target
 * these commands. `settings.get` will return `SettingsViewV2` once the
 * main-process mapping lands — the fields already exist on the v1 view
 * through the union below, and the studio bridge serves v2 today.
 */
export interface BridgeCommandsV2 {
  'app.getState': { args: []; result: AppState }
  'settings.getV2': { args: []; result: SettingsViewV2 }
  'settings.updateV2': {
    args: [input: SettingsUpdateInputV2]
    /**
     * TASK-13/TASK-25: the v2 update handler returns the view plus structured
     * warnings and key-save status so failures (secure storage unavailable,
     * unsafe Linux backend, unexpected key prefix) are surfaced, never
     * discarded (ux-gap defect #7). Studio resolves with the bare view;
     * callers must tolerate both shapes.
     */
    result: SettingsViewV2 | SettingsUpdateResultV2
  }
  'providers.list': { args: []; result: ProviderDescriptor[] }
  'providers.statusV2': { args: []; result: ProviderStatusV2[] }
  'providers.checkV2': { args: [providerId: string]; result: ProviderStatusV2 }
  'providers.checkAllV2': { args: []; result: ProviderStatusV2[] }
  'providers.refreshModelsV2': { args: [providerId: string]; result: ProviderStatusV2 }
  'session.steer': {
    args: [input: { sessionId?: string; text: string }]
    result: void
  }
  'session.skipStep': { args: [input?: { sessionId?: string }]; result: void }
  'session.pause': { args: [input?: { sessionId?: string; reason?: string }]; result: void }
  'session.resume': { args: []; result: void }
  /** First-keystroke speculative prewarm (Opensky `bar.js`): warm CLI/TLS/Realtime while typing. */
  'session.warm': { args: []; result: void }
  'panel.show': { args: []; result: void }
  'panel.hide': { args: []; result: void }
  /** `seen`: where in the window something shows; clicks elsewhere in it go to what is under it. */
  'panel.resize': { args: [height: number, seen?: ReadonlyArray<{ x: number; y: number; width: number; height: number }>]; result: void }
  'panel.showMain': { args: []; result: void }
  'window.setTheme': { args: [theme: ThemeMode]; result: void }
  'window.showMain': { args: []; result: void }
  'permissions.openSettings': { args: [kind: PermissionKind]; result: PermissionStatus }
  'permissions.changed': { args: []; result: PermissionStatus[] }
  'cli.browse': { args: [providerId?: string]; result: string | null }
  /** Delete the event log (and its rolled-over copy) and the finished requests. */
  'history.clear': { args: []; result: void }
  'locale': { args: []; result: LocalePreference }
  'doctor.runV2': { args: []; result: DoctorReportV2 }
  'login.get': { args: []; result: LoginItem }
  'login.set': { args: [enabled: boolean]; result: LoginItem }
  'updates.state': { args: []; result: UpdateState }
  'updates.check': { args: []; result: UpdateCheck }
  'updates.download': { args: []; result: UpdateCheck }
  'updates.restart': { args: []; result: void }
}

export type BridgeCommandNameV2 = keyof BridgeCommandsV2

export interface DoctorCheckV2 {
  id: string
  /** Structured group key — replaces v0.1 `label.startsWith('Provider:')` matching. */
  group: 'provider' | 'permission' | 'audio' | 'storage' | 'capture' | 'input' | 'platform'
  /** i18n key for the label (resolved in the renderer). */
  labelKey: string
  status: 'ok' | 'warn' | 'error'
  /** i18n key (+params) or a plain technical detail for logs. */
  detailKey?: string
  detailParams?: Record<string, string | number>
  detail?: string
  /** True when this check blocks core functionality (denied permission, missing provider). */
  blocking?: boolean
  /** An optional provider that is simply not set up: listed on one line, not as a pass. */
  unconfigured?: boolean
}

export interface DoctorReportV2 {
  /** Counts are surfaced separately so "0 errors, N warnings" reads honestly (ux-gap §5.4). */
  summary: { ok: number; warn: number; error: number; blocking: number }
  checks: DoctorCheckV2[]
  platform: PlatformInfo
}

export interface FreediveBridge {
  readonly kind: 'electron' | 'studio'
  invoke<K extends BridgeCommandName>(
    channel: K,
    ...args: BridgeCommands[K]['args']
  ): Promise<BridgeCommands[K]['result']>
  invoke<K extends BridgeCommandNameV2>(
    channel: K,
    ...args: BridgeCommandsV2[K]['args']
  ): Promise<BridgeCommandsV2[K]['result']>
  onEvent(listener: (event: BridgeEvent) => void): () => void
}
