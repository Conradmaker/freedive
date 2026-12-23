import {
  CLAUDE_CLI_CURATED_MODELS,
  MODEL_CATALOG_TTL_MS,
  type CliModelEntry,
  type CliProviderId
} from '@shared/cli-providers'
import { listCliModels } from './live-models'
import { compareCliVersions, parseCliVersion, redactCliOutput, runCli, stripAnsi } from './cli-runner'

/**
 * Subscription CLI model catalogs (C-04).
 *
 * Sources by provider (TASK-21 audit §5.4):
 *  - cli-antigravity: `agy models` (free, read-only), cached per resolved
 *    executable + version for 24h. On failure the last good list is kept and
 *    marked `incomplete`.
 *  - cli-opencode: its session's own choices, which carry names (`opencode models` when it gives none); every
 *    subscription signed in to there is in it, OpenCode Go's models first.
 *  - cli-codex, cli-claude and the ACP agents: asked of the CLI over its own protocol, without a model
 *    request (`live-models.ts`), so a model shows up the day the account gets it. Cached the same way.
 *    When Claude Code does not answer: a curated manifest filtered by the installed version (Paseo-style).
 *    Never fabricate model ids.
 */

export const ANTIGRAVITY_MODELS_TIMEOUT_MS = 20_000
export const MAX_CATALOG_MODELS = 200

export type CliModelSource = 'cli' | 'curated' | 'probe'

export interface CliModelCatalog {
  models: CliModelEntry[]
  source?: CliModelSource
  fetchedAt?: number
  incomplete?: boolean
  error?: string
}

interface CatalogCacheEntry {
  models: CliModelEntry[]
  fetchedAt: number
}

const catalogCache = new Map<string, CatalogCacheEntry>()

export function clearModelCatalogCacheForTests(): void {
  catalogCache.clear()
}

export function clearModelCatalogCache(): void {
  catalogCache.clear()
}

/** Parse `agy models` TSV output; ignores progress/noise lines and ANSI codes. */
export function parseAntigravityModelsOutput(stdout: string): CliModelEntry[] {
  const entries: CliModelEntry[] = []
  const seen = new Set<string>()
  for (const rawLine of stripAnsi(stdout).split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    if (/^Fetching\b/i.test(line)) continue
    const columns = line.split('\t').map((column) => column.trim())
    if (columns.length < 2) continue
    const [id, rawLabel] = columns
    const label = rawLabel ?? ''
    if (!id || !label) continue
    if (id.toLowerCase() === 'id' && label.toLowerCase() === 'label') continue
    if (!/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(id)) continue
    if (seen.has(id)) continue
    seen.add(id)
    entries.push({ id, label })
    if (entries.length >= MAX_CATALOG_MODELS) break
  }
  return entries
}

export const OPENCODE_GO = 'opencode-go/'

/** Parse `opencode models`: `provider/model` lines of every provider signed in to there, OpenCode Go's first. */
export function parseOpencodeModelsOutput(stdout: string): CliModelEntry[] {
  const ids = stripAnsi(stdout)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(line))
  return goFirst([...new Set(ids)].map((id) => ({ id, label: id })))
}

const goFirst = (models: CliModelEntry[]): CliModelEntry[] =>
  [...models.filter((model) => model.id.startsWith(OPENCODE_GO)), ...models.filter((model) => !model.id.startsWith(OPENCODE_GO))].slice(0, MAX_CATALOG_MODELS)

export interface RunModelsCommandResult {
  ok: boolean
  stdout?: string
  error?: string
}

export type RunModelsCommand = (
  resolvedPath: string,
  timeoutMs: number
) => Promise<RunModelsCommandResult>

