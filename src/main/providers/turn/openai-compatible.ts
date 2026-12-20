import type { FramePayload, Provider, ProviderRequest, ProviderResponse, ProviderUsage } from '@shared/provider'

import { OPENAI_COMPATIBLE_DESCRIPTOR } from '@shared/provider-descriptors'

export { OPENAI_COMPATIBLE_DESCRIPTOR }
import { checkBaseUrl, postJson, warmHost, type FetchLike } from '../http'
import { toProviderResponse } from '../plan'

/** How long a server on this computer may take to start answering (loading the model included). */
const LOCAL_FIRST_ANSWER_MS = 180_000

export interface OpenAICompatibleConfig {
  apiKey?: string
  model?: string
  baseUrl: string
  maxOutputTokens?: number
  fetchImpl?: FetchLike
}

function isLocalEndpoint(baseUrl?: string): boolean {
  if (!baseUrl) return false
  try {
    const { hostname } = new URL(baseUrl)
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]'
  } catch {
    return false
  }
}

function isOllamaEndpoint(baseUrl?: string): boolean {
  if (!baseUrl) return false
  try {
    const parsed = new URL(baseUrl)
    return parsed.port === '11434' || parsed.pathname.toLowerCase().includes('ollama')
  } catch {
    return false
  }
}

function isOpenRouterEndpoint(baseUrl?: string): boolean {
  if (!baseUrl) return false
  try {
    const { hostname } = new URL(baseUrl)
    return hostname === 'openrouter.ai' || hostname.endsWith('.openrouter.ai')
  } catch {
    return false
  }
}

function isDeepSeekEndpoint(baseUrl?: string, model?: string): boolean {
  if (model && /deepseek-reasoner/i.test(model)) return true
  if (!baseUrl) return false
  try {
    const { hostname } = new URL(baseUrl)
    return hostname === 'api.deepseek.com' || hostname.endsWith('.deepseek.com')
  } catch {
    return false
  }
}

export function buildChatCompletionsRequest(input: {
  model: string
  prompt: string
  systemPrompt?: string
  userPrompt?: string
  frame?: FramePayload
  maxOutputTokens?: number
  baseUrl?: string
  useJsonFormat?: boolean
  openRouterReasoning?: 'off' | 'low' | 'omit'
}): Record<string, unknown> {
  const promptText = input.systemPrompt ? (input.userPrompt ?? input.prompt) : input.prompt
  const content: unknown[] = [{ type: 'text', text: promptText }]
  if (input.frame) {
    content.push({
      type: 'image_url',
      image_url: { url: `data:${input.frame.mimeType};base64,${input.frame.dataBase64}` }
    })
  }
  const messages: unknown[] = []
  if (input.systemPrompt) {
    messages.push({ role: 'system', content: input.systemPrompt })
  }
  messages.push({ role: 'user', content })
  const local = isLocalEndpoint(input.baseUrl)
  const ollama = isOllamaEndpoint(input.baseUrl)
  const openRouter = isOpenRouterEndpoint(input.baseUrl)
  const deepSeek = isDeepSeekEndpoint(input.baseUrl, input.model)
  const includeJsonFormat = input.useJsonFormat ?? !local
  const reasoningMode = input.openRouterReasoning ?? (openRouter ? 'off' : 'omit')
  const openRouterReasoningBlock =
    reasoningMode === 'off'
      ? { reasoning: { enabled: false } }
      : reasoningMode === 'low'
        ? { reasoning: { effort: 'low', exclude: true } }
        : {}
  const maxTokens =
    reasoningMode === 'low'
      ? Math.max(input.maxOutputTokens ?? 2400, 2400)
      : (input.maxOutputTokens ?? 2400)
  return {
    model: input.model,
    messages,
    ...(includeJsonFormat ? { response_format: { type: 'json_object' } } : {}),
    ...(ollama ? { think: false, keep_alive: '10m' } : {}),
    ...openRouterReasoningBlock,
    ...(deepSeek ? { thinking: { type: 'disabled' } } : {}),
    temperature: 0,
    max_tokens: maxTokens
  }
}

