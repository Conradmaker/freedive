import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { LOCALES, isLocale, localePath, matchLocale, type Locale } from '../src/i18n/config.ts'
import { en } from '../src/i18n/en.ts'
import { hi } from '../src/i18n/hi.ts'
import { ja } from '../src/i18n/ja.ts'
import { ko } from '../src/i18n/ko.ts'
import { zh } from '../src/i18n/zh.ts'

const DICTS: Record<Locale, unknown> = { en, ko, ja, zh, hi }

/** Every leaf by its path. */
function leaves(value: unknown, path = ''): Map<string, unknown> {
  if (value === null || typeof value !== 'object') return new Map([[path, value]])
  return new Map(Object.entries(value).flatMap(([key, inner]) => [...leaves(inner, path ? `${path}.${key}` : key)]))
}

const english = leaves(en)
const slots = (text: unknown): string[] => (String(text).match(/\{\w+\}/g) ?? []).sort()

for (const locale of LOCALES.filter((one) => one !== 'en')) {
  test(`${locale} says everything English says, with the same numbers`, () => {
    const own = leaves(DICTS[locale])
    assert.deepEqual([...own.keys()].sort(), [...english.keys()].sort())
    for (const [path, value] of own) {
      const source = english.get(path)
      if (typeof source === 'number') assert.equal(value, source, path)
      // Models, makers and the ids of screenshots are names, not words.
      else if (/^brains\.rows\.\d+\.(brain|quick)$|^showcase\.tabs\.\d+\.id$/.test(path)) assert.equal(value, source, path)
      else {
        assert.deepEqual(slots(value), slots(source), path)
        if (source !== '' && !path.endsWith('.unit')) assert.notEqual(String(value).trim(), '', path)
      }
    }
  })
}

test('the numbers of the page are those of the README', () => {
  const doc = readFileSync(join(import.meta.dirname, '../../README.md'), 'utf8')
  for (const row of en.brains.rows) {
    const line = doc.split('\n').find((one) => one.startsWith('|') && one.includes(row.brain) && one.includes(row.seconds.toFixed(1)))
    assert.ok(line, `${row.brain} at ${row.seconds} s is not in the README`)
  }
})

test('each language has its screenshots and its share image', () => {
  const at = (...path: string[]): boolean => existsSync(join(import.meta.dirname, '../public', ...path))
  for (const locale of LOCALES) {
    assert.ok(at('og', `${locale}.png`))
    for (const tab of en.showcase.tabs) for (const theme of ['light', 'dark']) assert.ok(at('app', locale, `${tab.id}-${theme}.webp`), `${locale} ${tab.id} ${theme}`)
  }
})

test('the browser’s languages pick ours', () => {
  assert.equal(matchLocale('ko-KR,ko;q=0.9,en-US;q=0.8'), 'ko')
  assert.equal(matchLocale('fr-FR,fr;q=0.9,ja;q=0.5,en;q=0.4'), 'ja')
  assert.equal(matchLocale('en;q=0.4, zh-TW;q=0.9'), 'zh')
  assert.equal(matchLocale('de,ko;q=0'), 'en')
  assert.equal(matchLocale(null), 'en')
  assert.equal(localePath('en'), '/')
  assert.equal(localePath('hi'), '/hi')
  assert.equal(isLocale('fr'), false)
})
