import { spawn } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'

export interface CliRunOptions {
  binary: string
  args: string[]
  cwd?: string
  timeoutMs?: number
  signal?: AbortSignal
  stdin?: string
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
}

const MAX_OUTPUT_BYTES = 2 * 1024 * 1024
const WINDOWS_EXECUTABLE_EXTS = '.COM;.EXE;.BAT;.CMD'

/**
 * cmd.exe metacharacters, including quotes. Mirrors cross-spawn's escaping so
 * arguments survive one or two rounds of cmd.exe parsing.
 * https://github.com/moxystudio/node-cross-spawn/blob/master/lib/util/escape.js
 */
const CMD_META_CHARS = /([()\][%!^"`<>&|;, *?])/g

/** Escape one argument for a command line parsed by cmd.exe. */
export function escapeCmdArgument(arg: string, doubleEscapeMetaChars: boolean): string {
  let escaped = `${arg}`
  escaped = escaped.replace(/(?=(\\+?)?)\1"/g, '$1$1\\"')
  escaped = escaped.replace(/(?=(\\+?)?)\1$/, '$1$1')
  escaped = `"${escaped}"`
  escaped = escaped.replace(CMD_META_CHARS, '^$1')
  if (doubleEscapeMetaChars) {
    escaped = escaped.replace(CMD_META_CHARS, '^$1')
  }
  return escaped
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
 * `.cmd` shims, which Node cannot spawn directly without cmd.exe.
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

/**
 * Direct spawn on POSIX. On Windows, resolve `.cmd`/`.bat` shims and run them
 * through cmd.exe /d /s /c with cross-spawn-compatible escaping, because Node
 * refuses to spawn batch files directly (CVE-2024-27980).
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

  const comspec = env.ComSpec ?? env.COMSPEC ?? 'cmd.exe'
  const line = [resolved, ...args]
    .map((part) => escapeCmdArgument(part, true))
    .join(' ')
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
      const invocation = buildSpawnInvocation(options.binary, options.args, {
        cwd: options.cwd,
        env: options.env
      })
      child = spawn(invocation.command, invocation.args, {
        cwd: options.cwd,
        env: options.env ?? process.env,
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
        // cmd.exe /c shims spawn node as a child; kill the whole tree.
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
