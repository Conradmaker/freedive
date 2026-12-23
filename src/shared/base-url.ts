export interface BaseUrlCheck {
  ok: boolean
  reason?: 'credentials' | 'scheme' | 'query' | 'fragment' | 'invalid'
}

/**
 * "localhost:11434/v1" → "http://localhost:11434/v1" (Localdive): an address
 * typed without a scheme gets http on this machine and https anywhere else.
 */
export function withScheme(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed || /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return trimmed
  const local = /^(localhost|127\.|\[::1\])/i.test(trimmed)
  return `${local ? 'http' : 'https'}://${trimmed}`
}

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host === '::1' ||
    /^::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
    /^\[::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3}\]$/.test(host) ||
    // WHATWG URL canonicalizes IPv4-mapped IPv6 (127.x → 7fxx:xxxx).
    /^\[::ffff:7f[0-9a-f]{0,2}:[0-9a-f]{1,4}\]$/.test(host)
  )
}

/** The address is a server on this computer (Ollama, LM Studio): nothing sent there leaves it. */
export function isLoopbackUrl(raw: string | undefined): boolean {
  if (!raw) return false
  try {
    return isLoopbackHost(new URL(withScheme(raw)).hostname)
  } catch {
    return false
  }
}

/**
 * Validate a user-supplied provider base URL (TASK-26 §6.1 P1-7).
 * HTTPS is the default. Cleartext HTTP is only accepted for loopback hosts
 * when the caller opts in (`allowCleartextLoopback`), e.g. local Ollama/vLLM.
 * Embedded credentials, query strings and fragments are always rejected: keys
 * belong in headers, never in URLs.
 */
export function checkBaseUrl(raw: string, opts: { allowCleartextLoopback?: boolean } = {}): BaseUrlCheck {
  const trimmed = withScheme(raw)
  if (!trimmed) return { ok: false, reason: 'invalid' }
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return { ok: false, reason: 'invalid' }
  }
  if (url.username || url.password) return { ok: false, reason: 'credentials' }
  if (url.search) return { ok: false, reason: 'query' }
  if (url.hash) return { ok: false, reason: 'fragment' }
  if (url.protocol === 'https:') return { ok: true }
  if (url.protocol === 'http:') {
    if (opts.allowCleartextLoopback && isLoopbackHost(url.hostname)) return { ok: true }
    return { ok: false, reason: 'scheme' }
  }
  return { ok: false, reason: 'scheme' }
}

