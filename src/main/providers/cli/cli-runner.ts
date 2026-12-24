// Adapted from Freefall (MIT) — see THIRD_PARTY_NOTICES.md.
// Trusted executable resolution and the child-process env allowlist follow
// Freefall `providers/chatgpt.py` (`trusted_executable`, `child_env`) and
// Opensky's safeStorage hardening notes (TASK-26 §6.1 P0-1/P0-2/P0-3).
import { spawn, type ChildProcess } from 'node:child_process'
import {
  accessSync,
  constants,
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, extname, join, posix, resolve, win32 } from 'node:path'
import type { CliProviderId } from '@shared/cli-providers'
import { getLoginShellEnvValues } from '../../app/login-shell-env'
import { maskSecrets } from '../../core/event-log'

/**
 * BYOK credential env vars stripped from subscription CLI child processes
 * (TASK-8, G6). Without this, a user's OpenAI/Anthropic/Gemini BYOK key in
 * the environment silently turns a subscription CLI (codex/claude/agy)
 * into metered API billing — some CLIs prefer env keys over subscription
 * login. The child env is allowlisted (TASK-26 P0-2), so keys never survive
 * even if they are not on this list; the explicit list stays as documentation
 * and defense in depth.
 */
export const SUBSCRIPTION_CLI_STRIP_ENV_KEYS: readonly string[] = [
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'GOOGLE_GENERATIVE_AI_API_KEY',
  'GOOGLE_AI_API_KEY',
  'OPENROUTER_API_KEY',
  'AI_GATEWAY_API_KEY',
  'XAI_API_KEY',
  'GROQ_API_KEY',
  'TOGETHER_API_KEY',
  'MISTRAL_API_KEY',
  'COHERE_API_KEY',
  'AZURE_OPENAI_API_KEY',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_SESSION_TOKEN'
]

const STRIP_ENV_SET = new Set(SUBSCRIPTION_CLI_STRIP_ENV_KEYS)

/**
 * Child-process env allowlist. Only what a subscription CLI needs to run,
 * find its own config and reach the network; never API keys or arbitrary
 * parent variables.
 */
export const CLI_ENV_KEEP: ReadonlySet<string> = new Set([
  'HOME',
  'USER',
  'LOGNAME',
  'DBUS_SESSION_BUS_ADDRESS',
  'XDG_RUNTIME_DIR',
  'SHELL',
  'TMPDIR',
  'TMP',
  'TEMP',
  'LANG',
  'LANGUAGE',
  'TZ',
  'TERM',
  'COLORTERM',
  // Where each CLI keeps its sign-in when you moved it (a second account, say).
  'CODEX_HOME',
  'CLAUDE_CONFIG_DIR',
  // Gemini CLI on a Workspace account needs its Cloud project (not a secret).
  'GOOGLE_CLOUD_PROJECT',
  'XDG_CONFIG_HOME',
  'XDG_DATA_HOME',
  'XDG_CACHE_HOME',
  'SSH_AUTH_SOCK',
  'SYSTEMROOT',
  'COMSPEC',
  'PATHEXT',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'PROGRAMFILES',
  'PROGRAMFILES(X86)',
  'WINDIR',
  '__CF_USER_TEXT_ENCODING',
  'SSL_CERT_FILE',
  'SSL_CERT_DIR',
  'NODE_EXTRA_CA_CERTS',
  'CURL_CA_BUNDLE',
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'NO_PROXY',
  'ALL_PROXY'
])

const CLI_ENV_KEEP_PREFIXES = ['LC_', 'SSL_', 'HTTP_', 'HTTPS_'] as const

function isAllowedCliEnvKey(key: string): boolean {
  const upper = key.toUpperCase()
  if (STRIP_ENV_SET.has(upper)) return false
  if (CLI_ENV_KEEP.has(upper)) return true
  return CLI_ENV_KEEP_PREFIXES.some((prefix) => upper.startsWith(prefix))
}

function pathSeparatorFor(platform: NodeJS.Platform): string {
  return platform === 'win32' ? ';' : ':'
}

function isAbsolutePathFor(value: string, platform: NodeJS.Platform): boolean {
  return platform === 'win32' ? win32.isAbsolute(value) : posix.isAbsolute(value)
}

// ---------------------------------------------------------------------------
// Trusted CLI resolution (TASK-26 P0-1, Freefall `find_codex`/`trusted_executable`)
// ---------------------------------------------------------------------------

export const CLI_UNTRUSTED_PATH = 'CLI_UNTRUSTED_PATH'
export const CLI_NOT_FOUND = 'CLI_NOT_FOUND'

/** Groups trusted on macOS/Debian: wheel (0), staff (50), admin (80). */
const TRUSTED_GIDS = new Set([0, 50, 80])
const SYSTEM_TRUSTED_DIRS = ['/usr/bin', '/bin', '/usr/sbin', '/sbin']
const WINDOWS_SYSTEM_SUFFIX = 'System32'

export class CliResolutionError extends Error {
  readonly code: 'CLI_UNTRUSTED_PATH' | 'CLI_NOT_FOUND'
  constructor(code: 'CLI_UNTRUSTED_PATH' | 'CLI_NOT_FOUND', message: string) {
    super(message.includes(code) ? message : `${code}: ${message}`)
    this.name = 'CliResolutionError'
    this.code = code
  }
}

export interface CliResolution {
  path: string
  source: 'config' | 'candidate' | 'login-shell' | 'path'
}

export interface ResolveTrustedCliBinaryOptions {
  env?: NodeJS.ProcessEnv
  cwd?: string
  platform?: NodeJS.Platform
  home?: string
  /** Override candidate directories (tests only). */
  candidateDirs?: string[]
}

export type CliPathInspection =
  | { ok: true; path: string }
  | { ok: false; reason: 'missing' | 'not-executable' | 'CLI_UNTRUSTED_PATH'; detail?: string }

function pathExistsAsFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

