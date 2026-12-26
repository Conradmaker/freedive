import { lookupTable } from '@shared/lookup-table'
import { readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const APP_CACHE_TTL_MS = 5 * 60_000
export const MAX_INSTALLED_APPS = 300

export interface InstalledApp {
  id: string
  name: string
  path?: string
  aliases: string[]
  /** Linux .desktop Exec argv (already parsed, no shell). */
  exec?: string[]
}

export type AppResolution =
  | { ok: true; app: InstalledApp; running?: boolean }
  | { ok: false; reason: 'not-found' | 'ambiguous'; candidates: string[] }

export interface ListInstalledAppsOptions {
  platform?: NodeJS.Platform
  env?: Record<string, string | undefined>
  homeDir?: string
  /** Override scan roots (tests and custom install locations). */
  roots?: string[]
  limit?: number
}

function envValue(env: Record<string, string | undefined>, name: string): string | undefined {
  if (env[name] !== undefined) return env[name]
  const target = name.toLowerCase()
  for (const [key, value] of Object.entries(env)) {
    if (key.toLowerCase() === target) return value
  }
  return undefined
}

function compareNames(a: string, b: string): number {
  return a.localeCompare(b)
}

function pushApp(apps: InstalledApp[], app: InstalledApp, limit: number): void {
  if (apps.length >= limit) return
  if (!app.name.trim()) return
  if (apps.some((existing) => existing.id === app.id)) return
  apps.push(app)
}

function scanMacRoot(root: string, apps: InstalledApp[], limit: number, depth = 1): void {
  let entries
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return
  }
  entries.sort((a, b) => compareNames(a.name, b.name))
  for (const entry of entries) {
    if (apps.length >= limit) return
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue
    const full = join(root, entry.name)
    if (entry.name.toLowerCase().endsWith('.app')) {
      const name = entry.name.slice(0, -4).trim()
      pushApp(apps, { id: full, name, path: full, aliases: [name] }, limit)
      continue
    }
    if (depth > 0) scanMacRoot(full, apps, limit, depth - 1)
  }
}

function scanWindowsRoot(root: string, apps: InstalledApp[], limit: number, depth = 5): void {
  let entries
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return
  }
  entries.sort((a, b) => compareNames(a.name, b.name))
  for (const entry of entries) {
    if (apps.length >= limit) return
    if (entry.name.startsWith('.')) continue
    const full = join(root, entry.name)
    if (entry.isDirectory()) {
      if (depth > 0) scanWindowsRoot(full, apps, limit, depth - 1)
      continue
    }
    if (!entry.name.toLowerCase().endsWith('.lnk')) continue
    const name = entry.name.slice(0, -4).trim()
    pushApp(apps, { id: full, name, path: full, aliases: [name] }, limit)
  }
}

function decodeDesktopString(value: string): string {
  let out = ''
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i]
    if (ch !== '\\' || i + 1 >= value.length) {
      out += ch
      continue
    }
    const next = value[i + 1]
    i += 1
    if (next === 's') out += ' '
    else if (next === 'n') out += '\n'
    else if (next === 't') out += '\t'
    else if (next === 'r') out += '\r'
    else if (next === '\\') out += '\\'
    else out += next
  }
  return out
}

function stripDesktopFieldCodes(token: string): string {
  let out = ''
  for (let i = 0; i < token.length; i += 1) {
    const ch = token[i]!
    if (ch !== '%' || i + 1 >= token.length) {
      out += ch
      continue
    }
    const next = token[i + 1]!
    if (next === '%') {
      out += '%'
      i += 1
      continue
    }
    if ('fFuUdDnNickvm'.includes(next)) {
      i += 1
      continue
    }
    out += ch
  }
  return out
}

