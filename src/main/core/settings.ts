import { Type, type Static, type TSchema } from '@sinclair/typebox'
import { Value } from '@sinclair/typebox/value'
import type { SettingsView } from '@shared/bridge'

export const ActionSpeedSchema = Type.Union(
  [Type.Literal('deliberate'), Type.Literal('balanced'), Type.Literal('fast')],
  { default: 'balanced' }
)

export const FreediveSettingsSchema = Type.Object({
  version: Type.Literal(1),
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
  hotkey: Type.String({ minLength: 1, maxLength: 64 }),
  pushToTalk: Type.Boolean(),
  autoListen: Type.Boolean(),
  captureFps: Type.Number({ minimum: 0.5, maximum: 5 }),
  captureMaxEdge: Type.Number({ minimum: 320, maximum: 2560 }),
  approvalCountdownSec: Type.Number({ minimum: 2, maximum: 120 }),
  ttsEnabled: Type.Boolean(),
  onboardingComplete: Type.Boolean(),
  localCommands: Type.Boolean(),
  promptInjectionGuard: Type.Boolean(),
  excludedApps: Type.Array(Type.String({ maxLength: 120 }), { maxItems: 50 }),
  sessionBudgetMinutes: Type.Number({ minimum: 1, maximum: 480 }),
  warnAtPercent: Type.Number({ minimum: 10, maximum: 95 }),
  sttEnabled: Type.Boolean(),
  sttModel: Type.String({ minLength: 1, maxLength: 200 }),
  alwaysAllowed: Type.Array(Type.String({ maxLength: 200 }), { maxItems: 100 })
})

export type FreediveSettings = Static<typeof FreediveSettingsSchema>

export const DEFAULT_SETTINGS: FreediveSettings = {
  version: 1,
  theme: 'system',
  providerId: 'demo',
  mode: 'dry-run',
  approvalMode: 'risky-only',
  actionSpeed: 'balanced',
  hotkey: 'Control+Space',
  pushToTalk: true,
  autoListen: false,
  captureFps: 2,
  captureMaxEdge: 1280,
  approvalCountdownSec: 20,
  ttsEnabled: true,
  onboardingComplete: false,
  localCommands: true,
  promptInjectionGuard: true,
  excludedApps: ['Freedive'],
  sessionBudgetMinutes: 30,
  warnAtPercent: 80,
  sttEnabled: true,
  sttModel: 'Xenova/whisper-tiny',
  alwaysAllowed: []
}

const PROPERTY_SCHEMAS: Record<keyof FreediveSettings, TSchema> = {
  version: Type.Literal(1),
  theme: FreediveSettingsSchema.properties.theme,
  providerId: FreediveSettingsSchema.properties.providerId,
  model: FreediveSettingsSchema.properties.model,
  baseUrl: FreediveSettingsSchema.properties.baseUrl,
  cliPath: FreediveSettingsSchema.properties.cliPath,
  mode: FreediveSettingsSchema.properties.mode,
  approvalMode: FreediveSettingsSchema.properties.approvalMode,
  actionSpeed: FreediveSettingsSchema.properties.actionSpeed,
  hotkey: FreediveSettingsSchema.properties.hotkey,
  pushToTalk: FreediveSettingsSchema.properties.pushToTalk,
  autoListen: FreediveSettingsSchema.properties.autoListen,
  captureFps: FreediveSettingsSchema.properties.captureFps,
  captureMaxEdge: FreediveSettingsSchema.properties.captureMaxEdge,
  approvalCountdownSec: FreediveSettingsSchema.properties.approvalCountdownSec,
  ttsEnabled: FreediveSettingsSchema.properties.ttsEnabled,
  onboardingComplete: FreediveSettingsSchema.properties.onboardingComplete,
  localCommands: FreediveSettingsSchema.properties.localCommands,
  promptInjectionGuard: FreediveSettingsSchema.properties.promptInjectionGuard,
  excludedApps: FreediveSettingsSchema.properties.excludedApps,
  sessionBudgetMinutes: FreediveSettingsSchema.properties.sessionBudgetMinutes,
  warnAtPercent: FreediveSettingsSchema.properties.warnAtPercent,
  sttEnabled: FreediveSettingsSchema.properties.sttEnabled,
  sttModel: FreediveSettingsSchema.properties.sttModel,
  alwaysAllowed: FreediveSettingsSchema.properties.alwaysAllowed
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

  for (const key of Object.keys(DEFAULT_SETTINGS) as Array<keyof FreediveSettings>) {
    const candidate = source[key]
    if (candidate === undefined) continue
    const schema = PROPERTY_SCHEMAS[key]
    if (Value.Check(schema, candidate)) {
      output[key] = candidate
    } else {
      warnings.push(`settings.${key} had an invalid value; using default`)
      output[key] = DEFAULT_SETTINGS[key]
    }
  }

  for (const key of Object.keys(source)) {
    if (!(key in DEFAULT_SETTINGS)) {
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
    if (!(key in DEFAULT_SETTINGS)) {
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
  return { settings: merged as unknown as FreediveSettings, warnings }
}

export function toSettingsView(settings: FreediveSettings, hasApiKey: boolean): SettingsView {
  return {
    theme: settings.theme,
    providerId: settings.providerId,
    model: settings.model,
    baseUrl: settings.baseUrl,
    mode: settings.mode,
    approvalMode: settings.approvalMode,
    actionSpeed: settings.actionSpeed,
    hotkey: settings.hotkey,
    pushToTalk: settings.pushToTalk,
    autoListen: settings.autoListen,
    captureFps: settings.captureFps,
    captureMaxEdge: settings.captureMaxEdge,
    approvalCountdownSec: settings.approvalCountdownSec,
    ttsEnabled: settings.ttsEnabled,
    onboardingComplete: settings.onboardingComplete,
    localCommands: settings.localCommands,
    promptInjectionGuard: settings.promptInjectionGuard,
    excludedApps: [...settings.excludedApps],
    sessionBudgetMinutes: settings.sessionBudgetMinutes,
    warnAtPercent: settings.warnAtPercent,
    hasApiKey
  }
}

/** Delay inserted between actions for each pacing mode (ms). */
export const ACTION_SPEED_DELAYS: Record<FreediveSettings['actionSpeed'], number> = {
  deliberate: 700,
  balanced: 280,
  fast: 60
}
