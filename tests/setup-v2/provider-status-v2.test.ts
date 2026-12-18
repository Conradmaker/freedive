import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { checkProviderStatusV2, resolveCliBinary } from '../../src/main/providers/registry'
import type { FetchLike } from '../../src/main/providers/http'
import type { CliAuthStatus } from '../../src/main/providers/cli/cli-runner'
import { clearModelCatalogCacheForTests } from '../../src/main/providers/cli/model-catalog'

function jsonResponse(status: number, body: unknown = { data: [] }): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

const fixedNow = () => 1_700_000_000_000

const tempDirs: string[] = []

function writeCli(name: string, body: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-status-v2-'))
  tempDirs.push(dir)
  if (process.platform === 'win32') {
    const js = join(dir, `${name}.cjs`)
    const cmd = join(dir, `${name}.cmd`)
    writeFileSync(js, `${body}\n`, 'utf8')
    writeFileSync(cmd, `@echo off\r\n"${process.execPath}" "%~dp0${name}.cjs" %*\r\n`, 'utf8')
    return cmd
  }
  const path = join(dir, name)
  writeFileSync(path, `#!${process.execPath}\n${body}\n`, { mode: 0o755 })
  return path
}

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true })
})

const codexOkProbe =
  (status: CliAuthStatus) =>
  async (): Promise<CliAuthStatus> =>
    status

