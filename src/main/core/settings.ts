import { AUTO_STT_MODEL, WHISPER_BASE } from '@shared/stt-models'
import { CUE_MAX, CUES_MAX, FACT_MAX, MAX_FACTS, PURPOSES } from '@shared/facts'
import { DECIDER_MODES, DECISION_SERVICES } from '@shared/decision-models'
import { Type, type Static, type TSchema } from '@sinclair/typebox'
import { Value } from '@sinclair/typebox/value'
import { withScheme } from '@shared/base-url'
import type { SettingsView } from '@shared/bridge'
import { isCliProviderId, normalizeCliModel } from '@shared/cli-providers'
import { isLocalePreference, type LocalePreference } from '@shared/locale'
import { STT_SERVICE_IDS } from '@shared/stt-services'
import { RETIRED_MODELS } from '@shared/provider-descriptors'
import type {
  BargeInMode,
  ProviderKeySource,
  ProviderSettingsMap,
  SettingsViewV2
} from '@shared/settings-v2'
import { PROVIDER_DESCRIPTORS } from '../providers/registry'

export const ActionSpeedSchema = Type.Union(
  [Type.Literal('deliberate'), Type.Literal('balanced'), Type.Literal('fast')],
  { default: 'balanced' }
)

const LocalePreferenceSchema = Type.Union([
  Type.Literal('auto'),
  Type.Literal('en'),
  Type.Literal('zh'),
  Type.Literal('ja'),
  Type.Literal('ko'),
  Type.Literal('hi')
])

const ProviderEntrySchema = Type.Object({
  model: Type.Optional(Type.String({ maxLength: 200 })),
  baseUrl: Type.Optional(Type.String({ maxLength: 400 })),
  cliPath: Type.Optional(Type.String({ maxLength: 1024 }))
})

