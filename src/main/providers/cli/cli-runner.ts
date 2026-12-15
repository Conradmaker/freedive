import { spawn } from 'node:child_process'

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

const MAX_OUTPUT_BYTES = 2 * 1024 * 1024

/**
 * Run an installed CLI binary directly (never through a shell) and collect its
 * output with timeout and abort handling. Used by the subscription CLI bridges.
 */
export function runCli(options: CliRunOptions): Promise<CliRunResult> {
  return new Promise((resolve) => {
    const timeoutMs = options.timeoutMs ?? 60_000
    let child: ReturnType<typeof spawn>
    try {
      child = spawn(options.binary, options.args, {
        cwd: options.cwd,
        env: options.env ?? process.env,
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: false,
        windowsHide: true
      })
    } catch (error) {
      resolve({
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
      resolve({ code, stdout, stderr, timedOut, aborted, errorMessage })
    }

    const stopChild = (): void => {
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