function isDirectoryPath(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

function expandHomePath(value: string, home: string): string {
  if (value === '~') return home
  if (value.startsWith('~/') || value.startsWith('~\\')) return join(home, value.slice(2))
  return value
}

/**
 * Freefall `_safe_owner`: root or self, never world-writable, group-writable
 * only for wheel/admin. Exported pure form so tests can exercise owner
 * mismatch without root-owned fixtures.
 */
export function isTrustedPosixOwner(
  info: { uid: number; gid: number; mode: number },
  currentUid: number,
  trustedGids: ReadonlySet<number> = TRUSTED_GIDS
): boolean {
  if (info.uid !== 0 && info.uid !== currentUid) return false
  if ((info.mode & 0o002) !== 0) return false
  if ((info.mode & 0o020) !== 0 && !trustedGids.has(info.gid)) return false
  return true
}

function hasSafeOwner(path: string): boolean {
  if (typeof process.getuid !== 'function') return false
  try {
    const st = statSync(path)
    return isTrustedPosixOwner({ uid: st.uid, gid: st.gid, mode: st.mode }, process.getuid())
  } catch {
    return false
  }
}

/**
 * Check a CLI candidate path: absolute, executable file, and (POSIX) the
 * file/folder and symlink target/file must be owned by root or this user and
 * not writable by others (wheel/admin group writes are allowed).
 */
export function inspectTrustedCliPath(
  path: string,
  platform: NodeJS.Platform = process.platform
): CliPathInspection {
  if (!path || !isAbsolutePathFor(path, platform)) {
    return { ok: false, reason: 'CLI_UNTRUSTED_PATH', detail: 'CLI path must be absolute' }
  }
  if (platform === 'win32') {
    if (!pathExistsAsFile(path)) return { ok: false, reason: 'missing', detail: 'File does not exist' }
    return { ok: true, path }
  }
  let real: string
  try {
    real = realpathSync(path)
  } catch {
    return { ok: false, reason: 'missing', detail: 'File does not exist' }
  }
  if (!pathExistsAsFile(real)) return { ok: false, reason: 'not-executable', detail: 'Not a file' }
  try {
    accessSync(real, constants.X_OK)
  } catch {
    return { ok: false, reason: 'not-executable', detail: 'File is not executable' }
  }
  const checks = new Set([dirname(path), real, dirname(real)])
  for (const target of checks) {
    if (!hasSafeOwner(target)) {
      return {
        ok: false,
        reason: 'CLI_UNTRUSTED_PATH',
        detail: 'Owned by another user or writable by others'
      }
    }
  }
  return { ok: true, path }
}

export interface CandidateDirEntry {
  dir: string
  source: 'candidate' | 'login-shell' | 'path'
}

function absolutePathDirsFromPathValue(
  pathValue: string | undefined,
  platform: NodeJS.Platform,
  cwd: string | undefined
): string[] {
  if (!pathValue) return []
  const cwdReal = cwd ? safeRealpath(cwd) : undefined
  const out: string[] = []
  for (const entry of pathValue.split(pathSeparatorFor(platform))) {
    const raw = entry.trim().replace(/^"|"$/g, '')
    if (!raw) continue
    if (!isAbsolutePathFor(raw, platform)) continue
    if (cwdReal && safeRealpath(raw) === cwdReal) continue
    if (!out.includes(raw)) out.push(raw)
  }
  return out
}

function safeRealpath(path: string): string | undefined {
  try {
    return realpathSync(path)
  } catch {
    return undefined
  }
}

/**
 * Ordered candidate directories for a bare CLI name (TASK-26 P0-1):
 * well-known install dirs → absolute login-shell/PATH dirs (never relative,
 * empty or the current folder). Callers still verify each candidate via
 * `inspectTrustedCliPath`.
 */
export function trustedCliCandidateDirs(
  env: NodeJS.ProcessEnv = process.env,
  options: { home?: string; cwd?: string; platform?: NodeJS.Platform } = {}
): CandidateDirEntry[] {
  const platform = options.platform ?? process.platform
  const home = options.home ?? homedir()
  const cwd = options.cwd ?? process.cwd()
  const out: CandidateDirEntry[] = []
  const push = (dir: string, source: CandidateDirEntry['source']): void => {
    if (!out.some((entry) => entry.dir === dir)) out.push({ dir, source })
  }

  if (platform !== 'win32') {
    push(join(home, '.local', 'bin'), 'candidate')
    push(join(home, '.codex', 'packages', 'standalone', 'current', 'bin'), 'candidate')
    push('/opt/homebrew/bin', 'candidate')
    push('/usr/local/bin', 'candidate')
    push(join(home, '.npm-global', 'bin'), 'candidate')
    push(join(home, '.bun', 'bin'), 'candidate')
    push(join(home, '.volta', 'bin'), 'candidate')
    push(join(home, '.cargo', 'bin'), 'candidate')
    try {
      const nvmRoot = join(home, '.nvm', 'versions', 'node')
      const versions = readdirSync(nvmRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
        .reverse()
      for (const version of versions) push(join(nvmRoot, version, 'bin'), 'candidate')
    } catch {
      // no nvm install
    }
  }

  const envPathDirs = absolutePathDirsFromPathValue(env['PATH'] ?? env['Path'], platform, cwd)
  for (const dir of envPathDirs) push(dir, 'path')

  const capturedLoginPath = getLoginShellEnvValues()['PATH']
  for (const dir of absolutePathDirsFromPathValue(capturedLoginPath, platform, cwd)) {
    if (!envPathDirs.includes(dir)) push(dir, 'login-shell')
  }

  if (platform === 'win32') {
    const systemRoot = env['SystemRoot'] ?? env['SYSTEMROOT'] ?? env['WINDIR'] ?? 'C:\\Windows'
    push(win32.join(systemRoot, WINDOWS_SYSTEM_SUFFIX), 'path')
  } else {
    for (const dir of SYSTEM_TRUSTED_DIRS) push(dir, 'path')
  }
  return out
}

function candidateFileNamesFor(binary: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string[] {
  if (platform !== 'win32' || extname(binary) !== '') return [binary]
  const raw = env['PATHEXT'] ?? env['Pathext'] ?? '.COM;.EXE;.BAT;.CMD'
  const exts = raw
    .split(';')
    .map((ext) => ext.trim())
    .filter(Boolean)
    .map((ext) => (ext.startsWith('.') ? ext : `.${ext}`))
  return exts.map((ext) => `${binary}${ext}`)
}

/**
 * Resolve the one trusted executable for a CLI name or explicit path.
 * Throws `CliResolutionError` with code `CLI_UNTRUSTED_PATH` when a candidate
 * exists but is not owned by this user/root or is writable by others, and
 * `CLI_NOT_FOUND` when nothing exists.
 */
export async function resolveTrustedCliBinary(
  binary: string,
  opts: ResolveTrustedCliBinaryOptions = {}
): Promise<CliResolution> {
  const platform = opts.platform ?? process.platform
  const env = opts.env ?? process.env
  const cwd = opts.cwd ?? process.cwd()
  const home = opts.home ?? homedir()
  const requested = binary.trim()
  if (!requested) throw new CliResolutionError(CLI_NOT_FOUND, 'CLI binary name is empty')

  const looksLikePath =
    requested === '~' ||
    requested.startsWith('~/') ||
    requested.startsWith('~\\') ||
    requested.includes('/') ||
    requested.includes('\\') ||
    /^[a-zA-Z]:/.test(requested)
  if (looksLikePath) {
    const expanded = expandHomePath(requested, home)
    const absolute =
      platform === 'win32'
        ? win32.isAbsolute(expanded)
          ? win32.normalize(expanded)
          : undefined
        : posix.isAbsolute(expanded)
          ? posix.normalize(expanded)
          : undefined
    if (!absolute) {
      throw new CliResolutionError(CLI_UNTRUSTED_PATH, `CLI path must be absolute: ${requested}`)
    }
    const inspected = inspectTrustedCliPath(absolute, platform)
    if (inspected.ok) return { path: absolute, source: 'config' }
    if (inspected.reason === 'missing') {
      throw new CliResolutionError(CLI_NOT_FOUND, `CLI not found at ${absolute}`)
    }
    throw new CliResolutionError(
      CLI_UNTRUSTED_PATH,
      `${absolute}: ${inspected.detail ?? inspected.reason}`
    )
  }

  const entries = opts.candidateDirs
    ? opts.candidateDirs.map((dir) => ({
        dir,
        source: platform === 'win32' ? ('path' as const) : ('candidate' as const)
      }))
    : trustedCliCandidateDirs(env, { home, cwd, platform })
  let sawUntrusted = false
  let sawUntrustedDetail: string | undefined

  for (const entry of entries) {
    const dir = platform === 'win32' ? win32.normalize(entry.dir) : posix.normalize(entry.dir)
    if (!isAbsolutePathFor(dir, platform)) continue
    if (platform !== 'win32' && !hasSafeOwner(dir)) continue
    if (!isDirectoryPath(dir)) continue
    for (const name of candidateFileNamesFor(requested, env, platform)) {
      const candidate =
        platform === 'win32'
          ? win32.join(dir, name)
          : posix.join(dir, name)
      if (!pathExistsAsFile(candidate)) continue
      const inspected = inspectTrustedCliPath(candidate, platform)
      if (inspected.ok) return { path: candidate, source: entry.source }
      if (inspected.reason === 'CLI_UNTRUSTED_PATH') {
        sawUntrusted = true
        sawUntrustedDetail = `${candidate}: ${inspected.detail ?? inspected.reason}`
      }
    }
  }
  if (sawUntrusted) {
    throw new CliResolutionError(CLI_UNTRUSTED_PATH, sawUntrustedDetail ?? 'CLI path is untrusted')
  }
  throw new CliResolutionError(CLI_NOT_FOUND, `CLI not found: ${requested}`)
}

/**
 * Rebuild PATH from trusted directories only (Freefall `child_env`):
 * where the binary lives and where it really lives, standard install dirs,
 * trusted login-shell/PATH dirs, and system dirs. Untrusted, relative,
 * empty and current-folder entries are dropped.
 */
export function buildTrustedCliPath(
  env: NodeJS.ProcessEnv = process.env,
  options: { binary?: string; home?: string; cwd?: string; platform?: NodeJS.Platform } = {}
): string[] {
  const platform = options.platform ?? process.platform
  const home = options.home ?? homedir()
  const cwd = options.cwd ?? process.cwd()
  const out: string[] = []
  const push = (dir: string | undefined): void => {
    if (!dir) return
    if (!isAbsolutePathFor(dir, platform)) return
    if (!out.includes(dir)) out.push(dir)
  }

  if (options.binary && isAbsolutePathFor(options.binary, platform)) {
    push(dirname(options.binary))
    const real = safeRealpath(options.binary)
    if (real) push(dirname(real))
  }
  for (const entry of trustedCliCandidateDirs(env, { home, cwd, platform })) {
    push(entry.dir)
  }

  const filtered: string[] = []
  for (const dir of out) {
    if (!isDirectoryPath(dir)) continue
    if (platform !== 'win32' && !hasSafeOwner(dir)) continue
    filtered.push(dir)
  }
  return filtered
}

export interface SanitizeCliEnvOptions {
  binary?: string
  home?: string
  cwd?: string
  platform?: NodeJS.Platform
}

/**
 * Return a trimmed child environment for a subscription CLI: allowlisted
 * variables only (no API keys, no arbitrary parent secrets) and a PATH built
 * from trusted directories. Never mutates the input.
 */
export function sanitizeCliEnv(
  env: NodeJS.ProcessEnv | undefined,
  options: SanitizeCliEnvOptions = {}
): NodeJS.ProcessEnv {
  const source = env ?? process.env
  const platform = options.platform ?? process.platform
  const output: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined) continue
    if (key.toUpperCase() === 'PATH') continue
    if (!isAllowedCliEnvKey(key)) continue
    output[key] = value
  }
  const trustedPath = buildTrustedCliPath(source, {
    binary: options.binary,
    home: options.home,
    cwd: options.cwd,
    platform
  })
  if (trustedPath.length > 0) output['PATH'] = trustedPath.join(pathSeparatorFor(platform))
  return output
}

export interface CliRunOptions {
  binary: string
  args: string[]
  cwd?: string
  timeoutMs?: number
  signal?: AbortSignal
  stdin?: string
  /**
   * Base environment. Subscription CLI runs ALWAYS sanitize BYOK keys out of
   * it (see SUBSCRIPTION_CLI_STRIP_ENV_KEYS); this option only controls the
   * non-credential remainder (PATH etc.).
   */
  env?: NodeJS.ProcessEnv
  /** Kill the process group on timeout/abort (default true). */
  killOnAbort?: boolean
  /** Signal sent when the timeout fires (default SIGTERM, then SIGKILL after 2s). */
  timeoutKillSignal?: 'SIGTERM' | 'SIGKILL'
  /** Called with stdout as it arrives (streaming parsers). */
  onStdout?: (chunk: string) => void
}

export interface CliRunResult {
  code: number | null
  stdout: string
  stderr: string
  timedOut: boolean
  aborted: boolean
  errorMessage?: string
}

export interface SpawnInvocation {
  command: string
  args: string[]
  verbatim: boolean
  /** Extra environment variables for this invocation (Windows Electron-as-Node). */
  env?: Record<string, string>
}

const MAX_OUTPUT_BYTES = 2 * 1024 * 1024
const WINDOWS_EXECUTABLE_EXTS = '.COM;.EXE;.BAT;.CMD'

/**
 * cmd.exe metacharacters, including quotes. Mirrors cross-spawn's escaping so
 * arguments survive cmd.exe parsing when a shim cannot be resolved to a direct
 * executable. https://github.com/moxystudio/node-cross-spawn/blob/master/lib/util/escape.js
 */
const CMD_META_CHARS = /([()\][%!^"`<>&|;, *?])/g

/** Escape the command token itself for a cmd.exe command line (no wrapping quotes). */
export function escapeCmdCommand(arg: string): string {
  return arg.replace(CMD_META_CHARS, '^$1')
}

/** Escape one argument for a command line parsed by cmd.exe. */
export function escapeCmdArgument(arg: string): string {
  let escaped = `${arg}`
  escaped = escaped.replace(/(?=(\\+?)?)\1"/g, '$1$1\\"')
  escaped = escaped.replace(/(?=(\\+?)?)\1$/, '$1$1')
  escaped = `"${escaped}"`
  return escaped.replace(CMD_META_CHARS, '^$1')
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/**
 * Find a Windows executable on disk, appending PATHEXT entries when the name
 * has no extension. On Windows, npm-installed CLIs (`codex`, `claude`) are
 * `.cmd` shims, which Node cannot spawn directly.
 */
function resolveWindowsBinary(
  binary: string,
  cwd: string,
  env: NodeJS.ProcessEnv
): string | undefined {
  const exts = (env.PATHEXT ?? WINDOWS_EXECUTABLE_EXTS)
    .split(';')
    .map((ext) => ext.trim())
    .filter(Boolean)
  const hasExtension = extname(binary) !== ''
  const candidates = (base: string): string[] =>
    hasExtension ? [base] : exts.map((ext) => base + ext)

  const hasDir =
    binary.includes('/') || binary.includes('\\') || /^[a-zA-Z]:/.test(binary)
  if (hasDir) {
    return candidates(resolve(cwd, binary)).find(
      (candidate) => existsSync(candidate) && isFile(candidate)
    )
  }

  const pathValue = env.PATH ?? env.Path ?? ''
  for (const rawDir of pathValue.split(';')) {
    const dir = rawDir.trim().replace(/^"|"$/g, '')
    if (!dir) continue
    const found = candidates(join(dir, binary)).find(
      (candidate) => existsSync(candidate) && isFile(candidate)
    )
    if (found) return found
  }
  return undefined
}

export interface WindowsShimParse {
  /** Literal program path quoted in the shim (for example a `node.exe` path). */
  program?: string
  /** JavaScript entry point the shim runs, expanded to an absolute Windows path. */
  script?: string
  /** Native executable the shim wraps. */
  exe?: string
}

/** Expand `%~dp0` / `%dp0%` (the shim's folder) in a Windows token. */
function expandShimToken(token: string, shimDir: string): string {
  const stripped = token.replace(/^%~?dp0%?[\\/]?/i, '')
  if (stripped === token) return token
  // Production is always Windows; tests on other hosts use POSIX paths.
  const windowsStyle = /^[a-zA-Z]:/.test(shimDir) || shimDir.includes('\\')
  return windowsStyle ? win32.join(shimDir, stripped) : join(shimDir, stripped.replace(/\\/g, '/'))
}

function shimDirectory(shimPath: string): string {
  const windowsStyle = /^[a-zA-Z]:/.test(shimPath) || shimPath.includes('\\')
  return windowsStyle ? win32.dirname(shimPath) : dirname(shimPath)
}

/**
 * Parse the common npm `.cmd` shim shapes so the real target can be started
 * directly, without cmd.exe's 8191-character limit and quote mangling:
 *
 *   "@echo off\\r\\n\\"C:\\\\Program Files\\\\nodejs\\\\node.exe\\" \\"%~dp0cli.cjs\\" %*"
 *   "endLocal & ... \\"%_prog%\\"  \\"%dp0%\\\\node_modules\\\\pkg\\\\cli.js\\" %*"
 *   "@echo off\\r\\n\\"%dp0%\\\\bin\\\\tool.exe\\" %*"
 */
export function parseWindowsShim(content: string, shimPath: string): WindowsShimParse | undefined {
  const shimDir = shimDirectory(shimPath)
  const found: WindowsShimParse = {}

  const nodeMatch = /"([^"]*[\\/]node\.exe)"/i.exec(content)
  if (nodeMatch?.[1]) {
    const program = expandShimToken(nodeMatch[1], shimDir)
    if (!/%\w+%/.test(program)) found.program = program
  }

  const scriptMatch =
    /"((?:%~?dp0%?[\\/]?|[a-z]:[\\/])[^"]+?\.(?:c|m)?js)"/i.exec(content)
  if (scriptMatch?.[1]) found.script = expandShimToken(scriptMatch[1], shimDir)

  const exeMatches = [
    ...content.matchAll(/"((?:%~?dp0%?[\\/]?|[a-z]:[\\/])[^"]+?\.exe)"/gi)
  ]
  const nativeExe = exeMatches.map((match) => match[1]).find((token) => token && !/node\.exe$/i.test(token))
  if (nativeExe && !found.script) found.exe = expandShimToken(nativeExe, shimDir)

  return found.program || found.script || found.exe ? found : undefined
}

