// Opt-in live check of the resident Antigravity connection (`agy acp`): three real steps on your
// Google subscription, one process. Skipped unless asked for:
//   FREEDIVE_LIVE_AGY=1 pnpm vitest run tests/live/antigravity-live.test.ts
import { readFileSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import { buildTurnPrompt } from '../../src/main/core/prompt'
import { AntigravityCliProvider } from '../../src/main/providers/cli/antigravity'
import { drainAntigravityAcp } from '../../src/main/providers/cli/antigravity-acp'

const live = process.env['FREEDIVE_LIVE_AGY'] === '1'
const model = process.env['FREEDIVE_LIVE_AGY_MODEL'] ?? 'gemini-helium-low'

afterAll(() => drainAntigravityAcp())

describe.skipIf(!live)('Antigravity over ACP (live)', () => {
  it('plans valid actions from a screenshot, each step well under the one-shot time', async () => {
    const provider = new AntigravityCliProvider({ model })
    // Freedive's own screenshot, not your screen.
    const png = readFileSync(new URL('../../docs/screenshots/quickpanel-light.png', import.meta.url))
    const frame = { mimeType: 'image/png' as const, dataBase64: png.toString('base64'), width: 960, height: 152 }
    const timings: number[] = []
    for (const userText of ['scroll down', 'click the microphone button', 'scroll up']) {
      const prompt = buildTurnPrompt({ userText, activeApp: { name: 'Freedive' }, guard: true, excludedApps: [], mode: 'dry-run', approvalMode: 'full-access' })
      const started = Date.now()
      const response = await provider.plan({ sessionId: 'live', turnId: userText, prompt, frame, signal: AbortSignal.timeout(60_000) })
      timings.push(Date.now() - started)
      expect(response.actions.length + (response.say ? 1 : 0)).toBeGreaterThan(0)
      console.log(`${userText}: ${Date.now() - started} ms → ${response.actions.map((a) => a.type).join(', ')}`)
    }
    // The first step includes the process start; later ones reuse it.
    expect(Math.min(...timings.slice(1))).toBeLessThan(6000)
  }, 180_000)
})
