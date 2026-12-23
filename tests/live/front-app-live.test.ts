// Opt-in, live: how long an app Freedive opens takes to come to the front, seen the way the next step sees it
// (the real macOS driver's `open-app`, then its live front-app probe and control list). Measures the wait
// TASK-54 added after "open X and …" and between workflow steps, and that the resident AX helper follows the
// switch (it used to keep the first front app for its whole life). Opens only Calculator and quits it after.
//   FREEDIVE_LIVE_FRONT=1 pnpm vitest run tests/live/front-app-live.test.ts
import { execFileSync } from 'node:child_process'
import { afterAll, describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { Provider } from '@shared/provider'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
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

  it('"open Calculator and type 2+2": typing waits for Calculator, with no model (typing only recorded)', async () => {
    const real = new MacOsDriver(new MacOsAxClient(binary as string))
    const rows: string[] = []
    for (const round of ['cold', 'warm']) {
      if (round === 'cold' && running('Calculator')) execFileSync('/usr/bin/pkill', ['-x', 'Calculator'])
      execFileSync('/usr/bin/open', ['-a', 'Finder'])
      await new Promise((r) => setTimeout(r, 800))
      await real.refreshActiveApp()
      const log: string[] = []
      let typedAt = 0
      const settings: FreediveSettings = { ...DEFAULT_SETTINGS, mode: 'drive', providerId: 'none', approvalMode: 'full-access', actionSpeed: 'fast', localCommands: true, ttsEnabled: false, excludedApps: [] }
      const noModel = { descriptor: { id: 'none', label: 'none', kind: 'turn', transport: 'offline', description: '', capabilities: {} }, plan: async () => { throw new Error('the model was asked') } } as unknown as Provider
      const orchestrator = new Orchestrator({
        platform: {
          driver: {
            id: 'half-real',
            async execute(action: Action, ctx) {
              if (action.type === 'open-app') return real.execute(action, ctx)
              typedAt = performance.now()
              log.push(`${action.type} in ${(await real.refreshActiveApp())?.name}`)
              return { ok: true, detail: 'recorded' }
            },
            async releaseKeys() {}
          },
          activeApp: () => real.activeApp(),
          refreshActiveApp: () => real.refreshActiveApp(),
          resolveApp: (query: string) => real.resolveApp(query),
          isSecureFieldFocused: () => false
        },
        frames: { snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: 'AAAA', width: 1440, height: 900, display, capturedAt: Date.now() }) },
        getProvider: () => noModel,
        settings: () => settings,
        emit: () => undefined,
        maxSteps: 2
      })
      quit = true
      const started = performance.now()
      await orchestrator.sendText('open Calculator and type 2+2')
      rows.push(`${round}: ${log.join(', ')} after ${(typedAt - started).toFixed(0)} ms`)
      console.log(rows.at(-1))
      expect(log).toHaveLength(1)
      expect(log[0]).not.toMatch(/Finder|파인더/)
    }
    real.dispose()
  }, 40_000)

  it('model plans [open-app Calculator, type 2+2]: its typing waits for Calculator too (typing only recorded)', async () => {
    const real = new MacOsDriver(new MacOsAxClient(binary as string))
    for (const round of ['cold', 'warm']) {
      if (round === 'cold' && running('Calculator')) execFileSync('/usr/bin/pkill', ['-x', 'Calculator'])
      execFileSync('/usr/bin/open', ['-a', 'Finder'])
      await new Promise((r) => setTimeout(r, 800))
      await real.refreshActiveApp()
      const log: string[] = []
      let typedAt = 0
      let shot = 0
      const settings: FreediveSettings = { ...DEFAULT_SETTINGS, mode: 'drive', providerId: 'scripted', approvalMode: 'full-access', actionSpeed: 'fast', localCommands: false, ttsEnabled: false, excludedApps: [] }
      let calls = 0
      const scripted = {
        descriptor: { id: 'scripted', label: 'scripted', kind: 'turn', transport: 'offline', description: '', capabilities: {} },
        plan: async () => ({
          providerId: 'scripted',
          actions: (calls += 1) === 1 ? [{ type: 'open-app', app: 'Calculator' }, { type: 'type', text: '2+2' }, { type: 'done', summary: 'typed' }] : [{ type: 'done', summary: 'ok' }]
        })
      } as unknown as Provider
      const orchestrator: Orchestrator = new Orchestrator({
        platform: {
          driver: {
            id: 'half-real',
            async execute(action: Action, ctx) {
              if (action.type === 'open-app') return real.execute(action, ctx)
              if (action.type === 'type') {
                typedAt = performance.now()
                log.push(`type in ${(await real.refreshActiveApp())?.name}`)
              }
              return { ok: true, detail: 'recorded' }
            },
            async releaseKeys() {}
          },
          activeApp: () => real.activeApp(),
          refreshActiveApp: () => real.refreshActiveApp(),
          resolveApp: (query: string) => real.resolveApp(query),
          isSecureFieldFocused: () => false
        },
        // The window being drawn changes the screen at once: the pixel check alone would let the typing go.
        frames: {
          snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `f${(shot += 1)}`, width: 1440, height: 900, display, capturedAt: Date.now() }),
          diffFrames: async () => ({ score: 10, changedRatio: 0.2 })
        },
        getProvider: () => scripted,
        settings: () => settings,
        emit: (event) => {
          if (event.type === 'approval.request') queueMicrotask(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: true }))
        },
        maxSteps: 2
      })
      quit = true
      const started = performance.now()
      await orchestrator.sendText('add two and two in the calculator')
      console.log(`model path, ${round}: ${log.join(', ')} after ${(typedAt - started).toFixed(0)} ms`)
      expect(log).toHaveLength(1)
      expect(log[0]).not.toMatch(/Finder|파인더/)
    }
    real.dispose()
  }, 40_000)
})