/** Split and unquote a .desktop Exec value; never runs a shell. */
export function parseDesktopExec(raw: string): string[] {
  const tokens: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  let started = false
  const unescape = (next: string): string => {
    if (next === 's') return ' '
    if (next === 'n') return '\n'
    if (next === 't') return '\t'
    if (next === 'r') return '\r'
    return next
  }
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!
    if (quote) {
      if (ch === '\\' && i + 1 < raw.length) {
        current += unescape(raw[i + 1]!)
        started = true
        i += 1
      } else if (ch === quote) {
        quote = null
      } else {
        current += ch
        started = true
      }
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      started = true
      continue
    }
    if (/\s/.test(ch)) {
      if (started) {
        tokens.push(current)
        current = ''
        started = false
      }
      continue
    }
    if (ch === '\\' && i + 1 < raw.length) {
      current += unescape(raw[i + 1]!)
      started = true
      i += 1
      continue
    }
    current += ch
    started = true
  }
  if (started) tokens.push(current)
  return tokens.map(stripDesktopFieldCodes).filter((token) => token.length > 0)
}

export interface ParsedDesktopEntry {
  name: string
  genericName?: string
  keywords: string[]
  exec: string[]
  aliases: string[]
}

/** Parse the `[Desktop Entry]` group; null for hidden/non-application entries. */
export function parseDesktopEntry(content: string): ParsedDesktopEntry | null {
  let inEntry = false
  let type: string | undefined
  let name = ''
  let genericName: string | undefined
  let keywords: string[] = []
  let execRaw = ''
  let noDisplay = false
  let hidden = false
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    if (line.startsWith('[') && line.endsWith(']')) {
      if (line === '[Desktop Entry]') {
        inEntry = true
        continue
      }
      if (inEntry) break
      continue
    }
    if (!inEntry) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    const value = line.slice(eq + 1).trim()
    if (key === 'Type') type = value
    else if (key === 'Name') name = decodeDesktopString(value)
    else if (key === 'GenericName') genericName = decodeDesktopString(value)
    else if (key === 'Keywords') {
      keywords = value
        .split(';')
        .map((part) => decodeDesktopString(part).trim())
        .filter(Boolean)
    } else if (key === 'Exec') execRaw = value
    else if (key === 'NoDisplay') noDisplay = value.toLowerCase() === 'true'
    else if (key === 'Hidden') hidden = value.toLowerCase() === 'true'
  }
  if (!name.trim() || noDisplay || hidden) return null
  if (type !== 'Application') return null
  const exec = parseDesktopExec(execRaw)
  const aliases = [name, genericName ?? '', ...keywords]
    .map((alias) => alias.trim())
    .filter(Boolean)
  return {
    name: name.trim(),
    ...(genericName?.trim() ? { genericName: genericName.trim() } : {}),
    keywords,
    exec,
    aliases: [...new Set(aliases)]
  }
}

function scanLinuxAppsRoot(root: string, apps: InstalledApp[], limit: number): void {
  const visit = (dir: string, depth: number): void => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    entries.sort((a, b) => compareNames(a.name, b.name))
    for (const entry of entries) {
      if (apps.length >= limit) return
      if (entry.name.startsWith('.')) continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (depth > 0) visit(full, depth - 1)
        continue
      }
      if (!entry.name.endsWith('.desktop')) continue
      let content: string
      try {
        content = readFileSync(full, 'utf8')
      } catch {
        continue
      }
      const parsed = parseDesktopEntry(content)
      if (!parsed || parsed.exec.length === 0) continue
      pushApp(
        apps,
        {
          id: full,
          name: parsed.name,
          path: full,
          aliases: parsed.aliases,
          exec: parsed.exec
        },
        limit
      )
    }
  }
  visit(root, 1)
}

