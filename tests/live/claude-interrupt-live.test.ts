// Opt-in, live: a stopped Claude step keeps its warm process (claude-resident.ts interrupts the turn instead of
// ending the process). With Freedive's own arguments (structured output, partial messages), a step is stopped at
// its first streamed words; the next step must answer on the same process, about as fast as a warm step.
//   FREEDIVE_LIVE_CLAUDE_INTERRUPT=1 pnpm vitest run tests/live/claude-interrupt-live.test.ts
import { afterAll, describe, expect, it } from 'vitest'
import { buildClaudeArgs, buildClaudeInput } from '../../src/main/providers/cli/claude'
import { claudeResident, drainClaudeResident } from '../../src/main/providers/cli/claude-resident'

const live = process.env['FREEDIVE_LIVE_CLAUDE_INTERRUPT'] === '1'
afterAll(() => drainClaudeResident())

describe.skipIf(!live)('Claude step interrupt (live)', () => {
  it('stops a step at its first words and answers the next one on the same warm process', async () => {
    const client = claudeResident({ binary: 'claude', args: buildClaudeArgs({}), primerLine: (text) => buildClaudeInput(text).trimEnd() })
    client.warm()
    // Let the primer finish (first message on a process: ~5 s).
    await new Promise((resolve) => setTimeout(resolve, 9000))
    const line = (text: string) => buildClaudeInput(text).trimEnd()
    const stop = new AbortController()
    const t0 = Date.now()
    let firstAt: number | undefined
    const stopped = client.step({
      line: line('Plan a click on the Light button at x=100 y=100, and in "say" count from 1 to 200 in words first.'),
      signal: stop.signal,
      timeoutMs: 60_000,
      onLine: (text) => {
        if (firstAt === undefined && text.includes('"stream_event"')) {
          firstAt = Date.now()
          stop.abort()
        }
      }
    })
    await expect(stopped).rejects.toThrow('cancelled')
    const stoppedAt = Date.now() - t0
    const t1 = Date.now()
    const out = await client.step({ line: line('Return a plan with say "ok" and actions [].'), signal: new AbortController().signal, timeoutMs: 60_000 })
    const nextMs = Date.now() - t1
    console.log(`first words ${firstAt ? firstAt - t0 : '-'} ms, stopped ${stoppedAt} ms; next step on the same process ${nextMs} ms`)
    expect(out).toContain('"result"')
    // A cold process takes ~5 s for its first message; a warm one ~2 s.
    expect(nextMs).toBeLessThan(4500)
  }, 120_000)
})
