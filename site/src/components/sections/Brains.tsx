import { IconArrowUpRight } from '@tabler/icons-react'
import type { CSSProperties } from 'react'
import { Grow } from '@/components/ui/Grow'
import { Reveal } from '@/components/ui/Reveal'
import type { Dict } from '@/i18n'
import { fill } from '@/lib/fill'
import { doc } from '@/lib/site'

/** Measured seconds per errand (docs/benchmarks.md): one series, one hue, from zero, each bar with its number. */
export function Brains({ t, locale }: { t: Dict['brains']; locale: string }): React.JSX.Element {
  const longest = Math.max(...t.rows.map((row) => row.seconds))
  const show = new Intl.NumberFormat(locale, { minimumFractionDigits: 1 })
  return (
    <section id="brains" className="section wrap">
      <Reveal className="max-w-[760px]">
        <h2 className="display-2">{t.title}</h2>
        <p className="lead mt-4">{t.sub}</p>
      </Reveal>
      <Grow className="mt-14">
        <table className="brains">
          <thead>
            <tr>
              <th scope="col">{t.want}</th>
              <th scope="col">{t.pair}</th>
              <th scope="col">{t.need}</th>
              <th scope="col">{t.time}</th>
            </tr>
          </thead>
          <tbody>
            {t.rows.map((row, i) => (
              <tr key={row.brain}>
                <th scope="row">{row.want}</th>
                <td>
                  <b>{row.brain}</b> <span className="text-muted">{row.maker}</span>
                  {row.quick && <span className="brains-quick">+ {row.quick}</span>}
                </td>
                <td data-label={t.need}>{row.need}</td>
                <td>
                  <span className="bar" style={{ '--v': row.seconds / longest, '--i': i } as CSSProperties}>
                    <i />
                    <b>{fill(t.seconds, { n: show.format(row.seconds) })}</b>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Grow>
      <div className="mt-8 flex flex-col justify-between gap-3 text-[15px] text-soft md:flex-row md:items-center">
        <p>{t.local}</p>
        <a className="more" href={doc('docs/benchmarks.md')}>
          {t.link}
          <IconArrowUpRight size={16} aria-hidden="true" />
        </a>
      </div>
    </section>
  )
}
