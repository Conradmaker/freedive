import { describe, expect, it, vi } from 'vitest'
import {
  AnthropicProvider,
  buildAnthropicRequest,
  parseAnthropicResponse
} from '../../src/main/providers/turn/anthropic'
import {
  buildGeminiRequest,
  GeminiProvider,
  parseGeminiResponse
} from '../../src/main/providers/turn/gemini'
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
import { postJson, ProviderHttpError } from '../../src/main/providers/http'
import { providerErrorCode, transientRetryWait } from '../../src/main/core/orchestrator'
import { toProviderResponse } from '../../src/main/providers/plan'
import { createProvider, PROVIDER_DESCRIPTORS } from '../../src/main/providers/registry'

const frame = {
  mimeType: 'image/jpeg' as const,
  dataBase64: 'AAAA',
  width: 100,
  height: 80
}

const planJson = JSON.stringify({
  say: 'Clicking the button',
  actions: [{ type: 'click', x: 500, y: 500 }]
})

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

describe('request builders', () => {
  it('builds an OpenAI Responses request with schema and image', () => {
    const body = buildOpenAIResponsesRequest({ model: 'gpt-5-mini', prompt: 'hi', frame })
    const input = (body['input'] as Array<{ content: Array<Record<string, unknown>> }>)[0]!
    expect(input.content[0]).toEqual({ type: 'input_text', text: 'hi' })
    expect(input.content[1]?.['image_url']).toBe('data:image/jpeg;base64,AAAA')
    const format = (body['text'] as { format: { type: string; schema: { properties: Record<string, unknown> } } }).format
    expect(format.type).toBe('json_schema')
    expect(format.schema.properties['actions']).toBeDefined()
  })

  it('builds an Anthropic request with base64 image block', () => {
    const body = buildAnthropicRequest({ model: 'claude-sonnet-5-5', prompt: 'hi', frame })
    const content = (body['messages'] as Array<{ content: Array<Record<string, unknown>> }>)[0]!.content
    expect(content[0]).toMatchObject({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } })
    expect(content[1]).toEqual({ type: 'text', text: 'hi' })
    // 5-series models think by default: keep steps short and leave room in the cap.
    expect(body['output_config']).toEqual({ effort: 'low' })
    expect(body['max_tokens']).toBe(2400)
    // Haiku 4.5 rejects effort.
    expect(buildAnthropicRequest({ model: 'claude-haiku-4-5', prompt: 'hi' })).not.toHaveProperty('output_config')
  })

  it('builds a Gemini request with inline data and JSON mime type', () => {
    const body = buildGeminiRequest({ prompt: 'hi', frame })
    const parts = (body['contents'] as Array<{ parts: Array<Record<string, unknown>> }>)[0]!.parts
    expect(parts[0]).toEqual({ inline_data: { mime_type: 'image/jpeg', data: 'AAAA' } })
    expect((body['generationConfig'] as Record<string, unknown>)['responseMimeType']).toBe('application/json')
    // Without a schema gemini-3.5-flash-lite left out "type" in every action (measured 12-19).
    const schema = (body['generationConfig'] as { responseSchema?: { properties: { actions: { items: { required: string[] } } } } })['responseSchema']
    expect(schema?.properties.actions.items.required).toEqual(['type'])
  })

  it('takes a done written beside the actions as the last of them, once', () => {
    const plan = (body: object): string[] => toProviderResponse({ providerId: 'cli-codex', rawText: JSON.stringify(body) }).actions.map((action) => action.type)
    const click = { type: 'click', x: 1, y: 1, label: 'Next' }
    expect(plan({ actions: [click], say: 'Next page.', done: { summary: 'Went to the next page.' } })).toEqual(['click', 'done'])
    expect(plan({ actions: [click, { type: 'done', summary: 'x' }], done: { summary: 'x' } })).toEqual(['click', 'done'])
    expect(plan({ actions: [click], done: false })).toEqual(['click'])
  })

  it('reads a used-up subscription as a limit, not as an unreadable plan', () => {
    const said = (rawText: string): string => {
      try {
        toProviderResponse({ providerId: 'cli-antigravity', rawText })
        return ''
      } catch (error) {
        return (error as Error).message
      }
    }
    const limit = said('\n⚠ Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 1h44m43s.\n')
    expect(limit).toContain('Individual quota reached')
    expect(providerErrorCode(limit)).toBe('provider-rate')
    // Asked again it would say the same.
    expect(transientRetryWait(limit)).toBeUndefined()
    expect(providerErrorCode(said("You've hit your session limit · resets 3pm"))).toBe('provider-rate')
    // Prose that only talks about a screen stays what it was.
    expect(providerErrorCode(said('I opened the storage page and it lists your plan.'))).toBe('invalid-plan')
  })

  it('reads a click written as only a control’s number', () => {
    const read = (rawText: string) => toProviderResponse({ providerId: 'plan-ollama', rawText }).actions
    expect(read('{"actions":[{"click":32}],"done":{"when":"String Methods"}}')).toMatchObject([{ type: 'click', element: 32 }, { type: 'done', when: 'String Methods' }])
    // Only a click means a control by it.
    expect(() => read('{"actions":[{"scroll":5}]}')).toThrow()
    expect(read('{"actions":[{"wait":500}]}')).toMatchObject([{ type: 'wait', ms: 500 }])
  })

  it('reads an action named by its only key, as an unschema\'d Gemini writes it', () => {
    const response = toProviderResponse({ providerId: 'gemini', rawText: '{"actions":[{"scroll":{"direction":"down","amount":5}}]}' })
    expect(response.actions).toEqual([expect.objectContaining({ type: 'scroll', direction: 'down', amount: 5 })])
  })

  it('builds a chat-completions request with data URL image', () => {
    const body = buildChatCompletionsRequest({ model: 'local', prompt: 'hi', frame })
    const content = (body['messages'] as Array<{ content: Array<Record<string, unknown>> }>)[0]!.content
    expect(content[1]).toEqual({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } })
    expect(body['response_format']).toEqual({ type: 'json_object' })
  })
})