export const FreediveSettingsSchema = Type.Object({
  version: Type.Union([Type.Literal(1), Type.Literal(2)]),
  theme: Type.Union([Type.Literal('light'), Type.Literal('dark'), Type.Literal('system')]),
  providerId: Type.String({ minLength: 1, maxLength: 64 }),
  model: Type.Optional(Type.String({ maxLength: 120 })),
  baseUrl: Type.Optional(Type.String({ maxLength: 400 })),
  cliPath: Type.Optional(Type.String({ maxLength: 400 })),
  mode: Type.Union([Type.Literal('dry-run'), Type.Literal('drive')]),
  approvalMode: Type.Union([
    Type.Literal('ask'),
    Type.Literal('risky-only'),
    Type.Literal('full-access')
  ]),
  actionSpeed: ActionSpeedSchema,
  /** Who answers when more than one brain is connected (brain-router.ts). */
  brainRouting: Type.Optional(Type.Union([Type.Literal('fixed'), Type.Literal('backup'), Type.Literal('fastest')])),
  /**
   * Who picks the control to click by name, the quick path beside the full plan (shared/decision-models.ts). Every
   * choice but 'off' and a server on this computer sends what was said and the on-screen control names, never the
   * screen, to that service: 'auto' keeps to the brain's own company and to services whose key was saved for this.
   */
  decider: Type.Optional(Type.Union(DECIDER_MODES.map((mode) => Type.Literal(mode)))),
  deciderServices: Type.Optional(
    Type.Record(
      Type.String({ maxLength: 20 }),
      Type.Object({
        model: Type.Optional(Type.String({ maxLength: 120 })),
        accountId: Type.Optional(Type.String({ maxLength: 64 })),
        baseUrl: Type.Optional(Type.String({ maxLength: 300 }))
      })
    )
  ),
  /** Who does the small jobs beside the work, the memory's questions first (shared/side-models.ts): what was said goes to that service. */
  sideModel: Type.Optional(Type.String({ pattern: '^(?:auto|brain|[a-z][a-z0-9-]{1,40}/.{0,160})$' })),
  bargeInMode: Type.Optional(
    Type.Union([Type.Literal('auto'), Type.Literal('always'), Type.Literal('off')])
  ),
  hotkey: Type.String({ minLength: 1, maxLength: 64 }),
  pushToTalk: Type.Boolean(),
  autoListen: Type.Boolean(),
  captureFps: Type.Number({ minimum: 0.5, maximum: 5 }),
  captureMaxEdge: Type.Number({ minimum: 320, maximum: 2560 }),
  captureFrontOnly: Type.Optional(Type.Boolean()),
  backgroundMode: Type.Optional(Type.Boolean()),
  approvalCountdownSec: Type.Number({ minimum: 2, maximum: 120 }),
  ttsEnabled: Type.Boolean(),
  onboardingComplete: Type.Boolean(),
  localCommands: Type.Boolean(),
  learnNames: Type.Optional(Type.Boolean()),
  promptInjectionGuard: Type.Boolean(),
  excludedApps: Type.Array(Type.String({ maxLength: 120 }), { maxItems: 50 }),
  sessionBudgetMinutes: Type.Number({ minimum: 1, maximum: 480 }),
  warnAtPercent: Type.Number({ minimum: 10, maximum: 95 }),
  maxStepsPerTurn: Type.Optional(Type.Number({ minimum: 1, maximum: 25 })),
  customInstructions: Type.Optional(Type.String({ maxLength: 1000 })),
  /** Skydive's Memory: lines saved by "remember that …", kept apart from what the user wrote. */
  memory: Type.Optional(Type.Array(Type.String({ maxLength: 200 }), { maxItems: 10 })),
  /** What was picked up from what the person said, in the background (`facts.ts`). */
  facts: Type.Optional(Type.Array(Type.Object({
    id: Type.String({ maxLength: 24 }),
    text: Type.String({ minLength: 1, maxLength: FACT_MAX }),
    cues: Type.Array(Type.String({ maxLength: CUE_MAX }), { maxItems: CUES_MAX }),
    does: Type.Optional(Type.Object({ what: Type.Union(PURPOSES.map((one) => Type.Literal(one))), where: Type.String({ maxLength: 40 }) })),
    from: Type.Union([Type.Literal('said'), Type.Literal('habit')]),
    at: Type.Number()
  }), { maxItems: MAX_FACTS })),
  learnFacts: Type.Optional(Type.Boolean()),
  /** Habits taken out in Settings ("maps:navermap"): not found again. */
  droppedHabits: Type.Optional(Type.Array(Type.String({ maxLength: 60 }), { maxItems: 40 })),
  /** Skydive's Keep focus: hand the keyboard back to the panel when a run ends (default on). */
  keepFocus: Type.Optional(Type.Boolean()),
  updateCheckDaily: Type.Optional(Type.Boolean()),
  updateInstall: Type.Optional(Type.Boolean()),
  /** Let other apps on this computer (MCP) start tasks; off until you turn it on. */
  allowControl: Type.Optional(Type.Boolean()),
  /** Wait longer before a sentence is over, for people who speak slowly or pause to find words. */
  slowSpeech: Type.Optional(Type.Boolean()),
  /** Ask a ChatGPT plan's Codex for its Fast tier (priority): steps ~30% faster, more of the plan used. Off by default. */
  fastReplies: Type.Optional(Type.Boolean()),
  maxFramesPerSession: Type.Optional(Type.Number({ minimum: 1, maximum: 5000 })),
  maxRequestsPerSession: Type.Optional(Type.Number({ minimum: 1, maximum: 500 })),
  sttModel: Type.String({ minLength: 1, maxLength: 200 }),
  sttConsent: Type.Optional(Type.Boolean()),
  /** 'auto': Apple's on-device recognizer when it answers (macOS 26), else the model. 'whisper': the model only. */
  sttEngine: Type.Optional(Type.Union([Type.Literal('auto'), Type.Literal('whisper'), Type.Literal('server')])),
  /** The transcription server for sttEngine 'server' (shared/stt-services.ts). */
  sttServerPreset: Type.Optional(Type.Union(STT_SERVICE_IDS.map((id) => Type.Literal(id)))),
  /** What that service hears: finished sentences this Mac is unsure of (unset), or all of them. */
  sttServerWhen: Type.Optional(Type.Union([Type.Literal('doubt'), Type.Literal('always')])),
  sttServerBaseUrl: Type.Optional(Type.String({ maxLength: 300 })),
  sttServerModel: Type.Optional(Type.String({ maxLength: 120 })),
  // v2 (TASK-13): per-provider map + locale + voice prefs. Optional so a v1
  // file still validates; normalizeSettings always fills them in.
  providers: Type.Optional(Type.Record(Type.String({ maxLength: 64 }), ProviderEntrySchema)),
  locale: Type.Optional(LocalePreferenceSchema),
  sttLanguage: Type.Optional(Type.String({ maxLength: 32 })),
  ttsLanguage: Type.Optional(Type.String({ maxLength: 32 })),
  ttsVoiceId: Type.Optional(Type.String({ maxLength: 200 })),
  ttsRate: Type.Optional(Type.Number({ minimum: 0.5, maximum: 2 })),
  ttsMode: Type.Optional(Type.Union([Type.Literal('platform'), Type.Literal('cloud'), Type.Literal('server')])),
  ttsCloudVoice: Type.Optional(Type.String({ maxLength: 64 })),
  /** The person's own speech server for ttsMode 'server' (server-speech.ts TTS_SERVER_DEFAULTS). */
  ttsServerBaseUrl: Type.Optional(Type.String({ maxLength: 300 })),
  ttsServerModel: Type.Optional(Type.String({ maxLength: 120 })),
  ttsServerVoice: Type.Optional(Type.String({ maxLength: 64 })),
  streamingIntentEnabled: Type.Optional(Type.Boolean()),
  reducedMotion: Type.Optional(
    Type.Union([Type.Literal('system'), Type.Literal('full'), Type.Literal('on')])
  )
})

