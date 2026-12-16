// Adapted from Paseo executable-resolution (Apache-2.0) and Freefall `find_codex`/
// `trusted_executable` (MIT) — see THIRD_PARTY_NOTICES.md.
import { accessSync, constants, existsSync, statSync } from 'node:fs'
import { homedir as defaultHomedir } from 'node:os'
import { basename, extname, isAbsolute, posix, win32 } from 'node:path'
import { getCliProviderMeta, type CliProviderId } from '@shared/cli-providers'
import {
  getLoginShellAddedPathDirs,
  getLoginShellEnvValues,
  splitPathValue
} from '../../app/login-shell-env'
import {
  checkCliBinary,
  compareCliVersions,
  inspectTrustedCliPath,
  parseCliVersion,
  trustedCliCandidateDirs,
  type CliBinaryErrorCode,
  type CliBinaryProbe,
  type CliPathInspection
} from './cli-runner'

/**
 * Executable resolution for subscription CLIs (C-01/C-03 + TASK-26 P0-1).
 *
 * Candidate order follows TASK-26 P0-1 (Freefall `find_codex`): explicit
 * configured path first, then `~/.local/bin`, `~/.codex/packages/standalone/
 * current/bin`, `/opt/homebrew/bin`, `/usr/local/bin`, `~/.npm-global/bin`,
 * `~/.bun/bin`, `~/.volta/bin`, `~/.cargo/bin`, `~/.nvm/versions/node/<version>/bin`
 * (reverse sorted), absolute login-shell/PATH directories (never empty,
 * relative or cwd), system dirs. Every candidate must pass the POSIX trust
 * check (owned by root/self, not writable by others; wheel/admin group writes
 * allowed), then is probed with a 2s `--version` (SIGKILL on timeout). Only
 * exit 0 + non-empty output succeeds; the first healthy candidate wins and
 * its absolute path, normalized version and parsed semver are returned.
 */

export const DEFAULT_PROBE_TIMEOUT_MS = 2000

export type CliExecutableSource = 'configured' | 'path' | 'login-shell' | 'missing'
export type CliExecutableErrorCode =
  | CliBinaryErrorCode
  | 'unsupported-version'
  | 'CLI_UNTRUSTED_PATH'

export interface CliCandidateResult {
  path: string
  ok: boolean
  version?: string
  parsedVersion?: [number, number, number]
  errorCode?: CliExecutableErrorCode
  error?: string
}

export interface CliExecutableSuggestion {
  path: string
  version?: string
}

export interface CliExecutableResolution {
  ok: boolean
  providerId: CliProviderId
  binary: string
  /** Actual absolute executable path (success or minimum-version failure). */
  path?: string
  /** Normalized version ("0.172.0" or a safe raw label when no semver exists). */
  version?: string
  versionRaw?: string
  parsedVersion?: [number, number, number]
  source: CliExecutableSource
  foundButFailed: boolean
  searchedDirs: string[]
  candidates: CliCandidateResult[]
  errorCode?: CliExecutableErrorCode
  /** Sanitized one-line diagnostic. */
  detail?: string
  suggestion?: CliExecutableSuggestion
}

export interface ResolveCliExecutableInput {
  providerId: CliProviderId
  configuredPath?: string
  env?: NodeJS.ProcessEnv
  platform?: NodeJS.Platform
  home?: string
  cwd?: string
  /** Override candidate directories (tests only). */
  candidateDirs?: string[]
  probeTimeoutMs?: number
  probe?: (path: string) => Promise<CliBinaryProbe>
  loginShellAddedDirs?: string[]
  loginShellPath?: string
}

function isAbsoluteForPlatform(value: string, platform: NodeJS.Platform): boolean {
  return platform === 'win32' ? win32.isAbsolute(value) : isAbsolute(value)
}

function joinForPlatform(platform: NodeJS.Platform, ...parts: string[]): string {
  return platform === 'win32' ? win32.join(...parts) : posix.join(...parts)
}