export function parseChatCompletionsResponse(json: unknown): { text: string; usage?: ProviderUsage } {
  if (typeof json !== 'object' || json === null) throw new Error('Empty chat-completions response')
  const record = json as Record<string, unknown>
  const choices = Array.isArray(record['choices']) ? (record['choices'] as Array<Record<string, unknown>>) : []
  const message = choices[0]?.['message'] as Record<string, unknown> | undefined
  let text = ''
  if (typeof message?.['content'] === 'string') text = message['content']
  else if (Array.isArray(message?.['content'])) {
    text = (message['content'] as Array<Record<string, unknown>>)
      .map((part) => (typeof part['text'] === 'string' ? part['text'] : ''))
      .join('\n')
  }
  if (!text) throw new Error('Chat-completions response did not include text')
  const usageRaw = record['usage'] as Record<string, unknown> | undefined
  const promptDetails = usageRaw?.['prompt_tokens_details'] as Record<string, unknown> | undefined
  const cachedInputTokens =
    typeof promptDetails?.['cached_tokens'] === 'number' ? promptDetails['cached_tokens'] : undefined
  return {
    text,
    usage: usageRaw
      ? {
          inputTokens: typeof usageRaw['prompt_tokens'] === 'number' ? usageRaw['prompt_tokens'] : undefined,
          outputTokens: typeof usageRaw['completion_tokens'] === 'number' ? usageRaw['completion_tokens'] : undefined,
          ...(cachedInputTokens !== undefined ? { cachedInputTokens } : {})
        }
      : undefined
  }
}

/** Text piece of one streamed chat-completions chunk. */
function chatDelta(data: unknown): string {
  const choices = (data as { choices?: Array<{ delta?: { content?: unknown } }> } | null)?.choices
  const content = choices?.[0]?.delta?.content
  return typeof content === 'string' ? content : ''
}

export class OpenAICompatibleProvider implements Provider {
  readonly descriptor = OPENAI_COMPATIBLE_DESCRIPTOR
  private readonly model: string
  private readonly baseUrl: string
  private readonly timeoutMs: number | undefined
  private readonly mandatoryReasoning = new Set<string>()
  private warmedAt = -Infinity

  constructor(private readonly config: OpenAICompatibleConfig) {
    if (!config.baseUrl) throw new Error('OpenAI-compatible provider requires a base URL')
    const check = checkBaseUrl(config.baseUrl, { allowCleartextLoopback: true })
    if (!check.ok) {
      throw new Error(`OpenAI-compatible base URL is invalid (${check.reason ?? 'invalid'})`)
    }
    this.model = config.model ?? OPENAI_COMPATIBLE_DESCRIPTOR.defaultModel ?? 'local-model'
    this.baseUrl = config.baseUrl.trim().replace(/\/$/, '')
    // Plain http is allowed only on this computer: a local server may first load the model (Ollama on
    // a laptop can take minutes), so it gets longer to start answering than a cloud API.
    this.timeoutMs = /^http:/i.test(this.baseUrl) ? LOCAL_FIRST_ANSWER_MS : undefined
  }

