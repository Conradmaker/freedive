import { spawn as defaultSpawn, spawnSync as defaultSpawnSync, type SpawnSyncReturns } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { userInfo as defaultUserInfo } from 'node:os'
import { dirname } from 'node:path'

/**
 * Login-shell environment inheritance for GUI-launched Electron apps (C-01).
 *
 * Adapted from Paseo `packages/desktop/src/login-shell-env.ts` (Apache-2.0), which itself
 * adapts VS Code `src/vs/platform/shell/node/shellEnv.ts` (MIT). Finder/Dock
 * launches on macOS/Linux inherit a minimal PATH, so user-installed CLIs
 * (codex, claude, agy) are invisible unless we ask the user's login shell for
 * its environment once at startup.
 *
 * Design constraints (TASK-21 audit §5.2-A, §7-1):
 *  - run the interactive login shell first, fall back to non-interactive;
 *  - wrap `JSON.stringify(process.env)` in a random marker so rc-file noise
 *    is ignored;
 *  - total timeout 30 s (FREEDIVE_SHELL_ENV_TIMEOUT_MS overrides), killing
 *    each attempt on timeout;
 *  - merge the result into process.env without losing the existing PATH
 *    (login-shell dirs first, then pre-existing dirs, deduplicated);
 *  - restore Electron-only variables; never log variable values;
 *  - failure is ignored: the app still boots with its inherited env;
 *  - disabled in tests via FREEDIVE_SKIP_LOGIN_SHELL_ENV=1.
 *
 * The app's windows waited for that shell at every start (0.2 s, and 1.9 s with a slow profile; TASK-91): PATH and the
 * locale of the last time are used at once, and the shell is asked beside the start (`rememberedLoginShellEnv`).
 */

export const DEFAULT_SHELL_ENV_TIMEOUT_MS = 30_000
export const SHELL_ENV_TIMEOUT_ENV_KEY = 'FREEDIVE_SHELL_ENV_TIMEOUT_MS'
export const SHELL_ENV_DISABLE_ENV_KEY = 'FREEDIVE_SKIP_LOGIN_SHELL_ENV'

const MAX_STDOUT_BYTES = 4 * 1024 * 1024
// TASK-26 P0-2 boundary: the login shell only contributes PATH and locale.
// Credentials, proxies, rc-file exports and bookkeeping variables stay out of
// the app environment; CLI children get a separate allowlist in cli-runner.
const LOCALE_ENV_KEYS = new Set(['LANG', 'LANGUAGE', 'TZ', '__CF_USER_TEXT_ENCODING'])

function isLocaleEnvKey(key: string): boolean {
  return LOCALE_ENV_KEYS.has(key) || key.startsWith('LC_')
}

export type ShellEnvAttemptKind = 'interactive' | 'non-interactive'

export interface LoginShellEnvLogger {
  info(message: string, meta?: Record<string, unknown>): void
  warn(message: string, meta?: Record<string, unknown>): void
}

export interface LoginShellEnvDependencies {
  env?: NodeJS.ProcessEnv
  platform?: NodeJS.Platform
  spawnSync?: typeof defaultSpawnSync
  spawn?: typeof defaultSpawn
  userInfo?: typeof defaultUserInfo
  now?: () => number
  shell?: string
  nodePath?: string
  timeoutMs?: number
  logger?: LoginShellEnvLogger
}

export interface LoginShellEnvResult {
  applied: boolean
  skipped: boolean
  skipReason?: 'windows' | 'disabled'
  attemptKind?: ShellEnvAttemptKind
  shell?: string
  pathChanged: boolean
  addedPathDirs: string[]
  pathDirsBefore: number
  pathDirsAfter: number
  durationMs: number
  errorCode?: string
}

interface ShellAttempt {
  kind: ShellEnvAttemptKind
  args: string[]
}

let lastResult: LoginShellEnvResult | undefined
let lastShellEnv: Record<string, string> = {}

export function getLoginShellEnvState(): LoginShellEnvResult | undefined {
  return lastResult
}

/** Directories that the login-shell environment added to PATH (normalized). */
export function getLoginShellAddedPathDirs(): string[] {
  return lastResult?.addedPathDirs ?? []
}

