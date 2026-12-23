import { describe, expect, it, vi } from 'vitest'
import { ActionStream, LivePlan } from '../../src/main/core/action-stream'
import { extractJsonPayload, repairLocalVlmJson } from '../../src/main/core/plan-json'
import { postJson, ProviderHttpError, warmHost } from '../../src/main/providers/http'
import { classifyModelSpeedTier, recommendModelsFor, speedTierLabel } from '../../src/main/providers/model-advisor'
import { AnthropicProvider, parseAnthropicResponse } from '../../src/main/providers/turn/anthropic'
import { CompatControlPicker } from '../../src/main/providers/turn/compat-picker'
import { GeminiProvider, parseGeminiResponse } from '../../src/main/providers/turn/gemini'
import {
  buildOpenAIResponsesRequest,
  OpenAiProvider,
  parseOpenAIResponsesResponse
} from '../../src/main/providers/turn/openai'
import {
  buildChatCompletionsRequest,
  OpenAICompatibleProvider,
  parseChatCompletionsResponse
} from '../../src/main/providers/turn/openai-compatible'

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers }
  })
}

function sseResponse(lines: string[]): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(`${lines.join('\n')}\n`))
      controller.close()
    }
  })
  return new Response(stream, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' }
  })
}

describe('Wave 4: Provider resilience, cache usage, model advisor & streaming', () => {
  it('exposes retryAfterMs and retryable on ProviderHttpError, ignores SSE comments, and warms hosts safely', async () => {
    const err429 = new ProviderHttpError(429, 'rate limit', { retryAfterMs: 1200 })
    expect(err429.retryable).toBe(true)
    expect(err429.retryAfterMs).toBe(1200)
    expect(new ProviderHttpError(400, 'bad request').retryable).toBe(false)

    const seen: unknown[] = []
    await postJson(
      'https://example.test/stream',
      {},
      { ok: true },
      {
        fetchImpl: async () =>
          sseResponse([
            ': keep-alive heartbeat',
            '',
            'data: {"delta":"hi"}',
            ': another comment',
            'data: [DONE]'
          ]),
        onEvent: (ev) => seen.push(ev)
      }
    )
    expect(seen).toEqual([{ delta: 'hi' }])

    const warmFetch = vi.fn().mockRejectedValue(new Error('offline'))
    warmHost('https://api.example.test/models', {}, warmFetch)
    expect(warmFetch).toHaveBeenCalledTimes(1)
  })

  it('uses minimal effort on luna/nano OpenAI models, parses cached_tokens, and retries 400 without reasoning/cache_key', async () => {
    const lunaBody = buildOpenAIResponsesRequest({ model: 'gpt-6-luna', prompt: 'hi', sessionId: 's1' })
    expect(lunaBody['reasoning']).toEqual({ effort: 'minimal' })
    const miniBody = buildOpenAIResponsesRequest({ model: 'gpt-5-mini', prompt: 'hi', sessionId: 's1' })
    expect(miniBody['reasoning']).toEqual({ effort: 'low' })

    const parsed = parseOpenAIResponsesResponse({
      output_text: '{"actions":[{"type":"done"}]}',
      usage: { input_tokens: 1000, output_tokens: 50, input_tokens_details: { cached_tokens: 800 } }
    })
    expect(parsed.usage).toEqual({ inputTokens: 1000, outputTokens: 50, cachedInputTokens: 800 })

    const bodies: Array<Record<string, unknown>> = []
    const fetchImpl = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      const parsedBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      bodies.push(parsedBody)
      if (bodies.length === 1) {
        return jsonResponse({ error: { message: 'Unknown parameter: prompt_cache_key' } }, 400)
      }
      return jsonResponse({ output_text: '{"actions":[{"type":"done"}]}' })
    })
    const provider = new OpenAiProvider({ apiKey: 'test', model: 'gpt-6.1-terra', fetchImpl })
    const res = await provider.plan({
      sessionId: 's1',
      turnId: 't1',
      prompt: 'test',
      signal: new AbortController().signal
    })
    expect(res.actions[0]?.type).toBe('done')
    expect(bodies).toHaveLength(2)
    expect(bodies[1]?.['prompt_cache_key']).toBeUndefined()
    expect(bodies[1]?.['reasoning']).toBeUndefined()
  })

  it('parses Anthropic cache_read_input_tokens and retries 400 without output_config', async () => {
    const parsed = parseAnthropicResponse({
      content: [{ type: 'text', text: '{"actions":[{"type":"done"}]}' }],
      usage: { input_tokens: 200, cache_read_input_tokens: 1200, cache_creation_input_tokens: 100, output_tokens: 40 }
    })
    expect(parsed.usage).toEqual({ inputTokens: 1500, outputTokens: 40, cachedInputTokens: 1200 })

    const bodies: Array<Record<string, unknown>> = []
    const fetchImpl = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      const parsedBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      bodies.push(parsedBody)
      if (bodies.length === 1) {
        return jsonResponse({ error: { message: 'output_config: Extra inputs are not permitted' } }, 400)
      }
      return jsonResponse({ content: [{ type: 'text', text: '{"actions":[{"type":"done"}]}' }] })
    })
    const provider = new AnthropicProvider({ apiKey: 'test', model: 'claude-sonnet-5-5', fetchImpl })
    const res = await provider.plan({
      sessionId: 's1',
      turnId: 't1',
      prompt: 'test',
      signal: new AbortController().signal
    })
    expect(res.actions[0]?.type).toBe('done')
    expect(bodies).toHaveLength(2)
    expect(bodies[0]?.['output_config']).toEqual({ effort: 'low' })
    expect(bodies[1]?.['output_config']).toBeUndefined()
  })

  it('plans on the fastest Claude, at effort low, when no Anthropic model is chosen (Freefall default, TASK-55)', async () => {
    const bodies: Array<Record<string, unknown>> = []
    const fetchImpl = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      return jsonResponse({ content: [{ type: 'text', text: '{"actions":[{"type":"done"}]}' }] })
    })
    const provider = new AnthropicProvider({ apiKey: 'test', fetchImpl })
    await provider.plan({ sessionId: 's1', turnId: 't1', prompt: 'test', signal: new AbortController().signal })
    expect(bodies[0]?.['model']).toBe('claude-haiku-5-5')
    expect(bodies[0]?.['output_config']).toEqual({ effort: 'low' })
  })

  it('parses Gemini cachedContentTokenCount and steps down thinkingConfig fallback ladder on 400', async () => {
    const parsed = parseGeminiResponse({
      candidates: [{ content: { parts: [{ text: '{"actions":[{"type":"done"}]}' }] } }],
      usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 30, cachedContentTokenCount: 700 }
    })
    expect(parsed.usage).toEqual({ inputTokens: 900, outputTokens: 30, cachedInputTokens: 700 })

    const thinkingConfigs: Array<unknown> = []
    const fetchImpl = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      const parsedBody = JSON.parse(String(init?.body)) as { generationConfig?: { thinkingConfig?: unknown } }
      thinkingConfigs.push(parsedBody.generationConfig?.thinkingConfig)
      if (thinkingConfigs.length <= 2) {
        return jsonResponse({ error: { message: 'thinkingConfig not supported for this model' } }, 400)
      }
      return jsonResponse({
        candidates: [{ content: { parts: [{ text: '{"actions":[{"type":"done"}]}' }] } }]
      })
    })
    const provider = new GeminiProvider({ apiKey: 'test', model: 'gemini-3.5-flash-lite', fetchImpl })
    const res = await provider.plan({
      sessionId: 's1',
      turnId: 't1',
      prompt: 'test',
      signal: new AbortController().signal
    })
    expect(res.actions[0]?.type).toBe('done')
    expect(thinkingConfigs).toEqual([{ thinkingLevel: 'minimal' }, { thinkingBudget: 0 }, undefined])
  })

  it('adds OpenRouter attribution headers, Ollama keep_alive, cached_tokens, and CompatPicker low-latency flags', async () => {
    const ollamaBody = buildChatCompletionsRequest({
      model: 'qwen2.5vl:7b',
      prompt: 'hi',
      baseUrl: 'http://localhost:11434/v1'
    })
    expect(ollamaBody['think']).toBe(false)
    expect(ollamaBody['keep_alive']).toBe('10m')

    const parsed = parseChatCompletionsResponse({
      choices: [{ message: { content: '{"actions":[{"type":"done"}]}' } }],
      usage: { prompt_tokens: 500, completion_tokens: 20, prompt_tokens_details: { cached_tokens: 400 } }
    })
    expect(parsed.usage).toEqual({ inputTokens: 500, outputTokens: 20, cachedInputTokens: 400 })

    let seenHeaders: Record<string, string> = {}
    const bodies: Array<Record<string, unknown>> = []
    const fetchImpl = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      seenHeaders = (init?.headers ?? {}) as Record<string, string>
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      if (bodies.length === 1) {
        return jsonResponse({ error: { message: 'Unknown parameter stream_options' } }, 400)
      }
      return jsonResponse({ choices: [{ message: { content: '{"actions":[{"type":"done"}]}' } }] })
    })
    const provider = new OpenAICompatibleProvider({
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'or-key',
      model: 'google/gemini-2.5-flash-lite',
      fetchImpl
    })
    await provider.plan({
      sessionId: 's1',
      turnId: 't1',
      prompt: 'hi',
      signal: new AbortController().signal,
      onText: () => undefined
    })
    expect(seenHeaders['HTTP-Referer']).toBe('https://freedive.app')
    expect(seenHeaders['X-Title']).toBe('Freedive')
    expect(bodies[0]?.['stream_options']).toEqual({ include_usage: true })
    expect(bodies[1]?.['stream_options']).toBeUndefined()

    // CompatPicker disables reasoning on OpenRouter and uses max_tokens: 48.
    let pickerBody: Record<string, unknown> | undefined
    const picker = new CompatControlPicker({
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'google/gemini-2.5-flash-lite',
      apiKey: 'or-key',
      fetchImpl: async (_url, init) => {
        pickerBody = JSON.parse(String(init?.body)) as Record<string, unknown>
        return jsonResponse({ choices: [{ message: { content: '{"element":1,"confidence":0.95}' } }] })
      }
    })
    const picked = await picker.pick('click Save', [{ id: 1, role: 'Button', label: 'Save', x: 500, y: 500 }], new AbortController().signal)
    expect(picked?.element).toBe(1)
    expect(pickerBody?.['reasoning']).toEqual({ enabled: false })
    expect(pickerBody?.['max_tokens']).toBe(48)
  })

  it('classifies speed tiers and recommends models per provider', () => {
    expect(recommendModelsFor('gemini')?.fast).toBe('gemini-3.5-flash-lite')
    expect(recommendModelsFor('openai')?.realtime).toBe('gpt-realtime-2')
    expect(classifyModelSpeedTier('gemini-live-duplex-1')).toBe('realtime')
    expect(classifyModelSpeedTier('gpt-6-luna')).toBe('ultra-fast')
    expect(classifyModelSpeedTier('claude-sonnet-5-5')).toBe('fast')
    expect(classifyModelSpeedTier('claude-opus-4-6')).toBe('deep')
    expect(speedTierLabel('ultra-fast')).toBe('Ultra-fast')
  })

  it('recovers local-VLM JSON comments, trailing commas, and single-quoted keys without corrupting URLs', () => {
    const messy = `{
      // Open docs URL with // inside a double-quoted string
      'actions': [
        { type: "open-app", app: "https://example.com/path//keep", }, /* inline note */
      ],
      say: "Opening docs",
    }`
    const repaired = repairLocalVlmJson(messy)
    expect(repaired).toContain('https://example.com/path//keep')
    const payload = extractJsonPayload(messy) as { actions: Array<{ type: string; app: string }>; say: string }
    expect(payload.actions).toEqual([{ type: 'open-app', app: 'https://example.com/path//keep' }])
    expect(payload.say).toBe('Opening docs')
  })

  it('fires ActionStream and LivePlan onSay callback immediately while streaming', () => {
    const said: string[] = []
    const actions: string[] = []
    const stream = new ActionStream(
      (a) => actions.push(a.type),
      (s) => said.push(s)
    )
    stream.push('{"say": "Opening')
    expect(said).toEqual([])
    stream.push(' Safari now", "actions": [')
    expect(said).toEqual(['Opening Safari now'])
    expect(actions).toEqual([])
    stream.push('{"type":"open-app","app":"Safari"}]}')
    expect(said).toEqual(['Opening Safari now']) // emitted once only
    expect(actions).toEqual(['open-app'])

    const liveSaid: string[] = []
    const live = new LivePlan((s) => liveSaid.push(s))
    live.push('{"say":"Ready","actions":[{"type":"done"}]}')
    expect(liveSaid).toEqual(['Ready'])
    expect(live.actions[0]?.type).toBe('done')
  })
})