/** Resolve the Node binary used to run a JavaScript shim target. */
function resolveNodeBinary(
  shimProgram: string | undefined,
  cwd: string,
  env: NodeJS.ProcessEnv
): { command: string; env?: Record<string, string> } {
  if (shimProgram && existsSync(shimProgram)) return { command: shimProgram }
  const onPath = resolveWindowsBinary('node', cwd, env)
  if (onPath && !/\.(cmd|bat)$/i.test(onPath)) return { command: onPath }
  // Running inside Electron: Electron doubles as Node with ELECTRON_RUN_AS_NODE.
  if (process.versions.electron) {
    return { command: process.execPath, env: { ELECTRON_RUN_AS_NODE: '1' } }
  }
  return { command: process.execPath }
}

/**
 * Direct spawn on POSIX. On Windows, resolve `.cmd`/`.bat` shims to their
 * underlying script/executable when possible; otherwise run through
 * cmd.exe /d /s /c with cross-spawn-compatible escaping, because Node refuses
 * to spawn batch files directly (CVE-2024-27980).
 */
export function buildSpawnInvocation(
  binary: string,
  args: string[],
  options: { platform?: NodeJS.Platform; env?: NodeJS.ProcessEnv; cwd?: string } = {}
): SpawnInvocation {
  const platform = options.platform ?? process.platform
  if (platform !== 'win32') return { command: binary, args, verbatim: false }

  const env = options.env ?? process.env
  const resolved = resolveWindowsBinary(binary, options.cwd ?? process.cwd(), env) ?? binary
  if (!/\.(cmd|bat)$/i.test(resolved)) {
    return { command: resolved, args, verbatim: false }
  }

  let content: string | undefined
  try {
    content = readFileSync(resolved, 'utf8')
  } catch {
    content = undefined
  }
  const shim = content ? parseWindowsShim(content, resolved) : undefined
  if (shim?.exe && existsSync(shim.exe)) {
    return { command: shim.exe, args, verbatim: false }
  }
  if (shim?.script && existsSync(shim.script)) {
    const node = resolveNodeBinary(shim.program, options.cwd ?? process.cwd(), env)
    return {
      command: node.command,
      args: [shim.script, ...args],
      verbatim: false,
      ...(node.env ? { env: node.env } : {})
    }
  }

  const comspec = env.ComSpec ?? env.COMSPEC ?? 'cmd.exe'
  const line = [escapeCmdCommand(resolved), ...args.map(escapeCmdArgument)].join(' ')
  return {
    command: comspec,
    args: ['/d', '/s', '/c', `"${line}"`],
    verbatim: true
  }
}