/** Raw environment captured from the login shell (empty when not applied). */
export function getLoginShellEnvValues(): Readonly<Record<string, string>> {
  return lastShellEnv
}

export function resetLoginShellEnvStateForTests(): void {
  lastResult = undefined
  lastShellEnv = {}
}

export function isLoginShellEnvDisabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env[SHELL_ENV_DISABLE_ENV_KEY] === '1' || env[SHELL_ENV_DISABLE_ENV_KEY] === 'true'
}

function timeoutFromEnv(env: NodeJS.ProcessEnv): number {
  const raw = env[SHELL_ENV_TIMEOUT_ENV_KEY]
  if (!raw) return DEFAULT_SHELL_ENV_TIMEOUT_MS
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SHELL_ENV_TIMEOUT_MS
}

function pathSeparator(platform: NodeJS.Platform): string {
  return platform === 'win32' ? ';' : ':'
}

/** Split a PATH-like value into trimmed, non-empty entries. */
export function splitPathValue(value: string | undefined, platform: NodeJS.Platform = process.platform): string[] {
  if (!value) return []
  return value
    .split(pathSeparator(platform))
    .map((entry) => {
      const trimmed = entry.trim()
      // Windows PATH entries are sometimes quoted.
      return platform === 'win32' && trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')
        ? trimmed.slice(1, -1)
        : trimmed
    })
    .filter((entry) => entry.length > 0)
}

