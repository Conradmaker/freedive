/**
 * Locale vocabulary shared by main, preload and renderer (TASK-7, ux-gap §5.5).
 *
 * `auto` means "resolve from the OS / browser" (saved > app.getLocale() >
 * navigator.languages > en). The concrete locales are the five shipped
 * languages; plain `string` is accepted at runtime for future locales, but
 * app code should use this union.
 */

export const SUPPORTED_LOCALES = ['en', 'zh', 'ja', 'ko', 'hi'] as const

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number]

export type LocalePreference = 'auto' | SupportedLocale

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value)
}

export function isLocalePreference(value: unknown): value is LocalePreference {
  return value === 'auto' || isSupportedLocale(value)
}

/**
 * Narrow an arbitrary BCP-47 tag to a supported locale by primary language.
 * Returns undefined when the language is not shipped (caller falls back).
 */
export function matchSupportedLocale(tag: unknown): SupportedLocale | undefined {
  if (typeof tag !== 'string' || !tag.trim()) return undefined
  const primary = tag.trim().toLowerCase().split(/[-_]/)[0]
  return isSupportedLocale(primary) ? primary : undefined
}

/**
 * Resolve the effective locale.
 * Order (ux-gap §5.5-2): saved preference > OS locale > browser languages > en.
 * `auto` and unknown saved values defer to the OS/browser chain.
 */
export function resolveEffectiveLocale(input: {
  saved?: LocalePreference | string | null
  osLocale?: string | null
  browserLanguages?: readonly string[]
}): SupportedLocale {
  if (isSupportedLocale(input.saved)) return input.saved
  const fromOs = matchSupportedLocale(input.osLocale)
  if (fromOs) return fromOs
  for (const tag of input.browserLanguages ?? []) {
    const matched = matchSupportedLocale(tag)
    if (matched) return matched
  }
  return 'en'
}
