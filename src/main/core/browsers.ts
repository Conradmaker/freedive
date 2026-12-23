// Which apps are web browsers. The name alone decides much: waiting for a page to load, reading its links, "reload" and
// "go back" as keys, and that the menu bar need not be read. A browser missing here is driven like any other app, and
// then its clicks were made on pages still loading (ego lite as the default browser, 2026-12-23).

const NAMES =
  /^(?:safari(?: technology preview)?|google chrome(?: beta| dev| canary| for testing)?|chrome|chromium|firefox(?: developer edition| nightly)?|microsoft edge(?: beta| dev| canary)?|edge|arc|dia|brave(?: browser)?(?: beta| nightly)?|opera(?: gx| air)?|vivaldi|orion|zen(?: browser)?|duckduckgo|(?:naver )?whale|ego(?: lite)?|comet|chatgpt atlas|atlas|helium|floorp|librewolf|waterfox|thorium|tor browser|sigmaos|yandex|사파리|크롬|네이버 웨일|웨일|サファリ|クローム)$/i

const known = new Set<string>()

/** The Mac's own default browser is one, whatever it is called. */
export function rememberBrowser(name: string | undefined): void {
  const clean = name?.trim().replace(/\.app$/i, '').toLowerCase()
  if (clean) known.add(clean)
}

/** The app with this whole name is a web browser ("Archive Utility" is not Arc). */
export function isBrowserApp(name: string | null | undefined): boolean {
  const clean = name?.trim() ?? ''
  return clean !== '' && (NAMES.test(clean) || known.has(clean.toLowerCase()))
}