/** Scan installed application entries without invoking a shell or GUI. */
export function listInstalledApps(options: ListInstalledAppsOptions = {}): InstalledApp[] {
  const platform = options.platform ?? process.platform
  const env = options.env ?? process.env
  const home = options.homeDir ?? homedir()
  const limit = Math.max(1, options.limit ?? MAX_INSTALLED_APPS)
  const apps: InstalledApp[] = []
  if (platform === 'darwin') {
    const roots = options.roots ?? [
      '/Applications',
      '/System/Applications',
      // Safari has lived here since macOS 13; the /Applications entry is only drawn by Finder.
      '/System/Cryptexes/App/System/Applications',
      join(home, 'Applications')
    ]
    for (const root of roots) scanMacRoot(root, apps, limit)
  } else if (platform === 'win32') {
    const roots =
      options.roots ??
      [
        envValue(env, 'ProgramData')
          ? join(envValue(env, 'ProgramData')!, 'Microsoft/Windows/Start Menu/Programs')
          : '',
        envValue(env, 'APPDATA')
          ? join(envValue(env, 'APPDATA')!, 'Microsoft/Windows/Start Menu/Programs')
          : ''
      ].filter(Boolean)
    for (const root of roots) scanWindowsRoot(root, apps, limit)
  } else {
    const dataHome = envValue(env, 'XDG_DATA_HOME') || join(home, '.local/share')
    const dataDirs = (envValue(env, 'XDG_DATA_DIRS') || '/usr/local/share:/usr/share')
      .split(':')
      .filter(Boolean)
    const roots = options.roots ?? [
      join(dataHome, 'applications'),
      ...dataDirs.map((dir) => join(dir, 'applications')),
      '/var/lib/snapd/desktop/applications',
      '/var/lib/flatpak/exports/share/applications',
      join(home, '.local/share/flatpak/exports/share/applications')
    ]
    for (const root of new Set(roots)) scanLinuxAppsRoot(root, apps, limit)
  }
  return apps.sort((a, b) => compareNames(a.name, b.name))
}

