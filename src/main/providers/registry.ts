import type {
  Provider,
  ProviderConfig,
  ProviderDescriptor,
  ProviderStatusInfo
} from '@shared/provider'
import {
  deriveProviderHealth,
  UNKNOWN_LAYERS,
  type ProviderStatusV2
} from '@shared/provider-status'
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

// ---------------------------------------------------------------------------
// v0.2 three-layer status (ux-gap §5.2-2/3). Honest evidence only:
// configured (input supplied) → connected (endpoint/binary answered) →
// authenticated (credential accepted). `unauthenticated` is really produced.
// ---------------------------------------------------------------------------

export interface StatusCheckV2Context {
  config: ProviderConfig
  apiKey?: string
  authSource?: 'stored' | 'env' | 'none'
  fetchImpl?: FetchLike
  now?: () => number
  cliLoginProbe?: (providerId: string, cliPath: string) => Promise<{ loggedIn: boolean; detail?: string }>
}

function modelsUrl(providerId: string, baseUrl?: string): string | undefined {
  const root = (baseUrl ?? '').replace(/\/$/, '')
  switch (providerId) {
    case 'openai':
      return `${root || 'https://api.openai.com/v1'}/models`
    case 'anthropic':
      return `${root || 'https://api.anthropic.com/v1'}/models`
    case 'gemini':
      return `${root || 'https://generativelanguage.googleapis.com/v1beta'}/models`
    case 'openai-realtime':
      return `${root || 'https://api.openai.com/v1'}/models`
    case 'openai-compatible':
      return root ? `${root}/models` : undefined
    default:
      return undefined
  }
}

function authHeaders(providerId: string, apiKey?: string): Record<string, string> {
  if (!apiKey) return {}
  if (providerId === 'anthropic') {
    return { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }
  }
  if (providerId === 'gemini') {
    return { 'x-goog-api-key': apiKey }
  }
  return { authorization: `Bearer ${apiKey}` }
}

async function probeModelsEndpoint(
  url: string,
  headers: Record<string, string>,
  fetchImpl: FetchLike,
  timeoutMs = 8000
): Promise<{ ok: boolean; status?: number; detail?: string }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, { method: 'GET', headers, signal: controller.signal })
    if (response.ok) {
      let version: string | undefined
      try {
        const json = (await response.json()) as { data?: Array<{ id?: string }> } | null
        version = json?.data?.[0]?.id
      } catch {
        // body is best-effort evidence only
      }
      return { ok: true, status: response.status, detail: version }
    }
    let detail: string | undefined
    try {
      const text = await response.text()
      detail = text.slice(0, 160)
    } catch {
      // ignore
    }
    return { ok: false, status: response.status, detail }
  } finally {
    clearTimeout(timer)
  }
}

const CLI_BINARY_NAMES: Record<string, string> = {
  'cli-codex': 'codex',
  'cli-claude': 'claude',
  'cli-antigravity': 'agy'
}

const CLI_DOCS: Record<string, string> = {
  'cli-codex': 'https://developers.openai.com/codex/cli',
  'cli-claude': 'https://docs.anthropic.com/en/docs/claude-code',
  'cli-antigravity': 'https://antigravity.google/docs/cli'
}

/**
 * Resolve a CLI binary for display: the configured path wins, otherwise the
 * default binary name is used (PATH lookup happens at spawn time).
 */
export function resolveCliBinary(providerId: string, cliPath?: string): string {
  const configured = cliPath?.trim()
  if (configured) return configured
  return CLI_BINARY_NAMES[providerId] ?? providerId
}