async function defaultRunModels(
  resolvedPath: string,
  timeoutMs: number
): Promise<RunModelsCommandResult> {
  const result = await runCli({ binary: resolvedPath, args: ['models'], timeoutMs })
  if (result.errorMessage) {
    return { ok: false, error: redactCliOutput(result.errorMessage, 160) || 'CLI could not start' }
  }
  if (result.timedOut) return { ok: false, error: `Timed out after ${timeoutMs}ms` }
  if (result.aborted) return { ok: false, error: 'Cancelled' }
  if (result.code !== 0) {
    const detail = result.stderr.trim() || result.stdout.trim()
    return {
      ok: false,
      error: detail
        ? redactCliOutput(detail, 160)
        : `Exited with code ${result.code === null ? 'unknown' : result.code}`
    }
  }
  return { ok: true, stdout: result.stdout }
}

export interface GetCliModelCatalogInput {
  providerId: CliProviderId
  /** Resolved absolute CLI path (required for live catalog providers). */
  resolvedPath?: string
  version?: string
  parsedVersion?: [number, number, number]
  /** Bypass the TTL cache (manual refresh). */
  refresh?: boolean
  now?: () => number
  timeoutMs?: number
  runModels?: RunModelsCommand
  /** Asks the CLI over its protocol (tests replace it). */
  listModels?: typeof listCliModels
}

/** Curated Claude Code models filtered by the installed CLI version. */
export function claudeModelsForVersion(
  parsedVersion?: [number, number, number]
): CliModelEntry[] {
  return CLAUDE_CLI_CURATED_MODELS.filter((entry) => {
    if (!parsedVersion || !entry.minimumVersion) return true
    const minimum = parseCliVersion(entry.minimumVersion)
    if (!minimum) return true
    return compareCliVersions(parsedVersion, minimum) >= 0
  })
}

export async function getCliModelCatalog(
  input: GetCliModelCatalogInput
): Promise<CliModelCatalog> {
  const now = input.now ?? Date.now
  const byCommand = input.providerId === 'cli-antigravity' || input.providerId === 'cli-opencode'
  const curated: CliModelCatalog | undefined =
    input.providerId === 'cli-claude' ? { models: claudeModelsForVersion(input.parsedVersion), source: 'curated' } : undefined
  if (!input.resolvedPath) {
    return byCommand ? { models: [], source: 'cli', incomplete: true, error: 'CLI path unavailable' } : (curated ?? { models: [] })
  }
  const fetchNow = now()
  const cacheKey = `${input.resolvedPath}::${input.version ?? 'unknown'}`
  const cached = catalogCache.get(cacheKey)
  if (!input.refresh && cached && fetchNow - cached.fetchedAt < MODEL_CATALOG_TTL_MS) {
    return { models: cached.models, source: 'cli', fetchedAt: cached.fetchedAt }
  }

  const timeoutMs = input.timeoutMs ?? ANTIGRAVITY_MODELS_TIMEOUT_MS
  let outcome: RunModelsCommandResult = { ok: true }
  let models: CliModelEntry[] = []
  if (input.providerId !== 'cli-antigravity') {
    const listed = await (input.listModels ?? listCliModels)(input.providerId, input.resolvedPath)
    models = input.providerId === 'cli-opencode' ? goFirst(listed) : listed.slice(0, MAX_CATALOG_MODELS)
  }
  if (byCommand && models.length === 0) {
    outcome = await (input.runModels ?? defaultRunModels)(input.resolvedPath, timeoutMs)
    if (outcome.ok && outcome.stdout) models = (input.providerId === 'cli-opencode' ? parseOpencodeModelsOutput : parseAntigravityModelsOutput)(outcome.stdout)
  }
  if (outcome.ok && models.length > 0) {
    catalogCache.set(cacheKey, { models, fetchedAt: fetchNow })
    return { models, source: 'cli', fetchedAt: fetchNow }
  }

  const error = outcome.ok
    ? 'No models returned'
    : (outcome.error ?? 'Model list command failed')
  if (cached) {
    return {
      models: cached.models,
      source: 'cli',
      fetchedAt: cached.fetchedAt,
      incomplete: true,
      error
    }
  }
  // An agent without a list is not an error: its own default and a typed model still work.
  return byCommand ? { models: [], source: 'cli', incomplete: true, error } : (curated ?? { models: [] })
}
