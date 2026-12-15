import { describe, expect, it, vi } from 'vitest'
import { checkBaseUrl, postJson, type FetchLike } from '../../src/main/providers/http'
import { OpenAICompatibleProvider } from '../../src/main/providers/turn/openai-compatible'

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