export interface CliProcessOptions {
  binary: string
  args: string[]
  cwd?: string
  env?: NodeJS.ProcessEnv
  /** Fixed values Freedive sets itself (an agent's lock-down config), added after sanitizing. */
  extraEnv?: Record<string, string>
}

export interface CliProcessRunOptions {
  stdin?: string
  timeoutMs?: number
  signal?: AbortSignal
  timeoutKillSignal?: 'SIGTERM' | 'SIGKILL'
  /** Called with stdout as it arrives (streaming parsers). */
  onStdout?: (chunk: string) => void
}

export interface CliProcess {
  /** Stable key over the resolved command, args, cwd and sanitized env. */
  readonly key: string
  /** True when the child was spawned and has not exited or failed. */
  isAlive(): boolean
  /** True when the idle child can still accept its single stdin payload. */
  canAcceptInput(): boolean
  /** Deliver stdin once and collect output until exit, timeout or abort. */
  run(options?: CliProcessRunOptions): Promise<CliRunResult>
  /** Terminate the process; escalates to SIGKILL after 2s. */
  kill(signal?: NodeJS.Signals): void
  /** Do not keep the parent event loop alive while the process idles. */
  unref(): void
  ref(): void
}

interface ResolvedCliLaunch {
  key: string
  invocation: SpawnInvocation
  env: NodeJS.ProcessEnv
}