  /** Pre-warm TLS/TCP connection while the user is speaking (debounced to 3s). */
  warm(): void {
    const now = Date.now()
    if (now - this.warmedAt < 3000) return
    this.warmedAt = now
    const headers: Record<string, string> = {}
    if (this.config.apiKey) headers['authorization'] = `Bearer ${this.config.apiKey}`
    warmHost(`${this.baseUrl}/models`, headers, this.config.fetchImpl)
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    const openRouter = isOpenRouterEndpoint(this.baseUrl)
    const initialReasoning = openRouter
      ? this.mandatoryReasoning.has(this.model)
        ? 'low'
        : 'off'
      : 'omit'
    const buildBody = (overrides?: {
      useJsonFormat?: boolean
      openRouterReasoning?: 'off' | 'low' | 'omit'
      includeStreamOptions?: boolean
    }) => {
      const b = buildChatCompletionsRequest({
        model: this.model,
        prompt: request.prompt,
        systemPrompt: request.systemPrompt,
        userPrompt: request.userPrompt,
        frame: request.frame,
        maxOutputTokens: this.config.maxOutputTokens,
        baseUrl: this.baseUrl,
        openRouterReasoning: overrides?.openRouterReasoning ?? initialReasoning,
        ...(overrides?.useJsonFormat !== undefined ? { useJsonFormat: overrides.useJsonFormat } : {})
      })
      if (onEvent) {
        b['stream'] = true
        if (!isLocalEndpoint(this.baseUrl) && overrides?.includeStreamOptions !== false) {
          b['stream_options'] = { include_usage: true }
        }
      }
      return b
    }
    const headers: Record<string, string> = {}
    if (this.config.apiKey) headers['authorization'] = `Bearer ${this.config.apiKey}`
    if (openRouter) {
      headers['HTTP-Referer'] = 'https://freedive.app'
      headers['X-Title'] = 'Freedive'
    }
    // Stream when the caller can act on partial plans; servers that ignore it answer as usual.
    let streamedText = ''
    let streamedUsage: ProviderUsage | undefined
    const onEvent = request.onText
      ? (data: unknown): void => {
          const rec = data as { usage?: Record<string, unknown> } | null
          if (rec?.usage) {
            const promptDetails = rec.usage['prompt_tokens_details'] as Record<string, unknown> | undefined
            const cachedInputTokens =
              typeof promptDetails?.['cached_tokens'] === 'number'
                ? promptDetails['cached_tokens']
                : undefined
            streamedUsage = {
              inputTokens: typeof rec.usage['prompt_tokens'] === 'number' ? rec.usage['prompt_tokens'] : undefined,
              outputTokens: typeof rec.usage['completion_tokens'] === 'number' ? rec.usage['completion_tokens'] : undefined,
              ...(cachedInputTokens !== undefined ? { cachedInputTokens } : {})
            }
          }
          const delta = chatDelta(data)
          if (!delta) return
          streamedText += delta
          request.onText?.(delta)
        }
      : undefined
    const body = buildBody()
    let response
    try {
      response = await postJson(`${this.baseUrl}/chat/completions`, headers, body, {
        signal: request.signal,
        fetchImpl: this.config.fetchImpl,
        timeoutMs: this.timeoutMs,
        onEvent
      })
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      if (body['stream_options'] && /stream_options/i.test(msg)) {
        response = await postJson(`${this.baseUrl}/chat/completions`, headers, buildBody({ includeStreamOptions: false }), {
          signal: request.signal,
          fetchImpl: this.config.fetchImpl,
          timeoutMs: this.timeoutMs,
          onEvent
        })
      } else if (body['response_format'] && /response_format|json_object/i.test(msg)) {
        response = await postJson(`${this.baseUrl}/chat/completions`, headers, buildBody({ useJsonFormat: false }), {
          signal: request.signal,
          fetchImpl: this.config.fetchImpl,
          timeoutMs: this.timeoutMs,
          onEvent
        })
      } else if (openRouter && initialReasoning === 'off' && /400|reasoning.*mandatory|cannot.*disable.*reasoning|reasoning/i.test(msg)) {
        this.mandatoryReasoning.add(this.model)
        response = await postJson(`${this.baseUrl}/chat/completions`, headers, buildBody({ openRouterReasoning: 'low' }), {
          signal: request.signal,
          fetchImpl: this.config.fetchImpl,
          timeoutMs: this.timeoutMs,
          onEvent
        })
      } else {
        throw error
      }
    }
    const parsed = response.json === undefined && streamedText
      ? { text: streamedText, usage: streamedUsage }
      : parseChatCompletionsResponse(response.json)
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: this.model,
      rawText: parsed.text,
      usage: parsed.usage ?? streamedUsage,
      latency: { inferenceMs: Date.now() - started }
    })
  }
}
