import { spawn } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve, win32 } from 'node:path'

/**
 * BYOK credential env vars stripped from subscription CLI child processes
 * (TASK-8, G6). Without this, a user's OpenAI/Anthropic/Gemini BYOK key in
 * the environment silently turns a subscription CLI (codex/claude/agy)
 * into metered API billing — some CLIs prefer env keys over subscription
 * login. Stripping is unconditional for subscription CLIs; passing a key
 * explicitly via `env` does not resurrect it.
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
 * Return a copy of `env` (default process.env) with BYOK credential keys
 * removed. Case-insensitive on Windows-style names; never mutates input.
 */
export function sanitizeCliEnv(env: NodeJS.ProcessEnv | undefined): NodeJS.ProcessEnv {
  const source = env ?? process.env
  const output: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(source)) {
    if (STRIP_ENV_SET.has(key.toUpperCase())) continue
    if (value !== undefined) output[key] = value
  }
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

/**
 * Run an installed CLI binary directly (never through a shell) and collect its
 * output with timeout and abort handling. Used by the subscription CLI bridges.
 */
export function runCli(options: CliRunOptions): Promise<CliRunResult> {
  return new Promise((resolvePromise) => {
    const timeoutMs = options.timeoutMs ?? 60_000
    let child: ReturnType<typeof spawn>
    try {
      const baseEnv = sanitizeCliEnv(options.env)
      const invocation = buildSpawnInvocation(options.binary, options.args, {
        cwd: options.cwd,
        env: baseEnv
      })
      child = spawn(invocation.command, invocation.args, {
        cwd: options.cwd,
        env: { ...baseEnv, ...invocation.env },
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: false,
        windowsHide: true,
        windowsVerbatimArguments: invocation.verbatim
      })
    } catch (error) {
      resolvePromise({
        code: null,
        stdout: '',
        stderr: '',
        timedOut: false,
        aborted: false,
        errorMessage: error instanceof Error ? error.message : String(error)
      })
      return
    }

    let stdout = ''
    let stderr = ''
    let timedOut = false
    let aborted = false
    let settled = false

    const finish = (code: number | null, errorMessage?: string): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', onAbort)
      resolvePromise({ code, stdout, stderr, timedOut, aborted, errorMessage })
    }

    const stopChild = (): void => {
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
      if (!child.killed) child.kill('SIGTERM')
      const killer = setTimeout(() => {
        if (!child.killed) child.kill('SIGKILL')
      }, 2000)
      ;(killer as { unref?: () => void }).unref?.()
    }

    const timer = setTimeout(() => {
      timedOut = true
      stopChild()
    }, timeoutMs)

    const onAbort = (): void => {
      aborted = true
      stopChild()
    }
    if (options.signal) {
      if (options.signal.aborted) onAbort()
      else options.signal.addEventListener('abort', onAbort, { once: true })
    }

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT_BYTES) stdout += chunk.toString('utf8')
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_BYTES) stderr += chunk.toString('utf8')
    })
    child.on('error', (error) => finish(null, error.message))
    child.on('close', (code) => finish(code))

    if (options.stdin !== undefined) {
      try {
        child.stdin?.end(options.stdin)
      } catch {
        // ignore
      }
    } else {
      try {
        child.stdin?.end()
      } catch {
        // ignore
      }
    }
  })
}

/** Quick binary presence check with --version. Never reads credential files. */
export async function checkCliBinary(
  binary: string,
  versionArgs: string[] = ['--version'],
  timeoutMs = 4000
): Promise<{ available: boolean; version?: string; error?: string }> {
  const result = await runCli({ binary, args: versionArgs, timeoutMs })
  if (result.errorMessage) return { available: false, error: result.errorMessage }
  if (result.code !== 0 && !result.stdout.trim()) {
    return { available: false, error: result.stderr.trim() || `exit ${result.code}` }
  }
  const firstLine = (result.stdout || result.stderr).trim().split('\n')[0]?.trim()
  return { available: true, version: firstLine || undefined }
}

