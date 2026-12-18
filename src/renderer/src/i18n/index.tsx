import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { SupportedLocale } from '@shared/locale'
import { resolveEffectiveLocale } from '@shared/locale'
import { en, type EnDictionary } from './locales/en'

/**
 * Type-safe dictionary runtime (ux-gap §5.5, option 1: custom + Intl).
 * - `Dictionary` is derived from `en`; other locales must match its shape.
 * - `t('namespace.key', params?)` interpolates `{name}` placeholders.
 * - Plurals: pass `{ count }` and define `<key>_<category>` entries; the
 *   category comes from `Intl.PluralRules`. Falls back to `_other`, then base.
 * - Missing keys at runtime fall back to English (warns in dev).
 */

export type Dictionary = EnDictionary
export type Namespace = keyof Dictionary
export type MessageKey<N extends Namespace = Namespace> = keyof Dictionary[N]

type Widen<T> = T extends string ? string : T extends object ? { -readonly [K in keyof T]: Widen<T[K]> } : never

/** Structural mirror of `Dictionary` with plain string leaves (for translations). */
export type DictionaryShape<T> = Widen<T>

type DeepPartial<T> = T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T

export type Messages = Record<SupportedLocale, DeepPartial<DictionaryShape<Dictionary>>>

const messages: Messages = {
  en: en as DeepPartial<DictionaryShape<Dictionary>>,
  ko: {},
  zh: {},
  ja: {},
  hi: {}
}

/** Register (or extend) a locale dictionary. Called by locale modules. */
export function setLocaleMessages(locale: SupportedLocale, dict: DeepPartial<DictionaryShape<Dictionary>>): void {
  messages[locale] = { ...messages[locale], ...dict }
}

export function getMessages(locale: SupportedLocale, namespace: Namespace): Dictionary[Namespace] {
  const localized = messages[locale]?.[namespace] as Record<string, string> | undefined
  if (localized) return { ...en[namespace], ...(localized as object) }
  return en[namespace]
}

function own(locale: SupportedLocale, namespace: string, key: string): string | undefined {
  const value = (messages[locale]?.[namespace as Namespace] as Record<string, string> | undefined)?.[key]
  return typeof value === 'string' ? value : undefined
}

/** The first of `keys` this locale has, else the first English has: a missing plural form must not pull in English. */
function lookup(locale: SupportedLocale, namespace: string, keys: string[]): string | undefined {
  for (const tongue of [locale, 'en'] as const) {
    for (const key of keys) {
      const value = own(tongue, namespace, key)
      if (value !== undefined) return value
    }
  }
  return undefined
}

export interface TranslateOptions {
  count?: number
}

export function translate(
  locale: SupportedLocale,
  namespace: Namespace,
  key: string,
  params: Record<string, string | number> = {}
): string {
  const category = typeof params.count === 'number' ? new Intl.PluralRules(locale).select(params.count) : undefined
  const template = lookup(locale, namespace, category ? [`${key}_${category}`, `${key}_other`, key] : [key])
  if (template === undefined) {
    if (import.meta.env?.DEV) console.warn(`[i18n] missing key ${namespace}.${key} (${locale})`)
    return `${namespace}.${key}`
  }
  return template.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = params[name]
    return value === undefined ? `{${name}}` : String(value)
  })
}

export interface I18nContextValue {
  locale: SupportedLocale
  setLocale: (locale: SupportedLocale) => void
  t: <N extends Namespace>(namespace: N, key: MessageKey<N> & string, params?: Record<string, string | number>) => string
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string
  formatDate: (value: Date | number, options?: Intl.DateTimeFormatOptions) => string
  formatTime: (value: Date | number) => string
  formatRelative: (value: Date | number) => string
  formatDuration: (ms: number) => string
  formatList: (items: string[]) => string
}

const Ctx = createContext<I18nContextValue | null>(null)

function browserLanguages(): string[] {
  if (typeof navigator === 'undefined') return []
  return [...(navigator.languages ?? [])]
}

