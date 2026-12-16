export type FetchLike = typeof fetch

export { checkBaseUrl, type BaseUrlCheck } from '@shared/base-url'

export interface HttpResponse {
  status: number
  ok: boolean
  text: string
  json: unknown
}

export class ProviderHttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
    this.name = 'ProviderHttpError'
  }
}

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504])

function parseRetryAfterMs(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined
  const seconds = Number(headerValue.trim())
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(4000, Math.round(seconds * 1000))
  }
  const timestamp = Date.parse(headerValue)
  if (Number.isFinite(timestamp)) {
    const delta = timestamp - Date.now()
    if (delta > 0) return Math.min(4000, delta)
  }
  return undefined
}

function waitMs(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error('Aborted'))
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(signal?.reason ?? new Error('Aborted'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Small JSON POST helper with timeout, abort and bounded retry on 429/5xx.
 * API keys are only placed in request headers, never in URLs or logs.
 * Redirects are refused so credentials cannot follow a redirect to another host.
 */
export async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  options: {
    signal?: AbortSignal
    fetchImpl?: FetchLike
    timeoutMs?: number
    maxRetries?: number
    retryBaseDelayMs?: number
  } = {}
): Promise<HttpResponse> {
  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? 60_000
  const maxRetries = Math.max(0, Math.min(4, options.maxRetries ?? 2))
  const retryBaseDelayMs = Math.max(10, options.retryBaseDelayMs ?? 350)

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const onAbort = (): void => controller.abort()
    if (options.signal) {
      if (options.signal.aborted) controller.abort()
      else options.signal.addEventListener('abort', onAbort, { once: true })
    }
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: controller.signal,
        redirect: 'error'
      })
      const text = await response.text()
      let json: unknown
      try {
        json = text ? JSON.parse(text) : undefined
      } catch {
        json = undefined
      }
      if (!response.ok) {
        if (attempt < maxRetries && RETRYABLE_STATUSES.has(response.status) && !options.signal?.aborted) {
          const retryAfter = parseRetryAfterMs(response.headers?.get?.('retry-after') ?? null)
          const delay = retryAfter ?? Math.min(4000, retryBaseDelayMs * 2 ** attempt)
          await waitMs(delay, options.signal)
          continue
        }
        const detail =
          typeof json === 'object' && json !== null
            ? extractErrorMessage(json)
            : text.slice(0, 200)
        throw new ProviderHttpError(
          response.status,
          `HTTP ${response.status}${detail ? `: ${detail}` : ''}`
        )
      }
      return { status: response.status, ok: response.ok, text, json }
    } catch (error) {
      if (error instanceof ProviderHttpError || options.signal?.aborted || controller.signal.aborted) {
        throw error
      }
      if (attempt < maxRetries) {
        await waitMs(Math.min(4000, retryBaseDelayMs * 2 ** attempt), options.signal)
        continue
      }
      throw error
    } finally {
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', onAbort)
    }
  }
  throw new Error('Request failed after retries')
}

function extractErrorMessage(value: unknown): string {
  if (typeof value !== 'object' || value === null) return ''
  const record = value as Record<string, unknown>
  const error = record['error']
  if (typeof error === 'string') return error
  if (typeof error === 'object' && error !== null) {
    const message = (error as Record<string, unknown>)['message']
    if (typeof message === 'string') return message
  }
  if (typeof record['message'] === 'string') return record['message']
  return ''
}
