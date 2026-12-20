// Opt-in: reads a real System Settings window through the same AX helper the app uses, then asks word pick
// (no clicks are made). FREEDIVE_LIVE_AX=1 pnpm vitest run tests/live/ax-real-window.test.ts
// While the screen is locked macOS hides every window from accessibility (each app lists only its menu bar).
import { execFileSync } from 'node:child_process'
import { afterAll, describe, expect, it } from 'vitest'
import { axHelperBinary, MacOsAxClient } from '../../src/main/platform/macos-ax'

const live = process.env['FREEDIVE_LIVE_AX'] === '1' && process.platform === 'darwin'
const binary = axHelperBinary()
const ax = binary ? new MacOsAxClient(binary) : undefined
const BOUNDS = { x: 0, y: 0, width: 3000, height: 2000 }
let opened = false
afterAll(() => {
  if (opened) execFileSync('/usr/bin/pkill', ['-x', 'System Settings'])
})

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe.skipIf(!live || !ax)('a real window through the AX helper (live)', () => {
  it('lists the Desktop & Dock pane with switch states', async () => {
    execFileSync('/usr/bin/open', ['x-apple.systempreferences:com.apple.Desktop-Settings.extension'])
    opened = true
    let elements: NonNullable<Awaited<ReturnType<MacOsAxClient['query']>>>['elements'] = []
    for (let i = 0; i < 20 && elements.length < 10; i++) {
      await pause(400)
      const pid = Number(execFileSync('/usr/bin/pgrep', ['-x', 'System Settings']).toString().trim().split('\n')[0])
      elements = (await ax!.query(BOUNDS, { pid }))?.elements ?? []
    }
    const roles = new Map<string, number>()
    for (const e of elements) roles.set(e.role, (roles.get(e.role) ?? 0) + 1)
    const toggles = elements.filter((e) => e.on !== undefined)
    console.log(`AX real window: ${elements.length} controls, roles ${JSON.stringify(Object.fromEntries(roles))}`)
    console.log(`AX toggles with state: ${toggles.length}\n${toggles.slice(0, 12).map((e) => `  ${e.role} "${e.label}" ${e.on ? 'on' : 'off'}`).join('\n')}`)
    console.log(`AX others:\n${elements.filter((e) => e.on === undefined).slice(0, 25).map((e) => `  ${e.role} "${e.label}"`).join('\n')}`)
    expect(elements.length, 'no controls: is the screen locked?').toBeGreaterThan(0)
  }, 30_000)
})
