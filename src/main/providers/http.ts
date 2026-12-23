export type FetchLike = typeof fetch

export { checkBaseUrl, type BaseUrlCheck } from '@shared/base-url'

export interface HttpResponse {
  status: number
  ok: boolean
  text: string
  json: unknown
}

export class ProviderHttpError extends Error {
  readonly retryable: boolean
  readonly retryAfterMs?: number

  constructor(
    readonly status: number,
    message: string,
    options?: { retryAfterMs?: number }
  ) {
    super(message)
    this.name = 'ProviderHttpError'
    this.retryable = RETRYABLE_STATUSES.has(status)
    this.retryAfterMs = options?.retryAfterMs
  }
}

/** Pre-warm a provider's TLS + HTTP/2 connection pool while the user is speaking. Never throws. */
export function warmHost(
  url: string,
  headers: Record<string, string>,
  fetchImpl: FetchLike = fetch,
  timeoutMs = 4000
): void {
  void fetchImpl(url, {
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs)
  })
    .then((res) => res.arrayBuffer())
    .catch(() => undefined)
}

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504])

/** A server that asks for a longer wait than this is not asked again: somebody is waiting for the click. */
const LONGEST_WAIT_ASKED_MS = 15_000

function parseRetryAfterMs(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined
  const seconds = Number(headerValue.trim())
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000)
  }
  const timestamp = Date.parse(headerValue)
  if (Number.isFinite(timestamp)) {
    const delta = timestamp - Date.now()
    if (delta > 0) return delta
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
    /** Refusals that asking again cannot help, by their words: reported at once. */
    giveUpOn?: RegExp
    /** Read a `text/event-stream` answer event by event (each `data:` line, parsed). */
    onEvent?: (data: unknown) => void
  } = {}
): Promise<HttpResponse> {
  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? 60_000
  const maxRetries = Math.max(0, Math.min(4, options.maxRetries ?? 2))
  const retryBaseDelayMs = Math.max(10, options.retryBaseDelayMs ?? 350)

  // Once a streamed answer has started, its actions may already be running:
  // a retry would run them again (Freefall 0.3.0), so a drop is reported instead.
  let streamStarted = false
  // The timeout waits for the answer to start, then for each next event: a model streaming slowly
  // but steadily (a local one on a laptop) is not cut off; a stalled connection still is.
  let timer: ReturnType<typeof setTimeout> | undefined
  let rearm = (): void => undefined
  const onEvent = options.onEvent
    ? (data: unknown): void => {
        streamStarted = true
        rearm()
        options.onEvent!(data)
      }
    : undefined
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController()
    rearm = (): void => {
      clearTimeout(timer)
      timer = setTimeout(() => controller.abort(), timeoutMs)
    }
    rearm()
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
      const streamed = response.ok && onEvent && response.body &&
        (response.headers?.get?.('content-type') ?? '').includes('event-stream')
      if (streamed) {
        const text = await readEvents(response.body!, onEvent!)
        return { status: response.status, ok: true, text, json: undefined }
      }
      const text = await response.text()
      let json: unknown
      try {
        json = text ? JSON.parse(text) : undefined
      } catch {
        json = undefined
      }
      if (!response.ok) {
        const retryAfter = parseRetryAfterMs(response.headers?.get?.('retry-after') ?? null)
        const detail =
          typeof json === 'object' && json !== null
            ? extractErrorMessage(json)
            : text.slice(0, 200)
        const hopeless = (retryAfter ?? 0) > LONGEST_WAIT_ASKED_MS || (options.giveUpOn?.test(detail) ?? false)
        if (!hopeless && attempt < maxRetries && RETRYABLE_STATUSES.has(response.status) && !options.signal?.aborted) {
          const delay = Math.min(4000, retryAfter ?? retryBaseDelayMs * 2 ** attempt)
          await waitMs(delay, options.signal)
          continue
        }
        throw new ProviderHttpError(
          response.status,
          `HTTP ${response.status}${detail ? `: ${detail}` : ''}`,
          retryAfter !== undefined ? { retryAfterMs: retryAfter } : undefined
        )
      }
      return { status: response.status, ok: response.ok, text, json }
    } catch (error) {
      if (error instanceof ProviderHttpError || streamStarted || options.signal?.aborted || controller.signal.aborted) {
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

async function readEvents(body: ReadableStream<Uint8Array>, onEvent: (data: unknown) => void): Promise<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let all = ''
  let pending = ''
  const flush = (line: string): void => {
    if (!line || line.startsWith(':')) return
    const data = line.startsWith('data:') ? line.slice(5).trim() : ''
    if (!data || data === '[DONE]') return
    try {
      onEvent(JSON.parse(data))
    } catch {
      // ignore keep-alives and partial garbage
    }
  }
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const chunk = decoder.decode(value, { stream: true })
    all += chunk
    const lines = (pending + chunk).split('\n')
    pending = lines.pop() ?? ''
    lines.forEach((line) => flush(line.trim()))
  }
  flush(pending.trim())
  return all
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