describe('checkProviderStatusV2 — 3 layers', () => {
  it('demo is ready with all layers on and no network', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200)) as unknown as FetchLike
    const status = await checkProviderStatusV2('demo', {
      config: { providerId: 'demo' },
      fetchImpl,
      now: fixedNow
    })
    expect(status.health).toBe('ready')
    expect(status.layers).toEqual({ configured: true, connected: true, authenticated: true })
    expect(status.detailKey).toBe('errors.providerDemoReady')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('unknown provider is not-configured with honest detail', async () => {
    const status = await checkProviderStatusV2('no-such-provider', {
      config: { providerId: 'no-such-provider' },
      now: fixedNow
    })
    expect(status.health).toBe('not-configured')
    expect(status.layers).toEqual({ configured: false, connected: false, authenticated: false })
    expect(status.detailKey).toBe('errors.providerUnknown')
  })

  it('BYOK without a key is not-configured (never a fake "ready")', async () => {
    const status = await checkProviderStatusV2('openai', {
      config: { providerId: 'openai' },
      now: fixedNow
    })
    expect(status.health).toBe('not-configured')
    expect(status.layers.configured).toBe(false)
    expect(status.detailKey).toBe('errors.keyMissing')
  })

  it('BYOK with a key verifies via a free models call — ready on 200 with models, no version pollution', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, {
        data: [
          { id: 'gpt-5.4-codex', name: 'GPT-5.4 Codex' },
          { id: 'gpt-5.4-mini' },
          { id: 'gpt-5.4-codex' }
        ]
      })
    ) as unknown as FetchLike
    const status = await checkProviderStatusV2('openai', {
      config: { providerId: 'openai' },
      apiKey: 'sk-test',
      fetchImpl,
      now: fixedNow
    })
    expect(status.health).toBe('ready')
    expect(status.layers).toEqual({ configured: true, connected: true, authenticated: true })
    expect(status.version).toBeUndefined()
    expect(status.models).toEqual([
      { id: 'gpt-5.4-codex', label: 'GPT-5.4 Codex' },
      { id: 'gpt-5.4-mini' }
    ])
    expect(status.modelsSource).toBe('probe')
    expect(status.detailKey).toBe('errors.providerReadyModels')
    expect(status.detail).toContain('Key verified')
    expect(status.diagnostics?.httpStatus).toBe(200)
    const init = (fetchImpl as unknown as { mock: { calls: Array<[string, RequestInit]> } }).mock.calls[0]![1]
    expect(init.redirect).toBe('error')
  })

  it('401/403 from the models endpoint is unauthenticated with keyRejected', async () => {
    for (const code of [401, 403]) {
      const fetchImpl = vi.fn(async () => jsonResponse(code, { error: 'bad key sk-1234567890' })) as unknown as FetchLike
      const status = await checkProviderStatusV2('openai', {
        config: { providerId: 'openai' },
        apiKey: 'sk-bad',
        fetchImpl,
        now: fixedNow
      })
      expect(status.health).toBe('unauthenticated')
      expect(status.layers).toEqual({ configured: true, connected: true, authenticated: false })
      expect(status.detailKey).toBe('errors.keyRejected')
      expect(status.detail).not.toContain('sk-1234567890')
    }
  })

  it('429 is a distinct rate-limit error, not unauthenticated/unreachable', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(429, { error: 'slow down' })) as unknown as FetchLike
    const status = await checkProviderStatusV2('openai', {
      config: { providerId: 'openai' },
      apiKey: 'sk-test',
      fetchImpl,
      now: fixedNow
    })
    expect(status.health).toBe('error')
    expect(status.layers).toEqual({ configured: true, connected: true, authenticated: null })
    expect(status.detailKey).toBe('errors.providerRateLimited')
    expect(status.diagnostics?.httpStatus).toBe(429)
  })

  it('404 on openai-compatible is unverified with manual-model guidance', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(404)) as unknown as FetchLike
    const status = await checkProviderStatusV2('openai-compatible', {
      config: { providerId: 'openai-compatible', baseUrl: 'https://example.test/v1' },
      fetchImpl,
      now: fixedNow
    })
    expect(status.health).toBe('unverified')
    expect(status.layers).toEqual({ configured: true, connected: true, authenticated: null })
    expect(status.detailKey).toBe('errors.providerModelsUnsupported')
  })

  it('404 on a hosted BYOK provider is a probe failure', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(404)) as unknown as FetchLike
    const status = await checkProviderStatusV2('openai', {
      config: { providerId: 'openai' },
      apiKey: 'sk-test',
      fetchImpl,
      now: fixedNow
    })
    expect(status.health).toBe('error')
    expect(status.detailKey).toBe('errors.providerProbeFailed')
  })

  it('network failure with a key is unreachable with a sanitized detail', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('ECONNREFUSED Authorization: Bearer sk-secret-123456789')
    }) as unknown as FetchLike
    const status = await checkProviderStatusV2('anthropic', {
      config: { providerId: 'anthropic' },
      apiKey: 'sk-ant',
      fetchImpl,
      now: fixedNow
    })
    expect(status.health).toBe('unreachable')
    expect(status.layers).toEqual({ configured: true, connected: false, authenticated: null })
    expect(status.detailKey).toBe('errors.providerUnreachable')
    expect(status.detail).not.toContain('sk-secret-123456789')
  })

  it('openai-compatible without baseUrl is not-configured; with baseUrl and no key it probes /models', async () => {
    const missing = await checkProviderStatusV2('openai-compatible', {
      config: { providerId: 'openai-compatible' },
      now: fixedNow
    })
    expect(missing.health).toBe('not-configured')
    expect(missing.detailKey).toBe('errors.compatibleBaseUrlMissing')

    const fetchImpl = vi.fn(async (url: string) => {
      expect(url).toBe('http://localhost:11434/v1/models')
      return jsonResponse(200, { data: [{ id: 'llama3' }] })
    }) as unknown as FetchLike
    const ready = await checkProviderStatusV2('openai-compatible', {
      config: { providerId: 'openai-compatible', baseUrl: 'http://localhost:11434/v1' },
      fetchImpl,
      now: fixedNow
    })
    expect(ready.health).toBe('ready')
    expect(ready.authRequired).toBe(false)
    expect(ready.layers).toEqual({ configured: true, connected: true, authenticated: null })
    expect(ready.detailKey).toBe('errors.compatibleReady')
    expect(ready.models).toEqual([{ id: 'llama3' }])
    expect(ready.version).toBeUndefined()
  })

  it('openai-compatible is not ready when the chosen model is not on the server (Opensky)', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, { data: [{ id: 'llama3.2:latest' }, { id: 'qwen2.5vl:7b' }] })
    ) as unknown as FetchLike
    const check = (model: string) =>
      checkProviderStatusV2('openai-compatible', {
        config: { providerId: 'openai-compatible', baseUrl: 'http://localhost:11434/v1', model },
        fetchImpl,
        now: fixedNow
      })
    const missing = await check('llava')
    expect(missing.health).toBe('not-configured')
    expect(missing.detailKey).toBe('errors.compatibleModelMissing')
    expect(missing.detailParams).toEqual({ model: 'llava' })
    expect(missing.models?.length).toBe(2)
    expect((await check('llama3.2')).health).toBe('ready')
    expect((await check('qwen2.5vl:7b')).health).toBe('ready')
  })

  it('openai-compatible rejects invalid base URLs before any request', async () => {
    const fetchImpl = vi.fn() as unknown as FetchLike
    const creds = await checkProviderStatusV2('openai-compatible', {
      config: { providerId: 'openai-compatible', baseUrl: 'https://user:pass@example.test/v1' },
      fetchImpl,
      now: fixedNow
    })
    expect(creds.health).toBe('not-configured')
    expect(creds.detailKey).toBe('errors.baseUrlInvalid')
    expect(creds.detail).not.toContain('pass')
    const cleartext = await checkProviderStatusV2('openai-compatible', {
      config: { providerId: 'openai-compatible', baseUrl: 'http://example.test/v1' },
      fetchImpl,
      now: fixedNow
    })
    expect(cleartext.detailKey).toBe('errors.baseUrlInvalid')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('openai-compatible 401 is unauthenticated (key optional but wrong keys rejected)', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(403)) as unknown as FetchLike
    const status = await checkProviderStatusV2('openai-compatible', {
      config: { providerId: 'openai-compatible', baseUrl: 'http://localhost:11434/v1' },
      apiKey: 'wrong',
      fetchImpl,
      now: fixedNow
    })
    expect(status.health).toBe('unauthenticated')
    expect(status.layers).toEqual({ configured: true, connected: true, authenticated: false })
    expect(status.detailKey).toBe('errors.keyRejected')
  })

  it('openai-compatible on OpenRouter marks tested models from the static table without a catalog request', async () => {
    const catalogDir = mkdtempSync(join(tmpdir(), 'freedive-catalog-'))
    tempDirs.push(catalogDir)
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, {
        data: [{ id: 'openai/gpt-4o-mini', name: 'GPT-4o mini' }, { id: 'acme/custom' }]
      })
    ) as unknown as FetchLike
    const status = await checkProviderStatusV2('openai-compatible', {
      config: { providerId: 'openai-compatible', baseUrl: 'https://openrouter.ai/api/v1' },
      fetchImpl,
      now: fixedNow,
      catalogDir
    })
    expect(status.health).toBe('ready')
    expect(status.modelsSource).toBe('probe')
    expect(status.models).toEqual([
      { id: 'openai/gpt-4o-mini', label: 'GPT-4o mini', tested: true },
      { id: 'acme/custom' }
    ])
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('reads Ollama Cloud model details and lists only vision models it can call', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, {
        object: 'list',
        data: [{ id: 'gpt-oss:120b' }, { id: 'gemma4:31b' }, { id: 'clef:27b' }],
        models: [
          { slug: 'gpt-oss:120b', display_name: 'gpt-oss:120b', input_modalities: ['text'], supported_in_api: true },
          { slug: 'gemma4:31b', display_name: 'gemma4:31b', input_modalities: ['text', 'image'], supported_in_api: true },
          { slug: 'clef:27b', display_name: 'clef:27b', input_modalities: ['text', 'image'], supported_in_api: false }
        ]
      })
    ) as unknown as FetchLike
    const status = await checkProviderStatusV2('openai-compatible', {
      config: { providerId: 'openai-compatible', baseUrl: 'https://ollama.com/v1' },
      fetchImpl,
      now: fixedNow
    })
    expect(status.models).toEqual([{ id: 'gemma4:31b', vision: true }])
  })

  it('openai-compatible falls back to the public catalog on probe failure and reuses stale cache', async () => {
    const catalogDir = mkdtempSync(join(tmpdir(), 'freedive-catalog-'))
    tempDirs.push(catalogDir)
    const calls: Array<{ url: string; init?: RequestInit }> = []
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      if (calls.length === 1) return jsonResponse(404)
      return jsonResponse(200, {
        data: [
          {
            id: 'openai/gpt-4o-mini',
            name: 'GPT-4o mini',
            architecture: { input_modalities: ['text', 'image'] },
            supported_parameters: ['tools']
          }
        ]
      })
    }) as unknown as FetchLike
    const status = await checkProviderStatusV2('openai-compatible', {
      config: { providerId: 'openai-compatible', baseUrl: 'https://openrouter.ai/api/v1' },
      fetchImpl,
      now: fixedNow,
      catalogDir
    })
    expect(status.health).toBe('unverified')
    expect(status.detailKey).toBe('errors.providerModelsUnsupported')
    expect(status.modelsSource).toBe('catalog')
    expect(status.models).toEqual([
      { id: 'openai/gpt-4o-mini', label: 'GPT-4o mini', vision: true, tools: true, tested: true }
    ])
    const catalogCall = calls[1]!
    expect(catalogCall.url).toBe('https://openrouter.ai/api/v1/models')
    expect(catalogCall.init?.redirect).toBe('error')
    expect(catalogCall.init?.headers).toEqual({ accept: 'application/json' })

    // Two days later the cached catalog is stale; a dead network still yields the last list.
    const offline = vi.fn(async () => {
      throw new Error('offline')
    }) as unknown as FetchLike
    const stale = await checkProviderStatusV2('openai-compatible', {
      config: { providerId: 'openai-compatible', baseUrl: 'https://openrouter.ai/api/v1' },
      fetchImpl: offline,
      now: () => fixedNow() + 2 * 24 * 60 * 60 * 1000,
      catalogDir
    })
    expect(stale.health).toBe('unreachable')
    expect(stale.modelsSource).toBe('catalog')
    expect(stale.models?.[0]).toMatchObject({ id: 'openai/gpt-4o-mini', tested: true })
  })
})

