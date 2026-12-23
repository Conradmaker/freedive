// Opt-in: reads a real System Settings window through the same AX helper the app uses, then asks word pick
// (no clicks are made). FREEDIVE_LIVE_AX=1 pnpm vitest run tests/live/ax-real-window.test.ts
// While the screen is locked macOS hides every window from accessibility (each app lists only its menu bar).
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { axHelperBinary, MacOsAxClient } from '../../src/main/platform/macos-ax'
import { wordPick } from '../../src/main/core/word-pick'

const live = process.env['FREEDIVE_LIVE_AX'] === '1' && process.platform === 'darwin'
const binary = axHelperBinary()
const ax = binary ? new MacOsAxClient(binary) : undefined
// Every display (a wide screen puts System Settings' pane past x = 3000); the app passes the real one.
const BOUNDS = { x: -20000, y: -20000, width: 40000, height: 40000 }
let opened = false
afterAll(() => {
  if (opened) execFileSync('/usr/bin/pkill', ['-x', 'System Settings'])
})

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe.skipIf(!live || !ax)('a real window through the AX helper (live)', () => {
  it('reads the on/off state of a real switch, checkbox and radios', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'freedive-toggles-'))
    const binary = join(dir, 'toggles')
    execFileSync('/usr/bin/swiftc', ['-O', new URL('../fixtures/toggle-window.swift', import.meta.url).pathname, '-o', binary])
    const child = spawn(binary, [], { stdio: 'ignore' })
    try {
      let elements: NonNullable<Awaited<ReturnType<MacOsAxClient['query']>>>['elements'] = []
      for (let i = 0; i < 15 && elements.length < 5; i++) {
        await pause(300)
        elements = (await ax!.query(BOUNDS, { pid: child.pid! }))?.elements ?? []
      }
      const state = (label: string) => elements.find((e) => e.label === label)?.on
      expect(elements.length, 'no controls: is the screen locked?').toBeGreaterThanOrEqual(5)
      expect([state('Wi-Fi'), state('Show in menu bar'), state('Light'), state('Dark')]).toEqual([true, false, false, true])
      // What word pick then does with them: already on, a click to turn on, and a click on an off radio.
      expect(wordPick('turn on wi-fi', elements)?.already).toBe(true)
      expect(wordPick('turn on show in menu bar', elements)?.element.label).toBe('Show in menu bar')
      expect(wordPick('switch to light', elements)?.element.label).toBe('Light')
    } finally {
      child.kill()
    }
  }, 60_000)

  it('lists the Desktop & Dock pane with switch states', async () => {
    // Quit it afterwards only when this test opened it.
    const wasRunning = (() => {
      try {
        execFileSync('/usr/bin/pgrep', ['-x', 'System Settings'])
        return true
      } catch {
        return false
      }
    })()
    execFileSync('/usr/bin/open', ['x-apple.systempreferences:com.apple.Desktop-Settings.extension'])
    opened = !wasRunning
    let elements: NonNullable<Awaited<ReturnType<MacOsAxClient['query']>>>['elements'] = []
    // The pane fills in after the sidebar: wait for its switches.
    for (let i = 0; i < 20 && !elements.some((e) => e.on !== undefined); i++) {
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
    // The sidebar's rows and the pane's switches (SwiftUI: named by a linked text, state in AXValue).
    expect(roles.get('Row') ?? 0).toBeGreaterThan(5)
    expect(toggles.length).toBeGreaterThan(3)
  }, 30_000)
})
