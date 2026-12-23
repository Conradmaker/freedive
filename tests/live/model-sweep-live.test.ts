// Opt-in, live: one planning step per request for many model and effort choices, to find the fastest one that is still
// right. Rounds go forwards and backwards through the choices, so a slow minute does not fall on one of them only.
//   FREEDIVE_SWEEP='cli-codex@gpt-6-luna@low,cli-codex@gpt-6.2-sol@low,cli-claude@haiku' \
//   FREEDIVE_SWEEP_ROUNDS=2 FREEDIVE_LIVE_FRAME=/path/to/1280.jpg npx vitest run --reporter=verbose tests/live/model-sweep-live.test.ts
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Action } from '../../src/shared/actions'
import { LivePlan } from '../../src/main/core/action-stream'
import { buildSystemPrompt, buildTurnUserPrompt } from '../../src/main/core/prompt'
import { createProvider } from '../../src/main/providers/registry'
import { drainAcpAgent } from '../../src/main/providers/cli/acp-agents'
import { drainAntigravityAcp } from '../../src/main/providers/cli/antigravity-acp'
import { drainClaudeResident } from '../../src/main/providers/cli/claude-resident'
import { CodexCliProvider } from '../../src/main/providers/cli/codex'
import { drainCodexAppServer } from '../../src/main/providers/cli/codex-app-server'
import { drainCliPool } from '../../src/main/providers/cli/cli-pool'
import { SETTINGS_ELEMENTS, SETTINGS_REQUESTS, hitsElement } from '../fixtures/settings-screen'

const choices = (process.env['FREEDIVE_SWEEP'] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const ROUNDS = Number(process.env['FREEDIVE_SWEEP_ROUNDS'] ?? 1)
const framePath = process.env['FREEDIVE_LIVE_FRAME']

const clicked = (actions: readonly Action[]): number[] =>
  actions.flatMap((a) => (a.type === 'click' ? [SETTINGS_ELEMENTS.find((el) => el.id !== undefined && hitsElement([a], el.id))?.id ?? -1] : []))
/** The frame is dark already, so pressing Dark again and saying so are both right. Plain clicks, then the kinds a small model gets wrong: a meaning, two things at once, a question, typing, nothing to press. */
const REQUESTS: Array<{ text: string; right: (actions: readonly Action[], say: string) => boolean }> = [
  ...SETTINGS_REQUESTS.map(({ text, element }) => ({ text, right: (actions: readonly Action[]) => hitsElement(actions, element) })),
  { text: '눈이 부셔, 어둡게 해 줘', right: (actions, say) => clicked(actions)[0] === 10 || (clicked(actions).length === 0 && /이미|already/i.test(say + JSON.stringify(actions))) },
  { text: 'make it dark and slow the actions down as much as possible', right: (actions) => ['12', '10,12'].includes(clicked(actions).slice(0, 2).join()) },
  { text: '지금 동작 속도 뭘로 돼 있어?', right: (actions, say) => clicked(actions).length === 0 && /balanced|균형|밸런스/i.test(say + JSON.stringify(actions)) },
  { text: 'tell it to always answer in short sentences, in the custom instructions', right: (actions) => actions.some((a) => a.type === 'type' && /short/i.test(a.text)) },
  { text: '움직이는 효과 좀 줄여 줘', right: (actions) => clicked(actions)[0] === 17 }
]

const pct = (values: number[], p: number): number => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))] ?? NaN
interface Row {
  first: number[]
  total: number[]
  right: number
  asked: number
  missed: string[]
}
/** Printed as soon as a choice is through, so a run that is stopped keeps what it paid for. */
const report = (choice: string, row: Row): void => {
  console.log(`SWEEP ${choice.padEnd(44)} right ${row.right}/${row.asked} | first action p50 ${pct(row.first, 0.5)} p90 ${pct(row.first, 0.9)} | whole reply p50 ${pct(row.total, 0.5)} p90 ${pct(row.total, 0.9)}`)
  for (const line of row.missed) console.log(`  MISS ${line}`)
}
const drain = (): void => {
  drainAntigravityAcp()
  drainClaudeResident()
  drainCodexAppServer()
  drainCliPool()
  drainAcpAgent()
}

describe.skipIf(choices.length === 0 || !framePath)('model and effort choices on the same steps (live)', () => {
  it('sweep', async () => {
    const frame = { mimeType: 'image/jpeg' as const, dataBase64: readFileSync(framePath!).toString('base64'), width: 1280, height: 800 }
    const results = new Map<string, Row>()
    for (let round = 0; round < ROUNDS; round++) {
      for (const choice of round % 2 === 0 ? choices : [...choices].reverse()) {
        const [providerId, model, effort, serviceTier] = choice.split('@') as [string, string?, string?, string?]
        const row = results.get(choice) ?? { first: [], total: [], right: 0, asked: 0, missed: [] }
        results.set(choice, row)
        drain()
        // A fourth part "plain" on Codex: the plan as text instead of a schema (Claude's default).
        const plain = { ...(model ? { model } : {}), ...(effort ? { effort } : {}), plainPlan: true }
        const provider = serviceTier === 'plain' ? new CodexCliProvider(plain) : createProvider({ config: { providerId, ...(model ? { model } : {}), ...(effort ? { effort } : {}), ...(serviceTier ? { serviceTier } : {}) } })
        provider.warm?.()
        await new Promise((resolve) => setTimeout(resolve, 7_000))
        for (const [index, request] of REQUESTS.entries()) {
          const input = { userText: request.text, activeApp: { name: 'Freedive', title: 'Settings' }, guard: true, excludedApps: [], mode: 'drive' as const, approvalMode: 'full-access' as const, platform: process.platform, uiElements: SETTINGS_ELEMENTS }
          const systemPrompt = buildSystemPrompt(input)
          const userPrompt = buildTurnUserPrompt(input)
          const started = Date.now()
          let first: number | undefined
          const live = new LivePlan()
          void live.started.then(() => (first ??= Date.now() - started))
          row.asked += 1
          try {
            const reply = await provider.plan({ sessionId: 'sweep', turnId: `${round}-${index}`, prompt: `${systemPrompt}\n\n${userPrompt}`, systemPrompt, userPrompt, frame, signal: AbortSignal.timeout(45_000), onText: (delta) => live.push(delta) })
            const total = Date.now() - started
            row.total.push(total)
            row.first.push(first ?? total)
            const say = (reply as { say?: string; text?: string }).say ?? (reply as { text?: string }).text ?? ''
            if (request.right(reply.actions, say)) row.right += 1
            else row.missed.push(`"${request.text}" -> ${JSON.stringify(reply.actions).slice(0, 160)} ${say.slice(0, 80)}`)
          } catch (error) {
            row.missed.push(`"${request.text}" failed: ${String(error).slice(0, 160)}`)
            if (row.total.length === 0 && index >= 1) break
          }
        }
        if (round === ROUNDS - 1) report(choice, row)
      }
    }
    drain()
    expect(results.size).toBe(choices.length)
  }, 3_000_000)
})
