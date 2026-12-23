// Opt-in, live: from the end of speech to the first action, through the real Orchestrator and a real brain,
// on Freedive's own Settings screenshot and its controls. The driver is simulated: nothing is clicked.
// Scenarios follow Freefall's speed bench (BENCHMARKS.md: click, scroll, answer, type); Freefall publishes
// a model click at ~2.0–2.5 s (p50) from the end of speech with a 1.2 s model.
//   FREEDIVE_LIVE_E2E=cli-antigravity,cli-codex,cli-claude pnpm vitest run tests/live/e2e-speed-live.test.ts
//   FREEDIVE_LIVE_TEXT_FIRST=1|0 forces the first step without or with the screenshot (default: the brain's own setting).
// Speech to text (~0.09 s, Apple on-device) and the end-of-speech wait (0.12–0.26 s for a closed Korean
// request, 0.9 s for an open English one) come before the clock starts here.
import { readFileSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import type { Provider } from '@shared/provider'
import { Orchestrator, type InputDriver } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import { createProvider } from '../../src/main/providers/registry'
import { CodexCliProvider } from '../../src/main/providers/cli/codex'
import { drainAcpAgent } from '../../src/main/providers/cli/acp-agents'
import { drainAntigravityAcp } from '../../src/main/providers/cli/antigravity-acp'
import { drainClaudeResident } from '../../src/main/providers/cli/claude-resident'
import { drainCodexAppServer } from '../../src/main/providers/cli/codex-app-server'
import { drainCliPool } from '../../src/main/providers/cli/cli-pool'
import { SETTINGS_ELEMENTS } from '../fixtures/settings-screen'

const brains = (process.env['FREEDIVE_LIVE_E2E'] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const ROUNDS = Number(process.env['FREEDIVE_LIVE_E2E_ROUNDS'] ?? 3)
const models: Record<string, string | undefined> = {
  'cli-antigravity': process.env['FREEDIVE_LIVE_AGY_MODEL'] ?? 'gemini-helium-low',
  'cli-claude': process.env['FREEDIVE_LIVE_CLAUDE_MODEL'],
  'cli-codex': process.env['FREEDIVE_LIVE_CODEX_MODEL']
}
const DISPLAY: DisplaySnapshot = {
  id: 1,
  name: 'Main',
  bounds: { x: 0, y: 0, width: 1280, height: 800 },
  workArea: { x: 0, y: 0, width: 1280, height: 800 },
  scaleFactor: 2,
  primary: true
}
// The Settings controls in screen pixels (the fixture is on a 0–1000 grid).
const ELEMENTS = SETTINGS_ELEMENTS.map((e) => ({ role: e.role, label: e.label, x: (e.x * 1280) / 1000, y: (e.y * 800) / 1000 }))
const near = (action: Action | undefined, label: string): boolean => {
  const target = ELEMENTS.find((e) => e.label === label)
  if (!target || !action || !('x' in action) || typeof action.x !== 'number' || typeof action.y !== 'number') return false
  return Math.abs(action.x - target.x) < 40 && Math.abs(action.y - target.y) < 25
}

type Scenario = { name: string; said: string; check: (actions: Action[], events: EngineEvent[]) => boolean }
const SCENARIOS: Scenario[] = [
  { name: 'scroll (local)', said: 'scroll down', check: (a) => a[0]?.type === 'scroll' },
  { name: 'click (word pick)', said: 'open the safety settings', check: (a) => near(a[0], 'Safety') },
  // The screenshot is in the dark theme already: "the lighter look" needs a click.
  { name: 'click (model)', said: 'use the lighter look', check: (a) => near(a[0], 'Light') },
  { name: 'click (model, ko)', said: '움직임 효과 줄여줘', check: (a) => near(a[0], 'Reduce motion') },
  { name: 'answer', said: 'what does the pacing option change?', check: (a, e) => a.every((x) => x.type === 'done') && e.some((x) => x.type === 'session.done') },
  { name: 'type', said: 'write be brief in the custom instructions', check: (a) => a.some((x) => x.type === 'type') }
]

// FREEDIVE_LIVE_FRAME_AFTER: the same screen encoded again, a comma-separated list. Each click or keystroke moves
// to the next one, so the check after it sees a change the way a real screen would (identical bytes read as
// "nothing happened").
function frameBase64(path = process.env['FREEDIVE_LIVE_FRAME']): { mimeType: 'image/jpeg' | 'image/png'; data: string; width: number; height: number } {
  if (path) return { mimeType: 'image/jpeg', data: readFileSync(path).toString('base64'), width: 1280, height: 800 }
  const png = readFileSync(new URL('../../docs/screenshots/settings-dark-1440.png', import.meta.url))
  return { mimeType: 'image/png', data: png.toString('base64'), width: 2880, height: 1800 }
}

afterAll(() => {
  drainAntigravityAcp()
  drainClaudeResident()
  drainCodexAppServer()
  drainCliPool()
  drainAcpAgent()
})

const pct = (xs: number[], p: number): number | undefined => {
  if (xs.length === 0) return undefined
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]
}

describe.skipIf(brains.length === 0)('end of speech to first action, real brain (live)', () => {
  for (const providerId of brains) {
    it(`${providerId}`, async () => {
      const tier = process.env['FREEDIVE_LIVE_CODEX_TIER']
      const real =
        providerId === 'cli-codex' && tier
          ? new CodexCliProvider({ model: models[providerId], serviceTier: tier })
          : createProvider({ config: { providerId, model: models[providerId] } })
      let calls = 0
      // When the first brain call left and when its first words came back (debug: where the time goes).
      let asked: number | undefined
      let answered: number | undefined
      // FREEDIVE_LIVE_TEXT_FIRST=1|0 plans the first step with or without the screenshot, for any brain.
      const textFirst = process.env['FREEDIVE_LIVE_TEXT_FIRST']
      const provider: Provider = {
        descriptor: textFirst === undefined ? real.descriptor : { ...real.descriptor, textFirst: textFirst === '1' },
        warm: real.warm?.bind(real),
        plan: (req) => {
          calls += 1
          asked ??= Date.now()
          const onText = req.onText
          return real.plan({
            ...req,
            onText: (delta) => {
              answered ??= Date.now()
              onText?.(delta)
            }
          })
        }
      }
      real.warm?.()
      const before = frameBase64()
      const afters = (process.env['FREEDIVE_LIVE_FRAME_AFTER'] ?? '').split(',').filter(Boolean).map((path) => frameBase64(path))
      const settings: FreediveSettings = {
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        providerId,
        approvalMode: 'full-access',
        actionSpeed: 'fast',
        localCommands: true,
        ttsEnabled: false,
        // An ordinary app here (the brain bench does the same), not Freedive excluding itself.
        excludedApps: [],
        ...(models[providerId] ? { model: models[providerId] } : {})
      }
      const rows: string[] = []
      const summary: string[] = []
      // A warm-up turn first (not counted): the app warms its brain at launch and at speech start.
      for (let round = 0; round <= ROUNDS; round++) {
        for (const scenario of SCENARIOS) {
          const executed: Array<{ action: Action; at: number }> = []
          const events: EngineEvent[] = []
          const driver: InputDriver = {
            id: 'live-e2e-driver',
            async execute(action) {
              executed.push({ action, at: Date.now() })
              if (action.type !== 'done') acted += 1
              return { ok: true, detail: 'ok' }
            },
            async releaseKeys() {}
          }
          let acted = 0
          const orchestrator = new Orchestrator({
            platform: {
              driver,
              activeApp: () => ({ name: 'Freedive', title: 'Settings' }),
              isSecureFieldFocused: () => false,
              visibleElements: () => ELEMENTS,
              refreshElements: async () => ELEMENTS,
              // No app is named "safety settings": the request is about the screen.
              resolveApp: () => ({ ok: false as const, reason: 'not-found' as const, candidates: [] })
            },
            frames: {
              snapshot: async () => {
                const shot = acted === 0 || afters.length === 0 ? before : afters[(acted - 1) % afters.length]!
                return {
                  mimeType: shot.mimeType,
                  dataBase64: shot.data,
                  width: shot.width,
                  height: shot.height,
                  display: DISPLAY,
                  capturedAt: Date.now()
                }
              },
              diffFrames: async () => ({ score: 0.25, changedRatio: 0.3, frameScore: 0.25, frameChangedRatio: 0.3 })
            },
            getProvider: () => provider,
            settings: () => settings,
            emit: (event) => events.push(event),
            maxSteps: 2
          })
          calls = 0
          asked = undefined
          answered = undefined
          const started = Date.now()
          await orchestrator.sendText(scenario.said)
          const doneMs = Date.now() - started
          const first = executed.find((e) => e.action.type !== 'done')
          const firstMs = first ? first.at - started : undefined
          const ok = scenario.check(executed.map((e) => e.action), events)
          if (process.env['FREEDIVE_LIVE_E2E_DEBUG'] === '1') {
            const said = events.flatMap((e) => (e.type === 'session.done' ? [`done:${e.summary ?? ''}`] : e.type === 'error' ? [`error:${e.message}`] : []))
            const at = (t: number | undefined): string => (t === undefined ? '-' : String(t - started))
            console.log(`${scenario.name}: asked ${at(asked)} ms, first words ${at(answered)} ms, first action ${firstMs ?? '-'} ms; ${executed.map((e) => JSON.stringify(e.action)).join(' ')} ${said.join(' ')}`)
          }
          if (round === 0) continue
          rows.push(`${scenario.name}|${firstMs ?? '-'}|${doneMs}|${calls}|${ok ? 1 : 0}`)
        }
      }
      for (const scenario of SCENARIOS) {
        const mine = rows.filter((r) => r.startsWith(`${scenario.name}|`)).map((r) => r.split('|'))
        const first = mine.map((r) => Number(r[1])).filter((n) => Number.isFinite(n))
        const done = mine.map((r) => Number(r[2]))
        const okCount = mine.filter((r) => r[4] === '1').length
        const callsAvg = mine.reduce((s, r) => s + Number(r[3]), 0) / Math.max(1, mine.length)
        summary.push(
          `${providerId} | ${scenario.name.padEnd(18)} | first action p50 ${pct(first, 0.5) ?? '-'} ms | done p50 ${pct(done, 0.5)} ms | brain calls ${callsAvg.toFixed(1)} | right ${okCount}/${mine.length}`
        )
      }
      console.log(summary.join('\n'))
      expect(rows.length).toBe(SCENARIOS.length * ROUNDS)
    }, 900_000)
  }
})
