import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// The type ladder of docs/design-system.md: an odd size or a third weight is how a screen starts to look unlike the rest.
const styles = resolve(__dirname, '../../src/renderer/src/styles')
const SIZES = new Set(['11px', '12px', '13px', '14px', '16px', '20px', '24px', '28px'])
const WEIGHTS = new Set(['400', '500', 'normal', 'inherit'])

describe('type scale', () => {
  it('uses only the sizes and the two weights of the ladder', () => {
    const odd: string[] = []
    for (const file of readdirSync(styles).filter((name) => name.endsWith('.css') && name !== 'tokens.css')) {
      const css = readFileSync(join(styles, file), 'utf8')
      for (const [, size] of css.matchAll(/font-size:\s*(\d[\d.]*px)/g)) if (!SIZES.has(size!)) odd.push(`${file} ${size}`)
      for (const [, weight] of css.matchAll(/font-weight:\s*([\w-]+)/g)) if (weight !== 'var' && !WEIGHTS.has(weight!)) odd.push(`${file} ${weight}`)
    }
    expect(odd).toEqual([])
  })
})
