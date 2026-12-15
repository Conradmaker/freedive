import { describe, expect, it, vi } from 'vitest'
import { checkProviderStatusV2, resolveCliBinary } from '../../src/main/providers/registry'
import type { FetchLike } from '../../src/main/providers/http'

function jsonResponse(status: number, body: unknown = { data: [] }): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

const fixedNow = () => 1_700_000_000_000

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

  it('BYOK with a key verifies via a free models call — ready on 200', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, { data: [{ id: 'gpt-test' }] })
    ) as unknown as FetchLike
    const status = await checkProviderStatusV2('openai', {
      config: { providerId: 'openai' },
      apiKey: 'sk-test',
      fetchImpl,
      now: fixedNow
    })
    expect(status.health).toBe('ready')
    expect(status.layers).toEqual({ configured: true, connected: true, authenticated: true })
    expect(status.version).toBe('gpt-test')
    expect(status.detailKey).toBe('errors.providerReady')
  })

  it('401 from the models endpoint is unauthenticated, not unreachable', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(401, { error: 'bad key' })) as unknown as FetchLike
    const status = await checkProviderStatusV2('openai', {
      config: { providerId: 'openai' },
      apiKey: 'sk-bad',
      fetchImpl,
      now: fixedNow
    })
    expect(status.health).toBe('unauthenticated')
    expect(status.layers).toEqual({ configured: true, connected: true, authenticated: false })
    expect(status.detailKey).toBe('errors.providerUnauthenticated')
  })

  it('network failure with a key is unreachable (configured, not connected)', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('ECONNREFUSED')
    }) as unknown as FetchLike
    const status = await checkProviderStatusV2('anthropic', {
      config: { providerId: 'anthropic' },
      apiKey: 'sk-ant',
      fetchImpl,
      now: fixedNow
    })
    expect(status.health).toBe('unreachable')
    expect(status.layers).toEqual({ configured: true, connected: false, authenticated: false })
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
    expect(ready.layers.authenticated).toBe(true)
    expect(ready.detailKey).toBe('errors.compatibleReady')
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
  })

  it('CLI: binary resolves, login probe decides authenticated honestly', async () => {
    const loggedIn = await checkProviderStatusV2('cli-codex', {
      config: { providerId: 'cli-codex', cliPath: process.execPath },
      cliLoginProbe: async () => ({ loggedIn: true, detail: 'pro' }),
      now: fixedNow
    })
    expect(loggedIn.health).toBe('ready')
    expect(loggedIn.layers).toEqual({ configured: true, connected: true, authenticated: true })
    expect(loggedIn.resolvedPath).toBe(process.execPath)
    expect(loggedIn.authSource).toBe('cli-login')

    const loggedOut = await checkProviderStatusV2('cli-codex', {
      config: { providerId: 'cli-codex', cliPath: process.execPath },
      cliLoginProbe: async () => ({ loggedIn: false, detail: 'not logged in' }),
      now: fixedNow
    })
    expect(loggedOut.health).toBe('unauthenticated')
    expect(loggedOut.layers.authenticated).toBe(false)
    expect(loggedOut.detailKey).toBe('errors.cliNotLoggedIn')

    // Probe throwing must fail closed, never fabricate authenticated.
    const probeThrew = await checkProviderStatusV2('cli-codex', {
      config: { providerId: 'cli-codex', cliPath: process.execPath },
      cliLoginProbe: async () => {
        throw new Error('probe boom')
      },
      now: fixedNow
    })
    expect(probeThrew.health).toBe('unauthenticated')
  })

  it('CLI: missing binary is unreachable with the docs URL in detail params', async () => {
    const status = await checkProviderStatusV2('cli-codex', {
      config: { providerId: 'cli-codex', cliPath: '/nonexistent/codex-xyz-binary' },
      now: fixedNow
    })
    expect(status.health).toBe('unreachable')
    expect(status.layers).toEqual({ configured: true, connected: false, authenticated: false })
    expect(status.detailKey).toBe('errors.cliMissing')
    expect(typeof status.detailParams?.['docsUrl']).toBe('string')
  })

  it('resolveCliBinary honors explicit paths and PATH lookup names', () => {
    expect(resolveCliBinary('cli-codex', '/usr/local/bin/codex')).toBe('/usr/local/bin/codex')
    expect(resolveCliBinary('cli-codex', 'codex')).toBe('codex')
    expect(resolveCliBinary('cli-claude')).toBe('claude')
    expect(resolveCliBinary('cli-antigravity')).toBe('agy')
  })
})
