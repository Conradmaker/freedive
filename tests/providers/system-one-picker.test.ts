import { describe, expect, it } from 'vitest'
import { decisionModel, decisionService, decisionUrl, NOT_MEASURED } from '../../src/shared/decision-models'
import { isDecisionModel, LOCAL_OPTIONS, readChoice, SystemOnePicker, systemOneHttp } from '../../src/main/providers/turn/system-one-picker'
import { pickedAction } from '../../src/main/core/quick-pick'

const elements = [
  { id: 3, role: 'radio', label: 'Light', x: 100, y: 40, on: false },
  { id: 4, role: 'radio', label: 'Dark', x: 200, y: 40, on: true },
  { id: 5, role: 'button', label: 'Delete', x: 300, y: 40, disabled: true }
]
const many = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, role: 'link', label: `Item ${i + 1}`, x: 10, y: i }))
const signal = (): AbortSignal => new AbortController().signal

function ollama(replies: Array<{ status?: number; answers?: unknown }>) {
  const seen: Array<{ url: string; auth?: string; body: { model: string; state: string; questions: Record<string, { type: string; criteria: Record<string, string> }> } }> = []
  const fetchImpl = (async (url: string, init: RequestInit) => {
    seen.push({ url, auth: (init.headers as Record<string, string>)['authorization'], body: JSON.parse(String(init.body)) })
    const { status = 200, answers } = replies.shift() ?? {}
    return new Response(JSON.stringify(status === 200 ? { answers } : { error: 'x' }), { status, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch
  return { seen, fetchImpl }
}

const clef = (fetchImpl: typeof fetch): SystemOnePicker => new SystemOnePicker({ id: 'clef', model: 'clef-2', sureAt: 0.9, asker: systemOneHttp({ url: 'https://ollama.com/v1/systemone', apiKey: 'k', fetchImpl }) })

describe('decision models as the fast-click decider (System One format)', () => {
  it('asks one choice question on Ollama Cloud and goes by the probability of what it chose', async () => {
    const { seen, fetchImpl } = ollama([{ answers: { pick0: { type: 'choice', choice: 'c3', probabilities: { c3: 0.97, c4: 0.02, none: 0.01 }, confidence: 0.84 } } }])
    const picked = await clef(fetchImpl).pick('밝은 걸로 바꿔 줘', elements, signal())
    expect(seen[0]!.url).toBe('https://ollama.com/v1/systemone')
    expect(seen[0]!.auth).toBe('Bearer k')
    expect(seen[0]!.body.model).toBe('clef-2')
    expect(seen[0]!.body.state).toContain('밝은 걸로 바꿔 줘')
    // Switch states are told, and what cannot be pressed is no choice.
    expect(seen[0]!.body.questions['pick0']!.criteria).toEqual({ c3: '[radio] "Light" (off)', c4: '[radio] "Dark" (on)', none: expect.any(String) })
    expect(picked).toEqual({ element: 3, confidence: 0.97 })
    expect(pickedAction(picked, elements)).toMatchObject({ type: 'click', element: 3 })
  })

  it('asks a long list in parts on this computer, 26 options each, and all at once in the cloud', async () => {
    const none = { type: 'choice', choice: 'none', probabilities: { none: 0.9 } }
    const local = ollama([{ answers: { pick0: none, pick1: { type: 'choice', choice: 'c40', probabilities: { c40: 0.95 } }, pick2: none } }])
    const picked = await new SystemOnePicker({ id: 'systemone', model: 'clef-flash', sureAt: 0.9, options: LOCAL_OPTIONS, asker: systemOneHttp({ url: 'http://localhost:11434/v1/systemone', fetchImpl: local.fetchImpl }) }).pick('마흔 번째 거 열어 줘', many, signal())
    expect(Object.values(local.seen[0]!.body.questions).map((question) => Object.keys(question.criteria).length)).toEqual([26, 26, 11])
    expect(local.seen[0]!.auth).toBeUndefined()
    expect(picked).toEqual({ element: 40, confidence: 0.95 })
    const cloud = ollama([{ answers: { pick0: none } }])
    expect(await clef(cloud.fetchImpl).pick('열어 줘', many, signal())).toBeNull()
    expect(Object.keys(cloud.seen[0]!.body.questions)).toEqual(['pick0'])
  })

  it('leaves it to the brain when two parts choose, when the control is not listed, or when it is not sure', () => {
    const chose = (id: string, p: number) => ({ choice: id, probabilities: { [id]: p } })
    expect(readChoice({ a: chose('c3', 0.9), b: chose('c4', 0.95) }, elements)).toBeNull()
    expect(readChoice({ a: chose('c9', 0.99) }, elements)).toBeNull()
    expect(readChoice({ a: { choice: 'c3' } }, elements)).toBeNull()
    expect(readChoice(undefined, elements)).toBeNull()
    expect(pickedAction(readChoice({ a: chose('c3', 0.7) }, elements), elements)).toBeUndefined()
    // Each model gives its own kind of number: Jev 1.16 is right at 0.6, Clef 2 not always at 0.8.
    const sureAt = (service: string, model?: string) => decisionModel(decisionService(service)!, model)!.sureAt
    expect(pickedAction(readChoice({ a: chose('c3', 0.6) }, elements), elements, sureAt('opencode'))).toBeDefined()
    expect(pickedAction(readChoice({ a: chose('c3', 0.8) }, elements), elements, sureAt('clef', 'clef-2'))).toBeUndefined()
    expect(sureAt('openrouter', 'somebody/new-model')).toBe(NOT_MEASURED)
  })

  it('is not asked again for a while when the plan does not include it, but is after a busy moment', async () => {
    const { seen, fetchImpl } = ollama([{ status: 503 }, { status: 402 }])
    const picker = clef(fetchImpl)
    await expect(picker.pick('열어 줘', elements, signal())).rejects.toThrow()
    expect(picker.available).toBe(true)
    await expect(picker.pick('열어 줘', elements, signal())).rejects.toThrow()
    expect(picker.available).toBe(false)
    expect(await picker.pick('열어 줘', elements, signal())).toBeNull()
    expect(seen).toHaveLength(2)
  })

  it('reads Cloudflare’s wrapped answer, and never sends the key when it only opens the connection', async () => {
    const answers = { pick0: { choice: 'c3', probabilities: { c3: 0.93 } } }
    const asked: Array<{ url: string; auth: string | null }> = []
    const fetchImpl = (async (url: string, init: RequestInit) => {
      asked.push({ url, auth: new Headers(init.headers).get('authorization') })
      return new Response(JSON.stringify({ result: { answers }, success: true }), { headers: { 'content-type': 'application/json' } })
    }) as unknown as typeof fetch
    const url = decisionUrl(decisionService('cloudflare')!, 'clef-2', { accountId: '0123456789abcdef0123456789abcdef' })!
    expect(url).toBe('https://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/ai/run/@cf/cloudflare/clef-2')
    const picker = new SystemOnePicker({ id: 'cloudflare', model: 'clef-2', sureAt: 0.8, asker: systemOneHttp({ url, apiKey: 'k', fetchImpl }) })
    picker.warm()
    expect(asked).toEqual([{ url: 'https://api.cloudflare.com/', auth: null }])
    expect(await picker.pick('밝은 걸로 바꿔 줘', elements, signal())).toEqual({ element: 3, confidence: 0.93 })
    expect(asked[1]).toEqual({ url, auth: 'Bearer k' })
  })

  it('has no address while the account or the server is missing or odd', () => {
    const cloudflare = decisionService('cloudflare')!
    expect(decisionUrl(cloudflare, 'clef-2')).toBeUndefined()
    expect(decisionUrl(cloudflare, 'clef-2', { accountId: '../../x' })).toBeUndefined()
    const own = decisionService('systemone')!
    expect(decisionUrl(own, 'clef-flash')).toBeUndefined()
    expect(decisionUrl(own, 'clef-flash', { baseUrl: 'http://localhost:11434/v1/' })).toBe('http://localhost:11434/v1/systemone')
    expect(decisionUrl(own, 'x', { baseUrl: 'https://integrate.api.nvidia.com/v1/systemone' })).toBe('https://integrate.api.nvidia.com/v1/systemone')
  })

  it('knows Ollama’s models that only decide by name', () => {
    expect(['clef', 'clef-flash', 'clef:27b', 'clef-2:35b-a3b', 'nimble', 'Tev1'].every(isDecisionModel)).toBe(true)
    expect(['gemma4:31b', 'qwen3.5:0.8b'].some(isDecisionModel)).toBe(false)
  })
})
