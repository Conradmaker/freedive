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

/**
 * Small JSON POST helper with timeout and abort support. API keys are only
 * placed in request headers, never in URLs or logs. Redirects are refused so
 * credentials cannot follow a redirect to another host.
 */
export async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  options: { signal?: AbortSignal; fetchImpl?: FetchLike; timeoutMs?: number } = {}
): Promise<HttpResponse> {
  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? 60_000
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
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onAbort)
  }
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