describe('checkProviderStatusV2 — CLI truthfulness', () => {
  it('resolves the real absolute path, normalized version, auth classification and diagnostics', async () => {
    const script = writeCli('codex', `console.log('codex-cli 0.172.0')`)
    const loggedIn = await checkProviderStatusV2('cli-codex', {
      probeTimeoutMs: 15_000,
      config: { providerId: 'cli-codex', cliPath: script },
      cliLoginProbe: codexOkProbe({
        state: 'authenticated',
        account: 'chatgpt',
        method: 'ChatGPT',
        detail: 'Logged in with ChatGPT'
      }),
      skipModels: true,
      now: fixedNow
    })
    expect(loggedIn.health).toBe('ready')
    expect(loggedIn.layers).toEqual({ configured: true, connected: true, authenticated: true })
    expect(loggedIn.resolvedPath).toBe(script)
    expect(loggedIn.version).toBe('0.172.0')
    expect(loggedIn.authSource).toBe('cli-login')
    expect(loggedIn.detailKey).toBe('errors.cliLoggedInChatgpt')
    expect(loggedIn.auth).toMatchObject({ state: 'authenticated', account: 'chatgpt', method: 'ChatGPT' })
    expect(loggedIn.diagnostics).toMatchObject({ source: 'config', authState: 'authenticated' })

    const apiKey = await checkProviderStatusV2('cli-codex', {
      probeTimeoutMs: 15_000,
      config: { providerId: 'cli-codex', cliPath: script },
      cliLoginProbe: codexOkProbe({
        state: 'authenticated',
        account: 'api-key',
        method: 'API key',
        detail: 'Logged in with API key'
      }),
      skipModels: true,
      now: fixedNow
    })
    expect(apiKey.health).toBe('ready')
    expect(apiKey.detailKey).toBe('errors.cliLoggedInApiKey')

    const loggedOut = await checkProviderStatusV2('cli-codex', {
      probeTimeoutMs: 15_000,
      config: { providerId: 'cli-codex', cliPath: script },
      cliLoginProbe: codexOkProbe({
        state: 'unauthenticated',
        account: 'signed-out',
        detail: 'Not signed in'
      }),
      skipModels: true,
      now: fixedNow
    })
    expect(loggedOut.health).toBe('unauthenticated')
    expect(loggedOut.layers).toEqual({ configured: true, connected: true, authenticated: false })
    expect(loggedOut.detailKey).toBe('errors.cliSignedOut')
    expect(loggedOut.detailParams).toMatchObject({ loginCommand: 'codex login', version: '0.172.0' })
  })

  it('unknown auth, missing probe and throwing probe all become unverified — never ready or signed-out', async () => {
    const script = writeCli('codex-unknown', `console.log('codex-cli 0.172.0')`)
    const unknown = await checkProviderStatusV2('cli-codex', {
      probeTimeoutMs: 15_000,
      config: { providerId: 'cli-codex', cliPath: script },
      cliLoginProbe: codexOkProbe({ state: 'unknown', error: 'timed out' }),
      skipModels: true,
      now: fixedNow
    })
    expect(unknown.health).toBe('unverified')
    expect(unknown.layers).toEqual({ configured: true, connected: true, authenticated: null })
    expect(unknown.detailKey).toBe('errors.cliAuthUnverified')
    expect(unknown.auth?.state).toBe('unknown')

    const noProbe = await checkProviderStatusV2('cli-codex', {
      probeTimeoutMs: 15_000,
      config: { providerId: 'cli-codex', cliPath: script },
      skipModels: true,
      now: fixedNow
    })
    expect(noProbe.health).toBe('unverified')
    expect(noProbe.layers.authenticated).toBeNull()

    const threw = await checkProviderStatusV2('cli-codex', {
      probeTimeoutMs: 15_000,
      config: { providerId: 'cli-codex', cliPath: script },
      cliLoginProbe: async () => {
        throw new Error('probe boom')
      },
      skipModels: true,
      now: fixedNow
    })
    expect(threw.health).toBe('unverified')
    expect(threw.layers.authenticated).toBeNull()
  })

  it('missing binary is unreachable with the docs URL; failed probe is error; untrusted path is explicit', async () => {
    const missing = await checkProviderStatusV2('cli-codex', {
      probeTimeoutMs: 15_000,
      config: { providerId: 'cli-codex', cliPath: '/nonexistent/codex-xyz-binary' },
      now: fixedNow
    })
    expect(missing.health).toBe('unreachable')
    expect(missing.layers).toEqual({ configured: true, connected: false, authenticated: null })
    expect(missing.detailKey).toBe('errors.cliMissing')
    expect(missing.resolvedPath).toBeUndefined()
    expect(typeof missing.detailParams?.['docsUrl']).toBe('string')

    const failing = writeCli('broken', `console.log('codex-cli 0.172.0'); process.exit(1)`)
    const failed = await checkProviderStatusV2('cli-codex', {
      probeTimeoutMs: 15_000,
      config: { providerId: 'cli-codex', cliPath: failing },
      now: fixedNow
    })
    expect(failed.health).toBe('error')
    expect(failed.layers.connected).toBe(false)
    expect(failed.detailKey).toBe('errors.cliError')

    if (process.platform !== 'win32') {
      const loose = writeCli('loose', `console.log('codex-cli 0.172.0')`)
      chmodSync(loose, 0o777)
      const untrusted = await checkProviderStatusV2('cli-codex', {
        probeTimeoutMs: 15_000,
        config: { providerId: 'cli-codex', cliPath: loose },
        now: fixedNow
      })
      expect(untrusted.health).toBe('error')
      expect(untrusted.detailKey).toBe('errors.cliUntrusted')
      expect(untrusted.resolvedPath).toBeUndefined()
      expect(untrusted.diagnostics?.errorCode).toBe('CLI_UNTRUSTED_PATH')
    }
  })

  it('Antigravity older than 1.5.1 is an explicit unsupported-version error', async () => {
    const script = writeCli('agy-old', `console.log('agy 1.5.0')`)
    const status = await checkProviderStatusV2('cli-antigravity', {
      probeTimeoutMs: 15_000,
      config: { providerId: 'cli-antigravity', cliPath: script },
      cliLoginProbe: codexOkProbe({ state: 'authenticated', account: 'chatgpt', method: 'Google OAuth' }),
      skipModels: true,
      now: fixedNow
    })
    expect(status.health).toBe('error')
    expect(status.version).toBe('1.5.0')
    expect(status.resolvedPath).toBe(script)
    expect(status.detailKey).toBe('errors.cliUnsupportedVersion')
    expect(status.detailParams).toMatchObject({ foundVersion: '1.5.0', minVersion: '1.5.1' })
    expect(status.layers.connected).toBe(true)
  })

  it('ready providers carry their model catalog (curated Claude, live agy models, empty Codex)', async () => {
    clearModelCatalogCacheForTests()
    const claude = writeCli('claude', `console.log('2.1.332 (Claude Code)')`)
    const claudeStatus = await checkProviderStatusV2('cli-claude', {
      probeTimeoutMs: 15_000,
      config: { providerId: 'cli-claude', cliPath: claude },
      cliLoginProbe: codexOkProbe({
        state: 'authenticated',
        account: 'chatgpt',
        method: 'claude.ai',
        plan: 'Claude Pro',
        detail: 'Claude Pro · claude.ai'
      }),
      now: fixedNow
    })
    expect(claudeStatus.modelsSource).toBe('curated')
    expect(claudeStatus.models?.length).toBe(4)
    expect(claudeStatus.modelsIncomplete).toBeUndefined()

    const agy = writeCli(
      'agy',
      `if (process.argv.slice(2).join(' ') === 'models') {
         console.log('Fetching available models...')
         console.log('gemini-4-neon-high\\tGemini 4 Neon (High)')
         console.log('claude-opus-5-5-low\\tClaude Opus 5.5 (Low)')
       } else {
         console.log('agy 1.5.31')
       }`
    )
    const agyStatus = await checkProviderStatusV2('cli-antigravity', {
      probeTimeoutMs: 15_000,
      config: { providerId: 'cli-antigravity', cliPath: agy },
      cliLoginProbe: codexOkProbe({
        state: 'authenticated',
        account: 'chatgpt',
        method: 'Google OAuth',
        detail: 'Signed in · Google OAuth'
      }),
      now: fixedNow
    })
    expect(agyStatus.health).toBe('ready')
    expect(agyStatus.modelsSource).toBe('cli')
    expect(agyStatus.models).toEqual([
      { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
      { id: 'claude-opus-5-5-low', label: 'Claude Opus 5.5 (Low)' }
    ])
    expect(agyStatus.modelsFetchedAt).toBe(fixedNow())

    const codex = writeCli('codex-models', `console.log('codex-cli 0.172.0')`)
    const codexStatus = await checkProviderStatusV2('cli-codex', {
      probeTimeoutMs: 15_000,
      config: { providerId: 'cli-codex', cliPath: codex },
      cliLoginProbe: codexOkProbe({ state: 'authenticated', account: 'chatgpt' }),
      now: fixedNow
    })
    expect(codexStatus.models).toEqual([])
    expect(codexStatus.modelsSource).toBeUndefined()
  })

  it('unauthenticated CLI does not run the model catalog', async () => {
    const agy = writeCli('agy-signed-out', `console.log('agy 1.5.31')`)
    const status = await checkProviderStatusV2('cli-antigravity', {
      probeTimeoutMs: 15_000,
      config: { providerId: 'cli-antigravity', cliPath: agy },
      cliLoginProbe: codexOkProbe({
        state: 'unauthenticated',
        account: 'signed-out',
        detail: 'Not signed in'
      }),
      now: fixedNow
    })
    expect(status.health).toBe('unauthenticated')
    expect(status.models).toBeUndefined()
  })

  it('resolveCliBinary never fabricates a bare binary name', () => {
    expect(resolveCliBinary('cli-codex', '/usr/local/bin/codex')).toBe('/usr/local/bin/codex')
    expect(resolveCliBinary('cli-codex', 'codex')).toBe('')
    expect(resolveCliBinary('cli-claude')).toBe('')
    expect(resolveCliBinary('cli-antigravity', 'relative/agy')).toBe('')
  })
})
