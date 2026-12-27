import { IconArrowUpRight, IconBrandApple, IconBrandUbuntu, IconBrandWindows, IconDownload } from '@tabler/icons-react'
import { LinkButton } from '@/components/ui/Button'
import { Reveal } from '@/components/ui/Reveal'
import type { Dict } from '@/i18n'
import type { Locale } from '@/i18n/config'
import { fill } from '@/lib/fill'
import { download, type Platform } from '@/lib/release'
import { doc, REPO } from '@/lib/site'
import { Terminal } from './Terminal'

const LINES = [`git clone ${REPO}.git`, 'cd freedive', 'pnpm install', 'pnpm dev']
const SYSTEMS: Array<[Platform, string, typeof IconBrandApple]> = [
  ['mac', 'macOS', IconBrandApple],
  ['linux', 'Linux', IconBrandUbuntu],
  ['windows', 'Windows', IconBrandWindows]
]

/** The installers of the latest release, and the four commands beside them. */
export function Start({ t, locale }: { t: Dict['start']; locale: Locale }): React.JSX.Element {
  return (
    <section id="start" className="panel shore">
      <div className="wrap section grid grid-cols-1 items-start gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-16">
        <Reveal>
          <h2 className="display-2">{t.title}</h2>
          <p className="lead mt-5">{t.sub}</p>
          <div className="mt-8 flex flex-wrap gap-2.5">
            {SYSTEMS.map(([id, name, Icon], i) => (
              <LinkButton key={id} href={download(id)} look={i === 0 ? 'primary' : 'quiet'} className="max-[360px]:px-4">
                <Icon size={18} aria-hidden="true" />
                {fill(t.download, { os: name })}
                <IconDownload size={16} aria-hidden="true" className="max-[360px]:hidden" />
              </LinkButton>
            ))}
          </div>
          <ul className="mt-10 border-t border-line">
            {t.platforms.map((platform, i) => {
              const Icon = SYSTEMS[i]?.[2] ?? IconDownload
              return (
                <li key={platform.name} className="flex items-start gap-3 border-b border-line py-3.5 text-[15px]">
                  <Icon size={20} stroke={1.6} className="mt-px shrink-0" aria-hidden="true" />
                  <div>
                    {platform.name}
                    <p className="mt-1 text-[14px] leading-relaxed text-soft">{platform.open}</p>
                  </div>
                  <span className="ml-auto shrink-0 rounded-full bg-card px-2.5 py-0.5 text-[13px] text-soft shadow-card">{platform.state}</span>
                </li>
              )
            })}
          </ul>
        </Reveal>
        <Reveal delay={120}>
          <h3 className="mb-4 text-[17px] tracking-[-0.015em]">{t.source}</h3>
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