function resolveCliLaunch(options: CliProcessOptions): ResolvedCliLaunch {
  const baseEnv = { ...sanitizeCliEnv(options.env, { binary: options.binary }), ...options.extraEnv }
  const invocation = buildSpawnInvocation(options.binary, options.args, {
    cwd: options.cwd,
    env: baseEnv
  })
  const env = { ...baseEnv, ...invocation.env }
  const envEntries = Object.keys(env)
    .sort()
    .map((name) => [name, env[name] ?? null])
  const key = JSON.stringify([
    invocation.command,
    invocation.args,
    invocation.verbatim,
    options.cwd ?? null,
    envEntries
  ])
  return { key, invocation, env }
}

/**
 * Spawn a long-lived CLI child (stdin/stdout stay open) with the same binary
 * resolution and sanitized env as one-shot runs. Used by resident protocols such
 * as Antigravity's ACP server.
 */
export function spawnCliChild(options: CliProcessOptions): ChildProcess {
  const { invocation, env } = resolveCliLaunch(options)
  return spawn(invocation.command, invocation.args, {
    cwd: options.cwd,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: false,
    windowsHide: true,
    windowsVerbatimArguments: invocation.verbatim
  })
}

/**
 * Launch key for a warm CLI spare: executable, args, cwd and sanitized env.
 * A different key must never reuse an existing process.
 */
export function buildCliProcessKey(options: CliProcessOptions): string {
  return resolveCliLaunch(options).key
}

interface StreamWithRef {
  unref?: () => void
  ref?: () => void
}

/**
 * Spawn a CLI child now and keep it idle until `run()` delivers its single
 * stdin payload. Output is buffered from spawn, and abort/timeout kills the
 * process tree just like `runCli`.
 */