export function normalizeAppQuery(value: string): string {
  return String(value)
    .trim()
    .replace(/\.app$/i, '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** True for explicit URLs and bare domains so they bypass app-name matching. */
export function isLikelyUrlOrDomain(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed || /\s/.test(trimmed)) return false
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return true
  if (/^(mailto|tel|file):/i.test(trimmed)) return true
  if (trimmed.toLowerCase().endsWith('.app')) return false
  if (/^localhost(?::\d+)?(?:[/?#].*)?$/i.test(trimmed)) return true
  if (/^(\d{1,3}\.){3}\d{1,3}(?::\d+)?(?:[/?#].*)?$/.test(trimmed)) return true
  return /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}(?::\d+)?(?:[/?#].*)?$/i.test(
    trimmed
  )
}

function scoreApp(queryNorm: string, app: InstalledApp): number {
  const queryWords = queryNorm.split(' ')
  let best = 0
  for (const alias of [app.name, ...app.aliases]) {
    const candidate = normalizeAppQuery(alias)
    if (!candidate) continue
    const candidateWords = candidate.split(' ')
    let score = 0
    if (candidate === queryNorm) score = 100
    else if (candidate.startsWith(`${queryNorm} `)) score = 80
    else if (candidate.startsWith(queryNorm)) score = 75
    else if (queryWords.every((word) => candidateWords.includes(word))) score = 70
    else if (candidateWords.some((word) => queryWords.includes(word))) score = 55
    else if (candidate.includes(queryNorm)) score = 40
    else if (queryNorm.length >= 3 && candidateWords.some((word) => word.startsWith(queryNorm))) score = 35
    if (score > best) best = score
  }
  return best
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i]
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + cost
      )
    }
    previous = current
  }
  return previous[b.length]!
}

function appSimilarity(queryNorm: string, app: InstalledApp): number {
  let best = 0
  for (const alias of [app.name, ...app.aliases]) {
    const candidate = normalizeAppQuery(alias)
    if (!candidate) continue
    const max = Math.max(queryNorm.length, candidate.length)
    if (max === 0) continue
    const similarity = 1 - editDistance(queryNorm, candidate) / max
    if (similarity > best) best = similarity
  }
  return best
}

function candidateLabels(apps: InstalledApp[]): string[] {
  const byName = new Map<string, number>()
  for (const app of apps) byName.set(app.name, (byName.get(app.name) ?? 0) + 1)
  return [
    ...new Set(
      apps.map((app) =>
        (byName.get(app.name) ?? 0) > 1 ? `${app.name} (${app.path ?? app.id})` : app.name
      )
    )
  ]
}

const FOLDERS = lookupTable<string>({
  downloads: 'Downloads', desktop: 'Desktop', documents: 'Documents', pictures: 'Pictures', videos: 'Videos', movies: 'Videos',
  다운로드: 'Downloads', 바탕화면: 'Desktop', 데스크탑: 'Desktop',
  ダウンロード: 'Downloads', デスクトップ: 'Desktop',
  下载: 'Downloads', 桌面: 'Desktop'
})
// Also an app, or a thing on screen: only with "folder" said ("open Music" is the app, "문서 열어줘" may be this one).
const NAMED_FOLDERS = lookupTable<string>({
  music: 'Music', home: '', applications: '/Applications', photos: 'Pictures', photo: 'Pictures',
  음악: 'Music', 홈: '', 응용프로그램: '/Applications', 사진: 'Pictures', 그림: 'Pictures', 동영상: 'Videos', 영상: 'Videos',
  문서: 'Documents', 書類: 'Documents', 文稿: 'Documents', 文档: 'Documents', 写真: 'Pictures', 图片: 'Pictures'
})

/** "open downloads" opens the folder itself, not an app (Opensky's five standard folders). */
export function standardFolder(query: string, platform: string = process.platform, home = homedir()): string | undefined {
  const said = /^(?:my\s+|the\s+|내\s+)?([\p{L}\p{N}_]+?)(\s*(?:folder|폴더|フォルダ|文件夹))?$/iu.exec(query.trim().normalize('NFC'))
  const word = said?.[1]?.toLowerCase()
  const name = word ? (FOLDERS[word] ?? (said?.[2] ? NAMED_FOLDERS[word] : undefined)) : undefined
  if (name === undefined || (name.startsWith('/') && platform !== 'darwin')) return undefined
  if (name.startsWith('/')) return name
  return join(home, platform === 'darwin' && name === 'Videos' ? 'Movies' : name)
}

/**
 * Resolve a query against an inventory. Ties are reported as ambiguous unless exactly one
 * of them is running: "open Notes" means the Notes on screen, not a second copy.
 */
export function resolveApp(
  query: string,
  apps: readonly InstalledApp[],
  isRunning?: (app: InstalledApp) => boolean
): AppResolution {
  const trimmed = String(query ?? '').trim()
  const queryNorm = normalizeAppQuery(trimmed)
  if (!queryNorm) return { ok: false, reason: 'not-found', candidates: [] }
  const scored = apps
    .map((app) => ({ app, score: scoreApp(queryNorm, app) }))
    .filter((entry) => entry.score > 0)
  if (scored.length === 0) {
    const close = apps
      .map((app) => ({ app, similarity: appSimilarity(queryNorm, app) }))
      .filter((entry) => entry.similarity >= 0.6)
      .sort(
        (a, b) =>
          b.similarity - a.similarity || compareNames(a.app.name, b.app.name)
      )
      .slice(0, 5)
      .map((entry) => entry.app)
    return { ok: false, reason: 'not-found', candidates: candidateLabels(close) }
  }
  scored.sort(
    (a, b) => b.score - a.score || compareNames(a.app.name, b.app.name)
  )
  const bestScore = scored[0]!.score
  const best = scored.filter((entry) => entry.score === bestScore).map((entry) => entry.app)
  const live = best.length > 1 && isRunning ? best.filter(isRunning) : []
  if (live.length === 1) return { ok: true, app: live[0]! }
  if (best.length > 1) {
    return {
      ok: false,
      reason: 'ambiguous',
      candidates: candidateLabels(best).slice(0, 5)
    }
  }
  return { ok: true, app: best[0]! }
}

export interface AppInventoryOptions {
  list?: ListInstalledAppsOptions
  ttlMs?: number
  now?: () => number
}

/**
 * Cached app inventory (5 min TTL). Empty inventories and scan failures fail
 * open to the legacy pass-through behavior instead of blocking app launches.
 */
export class AppInventory {
  private apps: InstalledApp[] | null = null
  private loadedAt = 0
  private readonly listOptions: ListInstalledAppsOptions
  private readonly ttlMs: number
  private readonly now: () => number
  /** What each app is called in the person's language, by its path; '' where only its file says it. */
  private readonly here = new Map<string, string>()

  constructor(options: AppInventoryOptions = {}) {
    this.listOptions = options.list ?? {}
    this.ttlMs = options.ttlMs ?? APP_CACHE_TTL_MS
    this.now = options.now ?? (() => Date.now())
  }

  list(force = false): InstalledApp[] {
    const at = this.now()
    if (
      !force &&
      this.apps !== null &&
      at >= this.loadedAt &&
      at - this.loadedAt < this.ttlMs
    ) {
      return this.apps
    }
    const apps = listInstalledApps(this.listOptions).map((app) => this.asHere(app))
    this.apps = apps
    this.loadedAt = at
    return apps
  }

  private asHere(app: InstalledApp): InstalledApp {
    const name = this.here.get(app.id)
    return name && !app.aliases.includes(name) ? { ...app, aliases: [...app.aliases, name] } : app
  }

  /** Where the apps are whose name in the person's language nobody has looked up yet. */
  unnamed(): string[] {
    return this.list().flatMap(({ id }) => (this.here.has(id) ? [] : [id]))
  }

  /** "Contacts" is "연락처" here. */
  nameHere(names: Iterable<readonly [path: string, name: string]>): void {
    for (const [path, name] of names) this.here.set(path, name.normalize('NFC').trim())
    this.apps = this.apps?.map((app) => this.asHere(app)) ?? null
  }

  /** An app of exactly this name is installed. */
  has(name: string): boolean {
    const wanted = normalizeAppQuery(name)
    return this.list().some((app) => normalizeAppQuery(app.name) === wanted)
  }

  /** The own name of the one app that is called this, there or here. */
  called(name: string): string | undefined {
    const wanted = normalizeAppQuery(name).replace(/ /g, '')
    if (!wanted) return undefined
    const [app, ...more] = this.list().filter((one) => one.aliases.some((alias) => normalizeAppQuery(alias).replace(/ /g, '') === wanted))
    return more.length === 0 ? app?.name : undefined
  }

  invalidate(): void {
    this.apps = null
    this.loadedAt = 0
  }

  resolve(query: string, isRunning?: (app: InstalledApp) => boolean): AppResolution {
    const trimmed = query.trim()
    const passthrough: InstalledApp = {
      id: trimmed,
      name: trimmed,
      path: trimmed,
      aliases: []
    }
    if (!trimmed || isLikelyUrlOrDomain(trimmed)) return { ok: true, app: passthrough }
    const apps = this.list()
    if (apps.length === 0) return { ok: true, app: passthrough }
    return resolveApp(trimmed, apps, isRunning)
  }
}

/** A running app's executable sits inside its bundle: /Applications/Notes.app/Contents/MacOS/Notes. */
export function runningIn(processPaths: readonly string[]): (app: InstalledApp) => boolean {
  return (app) => Boolean(app.path) && processPaths.some((path) => path.startsWith(`${app.path}/`))
}

export function appResolutionFailureDetail(
  query: string,
  resolution: { reason: 'not-found' | 'ambiguous'; candidates: string[] }
): string {
  const candidates = resolution.candidates.slice(0, 5).join(', ')
  if (resolution.reason === 'ambiguous') {
    return `Multiple installed apps match "${query}": ${candidates}`
  }
  return candidates
    ? `No installed app matches "${query}". Closest: ${candidates}`
    : `No installed app matches "${query}"`
}