export type FreediveSettings = Static<typeof FreediveSettingsSchema>

import { DEFAULT_MAX_STEPS, effectiveMode } from '@shared/settings-v2'

export { effectiveMode }

export const DEFAULT_SETTINGS: FreediveSettings = {
  version: 2,
  theme: 'system',
  providerId: 'demo',
  mode: 'drive',
  approvalMode: 'risky-only',
  actionSpeed: 'balanced',
  bargeInMode: 'auto' satisfies BargeInMode,
  hotkey: 'Control+Space',
  pushToTalk: false,
  autoListen: true,
  captureFps: 2,
  captureMaxEdge: 1280,
  approvalCountdownSec: 20,
  ttsEnabled: true,
  ttsRate: 1.2,
  onboardingComplete: false,
  localCommands: true,
  learnNames: true,
  promptInjectionGuard: true,
  excludedApps: ['Freedive'],
  sessionBudgetMinutes: 30,
  warnAtPercent: 80,
  sttModel: AUTO_STT_MODEL,
  providers: {},
  locale: 'auto',
  sttLanguage: 'auto',
  ttsLanguage: 'auto',
  ttsMode: 'platform',
  streamingIntentEnabled: true,
  reducedMotion: 'system'
}

const PROPERTY_SCHEMAS: Record<keyof FreediveSettings, TSchema> = {
  version: Type.Union([Type.Literal(1), Type.Literal(2)]),
  theme: FreediveSettingsSchema.properties.theme,
  providerId: FreediveSettingsSchema.properties.providerId,
  model: FreediveSettingsSchema.properties.model,
  baseUrl: FreediveSettingsSchema.properties.baseUrl,
  cliPath: FreediveSettingsSchema.properties.cliPath,
  mode: FreediveSettingsSchema.properties.mode,
  approvalMode: FreediveSettingsSchema.properties.approvalMode,
  actionSpeed: FreediveSettingsSchema.properties.actionSpeed,
  bargeInMode: FreediveSettingsSchema.properties.bargeInMode,
  brainRouting: FreediveSettingsSchema.properties.brainRouting,
  decider: FreediveSettingsSchema.properties.decider,
  deciderServices: FreediveSettingsSchema.properties.deciderServices,
  sideModel: FreediveSettingsSchema.properties.sideModel,
  hotkey: FreediveSettingsSchema.properties.hotkey,
  pushToTalk: FreediveSettingsSchema.properties.pushToTalk,
  autoListen: FreediveSettingsSchema.properties.autoListen,
  captureFps: FreediveSettingsSchema.properties.captureFps,
  captureMaxEdge: FreediveSettingsSchema.properties.captureMaxEdge,
  captureFrontOnly: FreediveSettingsSchema.properties.captureFrontOnly,
  backgroundMode: FreediveSettingsSchema.properties.backgroundMode,
  approvalCountdownSec: FreediveSettingsSchema.properties.approvalCountdownSec,
  ttsEnabled: FreediveSettingsSchema.properties.ttsEnabled,
  onboardingComplete: FreediveSettingsSchema.properties.onboardingComplete,
  localCommands: FreediveSettingsSchema.properties.localCommands,
  learnNames: FreediveSettingsSchema.properties.learnNames,
  promptInjectionGuard: FreediveSettingsSchema.properties.promptInjectionGuard,
  excludedApps: FreediveSettingsSchema.properties.excludedApps,
  sessionBudgetMinutes: FreediveSettingsSchema.properties.sessionBudgetMinutes,
  warnAtPercent: FreediveSettingsSchema.properties.warnAtPercent,
  maxStepsPerTurn: FreediveSettingsSchema.properties.maxStepsPerTurn,
  customInstructions: FreediveSettingsSchema.properties.customInstructions,
  memory: FreediveSettingsSchema.properties.memory,
  facts: FreediveSettingsSchema.properties.facts,
  learnFacts: FreediveSettingsSchema.properties.learnFacts,
  droppedHabits: FreediveSettingsSchema.properties.droppedHabits,
  keepFocus: FreediveSettingsSchema.properties.keepFocus,
  updateCheckDaily: FreediveSettingsSchema.properties.updateCheckDaily,
  updateInstall: FreediveSettingsSchema.properties.updateInstall,
  allowControl: FreediveSettingsSchema.properties.allowControl,
  slowSpeech: FreediveSettingsSchema.properties.slowSpeech,
  fastReplies: FreediveSettingsSchema.properties.fastReplies,
  maxFramesPerSession: FreediveSettingsSchema.properties.maxFramesPerSession,
  maxRequestsPerSession: FreediveSettingsSchema.properties.maxRequestsPerSession,
  sttModel: FreediveSettingsSchema.properties.sttModel,
  sttConsent: FreediveSettingsSchema.properties.sttConsent,
  sttEngine: FreediveSettingsSchema.properties.sttEngine,
  sttServerPreset: FreediveSettingsSchema.properties.sttServerPreset,
  sttServerWhen: FreediveSettingsSchema.properties.sttServerWhen,
  sttServerBaseUrl: FreediveSettingsSchema.properties.sttServerBaseUrl,
  sttServerModel: FreediveSettingsSchema.properties.sttServerModel,
  providers: FreediveSettingsSchema.properties.providers,
  locale: FreediveSettingsSchema.properties.locale,
  sttLanguage: FreediveSettingsSchema.properties.sttLanguage,
  ttsLanguage: FreediveSettingsSchema.properties.ttsLanguage,
  ttsVoiceId: FreediveSettingsSchema.properties.ttsVoiceId,
  ttsRate: FreediveSettingsSchema.properties.ttsRate,
  ttsMode: FreediveSettingsSchema.properties.ttsMode,
  ttsCloudVoice: FreediveSettingsSchema.properties.ttsCloudVoice,
  ttsServerBaseUrl: FreediveSettingsSchema.properties.ttsServerBaseUrl,
  ttsServerModel: FreediveSettingsSchema.properties.ttsServerModel,
  ttsServerVoice: FreediveSettingsSchema.properties.ttsServerVoice,
  streamingIntentEnabled: FreediveSettingsSchema.properties.streamingIntentEnabled,
  reducedMotion: FreediveSettingsSchema.properties.reducedMotion
}

