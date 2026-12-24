import { ACP_AGENT_SPECS, AcpCliProvider, isAcpAgentId } from './cli/acp-agents'
import type {
  Provider,
  ProviderConfig,
  ProviderDescriptor,
  ProviderStatusInfo,
  RealtimeProvider
} from '@shared/provider'
import {
  deriveProviderHealth,
  UNKNOWN_LAYERS,
  type ProviderAuthInfo,
  type ProviderDiagnostics,
  type ProviderModelInfo,
  type ProviderStatusV2
} from '@shared/provider-status'
import { getCliProviderMeta, isCliProviderId, type CliProviderId } from '@shared/cli-providers'
import { DemoProvider } from '../core/demo-provider'
import { getLoginShellAddedPathDirs, getLoginShellEnvState } from '../app/login-shell-env'
import { AntigravityCliProvider } from './cli/antigravity'
import { ClaudeCliProvider } from './cli/claude'
import { CodexCliProvider } from './cli/codex'
import { redactCliOutput, type CliAuthStatus } from './cli/cli-runner'
import { resolveCliExecutable } from './cli/executable-resolution'
import { getCliModelCatalog, type RunModelsCommand } from './cli/model-catalog'
import { fetchCatalog, isTestedModel, type CatalogVendor } from './catalog'
import { detectLocalServers, visionFirst } from './local-detect'
import { AnthropicProvider } from './turn/anthropic'
import { GeminiProvider } from './turn/gemini'
import { OpenAiProvider } from './turn/openai'
import { OpenAICompatibleProvider } from './turn/openai-compatible'
import { OpenAIRealtimeProvider } from './realtime/openai-realtime'
import { GeminiLiveProvider } from './realtime/gemini-live'
import { GeminiDuplexProvider } from './realtime/gemini-duplex'
import { checkBaseUrl, type FetchLike } from './http'
import { cachedPlanModels, defaultPlanModel, leastThinking, offeredModels, planModelInfo, planModels } from './models-dev'
import { planProvider, planRegion, type PlanProvider } from '@shared/plan-providers'

import { getProviderDescriptor, PROVIDER_DESCRIPTORS } from '@shared/provider-descriptors'

export { getProviderDescriptor, PROVIDER_DESCRIPTORS }

export interface CreateProviderContext {
  config: ProviderConfig
  apiKey?: string
  env?: Record<string, string | undefined>
  fetchImpl?: FetchLike
  /** Where the public model list is kept (settings dir). */
  catalogDir?: string
}

function createPlanProvider(plan: PlanProvider, ctx: CreateProviderContext, apiKey: string | undefined): Provider {
  if (!apiKey) throw new Error(`${plan.label} requires its own API key. Add one in Settings or set ${plan.keyEnv[0]}.`)
  const { config } = ctx
  const region = planRegion(plan, config.baseUrl)
  const model = config.model?.trim() || defaultPlanModel(plan, offeredModels(plan, [], cachedPlanModels(ctx.catalogDir, region.catalog)))
  const info = planModelInfo(plan, region.baseUrl, model, ctx.catalogDir)
  const off = leastThinking(plan.thinkingOff, info)
  const least = plan.streamsAt && off ? [{ reasoning_effort: plan.streamsAt }, ...off] : off
  return new OpenAICompatibleProvider({
    apiKey,
    model,
    baseUrl: region.baseUrl,
    fetchImpl: ctx.fetchImpl,
    plan: {
      descriptor: getProviderDescriptor(plan.id)!,
      ...(least ? { thinking: config.effort ? [{ reasoning_effort: config.effort }, ...least] : least } : {}),
      ...(info?.fixedTemperature ? { fixedTemperature: true } : {}),
      // "Cloud models do not support structured outputs" (docs.ollama.com/capabilities/structured-outputs), and MiniMax
      // documents JSON mode for MiniMax-Text-01 only, which no plan has (platform.minimax.io, read 2026-12-23).
      ...(plan.streamsAt || plan.id === 'plan-ollama' || plan.id === 'plan-minimax' ? { jsonMode: false } : {}),
      ...(plan.streamsAt ? { jsonWhenLost: true } : {})
    }
  })
}

