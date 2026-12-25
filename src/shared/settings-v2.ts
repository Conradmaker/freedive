import type { DeciderMode, DecisionServiceSettings } from './decision-models'
import type { ActionSpeed, ApprovalMode, ExecutionMode } from './events'
import type { MemoryFact } from './facts'
import type { LocalePreference } from './locale'
import type { SideChoice } from './side-models'
import type { SttServiceId } from './stt-services'

/** Voice barge-in policy while TTS is playing (default: heuristic echo filter). */
export type BargeInMode = 'auto' | 'always' | 'off'

/**
 * v0.2 settings contract (TASK-7 draft; ux-gap §5.2-1, §5.5-3/4, §5.6).
 *
 * This is the renderer-facing *view* shape. The main process keeps its own
 * persisted schema (src/main/core/settings.ts, still v1) and maps it to this
 * view until the settings rewrite lands (checkpoint 2 in ux-gap §6.4).
 * Follow-up agents implementing providers/settings must build on this file
 * rather than inventing parallel shapes.
 */

/** Per-provider configuration. A provider's fields never overwrite another's. */
export interface ProviderSettingsPatch {
  model?: string | null
  baseUrl?: string | null
  cliPath?: string | null
}

export interface ProviderSettingsEntry {
  /** Free-form model name/id. CLI providers leave this undefined ("CLI default model"). */
  model?: string
  /** Only meaningful for HTTP transports; UI hides it behind "Advanced". */
  baseUrl?: string
  /** CLI providers only. Resolved executable path; empty = PATH lookup. */
  cliPath?: string
}

export type ProviderSettingsMap = Record<string, ProviderSettingsEntry>

/**
 * Effective key source per provider (OpenCode connections-inspired).
 * A stored key always wins over environment variables; `envVar` names the
 * variable that supplied the active key when `active === 'env'`.
 */
export interface ProviderKeySource {
  stored: boolean
  envVar?: string
  active: 'stored' | 'env' | 'none'
}

export interface SettingsWarning {
  code: 'key-storage-unsafe' | 'key-prefix-unexpected' | 'base-url-changed-key-cleared'
  /** i18n key resolved by the renderer. */
  messageKey: string
  providerId?: string
}

export interface ApiKeySaveResult {
  saved: boolean
  reason?: 'secure-storage-unavailable' | 'encryption-failed'
}

export interface SettingsUpdateResultV2 {
  view: SettingsViewV2
  /** Structured warnings; legacy string entries may still be passed through. */
  warnings: Array<string | SettingsWarning>
  apiKey?: ApiKeySaveResult
}

/** STT (local Whisper) preferences. `language: 'auto'` defers to the UI locale. */
export interface SttSettings {
  /** A model of shared/stt-models.ts, or 'auto': the best one for the language. */
  model: string
  /** BCP-47 language tag, supported locale, or 'auto'. Replaces the v0.1 hard-coded 'en'. */
  language: string
  /**
   * 'auto': Apple's on-device recognizer when it answers (macOS 26), else the model. 'whisper': the model only.
   * 'server': a transcription server the person picked (OpenAI, Groq, or one of their own), then the above.
   */
  engine?: 'auto' | 'whisper' | 'server'
  server?: SttServerSettings
}

/**
 * Which connected brain answers: only the chosen one, the chosen one with the next connected one behind it, or
 * whichever is quickest here. Anything but 'fixed' lets the screen go to another company's model, so it is asked for.
 */
export type BrainRouting = 'fixed' | 'backup' | 'fastest'

export type { DeciderMode, DecisionServiceSettings } from './decision-models'

export interface SttServerSettings {
  preset: SttServiceId
  /** 'doubt': only finished sentences this Mac is unsure of. 'always': every finished one. */
  when?: 'doubt' | 'always'
  /** For 'custom' (or to point a preset elsewhere); OpenAI-compatible, ending in /v1. */
  baseUrl?: string
  model?: string
}

/** OpenAI Realtime voices for the cloud voice; fable, nova and onyx are not served there. */
export const CLOUD_VOICES = ['marin', 'cedar', 'alloy', 'ash', 'ballad', 'coral', 'echo', 'sage', 'shimmer', 'verse'] as const

/** The saved cloud voice, or marin (OpenAI's pick) when it is unset or no longer offered. */
export function cloudVoice(saved: string | undefined): string {
  return saved && (CLOUD_VOICES as readonly string[]).includes(saved) ? saved : 'marin'
}

export interface TtsServerSettings {
  baseUrl?: string
  model?: string
  voice?: string
}

