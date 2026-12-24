import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { POSES } from '../src/components/brand/poses.ts'

const root = join(import.meta.dirname, '..', '..')
const read = (...path: string[]): string => readFileSync(join(root, ...path), 'utf8')

test('the cloud has the poses of the app', () => {
  const app = read('src/renderer/src/components/brand/Buddy.tsx')
  for (const [name, path] of Object.entries(POSES)) assert.ok(app.includes(path), `${name} differs from the app's Buddy.tsx`)
})

test('the symbol and the icon are the masters', () => {
  const paths = [...read('site/src/components/brand/Logo.tsx').matchAll(/'(M[\d.\sA-Z-]+Z)'/g)].map((match) => match[1]!)
  assert.equal(paths.length, 2)
  const master = read('resources/brand/freedive-symbol.svg')
  for (const path of paths) assert.ok(master.includes(path), 'the symbol differs from resources/brand/freedive-symbol.svg')
  assert.equal(read('site/src/app/icon.svg'), read('src/renderer/public/favicon.svg'))
})

test('the marks of what it connects to are the app’s own', () => {
  const shown = [...read('site/src/components/sections/Brands.tsx').matchAll(/^ {2}\['.+', '(.+)'\]/gm)].map((match) => `${match[1]}.svg`)
  assert.deepEqual(readdirSync(join(root, 'site/public/brands')).sort(), shown.sort())
  for (const file of shown) assert.equal(read('site/public/brands', file), read('src/renderer/src/assets/brands', file))
})
