import type { UpdateCheck, UpdateState } from '@shared/bridge'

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
 * Asks GitHub for the latest release, only when you press Check or turned on the daily one (Opensky UPD-1, UPD-4): the
 * request carries nothing about you.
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

/** What fetches a new version and puts it in place of this one (update-engine.ts); tests pass their own. */
export interface UpdateEngine {
  /** Whether the release has files this copy can install, of that version. */
  offers(version: string): Promise<boolean>
  /** Fetches the version found by `offers`; it is installed when Freedive quits. */
  download(onPercent: (percent: number) => void): Promise<void>
  /** Quits, installs and opens again. */
  restart(): void
}

/**
 * The one state of updating that every window shows. A copy that can't replace itself (macOS without a Developer ID, a
 * build from source) links to the release instead; nothing is fetched or restarted without your say (UPD-2, UPD-5).
 */
export class Updates {
  private update: UpdateCheck | undefined

  constructor(
    private readonly deps: {
      version: string
      /** Undefined where this copy can't replace itself. */
      engine: () => Promise<UpdateEngine | undefined>
      changed: (state: UpdateState) => void
      fetchImpl?: typeof fetch
    }
  ) {}

  async state(): Promise<UpdateState> {
    return { canInstall: (await this.engine()) !== undefined, ...(this.update ? { update: this.update } : {}) }
  }

  async check(): Promise<UpdateCheck> {
    // One that is on its way, or waiting for the restart, is the answer.
    if (this.update?.status === 'downloading' || this.update?.status === 'ready') return this.update
    const found = await checkForUpdate(this.deps.version, this.deps.fetchImpl)
    if (found.status === 'available') {
      const offered = await (await this.engine())?.offers(found.version).catch(() => false)
      if (offered) found.installable = true
    }
    return this.set(found)
  }

  async download(): Promise<UpdateCheck> {
    const found = this.update
    if (found?.status !== 'available' || !found.installable) return found ?? { status: 'failed' }
    const engine = await this.engine()
    if (!engine) return found
    const { version, url } = found
    this.set({ status: 'downloading', version, url, percent: 0 })
    engine
      .download((percent) => {
        const whole = Math.floor(percent)
        if (this.update?.status === 'downloading' && this.update.percent !== whole) this.set({ status: 'downloading', version, url, percent: whole })
      })
      .then(
        () => void this.set({ status: 'ready', version, url }),
        // The release page still has it.
        () => void this.set({ status: 'available', version, url })
      )
    return this.update!
  }

  async restart(): Promise<void> {
    if (this.update?.status === 'ready') (await this.engine())?.restart()
  }

  private engine(): Promise<UpdateEngine | undefined> {
    return this.deps.engine().catch(() => undefined)
  }

  private set(update: UpdateCheck): UpdateCheck {
    this.update = update
    void this.state().then(this.deps.changed)
    return update
  }
}