export interface TtsSettings {
  enabled: boolean
  /** BCP-47 language tag or 'auto' (UI locale). */
  language: string
  /** Platform voice identifier; undefined = platform default. */
  voiceId?: string
  /** 0.5–2.0 multiplier. */
  rate?: number
  /**
   * Explicit TTS tier opt-in. 'cloud' is legal only when the user picked it
   * AND an OpenAI key exists; the main process never auto-enables it.
   */
  mode: 'platform' | 'cloud' | 'server'
  /** Cloud voice id (e.g. alloy/nova/shimmer); used only in cloud mode. */
  cloudVoice?: string
  /** For 'server': the person's own /audio/speech server (Kokoro, speaches, LocalAI). */
  server?: TtsServerSettings
}

/** Early start: plan while the user is still talking (Skydive-style, ux-gap §5.6). */
export interface StreamingIntentSettings {
  enabled: boolean
}

export interface SettingsViewV2 {
  /** Contract version of this view shape. */
  version: 2
  theme: 'light' | 'dark' | 'system'
  /** UI language preference; 'auto' resolves saved > OS > browser > en. */
  locale: LocalePreference
  providerId: string
  /** Per-provider config map keyed by provider id. */
  providers: ProviderSettingsMap
  /** Active provider's model (mirror of providers[providerId].model; convenience for the shell). */
  model?: string
  /** Active provider's base URL (mirror; HTTP transports only). */
  baseUrl?: string
  /** Active provider's CLI path (mirror; CLI providers only). Exists since v0.2 — fixes the v0.1 invisible-path bug. */
  cliPath?: string
  /** Whether an API key is stored for the *active* provider (write-only; never the key itself). */
  hasApiKey: boolean
  /** Per-provider "key stored" flags for card-level indicators. */
  apiKeyStored: Record<string, boolean>
  /** Structured per-provider key source (stored wins over env; shows the env var name). */
  providerKeySource: Record<string, ProviderKeySource>
  mode: ExecutionMode
  approvalMode: ApprovalMode
  actionSpeed: ActionSpeed
  /** Voice barge-in policy while TTS is playing. */
  bargeInMode?: BargeInMode
  /** Who picks a control by name for the fast click: see FreediveSettings.decider. */
  decider?: DeciderMode
  /** Model, account or address for each decision service, by its id. */
  deciderServices?: Record<string, DecisionServiceSettings>
  /** Who does the small jobs beside the work: see `side-models.ts`. */
  sideModel?: SideChoice
  brainRouting?: BrainRouting
  /** Persistent consent for downloading local speech models. */
  sttConsent?: boolean
  hotkey: string
  pushToTalk: boolean
  autoListen: boolean
  streamingIntent: StreamingIntentSettings
  stt: SttSettings
  tts: TtsSettings
  /** 'system' follows the OS; 'full' reduces all motion to fades; 'on' forces full motion. */
  reducedMotion: 'system' | 'full' | 'on'
  approvalCountdownSec: number
  onboardingComplete: boolean
  localCommands: boolean
  /** Ask the brain once, in a quiet moment, what people call the controls of a screen it was needed for. */
  learnNames: boolean
  promptInjectionGuard: boolean
  excludedApps: string[]
  sessionBudgetMinutes: number
  warnAtPercent: number
  maxStepsPerTurn?: number
  customInstructions?: string
  memory?: string[]
  /** What was picked up from what the person said, in the background (`core/facts.ts`). */
  facts?: MemoryFact[]
  /** Pick such things up; on by default. */
  learnFacts?: boolean
  keepFocus?: boolean
  /** Ask GitHub once a day for a newer release; off until you turn it on (Opensky UPD-1). */
  updateCheckDaily?: boolean
  /** Fetch what the daily check finds and install it on quit, where this copy can; off until you turn it on. */
  updateInstall?: boolean
  /** Let other apps on this computer (MCP) start tasks; off until you turn it on. */
  allowControl?: boolean
  /** Wait longer before a sentence is over, for people who speak slowly. */
  slowSpeech?: boolean
  /** Codex on a ChatGPT plan: ask for the Fast (priority) tier; more of the plan is used. */
  fastReplies?: boolean
}

/**
 * Partial update accepted by `settings.update`.
 * - `provider` patches one entry of the per-provider map (other providers'
 *   entries are preserved) — this is the v0.2 way to change model/baseUrl/cliPath.
 * - `apiKey` is write-only: a non-empty string stores it, `null` removes it,
 *   `undefined` leaves it untouched. It is never returned by `settings.get`.
 * - `null` on a per-provider field clears it; `undefined` leaves it untouched.
 * - `stt`/`tts`/`streamingIntent` merge field-by-field.
 */