// ---------------------------------------------------------------------------
// Subscription auth-state detection (official status commands only)
// ---------------------------------------------------------------------------

export type CliAuthState = 'authenticated' | 'unauthenticated' | 'unknown'

export interface CliAuthStatus {
  state: CliAuthState
  /** CLI-reported label (e.g. account type); never a credential itself. */
  detail?: string
  error?: string
}

type CliAuthKind = 'codex' | 'claude' | 'antigravity'

const AUTH_NOT_LOGGED_IN_PATTERN = /not (?:logged|signed) in|not authenticated|please (?:sign|log) in/i
const AUTH_LOGGED_IN_PATTERN = /logged in|authenticated|signed in/i

/**
 * Official login-status commands per subscription CLI. Only these are ever
 * run for auth detection; credential files are never read (Paseo principle,
 * plan §6.5 rule 1). `agy` has no dedicated status command, so version +
 * a non-error help probe is the honest maximum: state stays 'unknown'.
 */
export const CLI_AUTH_STATUS_COMMANDS: Record<
  CliAuthKind,
  { args: string[]; detect: (text: string) => CliAuthState }
> = {
  codex: {
    args: ['login', 'status'],
    detect: (text) => {
      if (AUTH_NOT_LOGGED_IN_PATTERN.test(text)) return 'unauthenticated'
      if (AUTH_LOGGED_IN_PATTERN.test(text)) return 'authenticated'
      return 'unknown'
    }
  },
  claude: {
    args: ['auth', 'status'],
    detect: (text) => {
      if (/^\s*\{/.test(text)) {
        try {
          const parsed = JSON.parse(text) as Record<string, unknown>
          if (parsed['loggedIn'] === true) return 'authenticated'
          if (parsed['loggedIn'] === false) return 'unauthenticated'
        } catch {
          // fall through to heuristics
        }
      }
      if (AUTH_NOT_LOGGED_IN_PATTERN.test(text)) return 'unauthenticated'
      if (AUTH_LOGGED_IN_PATTERN.test(text)) return 'authenticated'
      return 'unknown'
    }
  },
  antigravity: {
    args: ['--version'],
    detect: () => 'unknown'
  }
}

function detectAuthKind(binary: string): CliAuthKind {
  const base = binary.split(/[\\/]/).pop()?.toLowerCase() ?? ''
  if (base.includes('codex')) return 'codex'
  if (base.includes('claude')) return 'claude'
  if (base.includes('agy') || base.includes('antigravity')) return 'antigravity'
  return 'antigravity'
}

/**
 * Detect subscription login state via the CLI's official status command.
 * Runs through runCli, so BYOK keys are sanitized from the child env exactly
 * like planning runs. Never reads credential files and never throws.
 */
export async function checkCliAuthStatus(
  binary: string,
  timeoutMs = 8000
): Promise<CliAuthStatus> {
  const kind = detectAuthKind(binary)
  const command = CLI_AUTH_STATUS_COMMANDS[kind]
  const result = await runCli({ binary, args: command.args, timeoutMs })
  if (result.errorMessage) return { state: 'unknown', error: result.errorMessage }
  const text = `${result.stdout}\n${result.stderr}`.trim()
  if (!text && result.code !== 0) {
    return { state: 'unknown', error: result.stderr.trim() || `exit ${result.code}` }
  }
  const state = command.detect(text)
  const detail = text.split('\n').map((line) => line.trim()).find(Boolean)
  return { state, detail }
}

/**
 * Full CLI health: binary presence/version + auth state. Auth runs only
 * when the binary exists; failure to determine auth is 'unknown', never a
 * fabricated 'authenticated'.
 */
export async function checkCliHealth(
  binary: string,
  timeoutMs = 8000
): Promise<{ available: boolean; version?: string; auth: CliAuthStatus; error?: string }> {
  const present = await checkCliBinary(binary, ['--version'], timeoutMs)
  if (!present.available) {
    return { available: false, error: present.error, auth: { state: 'unknown' } }
  }
  const auth = await checkCliAuthStatus(binary, timeoutMs)
  return { available: true, version: present.version, auth }
}
