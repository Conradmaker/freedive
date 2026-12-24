import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error a plain script without types
import { dated, mismatches, notes } from '../../scripts/release.mjs'

const log = '# Changelog\n\n## Unreleased\n\n- A new thing. $& stays.\n\n## 0.3.0 - 2026-12-16\n\n- An old one.\n'

describe('release notes from CHANGELOG.md', () => {
  it('finds the text of one version only', () => {
    expect(notes(log, '0.3.0')).toBe('- An old one.')
    expect(notes(log, '0.3')).toBe('')
    expect(notes(log, '0.4.0')).toBe('')
  })

  it('turns what is unreleased into a version and leaves Unreleased empty', () => {
    const next = dated(log, '0.4.0', '2026-12-24')
    expect(notes(next, '0.4.0')).toBe('- A new thing. $& stays.')
    expect(notes(next, 'Unreleased')).toBe('')
    expect(notes(next, '0.3.0')).toBe('- An old one.')
    expect(() => dated(next, '0.5.0', '2026-12-25')).toThrow('nothing under')
    expect(() => dated(log, '0.3.0', '2026-12-25')).toThrow('already has')
  })

  it('names what does not agree with a tag', () => {
    const site = "export const VERSION = '0.3.0'"
    expect(mismatches('0.3.0', { app: '{"version":"0.3.0"}', site, log })).toEqual([])
    expect(mismatches('0.4.0', { app: '{"version":"0.3.0"}', site, log })).toHaveLength(3)
  })

  it('has this version in the app, on the website and in the changelog', () => {
    const [app, site, own] = ['package.json', 'site/src/lib/site.ts', 'CHANGELOG.md'].map((file) => readFileSync(file, 'utf8'))
    expect(mismatches(JSON.parse(app!).version, { app, site, log: own })).toEqual([])
  })
})
