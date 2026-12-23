/**
 * English dictionary — the source of truth for the `Dictionary` type.
 *
 * Namespaces live in `./en/<namespace>.ts` so parallel work can extend one
 * namespace without colliding. Each namespace is owned by the agent/screen
 * that uses it; `en.ts` only composes them.
 *
 * Placeholders use `{name}`; plurals use `Intl.PluralRules` category suffixes
 * (`_one`, `_other`, ...). ko/zh/ja/hi mirror the same keys (parity enforced by
 * tests/i18n/parity.test.tsx).
 */
import { common } from './en/common'
import { activity } from './en/activity'
import { session } from './en/session'
import { providers } from './en/providers'
import { settings } from './en/settings'
import { doctor } from './en/doctor'
import { onboarding } from './en/onboarding'
import { hud } from './en/hud'
import { errors } from './en/errors'

export const en = {
  common,
  activity,
  session,
  providers,
  settings,
  doctor,
  onboarding,
  hud,
  errors,
} as const

export type EnDictionary = typeof en
