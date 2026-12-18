import type { UpdateCheck } from '@shared/bridge'

const LATEST = 'https://api.github.com/repos/Conradmaker/freedive/releases/latest'

/** "v0.4.0" → [0, 4, 0]; anything after a dash (a prerelease) is left out. */
function parts(version: string): number[] {
  return version.replace(/^v/, '').split('-')[0]!.split('.').map((part) => Number(part) || 0)
}

export function isNewer(latest: string, current: string): boolean {
  const [a, b] = [parts(latest), parts(current)]
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0)
  }
  return false
}

/**
 * Asks GitHub for the latest release, only when you press Check (Opensky UPD-1, UPD-4): the request carries nothing
 * about you. An unsigned build can't replace itself, so a newer one is a link to its release page (UPD-5), and
 * nothing restarts (UPD-2).
 */
export async function checkForUpdate(current: string, fetchImpl: typeof fetch = fetch): Promise<UpdateCheck> {
  try {
    const response = await fetchImpl(LATEST, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(10_000)
    })
    if (!response.ok) return { status: 'failed' }
    const release = (await response.json()) as { tag_name?: string; html_url?: string }
    if (!release.tag_name || !release.html_url?.startsWith('https://github.com/')) return { status: 'failed' }
    return isNewer(release.tag_name, current)
      ? { status: 'available', version: release.tag_name.replace(/^v/, ''), url: release.html_url }
      : { status: 'current' }
  } catch {
    return { status: 'failed' }
  }
}
