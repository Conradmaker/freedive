import { IconPlus } from '@tabler/icons-react'
import { Reveal } from '@/components/ui/Reveal'
import type { Dict } from '@/i18n'

export function Faq({ t }: { t: Dict['faq'] }): React.JSX.Element {
  return (
    <section id="faq" className="section wrap grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-16">
      <Reveal>
        <h2 className="display-2 lg:sticky lg:top-28">{t.title}</h2>
      </Reveal>
      <Reveal delay={80}>
        {t.items.map((item, i) => (
          <details key={item.q} className="faq" name="faq" open={i === 0}>
            <summary>
              <h3>{item.q}</h3>
              <IconPlus size={20} stroke={1.7} aria-hidden="true" />
            </summary>
            <p>{item.a}</p>
          </details>
        ))}
      </Reveal>
    </section>
  )
}
