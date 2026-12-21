// Opt-in, live: how long an app Freedive opens takes to come to the front, seen the way the next step sees it
// (the real macOS driver's `open-app`, then its live front-app probe and control list). Measures the wait
// TASK-54 added after "open X and …" and between workflow steps, and that the resident AX helper follows the
// switch (it used to keep the first front app for its whole life). Opens only Calculator and quits it after.
//   FREEDIVE_LIVE_FRONT=1 pnpm vitest run tests/live/front-app-live.test.ts
import { execFileSync } from 'node:child_process'
import { afterAll, describe, expect, it } from 'vitest'
import type { DisplaySnapshot } from '@shared/bridge'
import { MacOsDriver } from '../../src/main/platform/macos'
import { axHelperBinary, MacOsAxClient } from '../../src/main/platform/macos-ax'

const live = process.env['FREEDIVE_LIVE_FRONT'] === '1' && process.platform === 'darwin'
const binary = axHelperBinary()
const running = (name: string): boolean => {
  try {
    execFileSync('/usr/bin/pgrep', ['-x', name])
    return true
  } catch {
    return false
  }
}
const display: DisplaySnapshot = { id: 1, name: 'Main', bounds: { x: 0, y: 0, width: 1440, height: 900 }, workArea: { x: 0, y: 0, width: 1440, height: 900 }, scaleFactor: 2, primary: true }
const EVERYWHERE = { x: -20000, y: -20000, width: 40000, height: 40000 }
let quit = false
afterAll(() => {
  if (!quit) return
  try {
    execFileSync('/usr/bin/pkill', ['-x', 'Calculator'])
  } catch {
    // already gone
  }
})

describe.skipIf(!live || !binary)('front app after open-app (live)', () => {
  it('Calculator: cold launch and activation, time until it is in front and its controls are listed', async () => {
    const driver = new MacOsDriver(new MacOsAxClient(binary as string))
    const rows: string[] = []
    for (const round of ['cold', 'warm', 'warm']) {
      if (round === 'cold' && running('Calculator')) execFileSync('/usr/bin/pkill', ['-x', 'Calculator'])
      if (round === 'warm') execFileSync('/usr/bin/open', ['-a', 'Finder'])
      await new Promise((r) => setTimeout(r, 800))
      const before = (await driver.refreshActiveApp())?.name
      const started = performance.now()
      const result = await driver.execute({ type: 'open-app', app: 'Calculator' }, { dryRun: false, signal: new AbortController().signal, display, onAnchor: () => undefined })
      const opened = performance.now() - started
      quit = true
      let front: string | undefined
      let polls = 0
      while (polls < 40) {
        front = (await driver.refreshActiveApp())?.name
        if (front && front !== before) break
        polls += 1
        await new Promise((r) => setTimeout(r, 50))
      }
      const inFront = performance.now() - started
      // A window that is still being drawn has no controls yet: the time until they are listed.
      let controls: Array<{ label: string }> = []
      let digits = 0
      for (let look = 0; look < 30 && digits <= 5; look += 1) {
        controls = (await driver.refreshElements(EVERYWHERE)) ?? []
        digits = controls.filter((c) => /^[0-9]$/.test(c.label.trim())).length
        if (digits <= 5) await new Promise((r) => setTimeout(r, 50))
      }
      const listed = performance.now() - started
      rows.push(`${round}: ${before} → ${front}; open ${opened.toFixed(0)} ms (${result.detail}); in front after ${inFront.toFixed(0)} ms (${polls} polls); ${controls.length} controls, ${digits} digit keys after ${listed.toFixed(0)} ms`)
      console.log(rows.at(-1))
      expect(front).not.toBe(before)
      expect(digits).toBeGreaterThan(5)
    }
    driver.dispose()
  }, 40_000)
})
