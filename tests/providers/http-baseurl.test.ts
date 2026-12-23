import { describe, expect, it, vi } from 'vitest'
import { checkBaseUrl, postJson, type FetchLike } from '../../src/main/providers/http'
import { OpenAICompatibleProvider } from '../../src/main/providers/turn/openai-compatible'
import { withScheme } from '../../src/shared/base-url'

describe('addresses typed without a scheme (Localdive)', () => {
  it('adds http on this machine and https elsewhere, and leaves full URLs alone', () => {
    expect(withScheme(' localhost:11434/v1 ')).toBe('http://localhost:11434/v1')
    expect(withScheme('127.0.0.1:1234')).toBe('http://127.0.0.1:1234')
    expect(withScheme('[::1]:8080/v1')).toBe('http://[::1]:8080/v1')
    expect(withScheme('openrouter.ai/api/v1')).toBe('https://openrouter.ai/api/v1')
    expect(withScheme('http://localhost:1234')).toBe('http://localhost:1234')
    expect(withScheme('')).toBe('')
  })

  it('lets such an address pass the check', () => {
    expect(checkBaseUrl('localhost:11434/v1', { allowCleartextLoopback: true })).toEqual({ ok: true })
    expect(checkBaseUrl('openrouter.ai/api/v1')).toEqual({ ok: true })
  })
})

describe('checkBaseUrl — TASK-26 P1-7', () => {
  it('accepts https URLs without credentials, query or fragment', () => {
    expect(checkBaseUrl('https://api.example.com/v1')).toEqual({ ok: true })
    expect(checkBaseUrl('https://api.example.com/v1/')).toEqual({ ok: true })
  })

  it('rejects cleartext http unless loopback is explicitly allowed', () => {
    expect(checkBaseUrl('http://api.example.com/v1')).toEqual({ ok: false, reason: 'scheme' })
    expect(checkBaseUrl('http://127.0.0.1:11434/v1')).toEqual({ ok: false, reason: 'scheme' })
    expect(checkBaseUrl('http://127.0.0.1:11434/v1', { allowCleartextLoopback: true })).toEqual({ ok: true })
    expect(checkBaseUrl('http://localhost:11434/v1', { allowCleartextLoopback: true })).toEqual({ ok: true })
    expect(checkBaseUrl('http://[::1]:11434/v1', { allowCleartextLoopback: true })).toEqual({ ok: true })
    expect(checkBaseUrl('http://[::ffff:127.0.0.1]:11434/v1', { allowCleartextLoopback: true })).toEqual({ ok: true })
    expect(checkBaseUrl('http://10.0.0.1/v1', { allowCleartextLoopback: true })).toEqual({ ok: false, reason: 'scheme' })
  })

  it('rejects embedded credentials, query strings, fragments, invalid and non-http schemes', () => {
    expect(checkBaseUrl('https://user:pass@api.example.com/v1')).toEqual({ ok: false, reason: 'credentials' })
    expect(checkBaseUrl('https://api.example.com/v1?key=abc')).toEqual({ ok: false, reason: 'query' })
    expect(checkBaseUrl('https://api.example.com/v1#frag')).toEqual({ ok: false, reason: 'fragment' })
    expect(checkBaseUrl('not a url')).toEqual({ ok: false, reason: 'invalid' })
    expect(checkBaseUrl('')).toEqual({ ok: false, reason: 'invalid' })
    expect(checkBaseUrl('ftp://api.example.com/v1')).toEqual({ ok: false, reason: 'scheme' })
    expect(checkBaseUrl('file:///etc/passwd')).toEqual({ ok: false, reason: 'scheme' })
  })
})

describe('openai-compatible baseUrl validation and redirect refusal', () => {
  it('rejects unsafe base URLs at construction', () => {
    expect(
      () => new OpenAICompatibleProvider({ baseUrl: 'http://remote.example.com/v1' })
    ).toThrow(/invalid/i)
    expect(
      () => new OpenAICompatibleProvider({ baseUrl: 'https://user:pass@example.com/v1' })
    ).toThrow(/invalid/i)
    expect(
      () => new OpenAICompatibleProvider({ baseUrl: 'https://example.com/v1?x=1' })
    ).toThrow(/invalid/i)
  })

  it('accepts https and loopback http, and refuses redirects on requests', async () => {
    const fetchImpl = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"done":true,"actions":[],"say":""}' } }]
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    }) as unknown as FetchLike
    const provider = new OpenAICompatibleProvider({
      baseUrl: 'http://localhost:11434/v1/',
      model: 'llama3',
      fetchImpl
    })
    await provider.plan({
      sessionId: 's1',
      turnId: 't1',
      prompt: 'hi',
      signal: new AbortController().signal
    })
    const [url, init] = (fetchImpl as unknown as { mock: { calls: Array<[string, RequestInit]> } }).mock.calls[0]!
    expect(url).toBe('http://localhost:11434/v1/chat/completions')
    expect(init.redirect).toBe('error')
  })

  it('postJson also refuses redirects', async () => {
    const fetchImpl = vi.fn(async () => {
      return new Response('{}', { status: 200 })
    }) as unknown as FetchLike
    await postJson('https://example.com/v1', {}, { a: 1 }, { fetchImpl })
    const [, init] = (fetchImpl as unknown as { mock: { calls: Array<[string, RequestInit]> } }).mock.calls[0]!
    expect(init.redirect).toBe('error')
  })
})

describe('a dropped stream is not retried (Freefall 0.3.0)', () => {
  it('reports the drop instead of replaying actions that already arrived', async () => {
    const events: unknown[] = []
    const fetchImpl = vi.fn(async () => {
      let reads = 0
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          reads += 1
          if (reads === 1) controller.enqueue(new TextEncoder().encode('data: {"n":1}\n\n'))
          else controller.error(new Error('socket hang up'))
        }
      })
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
    }) as unknown as FetchLike
    await expect(
      postJson('https://api.example.com/v1/chat', {}, {}, { fetchImpl, onEvent: (e) => events.push(e), retryBaseDelayMs: 10 })
    ).rejects.toThrow('socket hang up')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(events).toEqual([{ n: 1 }])
  })
})

describe('a slow but steady stream is not cut off', () => {
  // Events every 150 ms, against a 600 ms timeout (100 ms failed on a busy Mac): the wait restarts with each event, and a stall still ends it.
  const streaming = (events: number): FetchLike =>
    (async (_url: string, init?: RequestInit) => {
      let sent = 0
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          // Like fetch: aborting the request errors the body being read.
          init?.signal?.addEventListener('abort', () => controller.error(new Error('aborted')))
        },
        async pull(controller) {
          if (sent === events) return new Promise<void>(() => undefined) // stalls
          await new Promise((resolve) => setTimeout(resolve, 150))
          sent += 1
          controller.enqueue(new TextEncoder().encode(`data: {"n":${sent}}\n\n`))
          if (sent === 5) controller.close()
        }
      })
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
    }) as unknown as FetchLike

  it('waits for each next event, not for the whole answer', async () => {
    const events: unknown[] = []
    await postJson('https://api.example.com/v1/chat', {}, {}, { fetchImpl: streaming(5), timeoutMs: 600, onEvent: (e) => events.push(e) })
    expect(events).toHaveLength(5)
  })

  it('still ends a stream that stops sending', async () => {
    const events: unknown[] = []
    const run = postJson('https://api.example.com/v1/chat', {}, {}, { fetchImpl: streaming(2), timeoutMs: 600, onEvent: (e) => events.push(e) })
    await expect(run).rejects.toThrow()
    expect(events).toHaveLength(2)
  })
})
