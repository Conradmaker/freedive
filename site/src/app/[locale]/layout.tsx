import type { Metadata, Viewport } from 'next'
import { notFound } from 'next/navigation'
import { getDict } from '@/i18n'
import { DEFAULT_LOCALE, isLocale, LANG_TAG, LOCALES, localePath, OG_LOCALE, type Locale } from '@/i18n/config'
import { SITE_URL } from '@/lib/site'
import { FIRST } from '../first'
import { inter } from '../fonts'
import '../globals.css'

type Props = { params: Promise<{ locale: string }> }

export const dynamicParams = false
export const generateStaticParams = (): Array<{ locale: Locale }> => LOCALES.map((locale) => ({ locale }))

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#9fd3ff' },
    { media: '(prefers-color-scheme: dark)', color: '#0f3a6d' }
  ]
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) return {}
  const { title, description } = getDict(locale).meta
  const image = { url: `/og/${locale}.png`, width: 1200, height: 630, alt: title }
  return {
    metadataBase: SITE_URL,
    title,
    description,
    applicationName: 'Freedive',
    alternates: {
      canonical: localePath(locale),
      languages: { ...Object.fromEntries(LOCALES.map((other) => [LANG_TAG[other], localePath(other)])), 'x-default': localePath(DEFAULT_LOCALE) }
    },
    openGraph: { type: 'website', siteName: 'Freedive', title, description, url: localePath(locale), locale: OG_LOCALE[locale], alternateLocale: LOCALES.filter((other) => other !== locale).map((other) => OG_LOCALE[other]), images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] }
  }
}

export default async function Layout({ children, params }: Props & { children: React.ReactNode }): Promise<React.JSX.Element> {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  return (
    <html lang={LANG_TAG[locale]} className={inter.variable} data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: FIRST }} />
      </head>
      <body>{children}</body>
    </html>
  )
}
