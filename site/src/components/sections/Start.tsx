import { IconArrowUpRight, IconBrandApple, IconBrandUbuntu, IconBrandWindows, IconDownload } from '@tabler/icons-react'
import { LinkButton } from '@/components/ui/Button'
import { Reveal } from '@/components/ui/Reveal'
import type { Dict } from '@/i18n'
import type { Locale } from '@/i18n/config'
import { fill } from '@/lib/fill'
import type { Platform, Release } from '@/lib/release'
import { doc, REPO } from '@/lib/site'
import { Terminal } from './Terminal'

const LINES = [`git clone ${REPO}.git`, 'cd freedive', 'pnpm install', 'pnpm dev']
const SYSTEMS: Array<[Platform, string, typeof IconBrandApple]> = [
  ['mac', 'macOS', IconBrandApple],
  ['linux', 'Linux', IconBrandUbuntu],
  ['windows', 'Windows', IconBrandWindows]
]

/** Installers as soon as a release has them (src/lib/release.ts), the four commands until then and beside them. */
export function Start({ t, locale, release }: { t: Dict['start']; locale: Locale; release: Release }): React.JSX.Element {
  const ready = SYSTEMS.filter(([id]) => release.files[id])
  return (
    <section id="start" className="panel shore">
      <div className="wrap section grid grid-cols-1 items-start gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-16">
        <Reveal>
          <h2 className="display-2">{t.title}</h2>
          <p className="lead mt-5">{t.sub}</p>
          {ready.length > 0 && (
            <div className="mt-8 flex flex-wrap gap-2.5">
              {ready.map(([id, name, Icon], i) => (
                <LinkButton key={id} href={release.files[id]} look={i === 0 ? 'primary' : 'quiet'}>
                  <Icon size={18} aria-hidden="true" />
                  {fill(t.download, { os: name })}
                  <IconDownload size={16} aria-hidden="true" />
                </LinkButton>
              ))}
            </div>
          )}
          <ul className="mt-10 border-t border-line">
            {t.platforms.map((platform, i) => {
              const Icon = SYSTEMS[i]?.[2] ?? IconDownload
              return (
                <li key={platform.name} className="flex items-center gap-3 border-b border-line py-3.5 text-[15px]">
                  <Icon size={20} stroke={1.6} aria-hidden="true" />
                  {platform.name}
                  <span className="ml-auto rounded-full bg-card px-2.5 py-0.5 text-[13px] text-soft shadow-card">{platform.state}</span>
                </li>
              )
            })}
          </ul>
          {ready.length === 0 && <p className="mt-5 text-[14px] leading-relaxed text-soft">{t.note}</p>}
        </Reveal>
        <Reveal delay={120}>
          <Terminal lines={LINES} copy={t.copy} copied={t.copied} />
          <h3 className="mt-9 text-[17px] tracking-[-0.015em]">{t.stepsTitle}</h3>
          <ol className="mt-4 grid gap-3 sm:grid-cols-3">
            {t.steps.map((step, i) => (
              <li key={step} className="rounded-card bg-card p-4 text-[15px] leading-snug shadow-card">
                <span className="mb-6 block text-[13px] text-muted tabular-nums">{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
          <a className="more mt-6" href={doc(locale === 'en' ? 'README.md' : `README.${locale}.md`)}>
            {t.guide}
            <IconArrowUpRight size={16} aria-hidden="true" />
          </a>
        </Reveal>
      </div>
    </section>
  )
}
