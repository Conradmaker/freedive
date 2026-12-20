import { describe, expect, it } from 'vitest'
import { AnthropicProvider, buildAnthropicRequest } from '../../src/main/providers/turn/anthropic'
import { buildGeminiRequest, GeminiProvider, thinkingConfigFor } from '../../src/main/providers/turn/gemini'
import { buildOpenAIResponsesRequest, OpenAiProvider } from '../../src/main/providers/turn/openai'
import { buildChatCompletionsRequest, OpenAICompatibleProvider } from '../../src/main/providers/turn/openai-compatible'
import { OpenAiControlPicker } from '../../src/main/providers/turn/openai-decisions'

const planJson = JSON.stringify({ actions: [{ type: 'scroll', direction: 'down', amount: 3 }], say: 'Scrolling' })

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

describe('HTTP provider caching, thinking controls, warm(), and OpenAI Decisions (Iter 22-27)', () => {
  it('Anthropic uses ephemeral cache_control on systemPrompt, supports 4.6 effort, and warms once per 3s', async () => {
    const body = buildAnthropicRequest({
      model: 'claude-sonnet-4-6',
      prompt: 'FULL',
      systemPrompt: 'STATIC RULES',
      userPrompt: 'USER STEP'
    })
    expect(body['output_config']).toEqual({ effort: 'low' })
    expect(body['system']).toEqual([
      expect.objectContaining({ type: 'text' }),
      { type: 'text', text: 'STATIC RULES', cache_control: { type: 'ephemeral' } }
    ])
    const msgs = body['messages'] as Array<{ content: Array<{ text?: string }> }>
    expect(msgs[0]?.content[0]?.text).toBe('USER STEP')

    const seen: string[] = []
    const provider = new AnthropicProvider({
      apiKey: 'sk-ant',
      fetchImpl: async (url) => {
        seen.push(String(url))
        return jsonRes({ data: [] })
      }
    })
    provider.warm()
    provider.warm()
    await new Promise((r) => setTimeout(r, 0))
    expect(seen).toHaveLength(1)
    expect(seen[0]).toContain('/models?limit=1')
  })

  it('OpenAI Responses sends instructions, store:false, prompt_cache_key, and warms cleanly', async () => {
    const body = buildOpenAIResponsesRequest({
      model: 'gpt-6.1-terra',
      prompt: 'FULL',
      systemPrompt: 'RULES',
      userPrompt: 'STEP',
      sessionId: 'sess-42'
    })
    expect(body['instructions']).toBe('RULES')
    expect(body['store']).toBe(false)
    expect(body['prompt_cache_key']).toBe('freedive-sess-42')
    const input = body['input'] as Array<{ content: Array<{ text?: string }> }>
    expect(input[0]?.content[0]?.text).toBe('STEP')

    const seen: string[] = []
    const provider = new OpenAiProvider({
      apiKey: 'sk-oai',
      fetchImpl: async (url) => {
        seen.push(String(url))
        return jsonRes({ data: [] })
      }
    })
    provider.warm()
    provider.warm()
    await new Promise((r) => setTimeout(r, 0))
    expect(seen).toHaveLength(1)
  })

  it('Gemini selects optimal thinkingConfig per model family and splits systemInstruction', () => {
    expect(thinkingConfigFor('gemini-2.5-flash')).toEqual({ thinkingBudget: 0 })
    expect(thinkingConfigFor('gemini-3.5-flash-lite')).toEqual({ thinkingLevel: 'minimal' })
    expect(thinkingConfigFor('gemini-3.8-flash')).toEqual({ thinkingLevel: 'low' })
    expect(thinkingConfigFor('gemini-4-hydrogen')).toEqual({ thinkingLevel: 'low' })
    expect(thinkingConfigFor('gemini-4-live')).toBeUndefined()

    const body = buildGeminiRequest({
      model: 'gemini-3.5-flash-lite',
      prompt: 'FULL',
      systemPrompt: 'STATIC',
      userPrompt: 'DYNAMIC'
    })
    expect(body['systemInstruction']).toEqual({ parts: [{ text: 'STATIC' }] })
    const gen = body['generationConfig'] as Record<string, unknown>
    expect(gen['thinkingConfig']).toEqual({ thinkingLevel: 'minimal' })
    expect(gen['maxOutputTokens']).toBe(1200)
  })

  it('Gemini warms 2 connections in parallel with key in header only', async () => {
    const seen: string[] = []
    const provider = new GeminiProvider({
      apiKey: 'AIza-test',
      fetchImpl: async (url) => {
        seen.push(String(url))
        return jsonRes({ models: [] })
      }
    })
    provider.warm()
    provider.warm()
    await new Promise((r) => setTimeout(r, 0))
    expect(seen).toHaveLength(2)
    expect(seen[0]).not.toContain('AIza-test')
  })

  it('OpenAI-compatible splits system role, disables reasoning on OpenRouter & DeepSeek, and falls back on mandatory reasoning 400', async () => {
    const ds = buildChatCompletionsRequest({
      model: 'deepseek-reasoner',
      prompt: 'FULL',
      systemPrompt: 'SYS',
      userPrompt: 'USR',
      baseUrl: 'https://api.deepseek.com/v1'
    })
    expect(ds['thinking']).toEqual({ type: 'disabled' })
    expect((ds['messages'] as Array<{ role: string }>)[0]?.role).toBe('system')

    const seenBodies: Array<Record<string, unknown>> = []
    const orProvider = new OpenAICompatibleProvider({
      apiKey: 'sk-or',
      model: 'anthropic/claude-sonnet-4-6',
      baseUrl: 'https://openrouter.ai/api/v1',
      fetchImpl: async (_url, init) => {
        const parsed = JSON.parse(String(init?.body)) as Record<string, unknown>
        seenBodies.push(parsed)
        if (seenBodies.length === 1) {
          return jsonRes({ error: { message: 'reasoning is mandatory for this model' } }, 400)
        }
        return jsonRes({ choices: [{ message: { content: planJson } }] })
      }
    })
    const res = await orProvider.plan({
      sessionId: 's',
      turnId: 't',
      prompt: 'go',
      signal: new AbortController().signal
    })
    expect(res.actions).toHaveLength(1)
    expect(seenBodies[0]?.['reasoning']).toEqual({ enabled: false })
    expect(seenBodies[1]?.['reasoning']).toEqual({ effort: 'low', exclude: true })
    // Second call remembers mandatory reasoning immediately (no extra 400).
    await orProvider.plan({ sessionId: 's', turnId: 't2', prompt: 'go', signal: new AbortController().signal })
    expect(seenBodies[2]?.['reasoning']).toEqual({ effort: 'low', exclude: true })
  })

  it('OpenAiControlPicker calls /v1/decisions on gpt-6-luna, parses choice, and disables on 403', async () => {
    const seen: Array<{ url: string; body: Record<string, unknown> }> = []
    const picker = new OpenAiControlPicker({
      apiKey: 'sk-oai',
      fetchImpl: async (url, init) => {
        seen.push({ url: String(url), body: JSON.parse(String(init?.body)) as Record<string, unknown> })
        return jsonRes({ answers: [{ name: 'pick', choice: '5', confidence: 0.97 }] })
      }
    })
    const picked = await picker.pick(
      'click settings',
      [{ id: 5, role: 'Button', label: 'Settings', x: 100, y: 50 }],
      new AbortController().signal
    )
    expect(picked).toEqual({ element: 5, confidence: 0.97 })
    expect(seen[0]?.url).toBe('https://api.openai.com/v1/decisions')
    expect(seen[0]?.body['model']).toBe('gpt-6-luna')

    const denied = new OpenAiControlPicker({
      apiKey: 'sk-oai',
      fetchImpl: async () => jsonRes({ error: { message: 'not enabled' } }, 403)
    })
    await expect(
      denied.pick('click settings', [{ id: 5, role: 'Button', label: 'Settings', x: 100, y: 50 }], new AbortController().signal)
    ).rejects.toThrow()
    expect(denied.available).toBe(false)
  })
})