export interface SettingsNormalization {
  settings: FreediveSettings
  warnings: string[]
}

/**
 * Validate unknown settings input field by field. Invalid or missing fields
 * fall back to safe defaults with a warning instead of crashing at runtime.
 */
export function normalizeSettings(input: unknown): SettingsNormalization {
  const warnings: string[] = []
  const source =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  const output: Record<string, unknown> = { ...DEFAULT_SETTINGS }

  // Keys whose DEFAULT_SETTINGS entry is absent (optional v2 fields such as
  // ttsVoiceId/ttsRate, plus the retired legacy mirrors model/baseUrl/cliPath)
  // are still validated through PROPERTY_SCHEMAS instead of being dropped as
  // "unknown". Valid values are carried over; invalid ones are warned about.
  for (const key of Object.keys(PROPERTY_SCHEMAS) as Array<keyof FreediveSettings>) {
    const candidate = source[key]
    if (candidate === undefined) continue
    const schema = PROPERTY_SCHEMAS[key]
    if (Value.Check(schema, candidate)) {
      output[key] = candidate
    } else {
      warnings.push(`settings.${key} had an invalid value; using default`)
      if (key in DEFAULT_SETTINGS) {
        output[key] = DEFAULT_SETTINGS[key]
      } else {
        delete output[key]
      }
    }
  }

  for (const key of Object.keys(source)) {
    if (!(key in PROPERTY_SCHEMAS)) {
      warnings.push(`settings.${key} is unknown and was ignored`)
    }
  }

  // Contradictory listening settings: push-to-talk wins unless autoListen was
  // explicitly requested together with pushToTalk disabled.
  const settings = output as unknown as FreediveSettings
  if (settings.pushToTalk && settings.autoListen) {
    settings.autoListen = false
    warnings.push('autoListen requires pushToTalk to be disabled; using push-to-talk')
  }

  // v1 → v2 migration: fold the legacy single model/baseUrl/cliPath into the
  // per-provider map for the active provider, then stamp version 2. The
  // legacy fields stay as mirrors of the active entry (see toSettingsView).
  settings.providers = normalizeProviderMap(settings.providers)
  settings.version = 2
  if (!isLocalePreference(settings.locale)) settings.locale = 'auto'
  settings.sttLanguage ??= 'auto'
  settings.ttsLanguage ??= 'auto'
  settings.streamingIntentEnabled ??= true
  settings.reducedMotion ??= 'system'
  settings.bargeInMode ??= 'auto'
  if (typeof settings.sttConsent !== 'boolean') delete settings.sttConsent
  // The default until 0.5, saved without anyone picking it. Automatic goes on using it where it is already downloaded.
  if (settings.sttModel === WHISPER_BASE) settings.sttModel = AUTO_STT_MODEL
  const activeEntry = settings.providers[settings.providerId] ?? {}
  const legacyModel = currentModel(settings.providerId, settings.model)
  if (legacyModel !== undefined && activeEntry.model === undefined) {
    activeEntry.model = legacyModel
  }
  if (settings.baseUrl !== undefined && activeEntry.baseUrl === undefined) {
    activeEntry.baseUrl = settings.baseUrl
  }
  if (settings.cliPath !== undefined && activeEntry.cliPath === undefined) {
    activeEntry.cliPath = settings.cliPath
  }
  // Never materialize an empty active entry: `providers: {}` is the canonical
  // "nothing configured" shape and round-trips through normalizeProviderMap
  // unchanged (empty entries are dropped there).
  if (Object.keys(activeEntry).length > 0) {
    settings.providers[settings.providerId] = activeEntry
  }
  // Only materialize mirrors that actually map to a value. Assigning
  // `undefined` would add own keys and break deep-equality vs defaults.
  if (activeEntry.model !== undefined) settings.model = activeEntry.model
  else delete settings.model
  if (activeEntry.baseUrl !== undefined) settings.baseUrl = activeEntry.baseUrl
  else delete settings.baseUrl
  if (activeEntry.cliPath !== undefined) settings.cliPath = activeEntry.cliPath
  else delete settings.cliPath

  return { settings, warnings }
}

