// Opt-in live comparison of the subscription brains on the same five spoken requests, with the frame and
// numbered controls the orchestrator would send (Freedive's own Settings screenshot, not your screen).
// Spends ~5 real requests per brain. Skipped unless asked for:
//   FREEDIVE_LIVE_BRAINS=cli-claude,cli-codex,cli-antigravity pnpm vitest run tests/live/brains-live.test.ts
// Optional: FREEDIVE_LIVE_FRAME=/path/to.jpg (a 1280-wide JPEG of docs/screenshots/settings-dark-1440.png).
import { readFileSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import type { Action } from '../../src/shared/actions'
import type { FramePayload } from '../../src/shared/provider'
import { LivePlan } from '../../src/main/core/action-stream'
import { buildSystemPrompt, buildTurnUserPrompt, type UiElementGrounding } from '../../src/main/core/prompt'
import { createProvider } from '../../src/main/providers/registry'
import { drainAcpAgent } from '../../src/main/providers/cli/acp-agents'
import { drainAntigravityAcp } from '../../src/main/providers/cli/antigravity-acp'
import { drainClaudeResident } from '../../src/main/providers/cli/claude-resident'
import { drainCodexAppServer } from '../../src/main/providers/cli/codex-app-server'
import { CodexCliProvider } from '../../src/main/providers/cli/codex'
import { drainCliPool } from '../../src/main/providers/cli/cli-pool'

const brains = (process.env['FREEDIVE_LIVE_BRAINS'] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const models: Record<string, string | undefined> = {
  'cli-antigravity': process.env['FREEDIVE_LIVE_AGY_MODEL'] ?? 'gemini-helium-low',
  'cli-claude': process.env['FREEDIVE_LIVE_CLAUDE_MODEL'],
  'cli-codex': process.env['FREEDIVE_LIVE_CODEX_MODEL']
}

// Settings › General, normalized to [0, 1000] (docs/screenshots/settings-dark-1440.png).
export const SETTINGS_ELEMENTS: UiElementGrounding[] = [
  { id: 1, role: 'button', label: 'Settings', x: 17, y: 54 },
  { id: 2, role: 'row', label: 'General', x: 48, y: 130 },
  { id: 3, role: 'row', label: 'Language', x: 53, y: 165 },
  { id: 4, role: 'row', label: 'Voice & speech', x: 65, y: 199 },
  { id: 5, role: 'row', label: 'Safety', x: 45, y: 286 },
  { id: 6, role: 'row', label: 'Privacy & capture', x: 69, y: 320 },
  { id: 7, role: 'row', label: 'Shortcuts', x: 52, y: 354 },
  { id: 8, role: 'row', label: 'Advanced', x: 53, y: 389 },
  { id: 9, role: 'radio', label: 'Light', x: 678, y: 182 },
  { id: 10, role: 'radio', label: 'Dark', x: 725, y: 182 },
  { id: 11, role: 'radio', label: 'System', x: 777, y: 182 },
  { id: 12, role: 'radio', label: 'Deliberate', x: 698, y: 256 },
  { id: 13, role: 'radio', label: 'Balanced', x: 750, y: 256 },
  { id: 14, role: 'radio', label: 'Fast', x: 791, y: 256 },
  { id: 15, role: 'switch', label: 'Keep focus in Freedive', x: 796, y: 329 },
  { id: 16, role: 'radio', label: 'System setting', x: 638, y: 403 },
  { id: 17, role: 'radio', label: 'Reduce motion', x: 712, y: 403 },
  { id: 18, role: 'radio', label: 'Full motion', x: 777, y: 403 },
  { id: 19, role: 'text field', label: 'Custom instructions', x: 576, y: 532 },
  { id: 20, role: 'button', label: 'New memory', x: 389, y: 837 },
  { id: 21, role: 'button', label: 'Reset memory', x: 772, y: 887 }
]

export const SETTINGS_REQUESTS: Array<{ text: string; element: number }> = [
  { text: 'switch to the light theme', element: 9 },
  { text: 'open the safety settings', element: 5 },
  { text: 'set action pacing to fast', element: 14 },
  { text: 'turn off keep focus in Freedive', element: 15 },
  { text: '고급 설정 열어줘', element: 8 }
]

/** Did the plan hit the expected control first (by number, or by a point within 30/1000 of it)? */
export function hitsElement(actions: readonly Action[], expected: number): boolean {
  const target = SETTINGS_ELEMENTS.find((el) => el.id === expected)!
  const first = actions.find((a) => a.type === 'click' || a.type === 'double-click')
  if (!first) return false
  const click = first as Action & { element?: number; x?: number; y?: number }
  if (typeof click.element === 'number') return click.element === expected
  if (typeof click.x === 'number' && typeof click.y === 'number') {
    return Math.hypot(click.x - target.x, click.y - target.y) <= 30
  }
  return false
}

function frame(): FramePayload {
  const path = process.env['FREEDIVE_LIVE_FRAME']
  if (path) return { mimeType: 'image/jpeg', dataBase64: readFileSync(path).toString('base64'), width: 1280, height: 800 }
  const png = readFileSync(new URL('../../docs/screenshots/settings-dark-1440.png', import.meta.url))
  return { mimeType: 'image/png', dataBase64: png.toString('base64'), width: 2880, height: 1800 }
}

afterAll(() => {
  drainAntigravityAcp()
  drainClaudeResident()
  drainCodexAppServer()
  drainCliPool()
  drainAcpAgent()
})

describe.skipIf(brains.length === 0)('subscription brains on the same requests (live)', () => {
  for (const providerId of brains) {
    it(`${providerId}: time to plan and first-click accuracy`, async () => {
      const tier = process.env['FREEDIVE_LIVE_CODEX_TIER']
      const provider =
        providerId === 'cli-codex' && tier
          ? new CodexCliProvider({ model: models[providerId], serviceTier: tier })
          : createProvider({ config: { providerId, model: models[providerId] } })
      provider.warm?.()
      const shot = frame()
      const rows: string[] = []
      let hits = 0
      const warmTimes: number[] = []
      for (const [index, request] of SETTINGS_REQUESTS.entries()) {
        const input = {
          userText: request.text,
          activeApp: { name: 'Freedive', title: 'Settings' },
          guard: true,
          excludedApps: [],
          mode: 'drive' as const,
          approvalMode: 'full-access' as const,
          platform: process.platform,
          uiElements: SETTINGS_ELEMENTS
        }
        const systemPrompt = buildSystemPrompt(input)
        const userPrompt = buildTurnUserPrompt(input)
        const started = Date.now()
        let firstText: number | undefined
        let firstAction: number | undefined
        const live = new LivePlan()
        void live.started.then(() => {
          firstAction ??= Date.now() - started
        })
        const response = await provider.plan({
          sessionId: 'live-brains',
          turnId: `${providerId}-${index}`,
          prompt: `${systemPrompt}\n\n${userPrompt}`,
          systemPrompt,
          userPrompt,
          frame: shot,
          signal: AbortSignal.timeout(90_000),
          onText: (delta) => {
            firstText ??= Date.now() - started
            live.push(delta)
          }
        })
        const ms = Date.now() - started
        if (index > 0) warmTimes.push(ms)
        const hit = hitsElement(response.actions, request.element)
        if (hit) hits += 1
        rows.push(
          `${providerId} | ${request.text} | ${ms} ms${firstText !== undefined ? ` (first text ${firstText} ms` : ' ('}${firstAction !== undefined ? `, first action ${firstAction} ms)` : ', no streamed action)'} | ${hit ? 'HIT' : 'miss'} | ${response.actions
            .map((a) => `${a.type}${'element' in a && a.element !== undefined ? `#${String(a.element)}` : ''}`)
            .join(',')}`
        )
      }
      warmTimes.sort((a, b) => a - b)
      const median = warmTimes[Math.floor(warmTimes.length / 2)]
      console.log(`${rows.join('\n')}\n${providerId}: ${hits}/${SETTINGS_REQUESTS.length} hits, warm median ${median} ms`)
      expect(rows.length).toBe(SETTINGS_REQUESTS.length)
    }, 600_000)
  }
})
