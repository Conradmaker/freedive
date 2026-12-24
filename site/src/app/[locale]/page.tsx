import { notFound } from 'next/navigation'
import { Brains } from '@/components/sections/Brains'
import { Brands } from '@/components/sections/Brands'
import { Close } from '@/components/sections/Close'
import { Compare } from '@/components/sections/Compare'
import { Faq } from '@/components/sections/Faq'
import { Features } from '@/components/sections/Features'
import { Hero } from '@/components/sections/Hero'
import { How } from '@/components/sections/How'
import { Nav } from '@/components/sections/Nav'
import { Safety } from '@/components/sections/Safety'
import { Shift } from '@/components/sections/Shift'
import { Showcase } from '@/components/sections/Showcase'
import { Start } from '@/components/sections/Start'
import { Rest } from '@/components/ui/Rest'
import { getDict } from '@/i18n'
import { isLocale, LANG_TAG, localePath } from '@/i18n/config'
import { latestRelease } from '@/lib/release'
import { REPO, SITE_URL } from '@/lib/site'

export default async function Page({ params }: { params: Promise<{ locale: string }> }): Promise<React.JSX.Element> {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  const t = getDict(locale)
  const release = await latestRelease()
  const tag = LANG_TAG[locale]
  const url = new URL(localePath(locale), SITE_URL).href
  const facts = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Freedive',
      description: t.meta.description,
      url,
      inLanguage: tag,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'macOS, Windows, Linux',
      softwareVersion: release.version,
      license: 'https://opensource.org/license/mit',
      sameAs: REPO,
      offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' }
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      inLanguage: tag,
      mainEntity: t.faq.items.map((item) => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } }))
    }
  ]
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(facts).replaceAll('<', '\\u003c') }} />
      <Nav t={t.nav} locale={locale} />
      <main id="main" tabIndex={-1} className="outline-none">
        <Hero t={t} release={release} />
        <Brands t={t.brands} />
        <Shift t={t.shift} locale={tag} />
        <How t={t.how} />
        <Features t={t.features} />
        <Showcase t={t.showcase} locale={locale} />
        <Brains t={t.brains} locale={tag} />
        <Safety t={t.safety} />
        <Compare t={t.compare} />
        <Start t={t.start} locale={locale} release={release} />
        <Faq t={t.faq} />
      </main>
      <Close t={t} locale={locale} release={release} />
      <Rest />
    </>
  )
}