export function createCliProcess(options: CliProcessOptions): CliProcess {
  const { key, invocation, env } = resolveCliLaunch(options)
  let child: ChildProcess | undefined
  let spawnError: string | undefined
  let closed = false
  let closeCode: number | null = null
  let stdout = ''
  let stderr = ''
  let notifyClosed: (() => void) | undefined
  let used = false
  let onStdout: ((chunk: string) => void) | undefined

  const finishClosed = (): void => {
    const notify = notifyClosed
    notifyClosed = undefined
    notify?.()
  }

  try {
    child = spawn(invocation.command, invocation.args, {
      cwd: options.cwd,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
      windowsHide: true,
      windowsVerbatimArguments: invocation.verbatim
    })
  } catch (error) {
    spawnError = error instanceof Error ? error.message : String(error)
    closed = true
  }

  if (child) {
    child.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8')
      if (stdout.length < MAX_OUTPUT_BYTES) stdout += text
      onStdout?.(text)
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_BYTES) stderr += chunk.toString('utf8')
    })
    // A process that exits before reading stdin can surface EPIPE here; the
    // close handler reports the exit code instead of crashing the app.
    child.stdin?.on('error', () => undefined)
    child.on('error', (error) => {
      spawnError ??= error.message
      closed = true
      finishClosed()
    })
    child.on('close', (code) => {
      closeCode = code
      closed = true
      finishClosed()
    })
  }

  const isAlive = (): boolean =>
    child !== undefined &&
    child.pid !== undefined &&
    !closed &&
    child.exitCode === null &&
    child.signalCode === null

  const stopChild = (firstSignal: NodeJS.Signals = 'SIGTERM'): void => {
    if (!child) return
    if (child.exitCode !== null || child.signalCode !== null) return
    if (process.platform === 'win32' && child.pid) {
      // cmd.exe shims may spawn node as a child; kill the whole tree.
      try {
        const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore'
        })
        ;(killer as { unref?: () => void }).unref?.()
      } catch {
        // fall through to child.kill
      }
    }
    try {
      child.kill(firstSignal)
    } catch {
      // ignore
    }
    if (firstSignal === 'SIGKILL') return
    const killer = setTimeout(() => {
      if (child && child.exitCode === null && child.signalCode === null) {
        try {
          child.kill('SIGKILL')
        } catch {
          // ignore
        }
      }
    }, 2000)
    ;(killer as { unref?: () => void }).unref?.()
  }

  const ref = (): void => {
    ;(child as (ChildProcess & { ref?: () => void }) | undefined)?.ref?.()
    for (const stream of [child?.stdout, child?.stderr, child?.stdin]) {
      ;(stream as StreamWithRef | null | undefined)?.ref?.()
    }
  }

  const unref = (): void => {
    ;(child as (ChildProcess & { unref?: () => void }) | undefined)?.unref?.()
    for (const stream of [child?.stdout, child?.stderr, child?.stdin]) {
      ;(stream as StreamWithRef | null | undefined)?.unref?.()
    }
  }

  const run = (runOptions: CliProcessRunOptions = {}): Promise<CliRunResult> => {
    if (used) {
      return Promise.resolve({
        code: null,
        stdout: '',
        stderr: '',
        timedOut: false,
        aborted: false,
        errorMessage: 'CLI process was already used'
      })
    }
    used = true
    ref()
    return new Promise((resolvePromise) => {
      let timedOut = false
      let aborted = false
      let settled = false
      let timer: ReturnType<typeof setTimeout> | undefined
      const timeoutMs = runOptions.timeoutMs ?? 60_000

      const onAbort = (): void => {
        aborted = true
        stopChild()
      }

      const finish = (code: number | null, errorMessage?: string): void => {
        if (settled) return
        settled = true
        if (timer) clearTimeout(timer)
        runOptions.signal?.removeEventListener('abort', onAbort)
        notifyClosed = undefined
        resolvePromise({ code, stdout, stderr, timedOut, aborted, errorMessage })
      }

      notifyClosed = (): void => {
        finish(spawnError ? null : closeCode, spawnError)
      }

      if (closed) {
        notifyClosed()
        return
      }

      // The timeout waits for output, then restarts with each piece: a CLI streaming its answer slowly
      // but steadily is not killed halfway; one that goes silent still is.
      const arm = (): void => {
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => {
          timedOut = true
          stopChild(runOptions.timeoutKillSignal ?? 'SIGTERM')
        }, timeoutMs)
      }
      onStdout = (chunk) => {
        if (settled) return
        arm()
        runOptions.onStdout?.(chunk)
      }
      arm()

      if (runOptions.signal?.aborted) {
        try {
          child?.stdin?.destroy()
        } catch {
          // ignore
        }
        onAbort()
        return
      }
      runOptions.signal?.addEventListener('abort', onAbort, { once: true })

      try {
        if (runOptions.stdin !== undefined) child?.stdin?.end(runOptions.stdin)
        else child?.stdin?.end()
      } catch {
        // ignore; close/error handler reports the failure
      }
    })
  }

  return {
    key,
    isAlive,
    canAcceptInput: () =>
      isAlive() &&
      child?.stdin !== undefined &&
      child.stdin !== null &&
      !child.stdin.destroyed &&
      !child.stdin.writableEnded,
    run,
    kill: stopChild,
    unref,
    ref
  }
}

/**
 * Run an installed CLI binary directly (never through a shell) and collect its
 * output with timeout and abort handling. Used by the subscription CLI bridges.
 */
export function runCli(options: CliRunOptions): Promise<CliRunResult> {
  const process = createCliProcess(options)
  return process.run({
    stdin: options.stdin,
    timeoutMs: options.timeoutMs,
    signal: options.signal,
    timeoutKillSignal: options.timeoutKillSignal,
    onStdout: options.onStdout
  })
}

// ---------------------------------------------------------------------------
// Output sanitization (C-08): CLI stdout/stderr may carry emails, org ids or
// tokens. State, doctor, bridge and logs only ever see allowlisted fields or
// redacted one-liners; raw output is never stored.
// ---------------------------------------------------------------------------

// eslint-disable-next-line no-control-regex -- ANSI CSI/OSC sequences intentionally match ESC/BEL control bytes.
const ANSI_PATTERN = /\u001B(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007]*(?:\u0007|\u001B\\))/g
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const ORG_TOKEN_PATTERN = /\borg[-_][A-Za-z0-9_-]{6,}\b/gi

export function stripAnsi(text: string): string {
  return text.replace(ANSI_PATTERN, '')
}

/** Flatten, strip ANSI, mask credentials/emails/org ids and bound the length. */
export function redactCliOutput(output: string, maxLength = 400): string {
  let text = stripAnsi(output).replace(/\s+/g, ' ').trim()
  text = maskSecrets(text)
  text = text.replace(EMAIL_PATTERN, '[redacted]').replace(ORG_TOKEN_PATTERN, '[redacted]')
  if (text.length > maxLength) text = `${text.slice(0, maxLength)}…`
  return text
}