export interface SettingsUpdateInputV2 {
  theme?: SettingsViewV2['theme']
  locale?: LocalePreference
  providerId?: string
  provider?: { providerId: string } & ProviderSettingsPatch
  apiKey?: string | null
  mode?: ExecutionMode
  approvalMode?: ApprovalMode
  actionSpeed?: ActionSpeed
  bargeInMode?: BargeInMode
  decider?: DeciderMode
  /** Model, account or address for each decision service, by its id. */
  deciderServices?: Record<string, DecisionServiceSettings>
  /** Who does the small jobs beside the work: see `side-models.ts`. */
  sideModel?: SideChoice
  brainRouting?: BrainRouting
  sttConsent?: boolean
  hotkey?: string
  pushToTalk?: boolean
  autoListen?: boolean
  streamingIntent?: Partial<StreamingIntentSettings>
  stt?: Partial<SttSettings>
  tts?: Partial<TtsSettings>
  reducedMotion?: SettingsViewV2['reducedMotion']
  approvalCountdownSec?: number
  onboardingComplete?: boolean
  localCommands?: boolean
  learnNames?: boolean
  promptInjectionGuard?: boolean
  excludedApps?: string[]
  sessionBudgetMinutes?: number
  warnAtPercent?: number
  maxStepsPerTurn?: number
  customInstructions?: string
  memory?: string[]
  facts?: MemoryFact[]
  learnFacts?: boolean
  /** Kept by the main process: habits taken out of the list. */
  droppedHabits?: string[]
  keepFocus?: boolean
  /** Ask GitHub once a day for a newer release; off until you turn it on (Opensky UPD-1). */
  updateCheckDaily?: boolean
  /** Fetch what the daily check finds and install it on quit, where this copy can; off until you turn it on. */
  updateInstall?: boolean
  /** Let other apps on this computer (MCP) start tasks; off until you turn it on. */
  allowControl?: boolean
  /** Wait longer before a sentence is over, for people who speak slowly. */
  slowSpeech?: boolean
  /** Codex on a ChatGPT plan: ask for the Fast (priority) tier; more of the plan is used. */
  fastReplies?: boolean
}

/**
 * Replies one request may take before it stops and waits for "carry on" (Opensky: 20 rounds). Ten ended longer
 * requests half-way; three steps in a row that change nothing still stop it at once.
 */
export const DEFAULT_MAX_STEPS = 20

/** Default v2 view used by studio/tests before the main-process mapping lands. */
export const DEFAULT_SETTINGS_V2: SettingsViewV2 = {
  version: 2,
  theme: 'system',
  locale: 'auto',
  providerId: 'demo',
  providers: { demo: { model: 'scripted-v1' } },
  model: 'scripted-v1',
  hasApiKey: false,
  apiKeyStored: {},
  providerKeySource: {},
  mode: 'drive',
  approvalMode: 'risky-only',
  actionSpeed: 'balanced',
  bargeInMode: 'auto',
  brainRouting: 'fixed',
  hotkey: 'Control+Space',
  pushToTalk: false,
  autoListen: true,
  streamingIntent: { enabled: true },
  stt: { model: 'auto', language: 'auto', engine: 'auto' },
  tts: { enabled: true, language: 'auto', rate: 1.2, mode: 'platform' },
  reducedMotion: 'system',
  approvalCountdownSec: 20,
  onboardingComplete: false,
  localCommands: true,
  learnNames: true,
  promptInjectionGuard: true,
  excludedApps: ['Freedive'],
  sessionBudgetMinutes: 30,
  warnAtPercent: 80,
  maxStepsPerTurn: DEFAULT_MAX_STEPS,
  customInstructions: '',
  memory: [],
  facts: [],
  learnFacts: true,
  keepFocus: true,
  updateCheckDaily: false,
  updateInstall: false,
  allowControl: false,
  slowSpeech: false,
  fastReplies: false
}

/**
 * The mode that actually runs. Like Skydive, Freedive acts by default and
 * pauses before risky actions; the offline Demo provider only rehearses, so
 * its scripted turns never touch the real screen.
 */
export function effectiveMode<M extends 'dry-run' | 'drive'>(settings: { providerId?: string; mode: M }): M | 'dry-run' {
  return settings.providerId === 'demo' ? 'dry-run' : settings.mode
}