/** Merge login-shell PATH first, then any pre-existing dirs not already present. */
export function mergePathValues(
  loginPath: string | undefined,
  existingPath: string | undefined,
  platform: NodeJS.Platform = process.platform
): { merged: string; addedDirs: string[] } {
  const existing = splitPathValue(existingPath, platform)
  const login = splitPathValue(loginPath, platform)
  const existingSet = new Set(existing)
  const result: string[] = []
  const seen = new Set<string>()
  const key = (entry: string): string =>
    platform === 'win32' ? entry.replace(/\//g, '\\').toLowerCase() : entry
  for (const entry of login) {
    const normalized = key(entry)
    if (seen.has(normalized)) continue
    seen.add(normalized)
    result.push(entry)
  }
  for (const entry of existing) {
    const normalized = key(entry)
    if (seen.has(normalized)) continue
    seen.add(normalized)
    result.push(entry)
  }
  const addedDirs = result.filter((entry) => !existingSet.has(entry))
  return { merged: result.join(pathSeparator(platform)), addedDirs }
}

function getSystemShell(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  userInfo: typeof defaultUserInfo
): string {
  if (env['SHELL']) return env['SHELL']
  try {
    const info = userInfo()
    if (info.shell && info.shell !== '/bin/false') return info.shell
  } catch {
    // ignore
  }
  return platform === 'darwin' ? '/bin/zsh' : '/bin/bash'
}

function shellCommandLine(shell: string, mark: string, nodePath: string): string {
  const base = shell.split(/[\\/]/).pop()?.toLowerCase() ?? ''
  if (/^(?:pwsh|powershell)(?:-preview)?$/.test(base)) {
    const quotedNode = nodePath.replace(/'/g, "''")
    return `& '${quotedNode}' -p '"${mark}" + JSON.stringify(process.env) + "${mark}"'`
  }
  const quotedNode = nodePath.replace(/'/g, "'\\''")
  return `'${quotedNode}' -p '"${mark}" + JSON.stringify(process.env) + "${mark}"'`
}

function shellAttempts(shell: string): ShellAttempt[] {
  const base = shell.split(/[\\/]/).pop()?.toLowerCase() ?? ''
  if (/^(?:pwsh|powershell)(?:-preview)?$/.test(base)) {
    return [{ kind: 'non-interactive', args: ['-Login', '-Command'] }]
  }
  return [
    { kind: 'interactive', args: ['-i', '-l', '-c'] },
    { kind: 'non-interactive', args: ['-l', '-c'] }
  ]
}

type AttemptOutcome = { ok: true; stdout: string } | { ok: false; errorCode: string }

const AS_NODE = { ELECTRON_RUN_AS_NODE: '1', ELECTRON_NO_ATTACH_CONSOLE: '1' }

/** One question to the shell; whoever drives the steps asks it, waiting or not. */
interface ShellQuestion {
  shell: string
  attempt: ShellAttempt
  command: string
  timeoutMs: number
  shellEnv: NodeJS.ProcessEnv
}

function runShellAttempt(
  spawnSync: typeof defaultSpawnSync,
  shell: string,
  attempt: ShellAttempt,
  command: string,
  timeoutMs: number,
  shellEnv: NodeJS.ProcessEnv
): AttemptOutcome {
  let result: SpawnSyncReturns<string>
  try {
    result = spawnSync(shell, [...attempt.args, command], {
      encoding: 'utf8',
      timeout: timeoutMs,
      killSignal: 'SIGKILL',
      maxBuffer: MAX_STDOUT_BYTES,
      windowsHide: true,
      env: { ...shellEnv, ...AS_NODE }
    })
  } catch {
    return { ok: false, errorCode: 'spawn-error' }
  }
  if (result.error) {
    const code = (result.error as NodeJS.ErrnoException).code
    return { ok: false, errorCode: code === 'ETIMEDOUT' ? 'timeout' : (code ?? 'spawn-error') }
  }
  if (result.signal) return { ok: false, errorCode: 'signal' }
  if (result.status !== 0 && result.status !== null) {
    return { ok: false, errorCode: `exit-${result.status}` }
  }
  if (!result.stdout) return { ok: false, errorCode: 'no-stdout' }
  return { ok: true, stdout: result.stdout }
}

/** The same without holding anything up. */
function askShell(spawn: typeof defaultSpawn, { shell, attempt, command, timeoutMs, shellEnv }: ShellQuestion): Promise<AttemptOutcome> {
  return new Promise((resolve) => {
    let stdout = ''
    let timer: ReturnType<typeof setTimeout> | undefined
    const answer = (outcome: AttemptOutcome): void => {
      clearTimeout(timer)
      resolve(outcome)
    }
    try {
      const child = spawn(shell, [...attempt.args, command], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, env: { ...shellEnv, ...AS_NODE } })
      timer = setTimeout(() => {
        child.kill('SIGKILL')
        answer({ ok: false, errorCode: 'timeout' })
      }, timeoutMs)
      child.stdout!.setEncoding('utf8').on('data', (more: string) => {
        stdout += more
        if (stdout.length > MAX_STDOUT_BYTES) {
          child.kill('SIGKILL')
          answer({ ok: false, errorCode: 'too-long' })
        }
      })
      child.on('error', (error: NodeJS.ErrnoException) => answer({ ok: false, errorCode: error.code ?? 'spawn-error' }))
      child.on('close', (code) => answer(code !== 0 && code !== null ? { ok: false, errorCode: `exit-${code}` } : stdout ? { ok: true, stdout } : { ok: false, errorCode: 'no-stdout' }))
    } catch {
      answer({ ok: false, errorCode: 'spawn-error' })
    }
  })
}

function restoreElectronEnv(
  env: NodeJS.ProcessEnv,
  saved: { runAsNode?: string; noAttach?: string }
): void {
  if (saved.runAsNode !== undefined) env['ELECTRON_RUN_AS_NODE'] = saved.runAsNode
  else delete env['ELECTRON_RUN_AS_NODE']
  if (saved.noAttach !== undefined) env['ELECTRON_NO_ATTACH_CONSOLE'] = saved.noAttach
  else delete env['ELECTRON_NO_ATTACH_CONSOLE']
}

/**
 * Capture the user's login-shell environment and merge it into `process.env`.
 * Never throws; returns a structured result for diagnostics.
 */
export function inheritLoginShellEnv(input: LoginShellEnvDependencies = {}): LoginShellEnvResult {
  const steps = loginShellSteps(input)
  let step = steps.next()
  while (!step.done) {
    const { shell, attempt, command, timeoutMs, shellEnv } = step.value
    step = steps.next(runShellAttempt(input.spawnSync ?? defaultSpawnSync, shell, attempt, command, timeoutMs, shellEnv))
  }
  return step.value
}

/** What is kept of the last time: PATH and the locale, nothing else of the person's environment. */
type Remembered = Record<string, string>

function readRemembered(file: string): Remembered | undefined {
  try {
    const kept = JSON.parse(readFileSync(file, 'utf8')) as unknown
    if (!kept || typeof kept !== 'object' || Array.isArray(kept)) return undefined
    const values = Object.fromEntries(Object.entries(kept).filter((one): one is [string, string] => typeof one[1] === 'string' && (one[0] === 'PATH' || isLocaleEnvKey(one[0]))))
    return values['PATH'] ? values : undefined
  } catch {
    return undefined
  }
}

function remember(file: string, before: Remembered | undefined): void {
  const values = Object.fromEntries(Object.entries(lastShellEnv).filter(([key]) => key === 'PATH' || isLocaleEnvKey(key)).sort(([a], [b]) => (a < b ? -1 : 1)))
  if (!values['PATH'] || JSON.stringify(values) === JSON.stringify(before)) return
  try {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(`${file}.tmp`, JSON.stringify(values), { mode: 0o600 })
    renameSync(`${file}.tmp`, file)
  } catch {
    // The next start asks the shell again.
  }
}

/**
 * As `inheritLoginShellEnv`, but a start waits for the shell only the first time. After that the environment kept in `file` is
 * used at once, and `asked` ends when the shell has answered (true: PATH is another one than last time).
 */
export function rememberedLoginShellEnv(file: string, input: LoginShellEnvDependencies = {}): { asked: Promise<boolean> } {
  const env = input.env ?? process.env
  const platform = input.platform ?? process.platform
  const kept = platform === 'win32' || isLoginShellEnvDisabled(env) ? undefined : readRemembered(file)
  if (!kept) {
    if (inheritLoginShellEnv(input).applied) remember(file, undefined)
    return { asked: Promise.resolve(false) }
  }
  // The shell gets what the app was started with, or a folder taken out of PATH would stay in it for good.
  const started = { ...env }
  const before = env['PATH'] ?? env['Path']
  const { merged, addedDirs } = mergePathValues(kept['PATH'], before, platform)
  for (const [key, value] of Object.entries(kept)) if (key !== 'PATH') env[key] = value
  env['PATH'] = merged
  lastShellEnv = kept
  lastResult = {
    applied: true,
    skipped: false,
    pathChanged: merged !== before,
    addedPathDirs: addedDirs,
    pathDirsBefore: splitPathValue(before, platform).length,
    pathDirsAfter: splitPathValue(merged, platform).length,
    durationMs: 0
  }
  const usable = lastResult
  const ask = async (): Promise<boolean> => {
    const steps = loginShellSteps({ ...input, startedWith: started })
    let step = steps.next()
    while (!step.done) step = steps.next(await askShell(input.spawn ?? defaultSpawn, step.value))
    if (!step.value.applied) {
      // What was kept is still the best there is.
      lastResult = usable
      return false
    }
    remember(file, kept)
    return env['PATH'] !== merged
  }
  return { asked: ask().catch(() => false) }
}

function* loginShellSteps(input: LoginShellEnvDependencies & { startedWith?: NodeJS.ProcessEnv }): Generator<ShellQuestion, LoginShellEnvResult, AttemptOutcome> {
  const env = input.env ?? process.env
  const platform = input.platform ?? process.platform
  const userInfo = input.userInfo ?? defaultUserInfo
  const now = input.now ?? Date.now
  const defaultLogger: LoginShellEnvLogger = {
    info: (message, meta) => console.error(message, meta),
    warn: (message, meta) => console.warn(message, meta)
  }
  const logger: LoginShellEnvLogger = input.logger ?? defaultLogger
  const startedAt = now()
  const startedWith = input.startedWith ?? env
  const beforePath = startedWith['PATH'] ?? startedWith['Path']
  const pathDirsBefore = splitPathValue(beforePath, platform).length

  const skip = (reason: 'windows' | 'disabled'): LoginShellEnvResult => {
    const result: LoginShellEnvResult = {
      applied: false,
      skipped: true,
      skipReason: reason,
      pathChanged: false,
      addedPathDirs: [],
      pathDirsBefore,
      pathDirsAfter: pathDirsBefore,
      durationMs: now() - startedAt
    }
    lastResult = result
    return result
  }

  if (platform === 'win32') return skip('windows')
  if (isLoginShellEnvDisabled(env)) return skip('disabled')

  const shell = input.shell ?? getSystemShell(env, platform, userInfo)
  const nodePath = input.nodePath ?? process.execPath
  const timeoutMs = input.timeoutMs ?? timeoutFromEnv(env)
  const saved = {
    runAsNode: env['ELECTRON_RUN_AS_NODE'],
    noAttach: env['ELECTRON_NO_ATTACH_CONSOLE']
  }
  const mark = randomUUID().replace(/-/g, '').slice(0, 12)
  const markerRegex = new RegExp(`${mark}(\\{[\\s\\S]*\\})${mark}`)
  const commandLine = shellCommandLine(shell, mark, nodePath)
  const attempts = shellAttempts(shell)
  const shellEnv: NodeJS.ProcessEnv = { ...startedWith }
  const attemptsStartedAt = now()
  let lastErrorCode = 'unknown'

  for (let index = 0; index < attempts.length; index += 1) {
    const attempt = attempts[index]!
    let attemptTimeout: number
    if (attempts.length === 1) {
      attemptTimeout = timeoutMs
    } else if (index === 0) {
      attemptTimeout = Math.max(1, Math.floor(timeoutMs / 2))
    } else {
      const remaining = timeoutMs - (now() - attemptsStartedAt)
      if (remaining <= 0) break
      attemptTimeout = remaining
    }

    const outcome = yield { shell, attempt, command: commandLine, timeoutMs: attemptTimeout, shellEnv }
    if (!outcome.ok) {
      lastErrorCode = outcome.errorCode
      continue
    }
    const match = [...outcome.stdout.matchAll(new RegExp(markerRegex.source, 'g'))].at(-1) ?? markerRegex.exec(outcome.stdout)
    if (!match?.[1]) {
      lastErrorCode = 'marker-missing'
      continue
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(match[1])
    } catch {
      lastErrorCode = 'json-parse'
      continue
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      lastErrorCode = 'json-shape'
      continue
    }

    const resolvedEnv: Record<string, string> = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string') resolvedEnv[key] = value
    }

    const loginPath = resolvedEnv['PATH'] ?? resolvedEnv['Path']
    const { merged, addedDirs } = mergePathValues(loginPath, beforePath, platform)
    for (const [key, value] of Object.entries(resolvedEnv)) {
      if (key === 'PATH' || key === 'Path') continue
      if (!isLocaleEnvKey(key)) continue
      env[key] = value
    }
    if (merged.length > 0) env['PATH'] = merged
    if (platform === 'linux') delete env['XDG_RUNTIME_DIR']
    restoreElectronEnv(env, saved)

    lastShellEnv = resolvedEnv
    const afterPath = env['PATH'] ?? env['Path']
    const result: LoginShellEnvResult = {
      applied: true,
      skipped: false,
      attemptKind: attempt.kind,
      shell,
      pathChanged: beforePath !== afterPath,
      addedPathDirs: addedDirs,
      pathDirsBefore,
      pathDirsAfter: splitPathValue(afterPath, platform).length,
      durationMs: now() - startedAt
    }
    lastResult = result
    logger.info('[login-shell-env] applied', {
      attemptKind: result.attemptKind,
      durationMs: result.durationMs,
      pathChanged: result.pathChanged,
      pathDirsBefore: result.pathDirsBefore,
      pathDirsAfter: result.pathDirsAfter,
      addedDirCount: addedDirs.length
    })
    return result
  }

  const failed: LoginShellEnvResult = {
    applied: false,
    skipped: false,
    shell,
    pathChanged: false,
    addedPathDirs: [],
    pathDirsBefore,
    pathDirsAfter: pathDirsBefore,
    durationMs: now() - startedAt,
    errorCode: lastErrorCode
  }
  lastResult = failed
  logger.warn('[login-shell-env] failed; keeping inherited environment', {
    durationMs: failed.durationMs,
    errorCode: failed.errorCode,
    pathDirsBefore
  })
  return failed
}
