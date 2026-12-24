import { IconBrandGithubFilled } from '@tabler/icons-react'
import { Buddy } from '@/components/brand/Buddy'
import { Logo } from '@/components/brand/Logo'
import { LinkButton } from '@/components/ui/Button'
import { GetButton } from '@/components/ui/GetButton'
import { Reveal } from '@/components/ui/Reveal'
import type { Dict } from '@/i18n'
import type { Locale } from '@/i18n/config'
import type { Release } from '@/lib/release'
import { doc, REPO } from '@/lib/site'
import { LanguageLinks } from './Nav'
import { Bubbles, Surface, Swell } from './Water'

/** Back at the surface: the last invitation and the footer share one stretch of water, with the name half under it. */
export function Close({ t, locale, release }: { t: Dict; locale: Locale; release: Release }): React.JSX.Element {
  const f = t.footer
  const columns: Array<[string, Array<[string, string]>]> = [
    [
      f.product,
      [
        [t.nav.how, '#how'],
        [t.nav.features, '#features'],
        [t.nav.brains, '#brains'],
        [t.nav.safety, '#safety'],
        [t.nav.faq, '#faq']
      ]
    ],
    [
      f.docs,
      [
        [f.commands, doc('docs/commands.md')],
        [f.providers, doc('docs/providers.md')],
        [f.benchmarks, doc('docs/benchmarks.md')],
        [f.architecture, doc('docs/architecture.md')],
        [f.security, doc('SECURITY.md')]
      ]
    ],
    [
      f.project,
      [
        ['GitHub', REPO],
        [f.releases, `${REPO}/releases`],
        [f.contributing, doc('CONTRIBUTING.md')],
        [f.license, doc('LICENSE')]
      ]
    ]
  ]
  return (
    <div className="panel close">
      <div className="hero-water" aria-hidden="true">
        <Swell />
        <Bubbles count={7} />
      </div>
      <section className="wrap relative flex flex-col items-center pt-28 pb-24 text-center md:pt-40 md:pb-36">
        <Buddy follow size={128} />
        <Reveal className="mt-6 flex flex-col items-center">
          <h2 className="display-1">{t.close.title}</h2>
          <p className="lead mt-5 max-w-[520px]">{t.close.sub}</p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <GetButton files={release.files} get={t.hero.primary} download={t.start.download} />
            <LinkButton href={REPO} look="quiet">
              <IconBrandGithubFilled size={18} aria-hidden="true" />
              {t.hero.secondary}
            </LinkButton>
          </div>
        </Reveal>
      </section>
      <footer className="foot" data-theme="dark">
        <div className="foot-surface" aria-hidden="true">
          <Surface />
        </div>
        <div className="wrap relative grid gap-12 pt-16 md:grid-cols-[1.4fr_2fr] md:pt-20">
          <div>
            <Logo />
            <p className="mt-4 max-w-[280px] text-[15px] text-soft">{f.line}</p>
            <LanguageLinks locale={locale} className="mt-5 -ml-3 flex flex-wrap" />
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            {columns.map(([title, links]) => (
              <nav key={title} aria-label={title}>
                <h3 className="text-[14px] font-normal text-muted">{title}</h3>
                <ul className="mt-3 grid gap-2.5">
                  {links.map(([name, href]) => (
                    <li key={name}>
                      <a className="text-[15px] text-ink underline-offset-4 hover:underline" href={href}>
                        {name}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
        <p className="wrap relative mt-14 text-[13px] leading-relaxed text-muted">{f.legal}</p>
        <div className="foot-name" aria-hidden="true">
          Freedive
        </div>
      </footer>
    </div>
  )
}
