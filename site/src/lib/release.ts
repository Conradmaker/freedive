import { REPO } from './site.ts'

export type Platform = 'mac' | 'windows' | 'linux'

/** The page's own address for a system's installer. worker/index.ts sends it on, so the page stays right when a release comes out. */
export const download = (platform: Platform): string => `/download/${platform}`

/** What a release carries for the app's own updates: its version, and the names of its files. */
const LISTS: Record<Platform, [list: string, file: RegExp]> = {
  mac: ['latest-mac.yml', /\burl: (\S+\.dmg)$/m],
  windows: ['latest.yml', /\burl: (\S+\.exe)$/m],
  linux: ['latest-linux.yml', /\burl: (\S+\.AppImage)$/m]
}

/** The latest installer for a system; the release's page, which has them all, when GitHub does not tell. */
export async function installer(platform: Platform, ask: typeof fetch = fetch): Promise<string> {
  const [list, file] = LISTS[platform]
  try {
    // `cf` is Cloudflare's: it keeps the answer for five minutes.
    const response = await ask(`${REPO}/releases/latest/download/${list}`, { signal: AbortSignal.timeout(5000), cf: { cacheEverything: true, cacheTtl: 300 } } as RequestInit)
    const text = response.ok ? await response.text() : ''
    const version = /^version: (\S+)$/m.exec(text)?.[1]
    const name = file.exec(text)?.[1]
    if (version && name) return `${REPO}/releases/download/v${version}/${name}`
  } catch {
    // Slow or away: the release's page it is.
  }
  return `${REPO}/releases/latest`
}
