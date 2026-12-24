import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { access, constants, lstat, mkdir, mkdtemp, readdir, rename, rm, stat } from 'node:fs/promises'
import { homedir, release, tmpdir } from 'node:os'
import { basename, join, sep } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { type AppInstaller, type Installable, type InstallResult, caskTokens } from '../core/installing'

/**
 * Installs a Mac app the way Homebrew does, without Homebrew: its public list says where the maker's own file is and what
 * it must hash to. Nothing is run while installing. An app goes into Applications only when its signature is whole and
 * macOS itself would let it open (`spctl`), never over one that is there, and it keeps the mark of a downloaded file, so
 * macOS asks before it first runs. A package with an installer of its own is only opened: the password is the user's.
 */

export interface InstallDeps {
  fetchImpl: typeof fetch
  run(command: string, args: string[], signal: AbortSignal): Promise<{ ok: boolean; out: string }>
  applications: readonly string[]
  arch: string
  /** Of macOS: 15, 26, 27. */
  system: number
  list: string
  /** Only for tests: a download from this computer. */
  allowHttp?: boolean
}

const MOST_BYTES = 6_000_000_000
const LIST_MS = 5_000
const NAMES: Record<number, string> = { 13: 'ventura', 14: 'sonoma', 15: 'sequoia', 26: 'tahoe', 27: 'golden_gate' }

export function defaultInstallDeps(): InstallDeps {
  const darwin = Number(release().split('.')[0])
  const version = Number((process as NodeJS.Process & { getSystemVersion?(): string }).getSystemVersion?.().split('.')[0])
  return {
    fetchImpl: fetch,
    run: (command, args, signal) => new Promise((resolve) => {
      execFile(command, args, { signal, maxBuffer: 1 << 24, timeout: 600_000 }, (error, stdout, stderr) => resolve({ ok: !error, out: `${stdout}\n${stderr}` })).stdin?.end()
    }),
    applications: ['/Applications', join(homedir(), 'Applications')],
    arch: process.arch,
    // Electron knows it. Without: Darwin 24 is macOS 15, 25 is 26, 27 is 27.
    system: version || (darwin <= 24 ? darwin - 9 : darwin === 25 ? 26 : darwin),
    list: 'https://formulae.brew.sh/api/cask/'
  }
}

interface Cask {
  name?: unknown
  url?: unknown
  sha256?: unknown
  artifacts?: unknown
  depends_on?: { macos?: Record<string, string[]>; arch?: Array<{ type?: string }> }
  variations?: Record<string, Partial<Cask>>
  disabled?: unknown
  deprecated?: unknown
}

