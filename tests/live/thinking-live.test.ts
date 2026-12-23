// Opt-in, live: does the resident Claude think before it writes a plan, and is it quicker told not to?
//   FREEDIVE_LIVE_THINKING=8 npx vitest run --reporter=verbose tests/live/thinking-live.test.ts
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { describe, expect, it } from 'vitest'
import { LivePlan } from '../../src/main/core/action-stream'
import { buildSystemPrompt, buildTurnUserPrompt } from '../../src/main/core/prompt'
import { buildClaudeArgs, buildClaudeInput } from '../../src/main/providers/cli/claude'
import { SETTINGS_ELEMENTS } from '../fixtures/settings-screen'

const ASKS = ['눈이 부셔, 어둡게 해 줘', 'turn on reduce motion', '동작 속도를 제일 느리게 해 줘', 'open the privacy section', '움직이는 효과 좀 줄여 줘', 'make it dark and slow the actions down', '지금 동작 속도 뭘로 돼 있어?', 'go to the shortcuts page'].slice(0, Number(process.env['FREEDIVE_LIVE_THINKING'] ?? 0))
const WAYS: Array<{ name: string; args?: string[]; env?: Record<string, string> }> = [
  { name: 'as now (low)' },
  { name: 'MAX_THINKING_TOKENS=0', env: { MAX_THINKING_TOKENS: '0' } },
  { name: 'alwaysThinkingEnabled off', args: ['--settings', '{"alwaysThinkingEnabled":false}'] }
]
const mid = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? NaN

describe.skipIf(ASKS.length === 0)('Claude with and without thinking (live)', () => {
  it('compares', async () => {
    const promptFor = (text: string): string => {
      const input = { userText: text, activeApp: { name: 'Freedive', title: 'Settings' }, guard: true, excludedApps: [], mode: 'drive' as const, approvalMode: 'full-access' as const, platform: process.platform, uiElements: SETTINGS_ELEMENTS }
      return `${buildSystemPrompt(input)}\n\n${buildTurnUserPrompt(input)}`
    }
    const runs = WAYS.map((way) => {
      const child = spawn('claude', [...buildClaudeArgs({}), ...(way.args ?? [])], { env: { ...process.env, ...way.env }, stdio: ['pipe', 'pipe', 'ignore'], cwd: '/private/tmp' })
      return { ...way, child, lines: createInterface({ input: child.stdout }), first: [] as number[], thought: 0, thinkMs: [] as number[] }
    })
    const ask = (run: (typeof runs)[number], text: string): Promise<void> =>
      new Promise((resolve) => {
        const started = Date.now()
        const live = new LivePlan()
        let thinking = 0
        void live.started.then(() => run.first.push(Date.now() - started))
        const onLine = (line: string): void => {
          const event = JSON.parse(line) as { type?: string; event?: { type?: string; content_block?: { type?: string }; delta?: { type?: string; text?: string } } }
          if (event.event?.content_block?.type === 'thinking') thinking = Date.now()
          if (event.event?.type === 'content_block_stop' && thinking > 0) {
            run.thought++
            run.thinkMs.push(Date.now() - thinking)
            thinking = 0
          }
          if (event.event?.delta?.type === 'text_delta') live.push(event.event.delta.text ?? '')
          if (event.type === 'result') {
            run.lines.off('line', onLine)
            resolve()
          }
        }
        run.lines.on('line', onLine)
        run.child.stdin.write(buildClaudeInput(promptFor(text)))
      })
    try {
      // The first message opens the session; it is not counted.
      for (const run of runs) {
        await ask(run, ASKS[0]!)
        run.first.length = 0
        run.thought = 0
        run.thinkMs.length = 0
      }
      for (const [index, text] of ASKS.slice(1).entries()) for (const run of index % 2 ? [...runs].reverse() : runs) await ask(run, text)
      for (const run of runs) console.log(`THINK ${run.name.padEnd(28)} first action p50 ${mid(run.first)} ms (${run.first.join(', ')}) | thought ${run.thought}/${ASKS.length - 1}${run.thinkMs.length ? `, ${mid(run.thinkMs)} ms each` : ''}`)
      expect(runs[0]!.first.length).toBeGreaterThan(0)
    } finally {
      for (const run of runs) run.child.kill()
    }
  }, 240_000)
})
