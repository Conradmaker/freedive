import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const ROOT = join(__dirname, '../../src/renderer')
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(join(dir, entry.name)) : /\.(?:css|tsx?|html)$/.test(entry.name) ? [join(dir, entry.name)] : []))

/** A misspelled color draws nothing and says nothing: a line that never showed, a mark that vanished (TASK-78). */
it('every CSS variable that is used without a fallback is set somewhere', () => {
  const text = files(ROOT).map((file) => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''))
  // In a rule or a style object ("--x: …"), or from code ("setProperty('--x', …)").
  const set = new Set(text.flatMap((one) => [...one.matchAll(/(--[\w-]+)\s*:|['"`](--[\w-]+)['"`]/g)].map(([, rule, code]) => rule ?? code)))
  const used = new Set(text.flatMap((one) => [...one.matchAll(/var\((--[\w-]+)\s*\)/g)].map(([, name]) => name)))
  expect([...used].filter((name) => !set.has(name))).toEqual([])
})