/** Live v0.2 status check with real evidence per layer. Never billable. */
export async function checkProviderStatusV2(
  providerId: string,
  ctx: StatusCheckV2Context
): Promise<ProviderStatusV2> {
  const now = ctx.now ?? Date.now
  const checkedAt = now()
  const descriptor = getProviderDescriptor(providerId)
  const base: Pick<ProviderStatusV2, 'providerId' | 'checkedAt'> = { providerId, checkedAt }
  if (!descriptor) {
    return {
      ...base,
      health: 'not-configured',
      layers: { configured: false, connected: false, authenticated: false },
      detailKey: 'errors.providerUnknown',
      detailParams: { provider: providerId },
      detail: 'Unknown provider'
    }
  }

  if (providerId === 'demo') {
    return {
      ...base,
      health: 'ready',
      layers: { configured: true, connected: true, authenticated: true },
      detailKey: 'errors.providerDemoReady',
      detail: 'Offline demo provider is always available',
      authSource: 'none'
    }
  }

  if (descriptor.kind === 'cli') {
    const binary = resolveCliBinary(providerId, ctx.config.cliPath)
    const checker =
      providerId === 'cli-codex'
        ? CodexCliProvider.check
        : providerId === 'cli-claude'
          ? ClaudeCliProvider.check
          : AntigravityCliProvider.check
    const result = await checker(binary)
    if (!result.available) {
      const missing = Boolean(result.error?.includes('ENOENT'))
      return {
        ...base,
        health: missing ? 'unreachable' : 'error',
        layers: { configured: true, connected: false, authenticated: false },
        detailKey: missing ? 'errors.cliMissing' : 'errors.cliError',
        detailParams: { provider: descriptor.label, docsUrl: CLI_DOCS[providerId] ?? '' },
        detail: result.error ?? 'CLI not found',
        authSource: 'none'
      }
    }
    let loggedIn = true
    let loginDetail: string | undefined
    if (ctx.cliLoginProbe) {
      try {
        const probe = await ctx.cliLoginProbe(providerId, binary)
        loggedIn = probe.loggedIn
        loginDetail = probe.detail
      } catch {
        loggedIn = false
      }
    }
    return {
      ...base,
      health: loggedIn ? 'ready' : 'unauthenticated',
      layers: { configured: true, connected: true, authenticated: loggedIn },
      detailKey: loggedIn ? 'errors.cliReady' : 'errors.cliNotLoggedIn',
      detailParams: { provider: descriptor.label },
      detail: loggedIn ? (result.version ?? 'CLI found') : (loginDetail ?? 'CLI is not signed in'),
      version: result.version,
      resolvedPath: binary,
      authSource: 'cli-login'
    }
  }

  if (providerId === 'openai-compatible') {
    const baseUrl = ctx.config.baseUrl?.trim()
    if (!baseUrl) {
      return {
        ...base,
        health: 'not-configured',
        layers: { configured: false, connected: null, authenticated: null },
        detailKey: 'errors.compatibleBaseUrlMissing',
        detail: 'Set a base URL for the compatible endpoint.',
        authSource: ctx.apiKey ? (ctx.authSource ?? 'stored') : 'none'
      }
    }
    const url = modelsUrl('openai-compatible', baseUrl)
    if (!url) {
      return {
        ...base,
        health: 'not-configured',
        layers: { configured: false, connected: null, authenticated: null },
        detailKey: 'errors.compatibleBaseUrlMissing',
        detail: 'Set a base URL for the compatible endpoint.',
        authSource: 'none'
      }
    }
    const probe = await probeModelsEndpoint(
      url,
      authHeaders('openai-compatible', ctx.apiKey),
      ctx.fetchImpl ?? fetch
    ).catch((error: unknown): { ok: boolean; status?: number; detail?: string } => ({
      ok: false,
      detail: error instanceof Error ? error.message : String(error)
    }))
    if (probe.ok) {
      return {
        ...base,
        health: 'ready',
        layers: { configured: true, connected: true, authenticated: true },
        detailKey: 'errors.compatibleReady',
        detail: probe.detail ? `Endpoint responded (${probe.detail})` : 'Endpoint responded',
        authSource: ctx.apiKey ? (ctx.authSource ?? 'stored') : 'none'
      }
    }
    if (probe.status === 401 || probe.status === 403) {
      return {
        ...base,
        health: 'unauthenticated',
        layers: { configured: true, connected: true, authenticated: false },
        detailKey: 'errors.providerUnauthenticated',
        detailParams: { provider: descriptor.label },
        detail: probe.detail ?? `HTTP ${probe.status}`,
        authSource: ctx.apiKey ? (ctx.authSource ?? 'stored') : 'none'
      }
    }
    return {
      ...base,
      health: 'unreachable',
      layers: { configured: true, connected: false, authenticated: false },
      detailKey: 'errors.providerUnreachable',
      detailParams: { provider: descriptor.label },
      detail: probe.detail ? `HTTP ${probe.status ?? ''}: ${probe.detail}` : 'Endpoint did not respond',
      authSource: ctx.apiKey ? (ctx.authSource ?? 'stored') : 'none'
    }
  }

  // BYOK / realtime HTTP providers.
  const hasKey = Boolean(ctx.apiKey)
  if (!hasKey) {
    return {
      ...base,
      health: 'not-configured',
      layers: { configured: false, connected: null, authenticated: null },
      detailKey: 'errors.keyMissing',
      detail: 'Add an API key in Providers or set the matching environment variable.',
      authSource: 'none'
    }
  }
  const url = modelsUrl(providerId, ctx.config.baseUrl)
  if (!url) {
    return {
      ...base,
      health: 'unknown',
      layers: { configured: true, connected: null, authenticated: null },
      detailKey: 'errors.keyPresentUnverified',
      detail: 'API key configured (not verified)',
      authSource: ctx.authSource ?? 'stored'
    }
  }
  const probe = await probeModelsEndpoint(url, authHeaders(providerId, ctx.apiKey), ctx.fetchImpl ?? fetch).catch(
    (error: unknown): { ok: boolean; status?: number; detail?: string } => ({
      ok: false,
      detail: error instanceof Error ? error.message : String(error)
    })
  )
  if (probe.ok) {
    return {
      ...base,
      health: 'ready',
      layers: { configured: true, connected: true, authenticated: true },
      detailKey: 'errors.providerReady',
      detailParams: { provider: descriptor.label },
      detail: probe.detail ?? 'Key verified',
      version: probe.detail,
      authSource: ctx.authSource ?? 'stored'
    }
  }
  if (probe.status === 401 || probe.status === 403) {
    return {
      ...base,
      health: 'unauthenticated',
      layers: { configured: true, connected: true, authenticated: false },
      detailKey: 'errors.providerUnauthenticated',
      detailParams: { provider: descriptor.label },
      detail: probe.detail ?? `HTTP ${probe.status}`,
      authSource: ctx.authSource ?? 'stored'
    }
  }
  return {
    ...base,
    health: 'unreachable',
    layers: { configured: true, connected: false, authenticated: false },
    detailKey: 'errors.providerUnreachable',
    detailParams: { provider: descriptor.label },
    detail: probe.detail ? `HTTP ${probe.status ?? ''}: ${probe.detail}` : 'Endpoint did not respond',
    authSource: ctx.authSource ?? 'stored'
  }
}

export { UNKNOWN_LAYERS, deriveProviderHealth }
export type { ProviderStatusV2 }
