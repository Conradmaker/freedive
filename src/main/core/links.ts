// Opening a site shows a page and can be left again; an address with something written into it can carry out what is
// on screen. Only the second needs the user's word (2026-12-23: opening naver.com asked, with full access on).

/** Search, map and watch pages: what is in the address is what was looked for. Exact hosts: forms live on docs.google.com. */
const LOOKUP_PAGES: ReadonlyArray<[RegExp, RegExp]> = [
  [/^(?:www\.)?google\.(?:com|co\.[a-z]{2}|[a-z]{2,3})$/, /^\/(?:search|maps|imghp|finance|travel)\b|^\/$/],
  [/^(?:maps|news|scholar|translate)\.google\.com$/, /^\//],
  [/^(?:www\.|m\.)?youtube\.com$/, /^\/(?:results|watch|shorts|playlist|feed)\b/],
  [/^(?:m\.)?(?:search|map|news|shopping|dict|papago|finance|weather)\.naver\.com$/, /^\//],
  [/^(?:m\.)?(?:search|map|news)\.daum\.net$|^map\.kakao\.com$/, /^\//],
  [/^(?:www\.)?(?:bing|duckduckgo|ecosia|baidu)\.com$/, /^\/(?:search|s|maps|images)?\/?$/],
  [/^search\.yahoo\.(?:com|co\.jp)$/, /^\//],
  [/^(?:[a-z-]{2,12}\.)?(?:m\.)?(?:wikipedia|wiktionary)\.org$/, /^\//],
  [/^(?:www\.)?github\.com$/, /^\/search$/],
  [/^(?:www\.)?amazon\.(?:com|co\.[a-z]{2}|[a-z]{2})$/, /^\/s$/],
  [/^(?:www\.)?coupang\.com$/, /^\/np\/search$/]
]

const LONG_PATH = 80
const LONG_PART = 48

/** True when an address holds more than the name of a page (a query, a path or host too long to be one), or poses as another site. */
export function carriesData(address: string): boolean {
  const written = address.trim()
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(written) ? written : `https://${written}`)
  } catch {
    // Not readable as an address: nothing can be said for it.
    return true
  }
  const host = url.hostname.toLowerCase()
  if (LOOKUP_PAGES.some(([hosts, paths]) => hosts.test(host) && paths.test(url.pathname))) return false
  if (url.search.length > 1 || url.hash.length > LONG_PART) return true
  // "naver.com.login.example" is not Naver, whatever it starts with.
  if (/\.(?:com|net|org|co\.kr)\.[a-z0-9-]+\.[a-z]{2,}$/.test(host)) return true
  const labels = host.split('.')
  if (labels.length > 5 || labels.some((label) => label.length > 32)) return true
  return url.pathname.length > LONG_PATH || url.pathname.split('/').some((part) => part.length > LONG_PART)
}

const LINK =
  /(?:https?:\/\/[^\s"'<>]+)|(?<![@\w/.-])(?:[a-z0-9-]+\.)+[a-z]{2,24}(?:[/?#][^\s"'<>]*)?/gi

/** The addresses in a text that lead to this host. */
export function linksTo(host: string, text: string): string[] {
  return (text.match(LINK) ?? []).filter((link) => {
    const named = /^(?:https?:\/\/)?(?:[^/@?#]*@)?([a-z0-9.-]+)/i.exec(link)?.[1]?.toLowerCase()
    return named === host
  })
}
