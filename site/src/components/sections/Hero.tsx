import { IconBrandGithubFilled } from '@tabler/icons-react'
import { Fragment, type CSSProperties } from 'react'
import { Demo } from '@/components/demo/Demo'
import { LinkButton } from '@/components/ui/Button'
import { GetButton } from '@/components/ui/GetButton'
import type { Dict } from '@/i18n'
import type { Release } from '@/lib/release'
import { REPO } from '@/lib/site'
import { Bubbles, Swell } from './Water'

export function Hero({ t, release }: { t: Dict; release: Release }): React.JSX.Element {
  let word = 0
  return (
    <section id="top" className="hero">
      <div className="hero-water" aria-hidden="true">
        <Swell />
        <Bubbles count={9} />
      </div>
      <div className="wrap relative flex flex-col items-center pt-32 text-center md:pt-40">
        <a href={`${REPO}/releases`} className="enter hero-badge">
          <i />
          {t.hero.badge}
          <span>v{release.version}</span>
        </a>
        <h1 className="display-1 mt-6">
          {t.hero.title.map((line) => (
            <span key={line} className="block">
              {line.split(' ').map((part, i) => (
                <Fragment key={part}>
                  {i > 0 && ' '}
                  <span className="rise" style={{ '--i': word++ } as CSSProperties}>
                    <span>{part}</span>
                  </span>
                </Fragment>
              ))}
            </span>
          ))}
        </h1>
        <p className="enter lead mt-6 max-w-[640px] text-balance" style={{ '--d': '360ms' } as CSSProperties}>
          {t.hero.sub}
        </p>
        <div className="enter mt-9 flex flex-wrap justify-center gap-3" style={{ '--d': '460ms' } as CSSProperties}>
          <GetButton files={release.files} get={t.hero.primary} download={t.start.download} />
          <LinkButton href={REPO} look="quiet">
            <IconBrandGithubFilled size={18} aria-hidden="true" />
            {t.hero.secondary}
          </LinkButton>
        </div>
        <p className="enter mt-5 text-[13px] text-muted" style={{ '--d': '540ms' } as CSSProperties}>
          {t.hero.note}
        </p>
      </div>
      <div className="wrap enter relative mt-28" style={{ '--d': '620ms' } as CSSProperties}>
        <Demo t={t.demo} />
      </div>
    </section>
  )
}
