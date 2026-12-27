import type { MetadataRoute } from 'next'
import { LANG_TAG, LOCALES, localePath } from '@/i18n/config'
import { SITE_URL } from '@/lib/site'

// Without a server it is written once, when the page is built.
export const dynamic = 'force-static'

const at = (path: string): string => new URL(path, SITE_URL).href

export default function sitemap(): MetadataRoute.Sitemap {
  const languages = { ...Object.fromEntries(LOCALES.map((locale) => [LANG_TAG[locale], at(localePath(locale))])), 'x-default': at('/') }
  return LOCALES.map((locale) => ({ url: at(localePath(locale)), changeFrequency: 'weekly', priority: locale === 'en' ? 1 : 0.8, alternates: { languages } }))
}
