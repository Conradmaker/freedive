import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COMBO_BRAINS, COMBO_DECIDERS, MODEL_PAIRS, PLAN_NAMES, PLAN_SETS, type ComboBrain } from '../../src/shared/model-combos'

const FILES = { en: 'README.md', ko: 'README.ko.md', ja: 'README.ja.md', zh: 'README.zh.md', hi: 'README.hi.md' }
// Git gives Windows its own line ends.
const read = (file: string): string => readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
/** Files of this repository a README links to or shows. */
const targets = (text: string): string[] =>
  [...text.matchAll(/\]\(([^)]+)\)|(?:href|src|srcset)="([^"]+)"/g)].map((m) => m[1] ?? m[2]!).filter((to) => !/^https?:/.test(to))
/** What has to be the same in every language: headings, table rows, list items, code and measured times. */
const shape = (text: string): Record<string, unknown> => {
  const lines = text.split('\n')
  return {
    headings: lines.flatMap((line) => /^#+(?= )/.exec(line)?.[0] ?? []),
    rows: lines.filter((line) => line.startsWith('|')).length,
    items: lines.filter((line) => /^(?:- |\d\. )/.test(line)).length,
    models: lines.flatMap((line) => /^\| (\*\*[^|]+\*\*) \| (`[^`]+`|–) \| (–|\d+\.\d)[^|]* \| (–|\d+\.\d) \|/.exec(line)?.slice(1).join(' ') ?? []),
    plans: (text.split(/^### /m).find((part) => part.includes('| **Claude** + **Ollama Cloud** |')) ?? '').split('\n').flatMap(
      (line) => /^\| (\*\*[^|]+\*\*) \| ([^|`]+) \| (?:(`[^`]+`) \| )?[^|`]+ \|$/.exec(line)?.slice(1, 4).join(' ').replaceAll('、', ', ') ?? []
    ),
    picks: lines.flatMap((line) => /^\| [^|*]+ \| \*\*([^*|]+)\*\*(?: \+ `([^`]+)`)? \| ([^|]+) \| (?:(\d+\.\d)[^|·]*(?:· (\d+\.\d) )?|[^|\d]+)\|$/.exec(line)?.slice(1).filter((_, at) => at !== 2).map((one) => one ?? '–').join(' ') ?? []),
    commands: lines.filter((line) => /^(?:pnpm|git|cd) /.test(line)).map((line) => line.split(' #')[0]!.trim()),
    web: [...text.matchAll(/https?:[^)"\s]+/g)].map((m) => m[0])
  }
}

describe('the README in five languages', () => {
  const english = read(FILES.en)

  it.each(Object.entries(FILES))('%s leads to the others and to files that exist', (locale, file) => {
    const to = targets(read(file))
    for (const other of Object.values(FILES)) expect(to.includes(other), `${file} → ${other}`).toBe(other !== file)
    expect(to.filter((path) => !existsSync(path.split('#')[0]!))).toEqual([])
    expect(to).toContain(`docs/readme/${locale}.webp`)
    expect(to.filter((path) => path.startsWith('site/public/app/') && !path.startsWith(`site/public/app/${locale}/`))).toEqual([])
  })

  it.each(Object.values(FILES).slice(1))('%s says what the English one says', (file) => {
    const own = read(file)
    expect(shape(own)).toEqual(shape(english))
    expect(shape(own).models).toHaveLength(MODEL_PAIRS.length)
    const docs = (text: string): string[] => targets(text).filter((path) => path.endsWith('.md') && !path.startsWith('README'))
    expect(docs(own)).toEqual(docs(english))
  })

  it('recommends what the app recommends, with the same numbers', () => {
    const { models, plans } = shape(english) as { models: string[]; plans: string[] }
    const number = (n?: number): string => n?.toFixed(1) ?? '–'
    expect(models).toEqual(
      MODEL_PAIRS.map(({ brain, decider }) => {
        const { name, errands, osworld }: ComboBrain = COMBO_BRAINS[brain]
        return `**${name}** ${decider ? `\`${COMBO_DECIDERS[decider].name}\`` : '–'} ${number(errands?.seconds)} ${number(osworld?.score)}`
      })
    )
    const sets = PLAN_SETS.map((set) => {
      const names = set.pairs.map(({ brain }) => COMBO_BRAINS[brain].name).join(', ')
      const decider = set.alone ? '' : `\`${COMBO_DECIDERS[set.pairs[0]!.decider!].name}\``
      return `${set.plans.map((id) => `**${PLAN_NAMES[id]}**`).join(' + ')} ${names} ${decider}`
    })
    expect(plans).toEqual(sets)
  })

  it('starts with quick picks that are what they say', () => {
    const { picks } = shape(english) as { picks: string[] }
    const timed = Object.values<ComboBrain>(COMBO_BRAINS).filter((brain) => brain.errands)
    const line = ({ name, errands, osworld }: ComboBrain, decider: keyof typeof COMBO_DECIDERS): string =>
      [name, COMBO_DECIDERS[decider].name, errands!.seconds.toFixed(1), osworld?.score.toFixed(1) ?? '–'].join(' ')
    const [quickest] = timed.toSorted((a, b) => a.errands!.seconds - b.errands!.seconds)
    const [best] = timed.toSorted((a, b) => (b.osworld?.score ?? 0) - (a.osworld?.score ?? 0))
    expect(picks).toEqual([line(COMBO_BRAINS.sonnet, 'clef'), line(COMBO_BRAINS.terra, 'clef'), line(quickest!, 'clef'), line(best!, 'jev'), `${COMBO_BRAINS.local.name} – – –`])
  })
})
