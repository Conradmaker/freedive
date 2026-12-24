import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COMBO_BRAINS, COMBO_DECIDERS, MODEL_PAIRS, type ComboBrain } from '@shared/model-combos'
import { brandOf } from '@/components/ProviderLogo'
import { en } from '@/i18n/locales/en'
import { hi } from '@/i18n/locales/hi'
import { ja } from '@/i18n/locales/ja'
import { ko } from '@/i18n/locales/ko'
import { zh } from '@/i18n/locales/zh'

/**
 * The chart of the README, drawn from what the app recommends: a picture, since GitHub shows no bars of its own.
 * After a change of the numbers: `pnpm vitest run tests/ui/readme-chart.test.ts -u`.
 */
const WORDS = { en, ko, ja, zh, hi }
// GitHub's own inks; the bars are those of the app on GitHub's two pages.
const THEMES = {
  light: { ink: '#1f2328', muted: '#59636e', line: '#d1d9e0', track: '#eff2f5', bar: '#66bcfe', best: '#0068bd' },
  dark: { ink: '#f0f6fc', muted: '#9198a1', line: '#3d444d', track: '#212830', bar: '#35709f', best: '#4fb0fe' }
}
const WIDTH = 846
const HEAD = 40
const ROW = 36
const TIME = { x: 424, width: 132, end: 616 }
const SCORE = { x: 660, width: 110, end: 830 }

const rows = MODEL_PAIRS.flatMap(({ brain, decider }) => {
  const { name, errands, osworld }: ComboBrain = COMBO_BRAINS[brain]
  return errands ? [{ name, decider: decider && COMBO_DECIDERS[decider].name, seconds: errands.seconds, score: osworld?.score, mark: brandOf('', name)! }] : []
})
const quickest = Math.min(...rows.map((row) => row.seconds))
const slowest = Math.max(...rows.map((row) => row.seconds))
const highest = Math.max(...rows.map((row) => row.score ?? 0))

function draw(locale: keyof typeof WORDS, theme: keyof typeof THEMES): string {
  const ink = THEMES[theme]
  const { comboColModel, comboColTime, comboSeconds } = WORDS[locale].session
  const height = HEAD + rows.length * ROW
  const bar = (at: typeof TIME, y: number, share: number, best: boolean): string =>
    `<rect x="${at.x}" y="${y - 2}" width="${at.width}" height="4" rx="2" fill="${ink.track}"/><rect x="${at.x}" y="${y - 2}" width="${(at.width * share).toFixed(1)}" height="4" rx="2" fill="${best ? ink.best : ink.bar}"/>`
  const value = (x: number, y: number, text: string, best: boolean): string =>
    `<text x="${x}" y="${y + 5}" text-anchor="end" fill="${ink.ink}"${best ? ' font-weight="600"' : ''}>${text}</text>`
  const marks = [...new Set(rows.map((row) => row.mark))].map((mark) => {
    const svg = readFileSync(`src/renderer/src/assets/brands/${mark}.svg`, 'utf8')
    return `<symbol id="${mark}" viewBox="${/viewBox="([^"]+)"/.exec(svg)![1]}" fill-rule="evenodd">${svg.replace(/^[^]*?<svg[^>]*>|<\/svg>\s*$|<title>.*?<\/title>/g, '')}</symbol>`
  })
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif" font-size="14">`,
    `<defs>${marks.join('')}</defs>`,
    `<g fill="${ink.muted}" font-size="13"><text x="16" y="25">${comboColModel}</text><text x="${TIME.x}" y="25">${comboColTime}</text><text x="${SCORE.x}" y="25">OSWorld 2.1</text></g>`,
    ...rows.flatMap(({ name, decider, seconds, score, mark }, index) => {
      const y = HEAD + index * ROW + ROW / 2
      return [
        `<path d="M0 ${y - ROW / 2 + 0.5}H${WIDTH}" stroke="${ink.line}" stroke-opacity=".6"/>`,
        `<use href="#${mark}" x="16" y="${y - 9}" width="18" height="18" fill="${ink.ink}" color="${ink.ink}"/>`,
        `<text x="46" y="${y + 5}" fill="${ink.ink}" font-weight="600">${name}${decider ? `<tspan fill="${ink.muted}" font-weight="400"> + ${decider}</tspan>` : ''}</text>`,
        bar(TIME, y, seconds / slowest, seconds === quickest),
        value(TIME.end, y, comboSeconds.replace('{seconds}', seconds.toFixed(1)), seconds === quickest),
        score ? bar(SCORE, y, score / 100, score === highest) + value(SCORE.end, y, score.toFixed(1), score === highest) : `<text x="${SCORE.end}" y="${y + 5}" text-anchor="end" fill="${ink.muted}">–</text>`
      ]
    }),
    '</svg>\n'
  ].join('\n')
}

describe('the chart of the README', () => {
  it.each(Object.keys(WORDS) as Array<keyof typeof WORDS>)('%s is up to date', async (locale) => {
    for (const theme of ['light', 'dark'] as const) await expect(draw(locale, theme)).toMatchFileSnapshot(`../../docs/readme/models-${locale}-${theme}.svg`)
  })

  it('says in words what it shows', () => {
    for (const locale of Object.keys(WORDS)) {
      const readme = readFileSync(locale === 'en' ? 'README.md' : `README.${locale}.md`, 'utf8')
      const alt = new RegExp(`docs/readme/models-${locale}-light\\.svg"[^>]* alt="([^"]+)"`).exec(readme)?.[1]
      const best = rows.find((row) => row.score === highest)!
      for (const said of [rows[0]!.name, quickest.toFixed(1), best.name, highest.toFixed(1)]) expect(alt, locale).toContain(said)
    }
  })
})
