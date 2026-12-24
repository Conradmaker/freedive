import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PLAN_PROVIDERS, planProvider, planRegion } from '../../src/shared/plan-providers'
import { providerErrorCode, transientRetryWait } from '../../src/main/core/orchestrator'
import { envKeyNamesFor } from '../../src/shared/env-keys'
import type { FetchLike } from '../../src/main/providers/http'
import { defaultPlanModel, leastThinking, MODELS_DEV_URL, offeredModels, parseModelsDev, planModels, type PlanModel } from '../../src/main/providers/models-dev'
import { checkProviderStatusV2, createProvider, getProviderDescriptor } from '../../src/main/providers/registry'
import { SettingsStore, unexpectedKeyPrefixFor } from '../../src/main/settings/store'

const dirs: string[] = []
const tempDir = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-plans-'))
  dirs.push(dir)
  return dir
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const devModel = (id: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id,
  name: `Name of ${id}`,
  release_date: '2026-06-01',
  modalities: { input: ['text', 'image'], output: ['text'] },
  ...extra
})
const byId = (...models: Array<Record<string, unknown>>) => ({ models: Object.fromEntries(models.map((model) => [model['id'], model])) })
/** The shape of https://models.dev/api.json, as far as Freedive reads it. */
const MODELS_DEV = {
  'minimax-coding-plan': byId(
    devModel('MiniMax-M4', { release_date: '2026-12-03', temperature: false, reasoning_options: [{ type: 'effort', values: ['max', 'low', 'high'] }] }),
    devModel('DeepSeek-Flash', { reasoning_options: [{ type: 'toggle' }, { type: 'effort', values: ['low', 'high', 'max'] }] }),
    devModel('MiniMax-M2.5', { modalities: { input: ['text'], output: ['text'] } }),
    devModel('MiniMax-M3', { status: 'deprecated' })
  ),
  'ollama-cloud': byId(devModel('gemma4:31b', { reasoning_options: [{ type: 'toggle' }] }), devModel('glm-5.4', { release_date: '2026-11-23' })),
  'alibaba-token-plan': byId(
    devModel('qwen3.8-flash', { reasoning_options: [{ type: 'toggle' }] }),
    devModel('glm-5.4', { reasoning_options: [{ type: 'effort', values: ['low', 'high', 'max'] }] }),
    devModel('qwen-image-3', { modalities: { input: ['text'], output: ['image'] } })
  ),
  'some-other-company': byId(devModel('not-kept'))
}
const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
interface Call {
  url: string
  auth: string | null
  body?: Record<string, unknown>
}
/** One fake internet: models.dev, plus what the plan answers. */
const internet = (plan: (call: Call) => Response) => {
  const calls: Call[] = []
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const call: Call = { url: String(url), auth: new Headers(init?.headers).get('authorization'), ...(init?.body ? { body: JSON.parse(String(init.body)) as Record<string, unknown> } : {}) }
    calls.push(call)
    return call.url === MODELS_DEV_URL ? json(200, MODELS_DEV) : plan(call)
  }) as unknown as FetchLike
  return { calls, fetchImpl }
}
const reply = (content: string): Response => json(200, { choices: [{ message: { content } }] })
const PLAN_TEXT = '{"say":"ok","actions":[{"type":"click","element":3}]}'
const request = { sessionId: 's', turnId: 't', prompt: 'p', signal: new AbortController().signal }