function dirnameForPlatform(value: string, platform: NodeJS.Platform): string {
  return platform === 'win32' ? win32.dirname(value) : posix.dirname(value)
}

function normalizeForPlatform(value: string, platform: NodeJS.Platform): string {
  return platform === 'win32' ? win32.normalize(value) : posix.normalize(value)
}

function expandHome(value: string, home: string, platform: NodeJS.Platform): string {
  if (value === '~') return home
  if (value.startsWith('~/') || value.startsWith('~\\')) return joinForPlatform(platform, home, value.slice(2))
  return value
}

function stripTrailingSeparator(value: string): string {
  if (value.length <= 1) return value
  const stripped = value.replace(/[\\/]+$/, '')
  return stripped.length === 0 ? value : stripped
}

function hasPathSeparator(value: string): boolean {
  return (
    value.includes('/') ||
    value.includes('\\') ||
    /^[a-zA-Z]:/.test(value) ||
    value === '~' ||
    value.startsWith('~/') ||
    value.startsWith('~\\')
  )
}

function windowsExtensions(env: NodeJS.ProcessEnv): string[] {
  const raw = env['PATHEXT'] ?? env['Pathext'] ?? '.COM;.EXE;.BAT;.CMD'
  return raw
    .split(';')
    .map((ext) => ext.trim())
    .filter(Boolean)
    .map((ext) => (ext.startsWith('.') ? ext : `.${ext}`))
}