/** Apply a partial update on top of current settings, validating the result. */
export function applySettingsUpdate(
  current: FreediveSettings,
  patch: Record<string, unknown>
): SettingsNormalization {
  const merged: Record<string, unknown> = { ...current }
  const warnings: string[] = []
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue
    // Optional fields (ttsVoiceId/ttsRate/...) have no DEFAULT_SETTINGS key;
    // PROPERTY_SCHEMAS is the authoritative field list.
    if (!(key in PROPERTY_SCHEMAS)) {
      warnings.push(`settings.${key} is unknown and was ignored`)
      continue
    }
    const schema = PROPERTY_SCHEMAS[key as keyof FreediveSettings]
    if (Value.Check(schema, value)) {
      merged[key] = value
    } else {
      warnings.push(`settings.${key} had an invalid value; keeping previous value`)
    }
  }
  if (merged['pushToTalk'] === true && merged['autoListen'] === true) {
    merged['autoListen'] = false
    warnings.push('autoListen requires pushToTalk to be disabled; using push-to-talk')
  }
  const settings = merged as unknown as FreediveSettings
  settings.providers = normalizeProviderMap(settings.providers)
  // Keep the legacy mirrors in sync with the active provider entry so the
  // orchestrator and the v1 view keep reading the right values.
  const activeEntry = settings.providers[settings.providerId] ?? {}
  if (activeEntry.model !== undefined) settings.model = activeEntry.model
  else delete settings.model
  if (activeEntry.baseUrl !== undefined) settings.baseUrl = activeEntry.baseUrl
  else delete settings.baseUrl
  if (activeEntry.cliPath !== undefined) settings.cliPath = activeEntry.cliPath
  else delete settings.cliPath
  if (!isLocalePreference(settings.locale)) settings.locale = 'auto'
  return { settings, warnings }
}

