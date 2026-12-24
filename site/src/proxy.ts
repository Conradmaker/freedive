import { NextResponse, type NextRequest } from 'next/server'
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, localePath, matchLocale } from './i18n/config'

/**
 * `/` is English. Someone whose browser asks for another of our languages goes there on the first visit; a language picked
 * on the page is remembered and wins. Crawlers send no Accept-Language, so they see English here and find the rest by hreflang.
 */
export function proxy(request: NextRequest): NextResponse {
  if (request.nextUrl.pathname === `/${DEFAULT_LOCALE}`) {
    return NextResponse.redirect(new URL('/', request.url), 308)
  }
  const picked = request.cookies.get(LOCALE_COOKIE)?.value
  const locale = isLocale(picked) ? picked : matchLocale(request.headers.get('accept-language'))
  const url = request.nextUrl.clone()
  const response =
    locale === DEFAULT_LOCALE
      ? NextResponse.rewrite(Object.assign(url, { pathname: `/${DEFAULT_LOCALE}` }))
      : NextResponse.redirect(Object.assign(url, { pathname: localePath(locale) }), 307)
  response.headers.set('Vary', 'Accept-Language, Cookie')
  return response
}

export const config = { matcher: ['/', '/en'] }