function binaryFileNames(binary: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string[] {
  if (platform !== 'win32' || extname(binary) !== '') return [binary]
  return windowsExtensions(env).map((ext) => `${binary}${ext}`)
}

/** Allowed absolute PATH directories, normalized and deduplicated in order. */
export function pathSearchDirs(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform,
  home: string = defaultHomedir()
): string[] {
  const rawPath = env['PATH'] ?? env['Path'] ?? ''
  const dirs: string[] = []
  for (const entry of splitPathValue(rawPath, platform)) {
    const unquoted = entry.trim().replace(/^"|"$/g, '')
    if (!unquoted) continue
    const expanded = expandHome(unquoted, home, platform)
    if (!isAbsoluteForPlatform(expanded, platform)) continue
    const normalized = stripTrailingSeparator(normalizeForPlatform(expanded, platform))
    if (!dirs.includes(normalized)) dirs.push(normalized)
  }
  return dirs
}

function isFileOnDisk(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

function isExecutableOnDisk(path: string, platform: NodeJS.Platform): boolean {
  if (platform === 'win32') return true
  try {
    accessSync(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}

function inspectionToCandidate(
  candidate: string,
  inspection: Exclude<CliPathInspection, { ok: true }>
): CliCandidateResult {
  if (inspection.reason === 'CLI_UNTRUSTED_PATH') {
    return {
      path: candidate,
      ok: false,
      errorCode: 'CLI_UNTRUSTED_PATH',
      error: inspection.detail ?? 'CLI_UNTRUSTED_PATH'
    }
  }
  return {
    path: candidate,
    ok: false,
    errorCode: inspection.reason,
    error: inspection.detail ?? (inspection.reason === 'missing' ? 'File does not exist' : 'Not executable')
  }
}

/**
 * Resolve and probe a subscription CLI executable. Never throws for missing or
 * broken binaries; all outcomes are described by the returned structure.
 */
export async function resolveCliExecutable(
  input: ResolveCliExecutableInput
): Promise<CliExecutableResolution> {
  const meta = getCliProviderMeta(input.providerId)
  const env = input.env ?? process.env
  const platform = input.platform ?? process.platform
  const home = input.home ?? defaultHomedir()
  const cwd = input.cwd ?? process.cwd()
  const probeTimeoutMs = input.probeTimeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS
  const probeFn =
    input.probe ??
    ((path: string): Promise<CliBinaryProbe> =>
      checkCliBinary(path, ['--version'], probeTimeoutMs))

  if (!meta) {
    return {
      ok: false,
      providerId: input.providerId,
      binary: '',
      source: 'missing',
      foundButFailed: false,
      searchedDirs: [],
      candidates: [],
      errorCode: 'missing',
      detail: 'Unknown CLI provider'
    }
  }

  const configuredRaw = input.configuredPath?.trim()
  const configuredExpanded = configuredRaw
    ? expandHome(configuredRaw, home, platform)
    : undefined
  const configuredLiteral =
    configuredExpanded && hasPathSeparator(configuredExpanded)
      ? normalizeForPlatform(
          isAbsoluteForPlatform(configuredExpanded, platform)
            ? configuredExpanded
            : platform === 'win32'
              ? win32.resolve(configuredExpanded)
              : posix.resolve(configuredExpanded),
          platform
        )
      : undefined
  const binaryName = configuredExpanded && !configuredLiteral ? basename(configuredExpanded) : meta.binary
  const configured = Boolean(configuredRaw)

  let candidatePaths: string[]
  let searchedDirs: string[]
  let dirSources = new Map<string, 'candidate' | 'path' | 'login-shell'>()
  let configuredLiteralIsMissing = false

  if (configuredLiteral) {
    searchedDirs = [stripTrailingSeparator(dirnameForPlatform(configuredLiteral, platform))]
    if (platform === 'win32' && extname(configuredLiteral) === '') {
      const withExt = windowsExtensions(env)
        .map((ext) => `${configuredLiteral}${ext}`)
        .filter((candidate) => existsSync(candidate))
      candidatePaths = withExt.length > 0 ? withExt : [configuredLiteral]
    } else {
      candidatePaths = [configuredLiteral]
    }
    if (!candidatePaths.some((candidate) => isFileOnDisk(candidate))) {
      configuredLiteralIsMissing = true
    }
  } else {
    const entries =
      input.candidateDirs !== undefined
        ? input.candidateDirs.map((dir) => ({
            dir: normalizeForPlatform(dir, platform),
            source: 'path' as const
          }))
        : trustedCliCandidateDirs(env, { home, cwd, platform })
    searchedDirs = entries.map((entry) => stripTrailingSeparator(entry.dir))
    dirSources = new Map(searchedDirs.map((dir, index) => [dir, entries[index]!.source]))
    candidatePaths = []
    for (const entry of entries) {
      for (const name of binaryFileNames(binaryName, env, platform)) {
        const candidate = joinForPlatform(platform, entry.dir, name)
        if (isFileOnDisk(candidate) && !candidatePaths.includes(candidate)) {
          candidatePaths.push(candidate)
        }
      }
    }
  }

  const candidates: CliCandidateResult[] = []
  for (const candidate of candidatePaths) {
    if (!isFileOnDisk(candidate)) {
      candidates.push({
        path: candidate,
        ok: false,
        errorCode: 'missing',
        error: 'File does not exist'
      })
      continue
    }
    if (!isExecutableOnDisk(candidate, platform)) {
      candidates.push({
        path: candidate,
        ok: false,
        errorCode: 'not-executable',
        error: 'File is not executable'
      })
      continue
    }
    const inspection = inspectTrustedCliPath(candidate, platform)
    if (!inspection.ok) {
      candidates.push(inspectionToCandidate(candidate, inspection))
      continue
    }
    const probed = await probeFn(candidate)
    if (probed.available) {
      candidates.push({
        path: candidate,
        ok: true,
        version: probed.version,
        parsedVersion: probed.parsedVersion
      })
      break
    }
    candidates.push({
      path: candidate,
      ok: false,
      errorCode: probed.errorCode ?? 'probe-failed',
      error: probed.error
    })
  }

  const winner = candidates.find((candidate) => candidate.ok)
  if (winner) {
    const winnerDir = stripTrailingSeparator(dirnameForPlatform(winner.path, platform))
    const loginShellDirs = input.loginShellAddedDirs ?? getLoginShellAddedPathDirs()
    const dirSource = dirSources.get(winnerDir)
    const source: CliExecutableSource = configured
      ? 'configured'
      : dirSource === 'login-shell' || loginShellDirs.includes(winnerDir)
        ? 'login-shell'
        : 'path'

    const minimum = meta.minVersion
    if (minimum) {
      const required = parseCliVersion(minimum)
      const found = winner.parsedVersion
      const tooOld = Boolean(required && found && compareCliVersions(found, required) < 0)
      const unparseable = Boolean(required && !found)
      if (tooOld || unparseable) {
        const foundLabel = found ? found.join('.') : (winner.version ?? 'unknown')
        return {
          ok: false,
          providerId: input.providerId,
          binary: binaryName,
          path: winner.path,
          version: winner.version,
          parsedVersion: winner.parsedVersion,
          source,
          foundButFailed: true,
          searchedDirs,
          candidates,
          errorCode: tooOld ? 'unsupported-version' : 'probe-failed',
          detail: tooOld
            ? `${meta.cliName} ${foundLabel} is older than ${minimum} — update required`
            : `${meta.cliName} version could not be verified — ${minimum} or newer is required`
        }
      }
    }

    return {
      ok: true,
      providerId: input.providerId,
      binary: binaryName,
      path: winner.path,
      version: winner.version,
      parsedVersion: winner.parsedVersion,
      source,
      foundButFailed: false,
      searchedDirs,
      candidates,
      detail: winner.version ? `${meta.cliName} ${winner.version}` : undefined
    }
  }

  const failedCandidate = candidates.find(
    (candidate) => !candidate.ok && candidate.errorCode !== 'missing'
  )
  const anyExisting = candidates.some((candidate) => candidate.errorCode !== 'missing')
  const foundButFailed = anyExisting && !configuredLiteralIsMissing

  let errorCode: CliExecutableErrorCode
  let detail: string
  if (configuredLiteralIsMissing) {
    errorCode = 'missing'
    detail = `${meta.cliName} not found at ${configuredLiteral}`
  } else if (foundButFailed && failedCandidate) {
    errorCode = failedCandidate.errorCode ?? 'probe-failed'
    if (errorCode === 'CLI_UNTRUSTED_PATH') {
      detail = `${meta.cliName} found at ${failedCandidate.path} failed trust check (CLI_UNTRUSTED_PATH: ${failedCandidate.error ?? 'untrusted'})`
    } else {
      const reason =
        errorCode === 'not-executable'
          ? 'is not executable'
          : errorCode === 'timeout'
            ? 'timed out during --version'
            : errorCode === 'missing'
              ? 'could not be started'
              : 'failed --version'
      detail = `${meta.cliName} found at ${failedCandidate.path} but ${reason}`
    }
  } else {
    errorCode = 'missing'
    detail = `${meta.cliName} not found on PATH`
  }

  // One-click suggestion: the binary may be on the login-shell PATH captured
  // at boot but not in the directories searched above (for example when the
  // PATH merge was skipped or the user overrode PATH at launch).
  let suggestion: CliExecutableSuggestion | undefined
  if (!configuredLiteral) {
    const loginPathValue = input.loginShellPath ?? getLoginShellEnvValues()['PATH']
    const loginDirs = pathSearchDirs({ PATH: loginPathValue }, platform, home).filter(
      (dir) => !searchedDirs.includes(dir)
    )
    for (const dir of loginDirs) {
      for (const name of binaryFileNames(binaryName, env, platform)) {
        const candidate = joinForPlatform(platform, dir, name)
        if (!isFileOnDisk(candidate) || !isExecutableOnDisk(candidate, platform)) continue
        const inspected = inspectTrustedCliPath(candidate, platform)
        if (!inspected.ok) continue
        const probed = await probeFn(candidate)
        if (probed.available) {
          suggestion = { path: candidate, version: probed.version }
          break
        }
      }
      if (suggestion) break
    }
  }

  return {
    ok: false,
    providerId: input.providerId,
    binary: binaryName,
    source: 'missing',
    foundButFailed,
    searchedDirs,
    candidates,
    errorCode,
    detail,
    suggestion
  }
}
