import { VERSION } from './site.ts'

export type Platform = 'mac' | 'windows' | 'linux'
export interface Release {
  version: string
  files: Partial<Record<Platform, string>>
}

const LATEST = 'https://api.github.com/repos/Conradmaker/freedive/releases/latest'

/** Installers of a release by the endings electron-builder gives them; Apple silicon first where there are two. */
export function installers(assets: ReadonlyArray<{ name: string; browser_download_url: string }>): Release['files'] {
  const pick = (test: RegExp): string | undefined => assets.find((asset) => test.test(asset.name))?.browser_download_url
  const files: Release['files'] = {}
  const mac = pick(/(arm64|universal).*\.dmg$/i) ?? pick(/\.dmg$/i)
  const windows = pick(/\.exe$/i)
  const linux = pick(/\.AppImage$/i)
  if (mac) files.mac = mac
  if (windows) files.windows = windows
  if (linux) files.linux = linux
  return files
}

/** The latest release, asked again every hour. While it has no installers (or GitHub does not answer) the page offers the source. */
export async function latestRelease(): Promise<Release> {
  try {
    const response = await fetch(LATEST, { headers: { Accept: 'application/vnd.github+json' }, next: { revalidate: 3600 }, signal: AbortSignal.timeout(5000) })
    if (!response.ok) return { version: VERSION, files: {} }
    const body = (await response.json()) as { tag_name?: string; assets?: Array<{ name: string; browser_download_url: string }> }
    return { version: body.tag_name?.replace(/^v/, '') ?? VERSION, files: installers(body.assets ?? []) }
  } catch {
    return { version: VERSION, files: {} }
  }
}