describe('response parsers', () => {
  it('parses OpenAI responses output_text and fallback content parts', () => {
    expect(parseOpenAIResponsesResponse({ output_text: 'hello' }).text).toBe('hello')
    const parsed = parseOpenAIResponsesResponse({
      output: [{ content: [{ text: planJson }] }],
      usage: { input_tokens: 10, output_tokens: 20 }
    })
    expect(parsed.text).toBe(planJson)
    expect(parsed.usage).toEqual({ inputTokens: 10, outputTokens: 20 })
    expect(() => parseOpenAIResponsesResponse({ output: [{ content: [{ refusal: 'no' }] }] })).toThrow('refused')
  })

  it('parses Anthropic text blocks and errors on empty content', () => {
    expect(parseAnthropicResponse({ content: [{ type: 'text', text: planJson }] }).text).toBe(planJson)
    expect(() => parseAnthropicResponse({ content: [] })).toThrow('did not include text')
  })

  it('parses Gemini candidates and reports blocked responses', () => {
    const json = {
      candidates: [{ content: { parts: [{ text: planJson }] }, finishReason: 'STOP' }],
      usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 6 }
    }
    expect(parseGeminiResponse(json).text).toBe(planJson)
    expect(() => parseGeminiResponse({ candidates: [{ finishReason: 'SAFETY' }] })).toThrow('SAFETY')
  })

  it('parses chat-completions message content', () => {
    expect(parseChatCompletionsResponse({ choices: [{ message: { content: planJson } }] }).text).toBe(planJson)
    expect(() => parseChatCompletionsResponse({ choices: [] })).toThrow('did not include text')
  })
})