/** What this Mac should get out of an entry of the list; null when it is nothing for this Mac. */
export function installableFrom(cask: Cask, { arch, system, allowHttp }: Pick<InstallDeps, 'arch' | 'system' | 'allowHttp'>): Installable | null {
  if (cask.disabled === true) return null
  const code = NAMES[system]
  const variations = Object.entries(cask.variations ?? {}).filter(([key]) => !key.includes('linux'))
  const own = arch === 'arm64' ? variations.find(([key]) => key === `arm64_${code}`)?.[1] : (variations.find(([key]) => key === code) ?? variations.find(([key]) => !key.startsWith('arm64_')))?.[1]
  const it = { ...cask, ...own }
  const least = Number(it.depends_on?.macos?.['>=']?.[0])
  if (least && system < least) return null
  if (it.depends_on?.arch?.length && !it.depends_on.arch.some((one) => (one.type === 'arm') === (arch === 'arm64'))) return null
  if (typeof it.url !== 'string' || !(allowHttp ? /^https?:\/\//i : /^https:\/\//i).test(it.url)) return null
  const parts = Array.isArray(it.artifacts) ? (it.artifacts as Array<Record<string, unknown>>) : []
  const named = (kind: string): string | undefined => {
    const found = parts.find((part) => Array.isArray(part[kind]))?.[kind] as unknown[] | undefined
    return typeof found?.[0] === 'string' ? found[0] : undefined
  }
  const app = named('app')
  if (!app && !named('pkg')) return null
  if (app && (!app.endsWith('.app') || app.split('/').includes('..') || app.startsWith('/'))) return null
  const name = (Array.isArray(it.name) && typeof it.name[0] === 'string' ? it.name[0] : app ? basename(app, '.app') : 'App').slice(0, 60)
  return { name, ...(app ? { appFile: app } : {}), url: it.url, from: new URL(it.url).hostname, ...(typeof it.sha256 === 'string' && /^[0-9a-f]{64}$/i.test(it.sha256) ? { sha256: it.sha256.toLowerCase() } : {}) }
}

const exists = (path: string): Promise<boolean> => lstat(path).then(() => true, () => false)

export function createInstaller(deps: InstallDeps = defaultInstallDeps()): AppInstaller {
  const { fetchImpl, run } = deps

  async function find(name: string, signal?: AbortSignal): Promise<Installable | null> {
    for (const token of caskTokens(name)) {
      const limit = AbortSignal.timeout(LIST_MS)
      const reply = await fetchImpl(`${deps.list}${encodeURIComponent(token)}.json`, { signal: signal ? AbortSignal.any([signal, limit]) : limit }).catch(() => null)
      const cask = reply?.ok ? ((await reply.json().catch(() => null)) as Cask | null) : null
      const found = cask ? installableFrom(cask, deps) : null
      if (found) return found
    }
    return null
  }

  async function download(app: Installable, file: string, signal: AbortSignal, onProgress?: (share: number) => void): Promise<string | undefined> {
    const reply = await fetchImpl(app.url, { signal, redirect: 'follow' })
    if (!reply.ok || !reply.body) return `the download answered ${reply.status}`
    if (!deps.allowHttp && reply.url && !/^https:/i.test(reply.url)) return 'the download left the secure address'
    const whole = Number(reply.headers.get('content-length')) || 0
    if (whole > MOST_BYTES) return 'the download is too large'
    const hash = createHash('sha256')
    let got = 0
    await pipeline(
      Readable.fromWeb(reply.body as Parameters<typeof Readable.fromWeb>[0]),
      new Transform({
        transform(chunk: Buffer, _encoding, next) {
          got += chunk.length
          if (got > MOST_BYTES) return next(new Error('the download is too large'))
          hash.update(chunk)
          if (whole) onProgress?.(got / whole)
          next(null, chunk)
        }
      }),
      createWriteStream(file, { mode: 0o600 }),
      { signal }
    )
    // The list's own hash: the file is the one its maintainers looked at, whole.
    return app.sha256 && hash.digest('hex') !== app.sha256 ? 'the file is not the one that was expected' : undefined
  }

  /** The app in what was unpacked, one folder down at most when it is not where the list says. */
  async function appIn(root: string, appFile: string): Promise<string | undefined> {
    const name = basename(appFile)
    for (const path of [join(root, appFile), join(root, name), ...(await readdir(root).catch(() => [])).map((one) => join(root, one, name))]) {
      const found = await lstat(path).catch(() => null)
      if (found?.isDirectory() && path.startsWith(root + sep)) return path
    }
    return undefined
  }

  async function install(app: Installable, { signal, onProgress }: { signal: AbortSignal; onProgress?(share: number): void }): Promise<InstallResult> {
    const target = app.appFile ? basename(app.appFile) : undefined
    for (const folder of deps.applications) if (target && (await exists(join(folder, target)))) return { ok: false, detail: `${target} is there already` }
    const work = await mkdtemp(join(tmpdir(), 'freedive-install-'))
    const mount = join(work, 'disk')
    let mounted = false
    let keep = false
    try {
      const file = join(work, 'download')
      const wrong = await download(app, file, signal, onProgress)
      if (wrong) return { ok: false, detail: wrong }
      if (!target) {
        const pkg = join(work, `${app.name.replace(/[^\p{L}\p{N} ._-]/gu, '')}.pkg`)
        await rename(file, pkg)
        const signed = await run('/usr/sbin/pkgutil', ['--check-signature', pkg], signal)
        if (!signed.ok || !/Developer ID Installer|signed Apple Software/i.test(signed.out)) return { ok: false, detail: 'its installer is not signed by a known developer' }
        const opened = await run('/usr/bin/open', [pkg], signal)
        keep = opened.ok
        return opened.ok ? { ok: true, name: app.name, opened: true } : { ok: false, detail: 'its installer did not open' }
      }
      let root = join(work, 'files')
      const image = await run('/usr/bin/hdiutil', ['imageinfo', file], signal)
      if (image.ok) {
        await mkdir(mount)
        // One with a licence to agree to is not agreed to here: nothing is typed into it, and it does not open.
        mounted = (await run('/usr/bin/hdiutil', ['attach', file, '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', mount], signal)).ok
        if (!mounted) return { ok: false, detail: 'its disk image did not open' }
        root = mount
      } else {
        await mkdir(root)
        const zip = await run('/usr/bin/ditto', ['-x', '-k', file, root], signal)
        if (!zip.ok && !(await run('/usr/bin/tar', ['-xf', file, '-C', root], signal)).ok) return { ok: false, detail: 'the download could not be unpacked' }
      }
      const found = await appIn(root, app.appFile!)
      if (!found) return { ok: false, detail: `${target} is not in the download` }
      if (!(await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', found], signal)).ok) return { ok: false, detail: 'its signature is not whole' }
      if (!(await run('/usr/sbin/spctl', ['--assess', '--type', 'execute', found], signal)).ok) return { ok: false, detail: 'macOS does not accept its developer' }
      let folder: string | undefined
      for (const one of deps.applications) {
        if (one !== deps.applications[0]) await mkdir(one, { recursive: true }).catch(() => undefined)
        if (await access(one, constants.W_OK).then(() => true, () => false)) {
          folder = one
          break
        }
      }
      if (!folder) return { ok: false, detail: 'the Applications folder cannot be written to' }
      const path = join(folder, target)
      const part = join(folder, `.${target}.freedive-part`)
      try {
        await rm(part, { recursive: true, force: true })
        if (!(await run('/usr/bin/ditto', [found, part], signal)).ok) return { ok: false, detail: 'it could not be copied' }
        await run('/usr/bin/xattr', ['-w', 'com.apple.quarantine', `0081;${Math.floor(Date.now() / 1000).toString(16)};Freedive;`, part], signal)
        if (signal.aborted) return { ok: false, detail: 'stopped' }
        if (await exists(path)) return { ok: false, detail: `${target} is there already` }
        await rename(part, path)
      } finally {
        await rm(part, { recursive: true, force: true }).catch(() => undefined)
      }
      return (await stat(path)).isDirectory() ? { ok: true, name: app.name, path } : { ok: false, detail: 'it could not be copied' }
    } catch (error) {
      return { ok: false, detail: signal.aborted ? 'stopped' : `the download failed (${error instanceof Error ? error.message.slice(0, 80) : 'unknown'})` }
    } finally {
      if (mounted) await run('/usr/bin/hdiutil', ['detach', mount, '-force'], new AbortController().signal).catch(() => undefined)
      // An opened installer still reads its file; the system clears its temporary folder by itself.
      if (!keep) await rm(work, { recursive: true, force: true }).catch(() => undefined)
    }
  }

  return { find, install }
}
