import { IconArrowUpRight, IconEyeOff, IconLock, IconShieldCheck, IconTrashOff } from '@tabler/icons-react'
import { Reveal } from '@/components/ui/Reveal'
import type { Dict } from '@/i18n'
import { doc } from '@/lib/site'
import { SafetyPad } from './SafetyPad'

const ICONS = [IconShieldCheck, IconLock, IconTrashOff, IconEyeOff]

export function Safety({ t }: { t: Dict['safety'] }): React.JSX.Element {
  return (
    <section id="safety" className="panel deep" data-theme="dark">
      <div className="wrap section">
        <Reveal className="mx-auto max-w-[780px] text-center">
          <h2 className="display-2">{t.title}</h2>
          <p className="lead mx-auto mt-4 max-w-[600px]">{t.sub}</p>
        </Reveal>
        <SafetyPad t={t.pad} />
        <ul className="mt-14 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {t.items.map((item, i) => {
            const Icon = ICONS[i] ?? IconShieldCheck
            return (
              <Reveal as="li" key={item.title} delay={i * 80}>
                <Icon size={24} stroke={1.6} className="text-accent" aria-hidden="true" />
                <h3 className="mt-4 text-[17px] leading-snug tracking-[-0.015em]">{item.title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-soft">{item.text}</p>
              </Reveal>
            )
          })}
        </ul>
        <p className="mt-12 text-center">
          <a className="more" href={doc('SECURITY.md')}>
            {t.link}
            <IconArrowUpRight size={16} aria-hidden="true" />
          </a>
        </p>
      </div>
    </section>
  )
}