/** Allowlist-safe short label for auth details; returns undefined if nothing safe remains. */
export function sanitizeAuthDetail(value: string, maxLength = 120): string | undefined {
  const cleaned = redactCliOutput(value, maxLength)
  if (!cleaned) return undefined
  if (cleaned.includes('[redacted]')) {
    const remainder = cleaned
      .replace(/\[redacted\]/g, ' ')
      .replace(/[()·,:-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    return remainder.length > 0 ? remainder : undefined
  }
  return cleaned
}

// ---------------------------------------------------------------------------
// Binary probe (C-03): strict success criteria, version parsing, error codes.
// ---------------------------------------------------------------------------

export type CliBinaryErrorCode =
  | 'missing'
  | 'not-executable'
  | 'timeout'
  | 'aborted'
  | 'probe-failed'
  | 'spawn-error'

export interface CliBinaryProbe {
  available: boolean
  /** Normalized version: "0.172.0" when semver is present, otherwise a safe raw label. */
  version?: string
  /** Sanitized first line of --version output. */
  versionRaw?: string
  parsedVersion?: [number, number, number]
  errorCode?: CliBinaryErrorCode
  error?: string
}

export function parseCliVersion(text: string): [number, number, number] | undefined {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(text)
  if (!match) return undefined
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

export function compareCliVersions(a: readonly number[], b: readonly number[]): number {
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

function classifySpawnError(message: string): CliBinaryErrorCode {
  if (/ENOENT/.test(message)) return 'missing'
  if (/EACCES/.test(message)) return 'not-executable'
  if (/ETIMEDOUT/.test(message)) return 'timeout'
  return 'spawn-error'
}

/** Quick binary presence check with --version. Never reads credential files. */
export async function checkCliBinary(
  binary: string,
  versionArgs: string[] = ['--version'],
  timeoutMs = 2000
): Promise<CliBinaryProbe> {
  const result = await runCli({
    binary,
    args: versionArgs,
    timeoutMs,
    timeoutKillSignal: 'SIGKILL'
  })
  if (result.errorMessage) {
    return {
      available: false,
      errorCode: classifySpawnError(result.errorMessage),
      error: redactCliOutput(result.errorMessage, 200) || 'CLI could not start'
    }
  }
  if (result.timedOut) {
    return { available: false, errorCode: 'timeout', error: `Timed out after ${timeoutMs}ms` }
  }
  if (result.aborted) {
    return { available: false, errorCode: 'aborted', error: 'Probe was cancelled' }
  }
  if (result.code !== 0) {
    const detail = result.stderr.trim() || result.stdout.trim()
    return {
      available: false,
      errorCode: 'probe-failed',
      error: detail
        ? redactCliOutput(detail, 200)
        : `Exited with code ${result.code === null ? 'unknown' : result.code}`
    }
  }
  const cleanStdout = stripAnsi(result.stdout).trim()
  const firstLine = cleanStdout
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean)
  const parsed = firstLine ? parseCliVersion(firstLine) : undefined
  if (!firstLine && !parsed) {
    return { available: false, errorCode: 'probe-failed', error: 'No version output' }
  }
  const versionRaw = firstLine ? redactCliOutput(firstLine, 120) : undefined
  return {
    available: true,
    version: parsed ? parsed.join('.') : versionRaw,
    versionRaw,
    parsedVersion: parsed
  }
}

// ---------------------------------------------------------------------------
// Subscription auth-state detection (official status commands only, C-02/C-08)
// ---------------------------------------------------------------------------

export type CliAuthState = 'authenticated' | 'unauthenticated' | 'unknown'

/**
 * Coarse account classification (TASK-26 P0-3). "chatgpt" is the
 * subscription-login category (a plan, not a metered API key); "api-key"
 * means the CLI is authenticated with a billable API key and the UI warns.
 */
export type CliAccount = 'chatgpt' | 'api-key' | 'signed-out' | 'unknown'

export interface CliAuthStatus {
  state: CliAuthState
  account?: CliAccount
  /** Allowlisted method label: "ChatGPT" | "Google OAuth" | "claude.ai". */
  method?: string
  /** Allowlisted plan label, e.g. "Claude Pro". */
  plan?: string
  /** ISO timestamp of the login expiry when the CLI reports one. */
  expiresAt?: string
  /** Fixed display label; raw CLI output is never stored here. */
  detail?: string
  /** Sanitized error label/code; never raw stdout/stderr. */
  error?: string
}

/**
 * Official login-status commands per subscription CLI. Only these are ever
 * run for auth detection; credential files are never read (Paseo principle,
 * plan §6.5 rule 1). Detection is keyed by providerId, never by guessing
 * from the executable's filename.
 */
export const CLI_AUTH_STATUS_COMMANDS: Partial<Record<CliProviderId, readonly string[]>> = {
  'cli-opencode': ['auth', 'list', '--format', 'json'],
  'cli-codex': ['login', 'status'],
  'cli-claude': ['auth', 'status'],
  'cli-antigravity': ['login', '--status'],
  'cli-devin': ['auth', 'status'],
  'cli-kiro': ['whoami']
  // Gemini CLI and Copilot CLI have no status command that answers in plain text:
  // their sign-in is checked by the first step (an ACP session that needs it says so).
}

export function parseCodexAuthStatus(text: string): CliAuthStatus {
  const lower = text.toLowerCase()
  if (/not (?:logged|signed) in|not authenticated|please (?:log|sign) in/.test(lower)) {
    return { state: 'unauthenticated', account: 'signed-out', detail: 'Not signed in' }
  }
  if (/api[ -]?key/.test(lower)) {
    return {
      state: 'authenticated',
      account: 'api-key',
      method: 'API key',
      detail: 'Logged in with API key'
    }
  }
  if (/chatgpt|plus|\bpro\b|team|enterprise/.test(lower)) {
    return {
      state: 'authenticated',
      account: 'chatgpt',
      method: 'ChatGPT',
      detail: 'Logged in with ChatGPT'
    }
  }
  return {
    state: 'unknown',
    account: 'unknown',
    error: 'Unrecognized login status output'
  }
}

const CLAUDE_PLAN_LABELS: Record<string, string> = {
  free: 'Free',
  pro: 'Pro',
  max: 'Max',
  team: 'Team',
  enterprise: 'Enterprise'
}

function formatClaudePlan(raw: string): string {
  const key = raw.trim().toLowerCase()
  const known = CLAUDE_PLAN_LABELS[key]
  if (known) return `Claude ${known}`
  const titled = raw
    .trim()
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
  return /^claude\b/i.test(titled) ? titled : `Claude ${titled}`
}

/**
 * Claude `auth status` prints JSON (pretty-printed in practice). Only
 * allowlisted fields survive parsing: `authMethod`, `subscriptionType` /
 * `planTier`, `loginExpiresAt`. `email`, `orgId`, `orgName`,
 * `storedClaudeAiLogin` and every other field are never read.
 */
export function parseClaudeAuthStatus(text: string): CliAuthStatus {
  const trimmed = stripAnsi(text).trim()
  if (!trimmed) return { state: 'unknown', error: 'No status output' }
  let parsed: Record<string, unknown>
  try {
    const value: unknown = JSON.parse(trimmed)
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { state: 'unknown', error: 'Unexpected status payload' }
    }
    parsed = value as Record<string, unknown>
  } catch {
    return { state: 'unknown', error: 'Unparseable status payload' }
  }
  if (parsed['loggedIn'] === false) {
    return { state: 'unauthenticated', account: 'signed-out', detail: 'Not signed in' }
  }
  if (parsed['loggedIn'] !== true) {
    return { state: 'unknown', account: 'unknown', error: 'Login state missing' }
  }

  const authMethod =
    typeof parsed['authMethod'] === 'string' ? sanitizeAuthDetail(parsed['authMethod']) : undefined
  const account: CliAccount = authMethod && /api[ -]?key/i.test(authMethod) ? 'api-key' : 'chatgpt'
  const rawPlan =
    typeof parsed['subscriptionType'] === 'string'
      ? parsed['subscriptionType']
      : typeof parsed['planTier'] === 'string'
        ? parsed['planTier']
        : undefined
  const planSlug = rawPlan ? sanitizeAuthDetail(rawPlan) : undefined
  const plan = planSlug ? formatClaudePlan(planSlug) : undefined
  let expiresAt: string | undefined
  if (typeof parsed['loginExpiresAt'] === 'string') {
    const time = Date.parse(parsed['loginExpiresAt'])
    if (Number.isFinite(time)) expiresAt = new Date(time).toISOString()
  }
  const detail = [plan, authMethod].filter(Boolean).join(' · ') || 'Signed in'
  return { state: 'authenticated', account, method: authMethod, plan, expiresAt, detail }
}

/**
 * Antigravity contract: exit 0 = signed in, exit 1 = not signed in; a
 * "not signed in" line overrides. The account email in the output is
 * discarded immediately; only the parenthesized method (Google OAuth) is kept.
 */
export function parseAntigravityAuthStatus(exitCode: number | null, text: string): CliAuthStatus {
  if (/not signed in/i.test(text)) {
    return { state: 'unauthenticated', account: 'signed-out', detail: 'Not signed in' }
  }
  if (exitCode === 1) {
    return { state: 'unauthenticated', account: 'signed-out', detail: 'Not signed in' }
  }
  if (exitCode === 0) {
    const methodMatch = /\(([^)\n]+)\)/.exec(text)
    const method = methodMatch?.[1] ? sanitizeAuthDetail(methodMatch[1]) : undefined
    // Antigravity is subscription-only (Google OAuth sign-in); map its
    // subscription login to the generic "chatgpt" category.
    return method
      ? { state: 'authenticated', account: 'chatgpt', method, detail: method }
      : { state: 'authenticated', account: 'chatgpt', detail: 'Signed in' }
  }
  return {
    state: 'unknown',
    account: 'unknown',
    error: exitCode === null ? 'Status command did not finish' : `Unexpected exit code ${exitCode}`
  }
}

/** `opencode auth list --format json`: who is signed in to, by service name; the account labels in it are dropped. */
export function parseOpencodeAuthStatus(stdout: string): CliAuthStatus {
  let listed: unknown
  try {
    listed = JSON.parse(stdout)
  } catch {
    // Before OpenCode 2 there was no JSON list.
    return { state: 'unknown', account: 'unknown', error: 'Login state missing' }
  }
  if (!Array.isArray(listed)) return { state: 'unknown', account: 'unknown', error: 'Login state missing' }
  const names = listed
    .filter((one: { connections?: unknown } | null) => Array.isArray(one?.connections) && one.connections.length > 0)
    .map((one: { name?: unknown }) => (typeof one.name === 'string' ? sanitizeAuthDetail(one.name) : undefined))
    .filter((name): name is string => Boolean(name))
  if (names.length === 0) return { state: 'unauthenticated', account: 'signed-out', detail: 'Not signed in' }
  return { state: 'authenticated', account: 'chatgpt', method: 'opencode', detail: names.slice(0, 4).join(', ') }
}

/** Devin and Kiro say it in words, with the person's name and address after it: only whether is read. */
export function parsePlainAuthStatus(text: string): CliAuthStatus {
  if (/\bnot (?:logged|signed) in\b/i.test(text)) return { state: 'unauthenticated', account: 'signed-out', detail: 'Not signed in' }
  if (/\b(?:logged|signed) in\b/i.test(text)) return { state: 'authenticated', account: 'chatgpt', detail: 'Signed in' }
  return { state: 'unknown', account: 'unknown', error: 'Unrecognized login status output' }
}

/**
 * Detect subscription login state via the CLI's official status command.
 * Runs through runCli, so BYOK keys are sanitized from the child env exactly
 * like planning runs. Never reads credential files and never throws.
 */
export async function checkCliAuthStatus(
  providerId: CliProviderId,
  binary: string,
  timeoutMs = 5000
): Promise<CliAuthStatus> {
  const args = CLI_AUTH_STATUS_COMMANDS[providerId]
  if (!args) return { state: 'unknown', error: 'Unknown CLI provider' }
  const result = await runCli({ binary, args: [...args], timeoutMs })
  if (result.errorMessage) {
    return {
      state: 'unknown',
      error: redactCliOutput(result.errorMessage, 160) || 'CLI could not start'
    }
  }
  if (result.timedOut) return { state: 'unknown', error: `Timed out after ${timeoutMs}ms` }
  if (result.aborted) return { state: 'unknown', error: 'Probe was cancelled' }

  if (providerId === 'cli-antigravity') {
    const text = `${result.stdout}\n${result.stderr}`.trim()
    return parseAntigravityAuthStatus(result.code, text)
  }
  if (providerId === 'cli-opencode') return parseOpencodeAuthStatus(stripAnsi(result.stdout).trim())
  if (providerId === 'cli-devin' || providerId === 'cli-kiro') return parsePlainAuthStatus(stripAnsi(`${result.stdout}\n${result.stderr}`))
  if (providerId === 'cli-codex') {
    const text = `${result.stdout}\n${result.stderr}`.trim()
    if (!text) {
      return {
        state: 'unknown',
        error: result.code === 0 ? 'No status output' : `Exited with code ${result.code ?? 'unknown'}`
      }
    }
    return parseCodexAuthStatus(text)
  }
  // claude: stdout carries the JSON payload; stderr is only used if stdout is empty.
  const claudeText = stripAnsi(result.stdout).trim() || stripAnsi(result.stderr).trim()
  if (!claudeText) {
    return {
      state: 'unknown',
      error: result.code === 0 ? 'No status output' : `Exited with code ${result.code ?? 'unknown'}`
    }
  }
  return parseClaudeAuthStatus(claudeText)
}

/**
 * Full CLI health: binary presence/version + auth state. Auth runs only
 * when the binary exists; failure to determine auth is 'unknown', never a
 * fabricated 'authenticated'.
 */
export async function checkCliHealth(
  providerId: CliProviderId,
  binary: string,
  timeoutMs = 5000
): Promise<{
  available: boolean
  version?: string
  versionRaw?: string
  parsedVersion?: [number, number, number]
  auth: CliAuthStatus
  error?: string
  errorCode?: CliBinaryErrorCode
}> {
  const present = await checkCliBinary(binary, ['--version'], timeoutMs)
  if (!present.available) {
    return {
      available: false,
      error: present.error,
      errorCode: present.errorCode,
      auth: { state: 'unknown' }
    }
  }
  const auth = await checkCliAuthStatus(providerId, binary, timeoutMs)
  return {
    available: true,
    version: present.version,
    versionRaw: present.versionRaw,
    parsedVersion: present.parsedVersion,
    auth
  }
}