function cleanEntryField(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

/** Sanitize the per-provider map: drop bad ids/fields, trim, drop empty entries. */
export function normalizeProviderMap(
  input: ProviderSettingsMap | undefined | null
): ProviderSettingsMap {
  const out: ProviderSettingsMap = {}
  if (!input || typeof input !== 'object') return out
  for (const [providerId, raw] of Object.entries(input)) {
    if (typeof providerId !== 'string' || providerId.length === 0 || providerId.length > 64) continue
    if (!raw || typeof raw !== 'object') continue
    const record = raw as Record<string, unknown>
    const entry: { model?: string; baseUrl?: string; cliPath?: string } = {}
    const rawModel = cleanEntryField(record['model'])
    const model = currentModel(providerId, rawModel)
    const baseUrl = cleanEntryField(record['baseUrl'])
    const cliPath = cleanEntryField(record['cliPath'])
    if (model) entry.model = model
    if (baseUrl) entry.baseUrl = baseUrl
    if (cliPath) entry.cliPath = cliPath
    if (Object.keys(entry).length > 0) out[providerId] = entry
  }
  return out
}

/** A saved model id that still works: CLI aliases cleaned, shut-down API models moved to their replacement. */
function currentModel(providerId: string, model: string | undefined): string | undefined {
  if (isCliProviderId(providerId)) return normalizeCliModel(model)
  return model && (RETIRED_MODELS[model] ?? model)
}

/** Apply one per-provider patch (null clears a field) without touching others. */
export function applyProviderPatch(
  map: ProviderSettingsMap,
  providerId: string,
  patch: { model?: string | null; baseUrl?: string | null; cliPath?: string | null }
): ProviderSettingsMap {
  const next: ProviderSettingsMap = { ...map }
  const current = { ...next[providerId] }
  if (patch.model !== undefined) {
    const cleaned = isCliProviderId(providerId)
      ? normalizeCliModel(patch.model)
      : patch.model && patch.model.trim()
    if (!cleaned) delete current.model
    else current.model = cleaned
  }
  if (patch.baseUrl !== undefined) {
    if (patch.baseUrl === null || patch.baseUrl.trim() === '') delete current.baseUrl
    else current.baseUrl = withScheme(patch.baseUrl)
  }
  if (patch.cliPath !== undefined) {
    if (patch.cliPath === null || patch.cliPath.trim() === '') delete current.cliPath
    else current.cliPath = patch.cliPath.trim()
  }
  if (Object.keys(current).length > 0) next[providerId] = current
  else delete next[providerId]
  return next
}

/** Keys kept for voice services, beside the providers' own (shared/stt-services.ts). */
export const VOICE_KEY_IDS = ['groq', 'stt-server', 'tts-server'] as const

export function toSettingsViewV2(
  settings: FreediveSettings,
  hasApiKey: (providerId: string) => boolean,
  keySource?: (providerId: string) => ProviderKeySource
): SettingsViewV2 {
  const providers = normalizeProviderMap(settings.providers)
  const active = providers[settings.providerId] ?? {}
  const providerKeySource: Record<string, ProviderKeySource> = {}
  const apiKeyStored: Record<string, boolean> = {}
  // Report every DESCRIPTORS-known provider plus configured/active ones so
  // ProvidersScreen can render honest per-card key flags even before a
  // provider's entry exists (e.g. right after saving the first key).
  const providerIds = new Set<string>([...PROVIDER_DESCRIPTORS.map((descriptor) => descriptor.id), ...VOICE_KEY_IDS, ...DECISION_SERVICES.map((service) => service.keyId)])
  for (const providerId of Object.keys(providers)) providerIds.add(providerId)
  providerIds.add(settings.providerId)
  for (const providerId of providerIds) {
    if (keySource) {
      const source = keySource(providerId)
      providerKeySource[providerId] = source
      apiKeyStored[providerId] = source.stored
    } else {
      const has = hasApiKey(providerId)
      apiKeyStored[providerId] = has
      providerKeySource[providerId] = { stored: has, active: has ? 'stored' : 'none' }
    }
  }
  const activeSource = providerKeySource[settings.providerId]
  const activeHasKey = activeSource ? activeSource.active !== 'none' : hasApiKey(settings.providerId)
  const locale: LocalePreference = isLocalePreference(settings.locale) ? settings.locale : 'auto'
  return {
    version: 2,
    theme: settings.theme,
    locale,
    providerId: settings.providerId,
    providers,
    model: active.model,
    baseUrl: active.baseUrl,
    cliPath: active.cliPath,
    hasApiKey: activeHasKey,
    apiKeyStored,
    providerKeySource,
    mode: effectiveMode(settings),
    approvalMode: settings.approvalMode,
    actionSpeed: settings.actionSpeed,
    bargeInMode: settings.bargeInMode ?? 'auto',
    brainRouting: settings.brainRouting ?? 'fixed',
    decider: settings.decider ?? 'auto',
    ...(settings.deciderServices ? { deciderServices: settings.deciderServices } : {}),
    sideModel: settings.sideModel ?? 'auto',
    ...(settings.sttConsent !== undefined ? { sttConsent: settings.sttConsent } : {}),
    hotkey: settings.hotkey,
    pushToTalk: settings.pushToTalk,
    autoListen: settings.autoListen,
    streamingIntent: {
      enabled: settings.streamingIntentEnabled ?? true
    },
    stt: {
      model: settings.sttModel,
      language: settings.sttLanguage ?? 'auto',
      engine: settings.sttEngine ?? 'auto',
      server: {
        preset: settings.sttServerPreset ?? 'openai',
        when: settings.sttServerWhen ?? 'doubt',
        ...(settings.sttServerBaseUrl ? { baseUrl: settings.sttServerBaseUrl } : {}),
        ...(settings.sttServerModel ? { model: settings.sttServerModel } : {})
      }
    },
    tts: {
      enabled: settings.ttsEnabled,
      language: settings.ttsLanguage ?? 'auto',
      ...(settings.ttsVoiceId ? { voiceId: settings.ttsVoiceId } : {}),
      ...(settings.ttsRate !== undefined ? { rate: settings.ttsRate } : {}),
      mode: settings.ttsMode ?? 'platform',
      ...(settings.ttsCloudVoice ? { cloudVoice: settings.ttsCloudVoice } : {}),
      server: {
        ...(settings.ttsServerBaseUrl ? { baseUrl: settings.ttsServerBaseUrl } : {}),
        ...(settings.ttsServerModel ? { model: settings.ttsServerModel } : {}),
        ...(settings.ttsServerVoice ? { voice: settings.ttsServerVoice } : {})
      }
    },
    reducedMotion: settings.reducedMotion ?? 'system',
    approvalCountdownSec: settings.approvalCountdownSec,
    onboardingComplete: settings.onboardingComplete,
    localCommands: settings.localCommands,
    learnNames: settings.learnNames ?? true,
    promptInjectionGuard: settings.promptInjectionGuard,
    excludedApps: [...settings.excludedApps],
    sessionBudgetMinutes: settings.sessionBudgetMinutes,
    warnAtPercent: settings.warnAtPercent,
    maxStepsPerTurn: settings.maxStepsPerTurn ?? DEFAULT_MAX_STEPS,
    customInstructions: settings.customInstructions ?? '',
    memory: [...(settings.memory ?? [])],
    facts: [...(settings.facts ?? [])],
    learnFacts: settings.learnFacts ?? true,
    keepFocus: settings.keepFocus ?? true,
    updateCheckDaily: settings.updateCheckDaily ?? false,
    updateInstall: settings.updateInstall ?? false,
    allowControl: settings.allowControl ?? false,
    slowSpeech: settings.slowSpeech ?? false,
    fastReplies: settings.fastReplies ?? false
  }
}

export function toSettingsView(settings: FreediveSettings, hasApiKey: boolean): SettingsView {
  return {
    theme: settings.theme,
    reducedMotion: settings.reducedMotion ?? 'system',
    locale: settings.locale ?? 'auto',
    providerId: settings.providerId,
    model: settings.model,
    baseUrl: settings.baseUrl,
    mode: effectiveMode(settings),
    approvalMode: settings.approvalMode,
    actionSpeed: settings.actionSpeed,
    bargeInMode: settings.bargeInMode ?? 'auto',
    ...(settings.sttConsent !== undefined ? { sttConsent: settings.sttConsent } : {}),
    hotkey: settings.hotkey,
    pushToTalk: settings.pushToTalk,
    autoListen: settings.autoListen,
    captureFps: settings.captureFps,
    captureMaxEdge: settings.captureMaxEdge,
    captureFrontOnly: settings.captureFrontOnly === true,
    backgroundMode: settings.backgroundMode === true,
    approvalCountdownSec: settings.approvalCountdownSec,
    ttsEnabled: settings.ttsEnabled,
    onboardingComplete: settings.onboardingComplete,
    localCommands: settings.localCommands,
    learnNames: settings.learnNames ?? true,
    promptInjectionGuard: settings.promptInjectionGuard,
    excludedApps: [...settings.excludedApps],
    sessionBudgetMinutes: settings.sessionBudgetMinutes,
    warnAtPercent: settings.warnAtPercent,
    hasApiKey
  }
}

/**
 * How long the pointer glides to a click for each pacing mode (ms). Like
 * Skydive's "Mouse speed": slower gives you time to follow along and steer.
 */
export const CLICK_GLIDE_MS: Record<FreediveSettings['actionSpeed'], number> = {
  deliberate: 360,
  // A quick hand: a short hop in about 40 ms, across the screen in 120 ms (pointer-path.ts).
  balanced: 120,
  fast: 0
}

/** Delay inserted between actions for each pacing mode (ms). */
export const ACTION_SPEED_DELAYS: Record<FreediveSettings['actionSpeed'], number> = {
  deliberate: 700,
  // The check after each action already waits until the screen changes; this is only a breath between
  // actions, like a quick person's (was 280 ms).
  balanced: 100,
  fast: 30
}
