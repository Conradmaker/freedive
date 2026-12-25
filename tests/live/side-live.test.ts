import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { factsPrompt } from '../../src/main/core/facts'
import { createProvider } from '../../src/main/providers/registry'
import { cheapModel } from '../../src/shared/side-models'

/**
 * One question of the memory to a CLI by a process of its own, the way the engine asks it (TASK-90):
 *   FREEDIVE_LIVE_SIDE=cli-opencode,cli-antigravity npx vitest run tests/live/side-live.test.ts
 * `provider@model` for a model of one's own. It uses the plan: one short question each.
 */
const asked = (process.env['FREEDIVE_LIVE_SIDE'] ?? '').split(',').filter(Boolean)

describe.skipIf(asked.length === 0)('a side question, live', () => {
  it.concurrent.each(asked)('%s notes what lasts', async (name) => {
    const [providerId = '', given] = name.split('@')
    const model = given ?? cheapModel(providerId, ['opencode-go/gpt-6-luna', 'gemini-4-hydrogen-low', 'gpt-6-luna'])
    const provider = createProvider({ config: { providerId }, env: process.env, catalogDir: tmpdir() })
    const { system, user } = factsPrompt([{ said: '나 새우 알레르기 있는데 근처에 갈 만한 식당 좀 골라줘', at: Date.now() }], [], Date.now())
    const at = Date.now()
    const { text, usage } = await (provider.jot ?? provider.write)!.call(provider, `${system}\n\n${user}`, AbortSignal.timeout(80_000), model)
    console.log(`${providerId} ${model}: ${Date.now() - at} ms, ${JSON.stringify(usage)}\n  ${text}`)
    expect(text).toMatch(/새우|shrimp/i)
  }, 90_000)
})