export function createProvider(ctx: CreateProviderContext): Provider {
  const { config } = ctx
  const apiKey = config.apiKey ?? ctx.apiKey
  const plan = planProvider(config.providerId)
  if (plan) return createPlanProvider(plan, ctx, apiKey)
  switch (config.providerId) {
    case 'demo':
      return new DemoProvider()
    case 'openai':
      if (!apiKey) throw new Error('OpenAI requires an API key. Add one in Settings or set OPENAI_API_KEY.')
      return new OpenAiProvider({
        apiKey,
        model: config.model,
        baseUrl: config.baseUrl,
        ...(config.serviceTier ? { serviceTier: config.serviceTier } : {}),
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
      return new CodexCliProvider({
        cliPath: config.cliPath,
        model: config.model,
        ...(config.serviceTier ? { serviceTier: config.serviceTier } : {}),
        ...(config.effort ? { effort: config.effort } : {})
      })
    case 'cli-claude':
      return new ClaudeCliProvider({ cliPath: config.cliPath, model: config.model, ...(config.effort ? { effort: config.effort } : {}) })
    case 'cli-antigravity':
      return new AntigravityCliProvider({ cliPath: config.cliPath, model: config.model })
    case 'cli-gemini':
    case 'cli-copilot':
    case 'cli-opencode':
    case 'cli-cursor':
    case 'cli-kimi':
    case 'cli-qwen':
    case 'cli-grok':
    case 'cli-kiro':
    case 'cli-devin':
    case 'cli-muse':
      return new AcpCliProvider(config.providerId, { cliPath: config.cliPath, model: config.model, ...(config.effort ? { effort: config.effort } : {}) })
    default:
      throw new Error(`Unknown provider: ${config.providerId}`)
  }
}

export function createRealtimeProvider(config: ProviderConfig, apiKey?: string): RealtimeProvider {
  const model = config.model && config.model !== 'demo' ? config.model : undefined
  if (config.providerId === 'gemini-live') {
    if (!apiKey) throw new Error('Gemini Live requires an API key. Add one in Settings or set GEMINI_API_KEY.')
    if (model?.startsWith('gemini-live-duplex')) {
      return new GeminiDuplexProvider({ apiKey, model, baseUrl: config.baseUrl })
    }
    return new GeminiLiveProvider({ apiKey, model, baseUrl: config.baseUrl })
  }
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
  if (isAcpAgentId(providerId)) {
    const result = await AcpCliProvider.check(providerId, ctx.config.cliPath)
    const name = ACP_AGENT_SPECS[providerId].label
    return toStatus(providerId, result, `${name} not found. Install it and sign in there first.`)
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
  /** Structured official login-status probe; absent/unknown => `unverified`, never ready. */
  cliLoginProbe?: (providerId: string, cliPath: string) => Promise<CliAuthStatus>
  env?: Record<string, string | undefined>
  home?: string
  cwd?: string
  platform?: NodeJS.Platform
  /** Bypass the model catalog cache (manual Refresh). */
  modelCatalogRefresh?: boolean
  /** Injectable `agy models` runner for tests. */
  runModels?: RunModelsCommand
  /** Skip model catalog loading (e.g. lightweight single-provider check). */
  skipModels?: boolean
  /** Cache directory for public model catalogs (settings dir). */
  catalogDir?: string
  /** Override CLI `--version` probe timeout (tests use a generous value under load). */
  probeTimeoutMs?: number
}

const MAX_PROBE_MODELS = 200

/** Public catalog vendor for compatible endpoints pointing at a known gateway. */
function publicCatalogVendorFor(baseUrl: string | undefined): CatalogVendor | undefined {
  if (!baseUrl) return undefined
  let host: string
  try {
    host = new URL(baseUrl).hostname.toLowerCase()
  } catch {
    return undefined
  }
  if (host === 'openrouter.ai' || host.endsWith('.openrouter.ai')) return 'openrouter'
  if (host === 'ai-gateway.vercel.sh' || host.endsWith('.vercel.ai')) return 'vercel'
  return undefined
}

async function loadPublicCatalog(
  ctx: StatusCheckV2Context,
  vendor: CatalogVendor | undefined
): Promise<ProviderModelInfo[] | undefined> {
  if (!vendor || !ctx.catalogDir || ctx.skipModels) return undefined
  try {
    const result = await fetchCatalog(vendor, {
      dir: ctx.catalogDir,
      fetchImpl: ctx.fetchImpl,
      now: ctx.now
    })
    const models = result.models.slice(0, MAX_PROBE_MODELS).map((model) => ({
      id: model.id,
      ...(model.label ? { label: model.label } : {}),
      ...(model.vision ? { vision: true } : {}),
      ...(model.tools ? { tools: true } : {}),
      ...(model.tested ? { tested: true } : {})
    }))
    return models.length > 0 ? models : undefined
  } catch {
    return undefined
  }
}

function modelsUrl(providerId: string, baseUrl?: string): string | undefined {
  const root = (baseUrl ?? '').trim().replace(/\/$/, '')
  switch (providerId) {
    case 'openai':
      return `${root || 'https://api.openai.com/v1'}/models`
    case 'anthropic':
      return `${root || 'https://api.anthropic.com/v1'}/models`
    case 'gemini':
    case 'gemini-live':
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
  if (providerId === 'gemini' || providerId === 'gemini-live') {
    return { 'x-goog-api-key': apiKey }
  }
  return { authorization: `Bearer ${apiKey}` }
}

function parseModelsPayload(json: unknown): ProviderModelInfo[] {
  if (!json || typeof json !== 'object') return []
  const record = json as Record<string, unknown>
  // Ollama Cloud sends both: bare ids in `data`, and in `models` the same ids with
  // `input_modalities` and `supported_in_api`. Read the detailed list first.
  const rawList = [
    ...(Array.isArray(record['models']) ? record['models'] : []),
    ...(Array.isArray(record['data']) ? record['data'] : [])
  ]
  const models: ProviderModelInfo[] = []
  const seen = new Set<string>()
  for (const rawEntry of rawList) {
    let rawId: string | undefined
    let label: string | undefined
    let vision: boolean | undefined
    let usable = true
    if (typeof rawEntry === 'string') {
      rawId = rawEntry
    } else if (rawEntry && typeof rawEntry === 'object') {
      const entry = rawEntry as Record<string, unknown>
      if (entry['supported_in_api'] === false) usable = false
      if (typeof entry['id'] === 'string') rawId = entry['id']
      else if (typeof entry['slug'] === 'string') rawId = entry['slug']
      else if (typeof entry['name'] === 'string') rawId = entry['name']
      if (rawId && rawId.startsWith('models/')) rawId = rawId.slice('models/'.length)
      const rawName = entry['name']
      if (typeof rawName === 'string' && !rawName.startsWith('models/')) label = rawName
      for (const key of ['displayName', 'display_name', 'label']) {
        if (typeof entry[key] === 'string' && entry[key]) {
          label = entry[key] as string
          break
        }
      }
      if (entry['vision'] === true) vision = true
      const arch = entry['architecture'] as Record<string, unknown> | undefined
      const rawModalities = arch?.['input_modalities'] ?? entry['input_modalities']
      const inputModalities = Array.isArray(rawModalities)
        ? rawModalities.filter((m): m is string => typeof m === 'string')
        : undefined
      if (inputModalities) {
        const supportsImage = inputModalities.includes('image')
        // OpenRouter and Ollama Cloud expose explicit input_modalities; skip
        // text-only models so screen-grounded computer use only offers vision models.
        if (!supportsImage) usable = false
        vision = true
      }
    }
    if (!rawId) continue
    const id = rawId.trim()
    if (!id || id.length > 128 || seen.has(id)) continue
    seen.add(id)
    if (!usable) continue
    const cleanLabel = label?.trim()
    models.push({
      id,
      ...(cleanLabel && cleanLabel !== id ? { label: cleanLabel.slice(0, 160) } : {}),
      ...(vision !== undefined ? { vision } : {})
    })
    if (models.length >= MAX_PROBE_MODELS) break
  }
  return models
}

interface ModelsProbeResult {
  ok: boolean
  status?: number
  models: ProviderModelInfo[]
  detail?: string
  errorCode?: 'timeout' | 'network'
}

async function probeModelsEndpoint(
  url: string,
  headers: Record<string, string>,
  fetchImpl: FetchLike,
  timeoutMs = 8000,
  body?: unknown
): Promise<ModelsProbeResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, {
      method: body ? 'POST' : 'GET',
      headers: body ? { ...headers, 'content-type': 'application/json' } : headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
      redirect: 'error'
    })
    if (response.ok) {
      let models: ProviderModelInfo[] = []
      try {
        models = parseModelsPayload(await response.json())
      } catch {
        // body is best-effort evidence only
      }
      return { ok: true, status: response.status, models }
    }
    let detail: string | undefined
    try {
      const text = await response.text()
      detail = redactCliOutput(text, 160) || undefined
    } catch {
      // ignore
    }
    return { ok: false, status: response.status, models: [], detail }
  } catch (error) {
    const timedOut = controller.signal.aborted
    const message = error instanceof Error ? error.message : String(error)
    return {
      ok: false,
      models: [],
      errorCode: timedOut ? 'timeout' : 'network',
      detail: timedOut ? 'Request timed out' : redactCliOutput(message, 160) || undefined
    }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Whether the plan took the key. Some show their model list to anyone and one may have none, so those are asked
 * for an answer from a model that does not exist: a wrong key is refused before the model is looked for (401, tried
 * 2026-12-22 and 24), and a right one gets "no such model". Nothing is generated or counted either way. NVIDIA looks for the
 * model first, so it is asked for one word from a free one (`keyCheckModel`).
 */
async function checkPlanKey(plan: PlanProvider, baseUrl: string, ctx: StatusCheckV2Context, listed: ModelsProbeResult): Promise<ModelsProbeResult> {
  // xAI says a wrong key with a 400 (tried 2026-12-24).
  if (listed.status === 400 && /\bapi key\b/i.test(listed.detail ?? '')) return { ...listed, status: 401 }
  if (listed.ok ? !plan.openList : listed.status !== 404) return listed
  const asked = await probeModelsEndpoint(`${baseUrl}/chat/completions`, authHeaders(plan.id, ctx.apiKey), ctx.fetchImpl ?? fetch, 8000, {
    model: plan.keyCheckModel ?? 'freedive-key-check',
    messages: [{ role: 'user', content: 'hi' }],
    max_tokens: 1
  })
  const answered = asked.status !== undefined && asked.status < 500 && ![401, 403, 429].includes(asked.status)
  return answered ? { ok: true, status: 200, models: listed.models } : { ...asked, ok: false }
}

/**
 * Resolve a CLI executable for display. Older callers used this to fabricate a
 * bare binary name; now only an explicitly configured absolute path is
 * returned. Real resolution is async via `resolveCliExecutable`.
 */
export function resolveCliBinary(_providerId: string, cliPath?: string): string {
  const configured = cliPath?.trim()
  if (!configured) return ''
  const absolute = configured.startsWith('/') || /^[A-Za-z]:[\\/]/.test(configured) || configured.startsWith('\\\\')
  return absolute ? configured : ''
}

function normalizeLoginProbe(raw: unknown): CliAuthStatus {
  if (!raw || typeof raw !== 'object') return { state: 'unknown', error: 'CLI_PROBE_UNKNOWN' }
  const record = raw as Record<string, unknown>
  const state = record['state']
  if (state !== 'authenticated' && state !== 'unauthenticated' && state !== 'unknown') {
    return { state: 'unknown', error: 'CLI_PROBE_UNKNOWN' }
  }
  const accountRaw = record['account']
  const account =
    accountRaw === 'chatgpt' || accountRaw === 'api-key' || accountRaw === 'signed-out' || accountRaw === 'unknown'
      ? accountRaw
      : undefined
  const pick = (key: string): string | undefined => {
    const value = record[key]
    return typeof value === 'string' && value.trim() ? redactCliOutput(value, 200) : undefined
  }
  return {
    state,
    ...(account ? { account } : {}),
    ...(pick('method') ? { method: pick('method') } : {}),
    ...(pick('plan') ? { plan: pick('plan') } : {}),
    ...(pick('expiresAt') ? { expiresAt: pick('expiresAt') } : {}),
    ...(pick('detail') ? { detail: pick('detail') } : {}),
    ...(pick('error') ? { error: pick('error') } : {})
  }
}

function cliDiagnostics(
  providerId: CliProviderId,
  resolution: Awaited<ReturnType<typeof resolveCliExecutable>>,
  authCommand?: string
): ProviderDiagnostics {
  const meta = getCliProviderMeta(providerId)
  const shellState = getLoginShellEnvState()
  const source =
    resolution.source === 'configured'
      ? 'config'
      : resolution.source === 'login-shell'
        ? 'login-shell'
        : resolution.source === 'path'
          ? 'path'
          : undefined
  const diagnostics: ProviderDiagnostics = {
    ...(source ? { source } : {}),
    ...(resolution.path ? { command: resolution.path, resolvedPath: resolution.path } : {}),
    searchedDirs: resolution.searchedDirs.slice(0, 50),
    candidates: resolution.candidates.map((candidate) => ({
      path: candidate.path,
      ok: candidate.ok,
      ...(candidate.ok && candidate.version ? { version: candidate.version } : {}),
      ...(!candidate.ok && (candidate.errorCode || candidate.error)
        ? { error: candidate.errorCode ?? 'probe-failed' }
        : {})
    })),
    loginShellPathDirs: getLoginShellAddedPathDirs(),
    ...(shellState?.applied !== undefined ? { loginShellEnvOk: shellState.applied } : {}),
    ...(authCommand ? { authCommand } : {}),
    ...(meta?.docsUrl ? { docsUrl: meta.docsUrl } : {}),
    ...(meta?.minVersion ? { minVersion: meta.minVersion } : {}),
    ...(resolution.version ? { detectedVersion: resolution.version } : {}),
    ...(resolution.errorCode ? { errorCode: resolution.errorCode } : {}),
    ...(resolution.suggestion
      ? {
          loginShellFoundPath: resolution.suggestion.path,
          suggestedPath: resolution.suggestion.path,
          ...(resolution.suggestion.version ? { suggestedVersion: resolution.suggestion.version } : {})
        }
      : {})
  }
  return diagnostics
}

async function checkCliProviderStatusV2(
  providerId: CliProviderId,
  descriptor: ProviderDescriptor,
  ctx: StatusCheckV2Context,
  base: Pick<ProviderStatusV2, 'providerId' | 'checkedAt'>
): Promise<ProviderStatusV2> {
  const meta = getCliProviderMeta(providerId)
  const resolution = await resolveCliExecutable({
    providerId,
    configuredPath: ctx.config.cliPath,
    env: ctx.env as NodeJS.ProcessEnv | undefined,
    home: ctx.home,
    cwd: ctx.cwd,
    platform: ctx.platform,
    ...(ctx.probeTimeoutMs !== undefined ? { probeTimeoutMs: ctx.probeTimeoutMs } : {})
  })
  const diagnostics = cliDiagnostics(providerId, resolution, meta?.statusCommand)

  if (!resolution.ok) {
    const errorCode = resolution.errorCode ?? 'missing'
    if (errorCode === 'missing') {
      return {
        ...base,
        health: 'unreachable',
        layers: { configured: true, connected: false, authenticated: null },
        detailKey: 'errors.cliMissing',
        detailParams: { provider: descriptor.label, docsUrl: meta?.docsUrl ?? '' },
        detail: resolution.detail ?? 'CLI not found',
        authSource: 'none',
        diagnostics
      }
    }
    if (errorCode === 'CLI_UNTRUSTED_PATH') {
      return {
        ...base,
        health: 'error',
        layers: { configured: true, connected: false, authenticated: null },
        detailKey: 'errors.cliUntrusted',
        detailParams: { provider: descriptor.label },
        detail: resolution.detail ?? 'CLI_UNTRUSTED_PATH',
        authSource: 'none',
        diagnostics
      }
    }
    if (errorCode === 'unsupported-version') {
      return {
        ...base,
        health: 'error',
        layers: { configured: true, connected: true, authenticated: null },
        detailKey: 'errors.cliUnsupportedVersion',
        detailParams: {
          provider: descriptor.label,
          foundVersion: resolution.version ?? 'unknown',
          minVersion: meta?.minVersion ?? ''
        },
        detail: resolution.detail ?? 'CLI version is too old',
        version: resolution.version,
        resolvedPath: resolution.path,
        authSource: 'none',
        diagnostics
      }
    }
    return {
      ...base,
      health: 'error',
      layers: { configured: true, connected: false, authenticated: null },
      detailKey: 'errors.cliError',
      detailParams: { provider: descriptor.label },
      detail: resolution.detail ?? 'CLI failed to run',
      authSource: 'none',
      diagnostics
    }
  }

  const resolvedPath = resolution.path
  const version = resolution.version ?? resolution.versionRaw
  const common = {
    ...base,
    version,
    resolvedPath,
    authSource: 'cli-login' as const,
    diagnostics
  }

  let auth: CliAuthStatus = { state: 'unknown', error: 'CLI_PROBE_UNAVAILABLE' }
  if (ctx.cliLoginProbe && resolvedPath) {
    try {
      auth = normalizeLoginProbe(await ctx.cliLoginProbe(providerId, resolvedPath))
    } catch {
      auth = { state: 'unknown', error: 'CLI_PROBE_FAILED' }
    }
  }

  if (auth.state === 'authenticated' && auth.account !== 'signed-out') {
    const isApiKey = auth.account === 'api-key'
    const authInfo: ProviderAuthInfo = {
      state: 'authenticated',
      account: auth.account ?? 'chatgpt',
      ...(auth.method ? { method: auth.method } : {}),
      ...(auth.plan ? { plan: auth.plan } : {}),
      ...(auth.expiresAt ? { expiresAt: auth.expiresAt } : {}),
      ...(auth.detail ? { detail: auth.detail } : {})
    }
    const ready: ProviderStatusV2 = {
      ...common,
      health: 'ready',
      layers: { configured: true, connected: true, authenticated: true },
      detailKey: isApiKey ? 'errors.cliLoggedInApiKey' : 'errors.cliLoggedInChatgpt',
      detailParams: {
        provider: descriptor.label,
        method: auth.method ?? (isApiKey ? 'API key' : 'ChatGPT'),
        plan: auth.plan ?? ''
      },
      detail: auth.detail ?? (isApiKey ? 'Logged in with API key' : 'Logged in with ChatGPT'),
      auth: authInfo,
      diagnostics: { ...diagnostics, authState: 'authenticated' }
    }
    if (!ctx.skipModels) {
      try {
        const catalog = await getCliModelCatalog({
          providerId,
          resolvedPath,
          version: resolution.version,
          parsedVersion: resolution.parsedVersion,
          refresh: ctx.modelCatalogRefresh,
          now: ctx.now,
          runModels: ctx.runModels
        })
        ready.models = catalog.models
        if (catalog.source) ready.modelsSource = catalog.source
        if (catalog.fetchedAt !== undefined) ready.modelsFetchedAt = catalog.fetchedAt
        if (catalog.incomplete) ready.modelsIncomplete = true
      } catch {
        ready.models = []
        ready.modelsIncomplete = true
      }
    }
    return ready
  }

  if (auth.state === 'unauthenticated') {
    const authInfo: ProviderAuthInfo = {
      state: 'unauthenticated',
      account: auth.account === 'api-key' ? 'api-key' : 'signed-out',
      ...(auth.method ? { method: auth.method } : {}),
      ...(auth.plan ? { plan: auth.plan } : {}),
      ...(auth.detail ? { detail: auth.detail } : {})
    }
    return {
      ...common,
      health: 'unauthenticated',
      layers: { configured: true, connected: true, authenticated: false },
      detailKey: 'errors.cliSignedOut',
      detailParams: {
        provider: descriptor.label,
        version: resolution.version ?? '',
        loginCommand: meta?.loginCommand ?? ''
      },
      detail: auth.detail ?? 'Not signed in',
      auth: authInfo,
      diagnostics: { ...diagnostics, authState: 'unauthenticated' }
    }
  }

  return {
    ...common,
    health: 'unverified',
    layers: { configured: true, connected: true, authenticated: null },
    detailKey: 'errors.cliAuthUnverified',
    detailParams: { provider: descriptor.label },
    detail: auth.error ?? auth.detail ?? 'Sign-in status could not be verified',
    auth: {
      state: 'unknown',
      account: 'unknown',
      ...(auth.error ? { detail: auth.error } : {})
    },
    diagnostics: {
      ...diagnostics,
      authState: 'unknown',
      ...(auth.error ? { errorCode: auth.error } : {})
    }
  }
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

  if (descriptor.kind === 'cli' && isCliProviderId(providerId)) {
    return checkCliProviderStatusV2(providerId, descriptor, ctx, base)
  }

  const isCompatible = providerId === 'openai-compatible'
  const plan = planProvider(providerId)
  const baseUrl = plan ? planRegion(plan, ctx.config.baseUrl).baseUrl : ctx.config.baseUrl?.trim()
  const authSource = ctx.apiKey ? (ctx.authSource ?? 'stored') : 'none'

  if (isCompatible && !baseUrl) {
    const detected = ctx.skipModels
      ? []
      : await detectLocalServers({ fetchImpl: ctx.fetchImpl as typeof fetch | undefined, timeoutMs: 450 }).catch(() => [])
    const first = detected[0]
    return {
      ...base,
      health: 'not-configured',
      layers: { configured: false, connected: null, authenticated: null },
      detailKey: 'errors.compatibleBaseUrlMissing',
      detail: first
        ? `Detected local server: ${first.label} (${first.baseUrl}). Set Base URL to use it.`
        : 'Set a base URL for the compatible endpoint.',
      ...(first
        ? {
            diagnostics: { baseUrl: first.baseUrl },
            ...(first.models.length > 0
              ? { models: first.models.map((id) => ({ id })), modelsSource: 'probe' as const }
              : {})
          }
        : {}),
      authSource
    }
  }
  if (baseUrl) {
    const baseUrlCheck = checkBaseUrl(baseUrl, { allowCleartextLoopback: true })
    if (!baseUrlCheck.ok) {
      return {
        ...base,
        health: 'not-configured',
        layers: { configured: false, connected: null, authenticated: null },
        detailKey: 'errors.baseUrlInvalid',
        detail: `Invalid base URL (${baseUrlCheck.reason ?? 'invalid'})`,
        detailParams: { provider: descriptor.label, reason: baseUrlCheck.reason ?? 'invalid' },
        authSource,
        diagnostics: {
          baseUrl: baseUrlCheck.reason === 'credentials' ? undefined : baseUrl,
          errorCode: `BASE_URL_${(baseUrlCheck.reason ?? 'invalid').toUpperCase()}`
        }
      }
    }
  }
  if (!isCompatible && !ctx.apiKey) {
    return {
      ...base,
      health: 'not-configured',
      layers: { configured: false, connected: null, authenticated: null },
      detailKey: 'errors.keyMissing',
      detail: 'Add an API key in Providers or set the matching environment variable.',
      authSource: 'none'
    }
  }
  const url = plan ? `${baseUrl}/models` : modelsUrl(providerId, baseUrl)
  if (!url) {
    return {
      ...base,
      health: 'unknown',
      layers: { configured: true, connected: null, authenticated: null },
      detailKey: 'errors.keyPresentUnverified',
      detail: 'API key configured (not verified)',
      authSource
    }
  }
  const listed = await probeModelsEndpoint(
    url,
    authHeaders(providerId, ctx.apiKey),
    ctx.fetchImpl ?? fetch
  )
  const probe = plan ? await checkPlanKey(plan, baseUrl!, ctx, listed) : listed
  const diagnostics: ProviderDiagnostics = {
    ...(baseUrl ? { baseUrl } : {}),
    ...(probe.status !== undefined ? { httpStatus: probe.status } : {}),
    ...(probe.errorCode ? { errorCode: probe.errorCode.toUpperCase() } : {})
  }
  const keyless = isCompatible && !ctx.apiKey
  const catalogVendor = isCompatible ? publicCatalogVendorFor(baseUrl) : undefined

  if (probe.ok) {
    if (isCompatible) {
      // OpenRouter/Vercel compatible endpoints get tested badges from the
      // static table without an extra request; an empty probe falls back to
      // the public catalog list.
      let models = catalogVendor
        ? probe.models.map((model) =>
            isTestedModel(catalogVendor, model.id) ? { ...model, tested: true } : model
          )
        : isCompatible
          ? visionFirst(probe.models)
          : probe.models
      let modelsSource: NonNullable<ProviderStatusV2['modelsSource']> = 'probe'
      if (models.length === 0) {
        const catalog = await loadPublicCatalog(ctx, catalogVendor)
        if (catalog) {
          models = catalog
          modelsSource = 'catalog'
        }
      }
      const modelCount = models.length
      // Opensky: a server is only usable if it serves the model you chose
      // ("llama3.2" matches Ollama's "llama3.2:latest").
      const chosen = ctx.config.model?.trim()
      if (chosen && probe.models.length > 0 && !probe.models.some((m) => m.id === chosen || m.id.split(':')[0] === chosen)) {
        return {
          ...base,
          health: 'not-configured',
          layers: { configured: false, connected: true, authenticated: keyless ? null : true },
          detailKey: 'errors.compatibleModelMissing',
          detailParams: { model: chosen },
          detail: `${chosen} isn't on this server`,
          models,
          modelsSource,
          authSource,
          diagnostics
        }
      }
      return {
        ...base,
        health: 'ready',
        layers: { configured: true, connected: true, authenticated: keyless ? null : true },
        authRequired: keyless ? false : true,
        detailKey: keyless ? 'errors.compatibleReady' : 'errors.providerReady',
        detailParams: { provider: descriptor.label, count: modelCount },
        detail: keyless
          ? modelCount > 0
            ? `Endpoint responded · ${modelCount} models`
            : 'Endpoint responded'
          : modelCount > 0
            ? `Key verified · ${modelCount} models`
            : 'Key verified',
        models,
        modelsSource,
        authSource,
        diagnostics
      }
    }
    const models = plan
      ? offeredModels(
          plan,
          probe.models,
          ctx.skipModels
            ? cachedPlanModels(ctx.catalogDir, planRegion(plan, baseUrl).catalog)
            : await planModels(planRegion(plan, baseUrl).catalog, {
                dir: ctx.catalogDir,
                fetchImpl: ctx.fetchImpl,
                now: ctx.now,
                refresh: ctx.modelCatalogRefresh
              })
        )
      : probe.models
    const modelCount = models.length
    return {
      ...base,
      health: 'ready',
      layers: { configured: true, connected: true, authenticated: true },
      detailKey: modelCount > 0 ? 'errors.providerReadyModels' : 'errors.providerReady',
      detailParams: { provider: descriptor.label, count: modelCount },
      detail: modelCount > 0 ? `Key verified · ${modelCount} models` : 'Key verified',
      models,
      modelsSource: plan && probe.models.length === 0 ? 'catalog' : 'probe',
      modelsFetchedAt: checkedAt,
      authSource,
      diagnostics
    }
  }

  if (probe.status === 401 || probe.status === 403) {
    const httpDetail = probe.detail ? `HTTP ${probe.status}: ${probe.detail}` : `HTTP ${probe.status}`
    return {
      ...base,
      health: 'unauthenticated',
      layers: { configured: true, connected: true, authenticated: false },
      detailKey: keyless ? 'errors.keyMissing' : 'errors.keyRejected',
      detailParams: { provider: descriptor.label, status: probe.status },
      detail: keyless ? `HTTP ${probe.status} — API key required` : httpDetail,
      authSource,
      diagnostics
    }
  }
  if (probe.status === 429) {
    const httpDetail = probe.detail ? `HTTP 429: ${probe.detail}` : 'HTTP 429'
    return {
      ...base,
      health: 'error',
      layers: { configured: true, connected: true, authenticated: null },
      detailKey: 'errors.providerRateLimited',
      detailParams: { provider: descriptor.label, status: 429 },
      detail: httpDetail,
      authSource,
      diagnostics
    }
  }
  if (probe.status === 404 && isCompatible) {
    const catalog = await loadPublicCatalog(ctx, catalogVendor)
    return {
      ...base,
      health: 'unverified',
      layers: { configured: true, connected: true, authenticated: null },
      detailKey: 'errors.providerModelsUnsupported',
      detailParams: { provider: descriptor.label },
      detail: 'Endpoint reachable; model list not supported — enter a model name manually',
      ...(catalog ? { models: catalog, modelsSource: 'catalog' as const } : {}),
      authSource,
      diagnostics
    }
  }
  if (probe.status !== undefined) {
    const httpDetail = probe.detail ? `HTTP ${probe.status}: ${probe.detail}` : `HTTP ${probe.status}`
    const catalog = await loadPublicCatalog(ctx, catalogVendor)
    return {
      ...base,
      health: 'error',
      layers: { configured: true, connected: true, authenticated: null },
      detailKey: 'errors.providerProbeFailed',
      detailParams: { provider: descriptor.label, status: probe.status },
      detail: httpDetail,
      ...(catalog ? { models: catalog, modelsSource: 'catalog' as const } : {}),
      authSource,
      diagnostics
    }
  }
  const unreachableCatalog = await loadPublicCatalog(ctx, catalogVendor)
  return {
    ...base,
    health: 'unreachable',
    layers: { configured: true, connected: false, authenticated: null },
    detailKey: 'errors.providerUnreachable',
    detailParams: { provider: descriptor.label },
    detail:
      probe.errorCode === 'timeout'
        ? 'Request timed out'
        : (probe.detail ?? 'Endpoint did not respond'),
    ...(unreachableCatalog ? { models: unreachableCatalog, modelsSource: 'catalog' as const } : {}),
    authSource,
    diagnostics
  }
}

export { UNKNOWN_LAYERS, deriveProviderHealth }
export type { ProviderStatusV2 }
