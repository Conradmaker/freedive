import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, localePath, matchLocale } from '../src/i18n/config.ts'
import { installer, type Platform } from '../src/lib/release.ts'

/** The built page (out/), as Cloudflare hands it to the Worker. */
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
}

/** What public/_headers says of every file. It does not reach what a Worker answers, and `/` is answered here. */
export const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
} as const

const cookie = (request: Request, name: string): string | undefined =>
  (request.headers.get('cookie') ?? '')
    .split(';')
    .map((part) => part.trim().split('='))
    .find(([key]) => key === name)?.[1]

const go = (to: string | URL, status: number, headers: Record<string, string> = {}): Response => new Response(null, { status, headers: { Location: String(to), ...headers } })

/**
 * `/` is English. Someone whose browser asks for another of our languages goes there on the first visit; a language picked
 * on the page is remembered and wins. Crawlers send no Accept-Language, so they see English here and find the rest by hreflang.
 */
async function front(request: Request, url: URL, env: Env): Promise<Response> {
  const picked = cookie(request, LOCALE_COOKIE)
  const locale = isLocale(picked) ? picked : matchLocale(request.headers.get('accept-language'))
  const Vary = 'Accept-Language, Cookie'
  if (locale !== DEFAULT_LOCALE) return go(new URL(localePath(locale) + url.search, url), 307, { Vary })
  const page = await env.ASSETS.fetch(new Request(new URL(`/${DEFAULT_LOCALE}`, url), request))
  const response = new Response(page.body, page)
  for (const [name, value] of Object.entries({ ...HEADERS, Vary })) response.headers.set(name, value)
  return response
}

/** The addresses that are no file (wrangler.jsonc sends them here); Cloudflare answers all others by itself, from out/. */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/') return front(request, url, env)
    if (url.pathname === `/${DEFAULT_LOCALE}`) return go(new URL(`/${url.search}`, url), 308)
    const system = /^\/download\/(mac|windows|linux)$/.exec(url.pathname)?.[1] as Platform | undefined
    if (system) return go(await installer(system), 302)
    return env.ASSETS.fetch(request)
  }
}