export function detectLocale(saved?: string | null, osLocale?: string | null): SupportedLocale {
  return resolveEffectiveLocale({ saved, osLocale, browserLanguages: browserLanguages() })
}

export function I18nProvider({
  children,
  initialLocale,
  savedLocale,
  osLocale,
  onLocaleChange
}: {
  children: ReactNode
  initialLocale?: SupportedLocale
  savedLocale?: string | null
  osLocale?: string | null
  onLocaleChange?: (locale: SupportedLocale) => void
}): React.JSX.Element {
  const [locale, setLocaleState] = useState<SupportedLocale>(() =>
    initialLocale ?? detectLocale(savedLocale, osLocale)
  )

  // savedLocale arrives asynchronously from settings.getV2 on first boot, so
  // adopt it once it resolves instead of keeping the auto-detected locale.
  useEffect(() => {
    if (savedLocale) setLocaleState(detectLocale(savedLocale, osLocale))
  }, [savedLocale, osLocale])

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale
    }
    onLocaleChange?.(locale)
  }, [locale, onLocaleChange])

  const setLocale = useCallback((next: SupportedLocale) => setLocaleState(next), [])

  const value = useMemo<I18nContextValue>(() => {
    const numberFmt = new Intl.NumberFormat(locale)
    const dateFmt = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })
    const timeFmt = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' })
    const relativeFmt = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' })
    const listFmt = new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' })
    return {
      locale,
      setLocale,
      t: (namespace, key, params) => translate(locale, namespace, key, params),
      formatNumber: (v, options) =>
        options ? new Intl.NumberFormat(locale, options).format(v) : numberFmt.format(v),
      formatDate: (v, options) =>
        options ? new Intl.DateTimeFormat(locale, options).format(v) : dateFmt.format(v),
      formatTime: (v) => timeFmt.format(v),
      formatRelative: (v) => {
        const diffSec = Math.round(((typeof v === 'number' ? v : v.getTime()) - Date.now()) / 1000)
        if (Math.abs(diffSec) < 60) return relativeFmt.format(Math.round(diffSec), 'second')
        const diffMin = Math.round(diffSec / 60)
        if (Math.abs(diffMin) < 60) return relativeFmt.format(diffMin, 'minute')
        const diffHour = Math.round(diffMin / 60)
        if (Math.abs(diffHour) < 24) return relativeFmt.format(diffHour, 'hour')
        return relativeFmt.format(Math.round(diffHour / 24), 'day')
      },
      formatDuration: (ms) => {
        const totalSec = Math.max(0, Math.round(ms / 1000))
        const minutes = Math.floor(totalSec / 60)
        const seconds = totalSec % 60
        if (minutes === 0) return translate(locale, 'common', 'durationSeconds', { count: seconds })
        return `${minutes}:${String(seconds).padStart(2, '0')}`
      },
      formatList: (items) => listFmt.format(items)
    }
  }, [locale, setLocale])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useI18n must be used within <I18nProvider>')
  return ctx
}

export type LooseT = (namespace: Namespace, key: string, params?: Record<string, string | number>) => string

/** For parts that also render without <I18nProvider> (unit tests, the panel window): English there. */
export function useOptionalT(): LooseT {
  const ctx = useContext(Ctx)
  return (namespace, key, params) => (ctx ? ctx.t(namespace, key as never, params) : translate('en', namespace, key, params))
}

/** Convenience: `const t = useT()` then `t('common', 'save')`. */
export function useT(): I18nContextValue['t'] {
  return useI18n().t
}

export function useFormat(): Pick<
  I18nContextValue,
  'formatNumber' | 'formatDate' | 'formatTime' | 'formatRelative' | 'formatDuration' | 'formatList' | 'locale'
> {
  const { formatNumber, formatDate, formatTime, formatRelative, formatDuration, formatList, locale } =
    useI18n()
  return { formatNumber, formatDate, formatTime, formatRelative, formatDuration, formatList, locale }
}