describe('turn providers over HTTP', () => {
  it('calls OpenAI with bearer auth and returns validated actions', async () => {
    let seenUrl = ''
    let seenAuth = ''
    const provider = new OpenAiProvider({
      apiKey: 'sk-test-secret',
      fetchImpl: async (url, init) => {
        seenUrl = String(url)
        seenAuth = new Headers(init?.headers).get('authorization') ?? ''
        return jsonResponse({ output_text: planJson })
      }
    })
    const response = await provider.plan({
      sessionId: 's',
      turnId: 't',
      prompt: 'click it',
      frame,
      signal: new AbortController().signal
    })
    expect(seenUrl).toBe('https://api.openai.com/v1/responses')
    expect(seenAuth).toBe('Bearer sk-test-secret')
    expect(response.actions).toEqual([{ type: 'click', x: 500, y: 500 }])
    expect(response.say).toBe('Clicking the button')
  })

  it('surfaces HTTP errors with provider messages', async () => {
    const provider = new AnthropicProvider({
      apiKey: 'sk-ant-test',
      fetchImpl: async () => jsonResponse({ error: { message: 'invalid x-api-key' } }, 401)
    })
    await expect(
      provider.plan({ sessionId: 's', turnId: 't', prompt: 'x', signal: new AbortController().signal })
    ).rejects.toThrow('HTTP 401: invalid x-api-key')
  })

  it('rejects invalid JSON plans from a model', async () => {
    const provider = new GeminiProvider({
      apiKey: 'AIzaTest',
      fetchImpl: async () => jsonResponse({ candidates: [{ content: { parts: [{ text: 'I cannot do that' }] } }] })
    })
    await expect(
      provider.plan({ sessionId: 's', turnId: 't', prompt: 'x', signal: new AbortController().signal })
    ).rejects.toThrow('did not contain a JSON action plan')
  })

  it('sends Gemini key in a header, never in the URL', async () => {
    let seenUrl = ''
    let seenKey = ''
    const provider = new GeminiProvider({
      apiKey: 'AIzaSecretKey',
      fetchImpl: async (url, init) => {
        seenUrl = String(url)
        seenKey = new Headers(init?.headers).get('x-goog-api-key') ?? ''
        return jsonResponse({ candidates: [{ content: { parts: [{ text: planJson }] } }] })
      }
    })
    await provider.plan({ sessionId: 's', turnId: 't', prompt: 'x', signal: new AbortController().signal })
    expect(seenUrl).not.toContain('AIzaSecretKey')
    expect(seenKey).toBe('AIzaSecretKey')
  })

  it('supports OpenAI-compatible endpoints without a key', async () => {
    let seenAuth: string | null = null
    const provider = new OpenAICompatibleProvider({
      baseUrl: 'http://localhost:11434/v1/',
      fetchImpl: async (url, init) => {
        expect(String(url)).toBe('http://localhost:11434/v1/chat/completions')
        seenAuth = new Headers(init?.headers).get('authorization')
        return jsonResponse({ choices: [{ message: { content: planJson } }] })
      }
    })
    const response = await provider.plan({ sessionId: 's', turnId: 't', prompt: 'x', signal: new AbortController().signal })
    expect(seenAuth).toBeNull()
    expect(response.actions).toHaveLength(1)
  })

  it('gives a server on this computer 3 minutes to load the model, a cloud one the usual minute', async () => {
    vi.useFakeTimers()
    try {
      const hangs: typeof fetch = (_url, init) =>
        new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))
      const settledAfter = async (baseUrl: string, ms: number): Promise<boolean> => {
        let settled = false
        const provider = new OpenAICompatibleProvider({ baseUrl, fetchImpl: hangs })
        void provider.plan({ sessionId: 's', turnId: 't', prompt: 'x', signal: new AbortController().signal })
          .catch(() => undefined).finally(() => { settled = true })
        await vi.advanceTimersByTimeAsync(ms)
        return settled
      }
      expect(await settledAfter('http://localhost:11434/v1', 61_000)).toBe(false)
      expect(await settledAfter('http://localhost:11434/v1', 181_000)).toBe(true)
      expect(await settledAfter('https://api.example.com/v1', 61_000)).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('streams the plan text to onText when the server sends events', async () => {
    const pieces = ['{"say":"Hi","actions":[{"type":"click",', '"x":5,"y":6}]}']
    const sse = pieces.map((p) => `data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`).join('') + 'data: [DONE]\n\n'
    let sentStream: unknown
    const provider = new OpenAICompatibleProvider({
      baseUrl: 'http://localhost:11434/v1',
      fetchImpl: async (_url, init) => {
        sentStream = JSON.parse(String(init?.body))['stream']
        return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } })
      }
    })
    const seen: string[] = []
    const response = await provider.plan({
      sessionId: 's',
      turnId: 't',
      prompt: 'x',
      signal: new AbortController().signal,
      onText: (delta) => seen.push(delta)
    })
    expect(sentStream).toBe(true)
    expect(seen).toEqual(pieces)
    expect(response.actions).toEqual([{ type: 'click', x: 5, y: 6 }])
    expect(response.say).toBe('Hi')
  })

  describe('streaming', () => {
    const pieces = ['{"say":"Hi","actions":[{"type":"click",', '"x":5,"y":6}]}']
    const sse = (events: unknown[]): Response =>
      new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), {
        status: 200,
        headers: { 'content-type': 'text/event-stream' }
      })
    const run = async (provider: { plan: OpenAiProvider['plan'] }) => {
      const seen: string[] = []
      const response = await provider.plan({
        sessionId: 's',
        turnId: 't',
        prompt: 'x',
        signal: new AbortController().signal,
        onText: (delta) => seen.push(delta)
      })
      expect(seen).toEqual(pieces)
      expect(response.actions).toEqual([{ type: 'click', x: 5, y: 6 }])
      return response
    }

    it('OpenAI Responses: output_text deltas, usage from response.completed', async () => {
      const response = await run(
        new OpenAiProvider({
          apiKey: 'k',
          fetchImpl: async () =>
            sse([
              ...pieces.map((delta) => ({ type: 'response.output_text.delta', delta })),
              {
                type: 'response.completed',
                response: { output_text: pieces.join(''), usage: { input_tokens: 7, output_tokens: 3 } }
              }
            ])
        })
      )
      expect(response.usage).toEqual({ inputTokens: 7, outputTokens: 3 })
    })

    it('Anthropic: content_block_delta text and message usage', async () => {
      const response = await run(
        new AnthropicProvider({
          apiKey: 'k',
          fetchImpl: async () =>
            sse([
              { type: 'message_start', message: { usage: { input_tokens: 9 } } },
              ...pieces.map((text) => ({ type: 'content_block_delta', delta: { type: 'text_delta', text } })),
              { type: 'message_delta', usage: { output_tokens: 4 } }
            ])
        })
      )
      expect(response.usage).toEqual({ inputTokens: 9, outputTokens: 4 })
    })

    it('Gemini: streamGenerateContent chunks, skipping thoughts', async () => {
      let url = ''
      await run(
        new GeminiProvider({
          apiKey: 'k',
          fetchImpl: async (input) => {
            url = String(input)
            return sse([
              { candidates: [{ content: { parts: [{ text: 'thinking…', thought: true }] } }] },
              ...pieces.map((text) => ({ candidates: [{ content: { parts: [{ text }] } }] }))
            ])
          }
        })
      )
      expect(url).toContain(':streamGenerateContent?alt=sse')
    })
  })

  it('times out long requests via AbortSignal', async () => {
    const fetchImpl: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      })
    const controller = new AbortController()
    const promise = postJson('http://example.invalid', {}, {}, { signal: controller.signal, fetchImpl })
    controller.abort()
    await expect(promise).rejects.toThrow()
  })

  it('throws a typed HTTP error', async () => {
    await expect(
      postJson('http://example.invalid', {}, {}, {
        fetchImpl: async () => new Response('bad gateway', { status: 502 })
      })
    ).rejects.toBeInstanceOf(ProviderHttpError)
  })
})

describe('provider registry', () => {
  it('lists every provider descriptor with unique ids', () => {
    const ids = PROVIDER_DESCRIPTORS.map((d) => d.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toEqual(
      expect.arrayContaining([
        'demo',
        'openai',
        'anthropic',
        'gemini',
        'openai-compatible',
        'openai-realtime',
        'cli-codex',
        'cli-claude',
        'cli-antigravity'
      ])
    )
  })

  it('creates providers and reports missing keys without billing', () => {
    expect(createProvider({ config: { providerId: 'demo' } }).descriptor.id).toBe('demo')
    expect(createProvider({ config: { providerId: 'cli-codex' } }).descriptor.transport).toBe('cli')
    expect(() => createProvider({ config: { providerId: 'openai' } })).toThrow('requires an API key')
    expect(() => createProvider({ config: { providerId: 'openai-compatible' } })).toThrow('base URL')
    expect(() => createProvider({ config: { providerId: 'nope' } })).toThrow('Unknown provider')
  })
})
