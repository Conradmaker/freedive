import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CATALOG_MAX_BYTES,
  CATALOG_TTL_MS,
  CATALOG_URLS,
  fetchCatalog
} from '../../src/main/providers/catalog'
import type { FetchLike } from '../../src/main/providers/http'

const dirs: string[] = []

function makeDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-catalog-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true })
})

const openRouterPayload = {
  data: [
    {
      id: 'openai/gpt-4o-mini',
      name: 'GPT-4o mini',
      architecture: { input_modalities: ['text', 'image'], modality: 'text+image->text' },
      supported_parameters: ['tools', 'temperature']
    },
    {
      id: 'anthropic/claude-test',
      name: 'Claude Test',
      architecture: { input_modalities: ['text'] },
      supported_parameters: ['temperature']
    }
  ]
}

describe('fetchCatalog', () => {
  it('fetches the public OpenRouter catalogue without credentials, with redirect:error, and marks tested models', async () => {
    const dir = makeDir()
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(openRouterPayload), { status: 200 })) as unknown as FetchLike
    const result = await fetchCatalog('openrouter', {
      dir,
      fetchImpl,
      now: () => 1_000
    })
    expect(result).toEqual({
      fetchedAt: 1_000,
      stale: false,
      models: [
        { id: 'openai/gpt-4o-mini', label: 'GPT-4o mini', vision: true, tools: true, tested: true },
        { id: 'anthropic/claude-test', label: 'Claude Test' }
      ]
    })
    const [url, init] = (fetchImpl as unknown as { mock: { calls: Array<[string, RequestInit]> } }).mock.calls[0]!
    expect(url).toBe(CATALOG_URLS.openrouter)
    expect(init.redirect).toBe('error')
    expect(init.headers).toEqual({ accept: 'application/json' })
    expect(JSON.stringify(init.headers)).not.toContain('authorization')
    expect(JSON.stringify(init.headers)).not.toContain('cookie')

    const cacheFile = join(dir, 'catalog', 'openrouter.json')
    expect(existsSync(cacheFile)).toBe(true)
    const files = readdirSync(join(dir, 'catalog'))
    expect(files).toEqual(['openrouter.json'])
    expect(JSON.parse(readFileSync(cacheFile, 'utf8'))).toMatchObject({ fetchedAt: 1_000 })
  })

  it('serves from the disk cache within 24h without hitting the network', async () => {
    const dir = makeDir()
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(openRouterPayload), { status: 200 })) as unknown as FetchLike
    await fetchCatalog('openrouter', { dir, fetchImpl, now: () => 1_000 })
    expect((fetchImpl as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(1)

    const cached = await fetchCatalog('openrouter', {
      dir,
      fetchImpl,
      now: () => 1_000 + CATALOG_TTL_MS - 1
    })
    expect(cached.stale).toBe(false)
    expect(cached.fetchedAt).toBe(1_000)
    expect(cached.models.length).toBe(2)
    expect((fetchImpl as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(1)
  })

  it('refreshes after 24h and falls back to the stale cache when the refresh fails', async () => {
    const dir = makeDir()
    const okFetch = vi.fn(async () => new Response(JSON.stringify(openRouterPayload), { status: 200 })) as unknown as FetchLike
    await fetchCatalog('openrouter', { dir, fetchImpl: okFetch, now: () => 1_000 })

    const failing = vi.fn(async () => {
      throw new Error('offline')
    }) as unknown as FetchLike
    const stale = await fetchCatalog('openrouter', {
      dir,
      fetchImpl: failing,
      now: () => 1_000 + CATALOG_TTL_MS + 1
    })
    expect(stale.stale).toBe(true)
    expect(stale.fetchedAt).toBe(1_000)
    expect(stale.models.map((model) => model.id)).toEqual(['openai/gpt-4o-mini', 'anthropic/claude-test'])
    expect(failing).toHaveBeenCalledTimes(1)

    const refreshed = await fetchCatalog('openrouter', {
      dir,
      fetchImpl: vi.fn(async () => new Response(JSON.stringify({ data: [{ id: 'new/model' }] }), { status: 200 })) as unknown as FetchLike,
      now: () => 1_000 + CATALOG_TTL_MS + 2
    })
    expect(refreshed.stale).toBe(false)
    expect(refreshed.fetchedAt).toBe(1_000 + CATALOG_TTL_MS + 2)
    expect(refreshed.models).toEqual([{ id: 'new/model' }])
  })

  it('returns an empty stale result when there is no cache and the network fails', async () => {
    const dir = makeDir()
    const failing = vi.fn(async () => new Response('down', { status: 503 })) as unknown as FetchLike
    const result = await fetchCatalog('vercel', { dir, fetchImpl: failing, now: () => 5 })
    expect(result).toEqual({ models: [], fetchedAt: 0, stale: true })
    expect(existsSync(join(dir, 'catalog', 'vercel.json'))).toBe(false)
  })

  it('rejects responses declared or streamed above the byte cap and keeps the stale cache', async () => {
    const dir = makeDir()
    const cachePath = join(dir, 'catalog', 'openrouter.json')
    mkdirSync(join(dir, 'catalog'), { recursive: true })
    writeFileSync(
      cachePath,
      JSON.stringify({ fetchedAt: 10, models: [{ id: 'cached/model' }] }),
      'utf8'
    )

    const declared = vi.fn(
      async () =>
        new Response(JSON.stringify(openRouterPayload), {
          status: 200,
          headers: { 'content-length': '999999' }
        })
    ) as unknown as FetchLike
    const tooBig = await fetchCatalog('openrouter', {
      dir,
      fetchImpl: declared,
      now: () => 10 + CATALOG_TTL_MS + 1,
      maxBytes: 128
    })
    expect(tooBig.stale).toBe(true)
    expect(tooBig.models).toEqual([{ id: 'cached/model' }])

    const streamed = vi.fn(
      async () =>
        new Response(`{"data":[{"id":"${'x'.repeat(300)}"}]}`, {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
    ) as unknown as FetchLike
    const tooBigStream = await fetchCatalog('openrouter', {
      dir,
      fetchImpl: streamed,
      now: () => 10 + CATALOG_TTL_MS + 2,
      maxBytes: 64
    })
    expect(tooBigStream.stale).toBe(true)
    expect(tooBigStream.models).toEqual([{ id: 'cached/model' }])
    expect(CATALOG_MAX_BYTES).toBe(16 * 1024 * 1024)
  })

  it('parses Vercel AI Gateway tags into vision/tools flags', async () => {
    const dir = makeDir()
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            data: [
              { id: 'openai/gpt-vision', name: 'GPT Vision', tags: ['vision', 'tools'] },
              { id: 'plain/model', tags: [] }
            ]
          }),
          { status: 200 }
        )
    ) as unknown as FetchLike
    const result = await fetchCatalog('vercel', { dir, fetchImpl, now: () => 42 })
    expect((fetchImpl as unknown as { mock: { calls: Array<[string]> } }).mock.calls[0]![0]).toBe(
      CATALOG_URLS.vercel
    )
    expect(result.stale).toBe(false)
    expect(result.models).toEqual([
      { id: 'openai/gpt-vision', label: 'GPT Vision', vision: true, tools: true },
      { id: 'plain/model' }
    ])
  })
})
