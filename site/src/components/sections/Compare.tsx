import { Reveal } from '@/components/ui/Reveal'
import type { Dict } from '@/i18n'

/** The table of the README, in the same words. */
export function Compare({ t }: { t: Dict['compare'] }): React.JSX.Element {
  return (
    <section className="section wrap">
      <Reveal className="mx-auto max-w-[760px] text-center">
        <h2 className="display-2">{t.title}</h2>
        <p className="lead mx-auto mt-4 max-w-[600px]">{t.sub}</p>
      </Reveal>
      <Reveal className="mt-14">
        <table className="versus">
          <thead>
            <tr>
              <td />
              {t.cols.map((name) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {t.rows.map(([name, theirs, ours]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td data-label={t.cols[0]}>{theirs}</td>
                <td data-label={t.cols[1]}>{ours}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Reveal>
    </section>
  )
}
