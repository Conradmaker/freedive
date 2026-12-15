import {
  CLAUDE_CLI_CURATED_MODELS,
  MODEL_CATALOG_TTL_MS,
  type CliModelEntry,
  type CliProviderId
} from '@shared/cli-providers'
import { compareCliVersions, parseCliVersion, redactCliOutput, runCli, stripAnsi } from './cli-runner'

/**
 * Subscription CLI model catalogs (C-04).
 *
 * Sources by provider (TASK-21 audit §5.4):
 *  - cli-antigravity: `agy models` (free, read-only), cached per resolved
 *    executable + version for 24h. On failure the last good list is kept and
 *    marked `incomplete`.
 *  - cli-claude: curated manifest filtered by the installed CLI version
 *    (Paseo-style; no prompt-like `supportedModels()` call in print mode).
 *  - cli-codex: no published list command in this release; the UI offers
 *    "CLI default" plus a custom model id. Never fabricate model ids.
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
  switch (input.providerId) {
    case 'cli-claude':
      return { models: claudeModelsForVersion(input.parsedVersion), source: 'curated' }
    case 'cli-codex':
      return { models: [] }
    case 'cli-antigravity':
      break
    default:
      return { models: [], incomplete: true, error: 'Unknown CLI provider' }
  }

  if (!input.resolvedPath) {
    return { models: [], source: 'cli', incomplete: true, error: 'CLI path unavailable' }
  }
  const fetchNow = now()
  const cacheKey = `${input.resolvedPath}::${input.version ?? 'unknown'}`
  const cached = catalogCache.get(cacheKey)
  if (!input.refresh && cached && fetchNow - cached.fetchedAt < MODEL_CATALOG_TTL_MS) {
    return { models: cached.models, source: 'cli', fetchedAt: cached.fetchedAt }
  }

  const timeoutMs = input.timeoutMs ?? ANTIGRAVITY_MODELS_TIMEOUT_MS
  const run = input.runModels ?? defaultRunModels
  const outcome = await run(input.resolvedPath, timeoutMs)
  const models = outcome.ok && outcome.stdout ? parseAntigravityModelsOutput(outcome.stdout) : []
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
  return { models: [], source: 'cli', incomplete: true, error }
}