describe('subscriptions connected with their own key', () => {
  it('has the plans asked for, each with its own key slot, https addresses and key pages', () => {
    expect(PLAN_PROVIDERS.filter((plan) => !plan.metered).map((plan) => plan.id)).toEqual(['plan-step', 'plan-alibaba', 'plan-alibaba-coding', 'plan-minimax', 'plan-ollama', 'plan-kimi'])
    expect(PLAN_PROVIDERS.filter((plan) => plan.metered).map((plan) => plan.id)).toEqual(['api-openrouter', 'api-deepseek', 'api-xai', 'api-meta', 'api-zai', 'api-mistral', 'api-groq', 'api-cerebras', 'api-nvidia'])
    for (const plan of PLAN_PROVIDERS) {
      expect(getProviderDescriptor(plan.id)?.defaultModel).toBe(plan.preferred[0])
      expect(envKeyNamesFor(plan.id)).toEqual([...plan.keyEnv])
      for (const region of plan.regions) {
        expect(region.baseUrl).toMatch(/^https:\/\/[^/]+\/.*v\d$/)
        expect(region.keyUrl).toMatch(/^https:\/\//)
      }
    }
  })

  it('sends a key only to the addresses the plan lists', () => {
    const plan = planProvider('plan-step')!
    expect(planRegion(plan, 'https://api.stepfun.com/step_plan/v1/').id).toBe('china')
    expect(planRegion(plan, 'https://api.stepfun.com/v1').id).toBe('global')
    expect(planRegion(plan, 'https://evil.test/step_plan/v1').id).toBe('global')
    expect(() => createProvider({ config: { providerId: 'plan-step' } })).toThrow('requires its own API key')
  })

  it('says when a pay-as-you-go key is pasted, and forgets a key when the region changes', async () => {
    expect(unexpectedKeyPrefixFor('plan-alibaba', 'sk-abc')).toBe('sk-sp-')
    expect(unexpectedKeyPrefixFor('plan-minimax', 'sk-cp-abc')).toBeUndefined()
    const store = await SettingsStore.open(tempDir(), {
      isAvailable: async () => true,
      encrypt: async (value) => Buffer.from(value),
      decrypt: async (data) => data.toString()
    })
    await store.updateV2({ provider: { providerId: 'plan-minimax' }, apiKey: 'sk-cp-test' })
    expect(store.resolveApiKey('plan-minimax', {})).toBe('sk-cp-test')
    await store.updateV2({ provider: { providerId: 'plan-minimax', baseUrl: 'https://api.minimax.io/v1' } })
    expect(store.resolveApiKey('plan-minimax', {})).toBe('sk-cp-test')
    await store.updateV2({ provider: { providerId: 'plan-minimax', baseUrl: 'https://api.minimax.cn/v1' } })
    expect(store.resolveApiKey('plan-minimax', {})).toBeUndefined()
  })
})

describe('current models from the plan and models.dev', () => {
  it('offers what the plan lists today: names added, blind, retired and picture models left out, a brand-new one kept', async () => {
    const { calls, fetchImpl } = internet(() => json(200, { data: ['MiniMax-M4', 'MiniMax-M5', 'minimax-m2.5', 'MiniMax-M3', 'DeepSeek-Flash', 'speech-3-hd', 'MiniMax-Hailuo-03', 'image-02'].map((id) => ({ id })) }))
    const status = await checkProviderStatusV2('plan-minimax', { config: { providerId: 'plan-minimax' }, apiKey: 'sk-cp-1', fetchImpl, catalogDir: tempDir(), now: () => 1000 })
    expect(status).toMatchObject({ health: 'ready', modelsSource: 'probe', modelsFetchedAt: 1000 })
    expect(status.models?.map((model) => model.id)).toEqual(['DeepSeek-Flash', 'MiniMax-M4', 'MiniMax-M5'])
    expect(status.models?.[0]).toMatchObject({ label: 'Name of DeepSeek-Flash', vision: true })
    // The key goes to the plan, never to the public list.
    expect(calls.map((call) => [call.url, call.auth])).toEqual([
      ['https://api.minimax.io/v1/models', 'Bearer sk-cp-1'],
      [MODELS_DEV_URL, null]
    ])
  })

  it('takes the list of models.dev when the plan has none, once its key was accepted', async () => {
    const { calls, fetchImpl } = internet((call) => (call.url.endsWith('/models') ? json(404, {}) : json(404, { error: { message: 'model not found' } })))
    const status = await checkProviderStatusV2('plan-alibaba', { config: { providerId: 'plan-alibaba' }, apiKey: 'sk-sp-1', fetchImpl, catalogDir: tempDir() })
    expect(status).toMatchObject({ health: 'ready', modelsSource: 'catalog' })
    expect(status.models?.map((model) => model.id)).toEqual(['qwen3.8-flash', 'glm-5.4'])
    expect(calls[1]).toMatchObject({ url: 'https://token-plan.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/chat/completions', body: { model: 'freedive-key-check', max_tokens: 1 } })
  })

  it('does not call a key good because a public list answered', async () => {
    const { fetchImpl } = internet((call) => (call.url.endsWith('/models') ? json(200, { data: [{ id: 'gemma4:31b' }] }) : json(401, { error: { message: 'Unauthorized' } })))
    const status = await checkProviderStatusV2('plan-ollama', { config: { providerId: 'plan-ollama' }, apiKey: 'wrong', fetchImpl, catalogDir: tempDir() })
    expect(status).toMatchObject({ health: 'unauthenticated', detailKey: 'errors.keyRejected' })
    const none = await checkProviderStatusV2('plan-ollama', { config: { providerId: 'plan-ollama' }, fetchImpl, catalogDir: tempDir() })
    expect(none).toMatchObject({ health: 'not-configured', detailKey: 'errors.keyMissing' })
  })

  it('fetches models.dev once a day or on refresh, once for several plans, and keeps the last good list', async () => {
    const dir = tempDir()
    let now = 1000
    let up = true
    const fetchImpl = vi.fn(async () => (up ? json(200, MODELS_DEV) : json(503, {}))) as unknown as FetchLike
    const opts = { dir, fetchImpl, now: () => now }
    const [first] = await Promise.all([planModels('ollama-cloud', opts), planModels('minimax-coding-plan', opts)])
    expect(first?.map((model) => model.id)).toEqual(['gemma4:31b', 'glm-5.4'])
    await planModels('ollama-cloud', opts)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    await planModels('ollama-cloud', { ...opts, refresh: true })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    up = false
    now += 25 * 60 * 60 * 1000
    expect((await planModels('ollama-cloud', opts))?.length).toBe(2)
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    // Only the plans are kept, not the 7 MB list.
    expect(readFileSync(join(dir, 'catalog', 'models-dev.json'), 'utf8')).not.toContain('not-kept')
  })

  it('reads damaged or foreign lists as nothing', () => {
    expect(parseModelsDev(null)).toEqual({})
    expect(parseModelsDev({ 'ollama-cloud': { models: { a: null, b: { id: '' }, c: { id: 'x' } } } })).toEqual({})
  })

  it('picks a default the plan still has, and never one that costs extra to be faster', () => {
    const plan = planProvider('plan-step')!
    const known: PlanModel[] = [
      { id: 'step-9-highspeed', sees: true, released: '2027-02-01' },
      { id: 'step-9', sees: true, released: '2027-01-01' }
    ]
    expect(defaultPlanModel(plan, offeredModels(plan, [], known))).toBe('step-9')
    expect(defaultPlanModel(plan, [])).toBe('step-5')
  })
})

describe('asking a plan with as little thinking as it takes', () => {
  it('switches thinking off where the model can, else asks for its weakest level', () => {
    expect(leastThinking('enable_thinking', { id: 'q', sees: true, thinkingOff: true })).toEqual([{ enable_thinking: false }, {}])
    expect(leastThinking('enable_thinking', { id: 'g', sees: true, efforts: ['low', 'high', 'max'] })).toEqual([{ reasoning_effort: 'low' }, {}])
    expect(leastThinking('enable_thinking', { id: 'm', sees: true, efforts: ['none', 'low'] })).toEqual([{ reasoning_effort: 'none' }, { reasoning_effort: 'low' }, {}])
    expect(leastThinking('thinking')![0]).toEqual({ thinking: { type: 'disabled' } })
    // OpenRouter has a parameter of its own, which goes by the address.
    expect(leastThinking('openrouter')).toBeUndefined()
  })

  it('lets Step send its answer as it writes it: no JSON mode, and the effort that starts writing at once', async () => {
    const { calls, fetchImpl } = internet(() => reply(PLAN_TEXT))
    await createProvider({ config: { providerId: 'plan-step' }, apiKey: 'k', fetchImpl, catalogDir: tempDir() }).plan(request)
    expect(calls.at(-1)?.body).toMatchObject({ reasoning_effort: 'low' })
    expect(calls.at(-1)?.body).not.toHaveProperty('response_format')
  })

  it('uses what models.dev says about the model: its own temperature, room for thinking, no JSON mode on Ollama', async () => {
    const dir = tempDir()
    const { calls, fetchImpl } = internet(() => reply(PLAN_TEXT))
    await planModels('minimax-coding-plan', { dir, fetchImpl })
    const ask = (providerId: string, model?: string) =>
      createProvider({ config: { providerId, ...(model ? { model } : {}) }, apiKey: 'k', fetchImpl, catalogDir: dir }).plan(request)
    const answer = await ask('plan-minimax')
    expect(answer).toMatchObject({ providerId: 'plan-minimax', model: 'DeepSeek-Flash' })
    expect(calls.at(-1)).toMatchObject({ url: 'https://api.minimax.io/v1/chat/completions', body: { thinking: { type: 'disabled' }, temperature: 0, max_tokens: 2400 } })
    expect(calls.at(-1)?.body).not.toHaveProperty('response_format')
    await ask('plan-minimax', 'MiniMax-M4')
    expect(calls.at(-1)?.body).toMatchObject({ reasoning_effort: 'low', max_tokens: 8000 })
    expect(calls.at(-1)?.body).not.toHaveProperty('temperature')
    await ask('plan-ollama')
    expect(calls.at(-1)?.body).toMatchObject({ model: 'gemma4:31b', reasoning_effort: 'none' })
    expect(calls.at(-1)?.body).not.toHaveProperty('response_format')
  })

  it('goes on with the next setting when the plan refuses one, and remembers it', async () => {
    const { calls, fetchImpl } = internet((call) => {
      if ('enable_thinking' in call.body!) return json(400, { error: { message: 'The value of the enable_thinking parameter is restricted to True.' } })
      if ('temperature' in call.body!) return json(400, { error: { message: 'temperature is fixed for this model' } })
      return reply(PLAN_TEXT)
    })
    const provider = createProvider({ config: { providerId: 'plan-alibaba', model: 'brand-new' }, apiKey: 'k', fetchImpl })
    await provider.plan(request)
    expect(calls).toHaveLength(3)
    await provider.plan(request)
    expect(calls).toHaveLength(4)
    expect(calls[3]!.body).toMatchObject({ reasoning_effort: 'low' })
  })

  it('does not take a refused key for a refused setting', async () => {
    const { calls, fetchImpl } = internet(() => json(401, { error: { message: 'invalid key; reasoning unavailable' } }))
    await expect(createProvider({ config: { providerId: 'plan-kimi' }, apiKey: 'k', fetchImpl }).plan(request)).rejects.toThrow()
    expect(calls).toHaveLength(1)
  })
})

describe('a plan that thinks aloud or has nothing left', () => {
  const stream = (...pieces: string[]): Response =>
    new Response(pieces.map((content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`).join('') + 'data: [DONE]\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } })
  const ask = async (answer: () => Response): Promise<{ heard: string; actions: unknown[] }> => {
    let heard = ''
    const { fetchImpl } = internet(answer)
    const got = await createProvider({ config: { providerId: 'plan-minimax' }, apiKey: 'k', fetchImpl }).plan({ ...request, onText: (delta) => (heard += delta) })
    return { heard, actions: got.actions }
  }
  const DRAFT = '{"actions":[{"type":"click","element":9}]}'

  it('never passes on a draft written while thinking, however the text is cut', async () => {
    for (const pieces of [[`<think>maybe ${DRAFT} or not</think>\n${PLAN_TEXT}`], ['<th', 'ink>maybe ', DRAFT, ' or not</th', 'ink>', '\n', PLAN_TEXT], [...`<think>${DRAFT}</think>${PLAN_TEXT}`]]) {
      const got = await ask(() => stream(...pieces))
      expect(got.heard.trim()).toBe(PLAN_TEXT)
      expect(got.actions).toMatchObject([{ type: 'click', element: 3 }])
    }
    expect((await ask(() => reply(`<think>${DRAFT}</think>${PLAN_TEXT}`))).actions).toMatchObject([{ type: 'click', element: 3 }])
  })

  it('leaves the same words in the answer alone', async () => {
    const typed = '{"actions":[{"type":"type","text":"<think>a</think>b"}]}'
    expect((await ask(() => stream(...typed))).actions).toMatchObject([{ type: 'type', text: '<think>a</think>b' }])
  })

  it('hangs up on a reply that is no plan by its first letter, and asks once more in JSON mode', async () => {
    let heard = ''
    const { calls, fetchImpl } = internet((call) => ('response_format' in call.body! ? stream(PLAN_TEXT) : stream('<tool', '_call_1>\nclick{element:3}', ' and so on')))
    const got = await createProvider({ config: { providerId: 'plan-step' }, apiKey: 'k', fetchImpl }).plan({ ...request, onText: (delta) => (heard += delta) })
    expect(got.actions).toMatchObject([{ type: 'click', element: 3 }])
    expect(heard).toBe(PLAN_TEXT)
    expect(calls.map((call) => 'response_format' in call.body!)).toEqual([false, true])
    // The next step streams again.
    await createProvider({ config: { providerId: 'plan-step' }, apiKey: 'k', fetchImpl }).plan({ ...request, onText: () => undefined })
    expect(calls.map((call) => 'response_format' in call.body!)).toEqual([false, true, false, true])
  })

  it('stops reading where the JSON breaks off, with what came before passed on', async () => {
    let heard = ''
    const { calls, fetchImpl } = internet(() => stream('{"actions":[{"type":"click","element":3},', '{"{"type":"click"', ',"element":4}'))
    await expect(createProvider({ config: { providerId: 'plan-step' }, apiKey: 'k', fetchImpl }).plan({ ...request, onText: (delta) => (heard += delta) })).rejects.toThrow()
    expect(heard).toBe('{"actions":[{"type":"click","element":3},')
    expect(calls).toHaveLength(1)
  })

  it('reports a used-up plan at once, so the next brain can take over, and asks again after a short rush', async () => {
    const tries = async (message: string, headers: Record<string, string> = {}): Promise<number> => {
      const { calls, fetchImpl } = internet(() => new Response(JSON.stringify({ error: { message } }), { status: 429, headers: { 'content-type': 'application/json', ...headers } }))
      await expect(createProvider({ config: { providerId: 'plan-ollama' }, apiKey: 'k', fetchImpl }).plan(request)).rejects.toThrow('HTTP 429')
      return calls.length
    }
    expect(await tries('you have reached your weekly usage limit')).toBe(1)
    expect(await tries('try later', { 'retry-after': '3600' })).toBe(1)
    // Ollama's words for either of the two.
    expect(await tries('request rate or usage limit exceeded', { 'retry-after': '0' })).toBe(3)
    expect(await tries('too many concurrent requests', { 'retry-after': '0' })).toBe(3)
  })

  it('reads a refusal that comes as a normal answer, whole or in the stream', async () => {
    const refused = { choices: null, base_resp: { status_code: 2056, status_msg: 'usage limit exceeded' } }
    await expect(ask(() => json(200, refused))).rejects.toThrow('HTTP 429: usage limit exceeded (2056)')
    await expect(ask(() => new Response(`data: ${JSON.stringify({ error: { message: 'model is overloaded', code: 503 } })}\n\n`, { status: 200, headers: { 'content-type': 'text/event-stream' } }))).rejects.toThrow('HTTP 503: model is overloaded')
    // The closing piece of a stream has no words, and nothing is wrong with it.
    const closing = `data: ${JSON.stringify({ choices: [], base_resp: { status_code: 0 }, usage: { prompt_tokens: 1 } })}\n\n`
    expect((await ask(() => new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: PLAN_TEXT } }] })}\n\n${closing}`, { status: 200, headers: { 'content-type': 'text/event-stream' } }))).actions).toHaveLength(1)
    expect((await ask(() => json(200, { choices: [{ message: { content: PLAN_TEXT } }], error: { message: 'cache unavailable' } }))).actions).toHaveLength(1)
    // An answer with a good `base_resp` is an answer.
    expect((await ask(() => json(200, { choices: [{ message: { content: PLAN_TEXT } }], base_resp: { status_code: 0 } }))).actions).toHaveLength(1)
  })

  it('goes on with the next thinking setting when the refusal is such an answer, but never after part of the plan ran', async () => {
    const adaptive = { base_resp: { status_code: 2013, status_msg: 'invalid params, this model requires adaptive thinking' } }
    const { calls, fetchImpl } = internet((call) => ('thinking' in call.body! ? json(200, adaptive) : reply(PLAN_TEXT)))
    await createProvider({ config: { providerId: 'plan-minimax', model: 'brand-new' }, apiKey: 'k', fetchImpl }).plan(request)
    expect(calls.at(-1)?.body).toMatchObject({ reasoning_effort: 'low' })
    const cut = internet(() => new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: PLAN_TEXT } }] })}\n\ndata: ${JSON.stringify(adaptive)}\n\n`, { status: 200, headers: { 'content-type': 'text/event-stream' } }))
    await expect(createProvider({ config: { providerId: 'plan-minimax' }, apiKey: 'k', fetchImpl: cut.fetchImpl }).plan({ ...request, onText: () => undefined })).rejects.toThrow('2013')
    expect(cut.calls).toHaveLength(1)
  })

  it('asks once more when nothing at all came, and holds Step to JSON then', async () => {
    const asked = async (answers: Array<() => Response>) => {
      const { calls, fetchImpl } = internet(() => answers.shift()!())
      const got = createProvider({ config: { providerId: 'plan-step' }, apiKey: 'k', fetchImpl }).plan({ ...request, onText: () => undefined })
      return { got, calls }
    }
    const second = await asked([() => stream(), () => stream(PLAN_TEXT)])
    expect((await second.got).actions).toMatchObject([{ type: 'click', element: 3 }])
    expect(second.calls).toHaveLength(2)
    expect(second.calls[0]!.body).not.toHaveProperty('response_format')
    expect(second.calls[1]!.body).toMatchObject({ response_format: { type: 'json_object' } })
    const never = await asked([() => stream(), () => stream()])
    await expect(never.got).rejects.toThrow('Empty')
    expect(never.calls).toHaveLength(2)
  })

  it('holds Step to JSON at once after a reply that could not be read', async () => {
    const { calls, fetchImpl } = internet(() => reply(PLAN_TEXT))
    await createProvider({ config: { providerId: 'plan-step' }, apiKey: 'k', fetchImpl }).plan({ ...request, strict: true })
    expect(calls[0]!.body).toMatchObject({ response_format: { type: 'json_object' } })
  })

  it('counts what Step read from its cache', async () => {
    const { fetchImpl } = internet(() => json(200, { choices: [{ message: { content: PLAN_TEXT } }], usage: { prompt_tokens: 900, completion_tokens: 20, cached_tokens: 512 } }))
    expect((await createProvider({ config: { providerId: 'plan-step' }, apiKey: 'k', fetchImpl }).plan(request)).usage).toEqual({ inputTokens: 900, outputTokens: 20, cachedInputTokens: 512 })
  })

  it('knows an empty balance for a used-up plan', () => {
    expect(providerErrorCode('HTTP 402: required usage credits are depleted')).toBe('provider-rate')
    expect(transientRetryWait('HTTP 402: Payment Required')).toBeUndefined()
  })
})
