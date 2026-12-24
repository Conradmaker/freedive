/** The languages of the page: the same five as the app. English lives at `/`, the others at `/ko`, `/ja`, ... */
export const LOCALES = ['en', 'ko', 'ja', 'zh', 'hi'] as const
export type Locale = (typeof LOCALES)[number]

export const DEFAULT_LOCALE: Locale = 'en'
export const LOCALE_COOKIE = 'freedive-lang'

export const LOCALE_NAMES: Record<Locale, string> = {
  en: 'English',
  ko: '한국어',
  ja: '日本語',
  zh: '简体中文',
  hi: 'हिन्दी'
}

/** What goes into `<html lang>` and hreflang. */
export const LANG_TAG: Record<Locale, string> = { en: 'en', ko: 'ko', ja: 'ja', zh: 'zh-Hans', hi: 'hi' }

export const OG_LOCALE: Record<Locale, string> = { en: 'en_US', ko: 'ko_KR', ja: 'ja_JP', zh: 'zh_CN', hi: 'hi_IN' }

export function isLocale(value: string | undefined): value is Locale {
  return LOCALES.includes(value as Locale)
}

export function localePath(locale: Locale): string {
  return locale === DEFAULT_LOCALE ? '/' : `/${locale}`
}

/** The best of our languages for an Accept-Language header, by the weights the browser gives. */
export function matchLocale(header: string | null | undefined): Locale {
  const wanted = (header ?? '')
    .split(',')
    .map((part, index) => {
      const [tag = '', ...params] = part.trim().split(';')
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
      const weight = q ? Number(q.slice(2)) : 1
      return { base: tag.trim().toLowerCase().split('-')[0], weight: Number.isFinite(weight) ? weight : 0, index }
    })
    .filter((entry) => entry.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.index - b.index)
  for (const { base } of wanted) if (isLocale(base)) return base
  return DEFAULT_LOCALE
}
