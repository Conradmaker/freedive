import type {
  Provider,
  ProviderConfig,
  ProviderDescriptor,
  ProviderStatusInfo
} from '@shared/provider'
import { DEMO_DESCRIPTOR, DemoProvider } from '../core/demo-provider'
import { AntigravityCliProvider, ANTIGRAVITY_CLI_DESCRIPTOR } from './cli/antigravity'
import { ClaudeCliProvider, CLAUDE_CLI_DESCRIPTOR } from './cli/claude'
import { CodexCliProvider, CODEX_CLI_DESCRIPTOR } from './cli/codex'
import { AnthropicProvider, ANTHROPIC_DESCRIPTOR } from './turn/anthropic'
import { GeminiProvider, GEMINI_DESCRIPTOR } from './turn/gemini'
import { OpenAiProvider, OPENAI_DESCRIPTOR } from './turn/openai'
import {
  OpenAICompatibleProvider,
  OPENAI_COMPATIBLE_DESCRIPTOR
} from './turn/openai-compatible'
import {
  OpenAIRealtimeProvider,
  OPENAI_REALTIME_DESCRIPTOR
} from './realtime/openai-realtime'
import type { FetchLike } from './http'

export const PROVIDER_DESCRIPTORS: ProviderDescriptor[] = [
  DEMO_DESCRIPTOR,
  OPENAI_DESCRIPTOR,
  ANTHROPIC_DESCRIPTOR,
  GEMINI_DESCRIPTOR,
  OPENAI_COMPATIBLE_DESCRIPTOR,
  OPENAI_REALTIME_DESCRIPTOR,
  CODEX_CLI_DESCRIPTOR,
  CLAUDE_CLI_DESCRIPTOR,
  ANTIGRAVITY_CLI_DESCRIPTOR
]

export function getProviderDescriptor(id: string): ProviderDescriptor | undefined {
  return PROVIDER_DESCRIPTORS.find((descriptor) => descriptor.id === id)
}

export interface CreateProviderContext {
  config: ProviderConfig
  apiKey?: string
  env?: Record<string, string | undefined>
  fetchImpl?: FetchLike
}

export function createProvider(ctx: CreateProviderContext): Provider {
  const { config } = ctx
  const apiKey = config.apiKey ?? ctx.apiKey
  switch (config.providerId) {
    case 'demo':
      return new DemoProvider()
    case 'openai':
      if (!apiKey) throw new Error('OpenAI requires an API key. Add one in Settings or set OPENAI_API_KEY.')
      return new OpenAiProvider({
        apiKey,
        model: config.model,
        baseUrl: config.baseUrl,
        fetchImpl: ctx.fetchImpl
      })
    case 'anthropic':
      if (!apiKey) throw new Error('Anthropic requires an API key. Add one in Settings or set ANTHROPIC_API_KEY.')
      return new AnthropicProvider({
        apiKey,
        model: config.model,
        baseUrl: config.baseUrl,
        fetchImpl: ctx.fetchImpl
      })
    case 'gemini':
      if (!apiKey) throw new Error('Gemini requires an API key. Add one in Settings or set GEMINI_API_KEY.')
      return new GeminiProvider({
        apiKey,
        model: config.model,
        baseUrl: config.baseUrl,
        fetchImpl: ctx.fetchImpl
      })
    case 'openai-compatible': {
      const baseUrl = config.baseUrl ?? ctx.env?.['FREEDIVE_COMPAT_BASE_URL']
      if (!baseUrl) {
        throw new Error('OpenAI-compatible provider requires a base URL (e.g. http://localhost:11434/v1).')
      }
      return new OpenAICompatibleProvider({
        apiKey,
        model: config.model,
        baseUrl,
        fetchImpl: ctx.fetchImpl
      })
    }
    case 'cli-codex':
      return new CodexCliProvider({ cliPath: config.cliPath, model: config.model })
    case 'cli-claude':
      return new ClaudeCliProvider({ cliPath: config.cliPath, model: config.model })
    case 'cli-antigravity':
      return new AntigravityCliProvider({ cliPath: config.cliPath, model: config.model })
    default:
      throw new Error(`Unknown provider: ${config.providerId}`)
  }
}

export function createRealtimeProvider(config: ProviderConfig, apiKey?: string): OpenAIRealtimeProvider {
  if (!apiKey) {
    throw new Error('OpenAI Realtime requires an API key. Add one in Settings or set OPENAI_API_KEY.')
  }
  return new OpenAIRealtimeProvider({
    apiKey,
    model: config.model && config.model !== 'demo' ? config.model : undefined,
    baseUrl: config.baseUrl
  })
}

export interface StatusCheckContext {
  config: ProviderConfig
  apiKey?: string
}

/** Best-effort provider status check without making billable model requests. */
export async function checkProviderStatus(
  providerId: string,
  ctx: StatusCheckContext
): Promise<ProviderStatusInfo> {
  const descriptor = getProviderDescriptor(providerId)
  if (!descriptor) {
    return { providerId, status: 'not-configured', detail: 'Unknown provider' }
  }
  if (providerId === 'demo') {
    return { providerId, status: 'ready', detail: 'Offline demo provider is always available' }
  }
  if (providerId === 'cli-codex') {
    const result = await CodexCliProvider.check(ctx.config.cliPath)
    return toStatus(providerId, result, 'Codex CLI not found. Install the codex CLI and log in with your ChatGPT plan.')
  }
  if (providerId === 'cli-claude') {
    const result = await ClaudeCliProvider.check(ctx.config.cliPath)
    return toStatus(providerId, result, 'Claude CLI not found. Install the claude CLI and log in with your Claude plan.')
  }
  if (providerId === 'cli-antigravity') {
    const result = await AntigravityCliProvider.check(ctx.config.cliPath)
    return toStatus(providerId, result, 'Antigravity CLI not found. Install the agy CLI and log in with your Google plan.')
  }
  if (providerId === 'openai-compatible') {
    if (!ctx.config.baseUrl) {
      return { providerId, status: 'not-configured', detail: 'Set a base URL for the compatible endpoint.' }
    }
    return { providerId, status: 'ready', detail: `Endpoint: ${ctx.config.baseUrl}` }
  }
  if (!ctx.apiKey) {
    return {
      providerId,
      status: 'not-configured',
      detail: 'Add an API key in Settings or set the matching environment variable.'
    }
  }
  return { providerId, status: 'ready', detail: 'API key configured' }
}

function toStatus(
  providerId: string,
  result: { available: boolean; version?: string; error?: string },
  missingDetail: string
): ProviderStatusInfo {
  if (result.available) {
    return { providerId, status: 'ready', detail: result.version ?? 'CLI found', version: result.version }
  }
  const missing = result.error?.includes('ENOENT')
  return {
    providerId,
    status: missing ? 'missing-cli' : 'error',
    detail: missing ? missingDetail : result.error ?? missingDetail
  }
}
