// Opt-in live comparison of the subscription brains on the same five spoken requests, with the frame and
// numbered controls the orchestrator would send (Freedive's own Settings screenshot, not your screen).
// Spends ~5 real requests per brain. Skipped unless asked for:
//   FREEDIVE_LIVE_BRAINS=cli-claude,cli-codex,cli-antigravity pnpm vitest run tests/live/brains-live.test.ts
// Optional: FREEDIVE_LIVE_FRAME=/path/to.jpg (a 1280-wide JPEG of docs/screenshots/settings-dark-1440.png).
import { readFileSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import type { FramePayload } from '../../src/shared/provider'
import { LivePlan } from '../../src/main/core/action-stream'
import { buildSystemPrompt, buildTurnUserPrompt } from '../../src/main/core/prompt'
import { SETTINGS_ELEMENTS, SETTINGS_REQUESTS, hitsElement } from '../fixtures/settings-screen'
import type { UiElementGrounding } from '../../src/main/core/prompt'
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

// FREEDIVE_LIVE_HEAVY=1: a real session's weight, 80 listed controls and 6 earlier turns (the prompt's limits).
const heavy = process.env['FREEDIVE_LIVE_HEAVY'] === '1'
const MENU = ['Apple', 'Freedive', 'File', 'Edit', 'View', 'Window', 'Help', 'Wi-Fi', 'Battery', 'Control Center', 'Spotlight', 'Clock']
const PADDED: UiElementGrounding[] = heavy
  ? [
      ...SETTINGS_ELEMENTS,
      ...Array.from({ length: 80 - SETTINGS_ELEMENTS.length }, (_, i) => ({
        id: SETTINGS_ELEMENTS.length + 1 + i,
        role: i < MENU.length ? 'menubaritem' : 'statictext',
        label: i < MENU.length ? MENU[i]! : `Help text line ${i - MENU.length + 1}`,
        x: i < MENU.length ? 20 + i * 60 : 600 + (i % 3) * 120,
        y: i < MENU.length ? 8 : 560 + Math.floor(i / 3) * 14
      }))
    ]
  : SETTINGS_ELEMENTS
const HISTORY = heavy
  ? [
      { role: 'user', text: 'open freedive settings' },
      { role: 'assistant', text: 'Opened Settings.' },
      { role: 'user', text: 'what does action pacing do' },
      { role: 'assistant', text: 'It sets how quickly Freedive moves between actions.' },
      { role: 'user', text: 'ok show me the voice settings' },
      { role: 'assistant', text: 'Circled Voice & speech in the sidebar.' }
    ]
  : undefined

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
          uiElements: PADDED,
          ...(HISTORY ? { history: HISTORY } : {})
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
          // FREEDIVE_LIVE_NO_IMAGE=1: the numbered list alone (TASK-46: as accurate for clicks, faster on Gemini).
          ...(process.env['FREEDIVE_LIVE_NO_IMAGE'] === '1' ? {} : { frame: shot }),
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
      console.log(`${rows.join('\n')}\n${providerId}${heavy ? ' (heavy)' : ''}: ${hits}/${SETTINGS_REQUESTS.length} hits, warm median ${median} ms`)
      expect(rows.length).toBe(SETTINGS_REQUESTS.length)
    }, 600_000)
  }
})
