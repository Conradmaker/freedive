// Warm-spare concept follows Altitude `CLIModels.swift` (`Pool`/`Spare`),
// reimplemented from scratch for Freedive's one-shot CLI bridge.
import {
  buildCliProcessKey,
  createCliProcess,
  type CliProcess,
  type CliProcessOptions,
  type CliRunOptions,
  type CliRunResult
} from './cli-runner'

/**
 * Idle lifetime of the warm CLI spare. Mirrors Altitude's 60s drain: the
 * process is pre-started to hide CLI startup, but nothing lingers after a
 * minute without requests.
 */
export const CLI_POOL_IDLE_TIMEOUT_MS = 60_000

interface SpareEntry {
  key: string
  process: CliProcess
  idleTimer: ReturnType<typeof setTimeout>
}

export interface CliPoolOptions {
  idleTimeoutMs?: number
}

/**
 * Keeps at most one pre-started CLI process waiting for its single stdin
 * payload. Freedive's CLI bridge is one process per plan (`stream-json`
 * input is closed after one user message), so a warm spare hides process
 * startup without reusing a process across turns or sessions.
 */
export class CliPool {
  private spare: SpareEntry | undefined
  private readonly idleTimeoutMs: number

  constructor(options: CliPoolOptions = {}) {
    this.idleTimeoutMs = options.idleTimeoutMs ?? CLI_POOL_IDLE_TIMEOUT_MS
  }

  /**
   * Run one CLI request with the warm spare for the exact launch key when it
   * is still alive; otherwise spawn a fresh process (no spare, dead spare, or
   * key mismatch). A replacement spare is started for the next request.
   */
  run(options: CliRunOptions): Promise<CliRunResult> {
    const key = buildCliProcessKey(options)
    const existing = this.takeSpare()
    let process: CliProcess | undefined
    if (existing) {
      if (existing.key === key && existing.process.isAlive() && existing.process.canAcceptInput()) {
        process = existing.process
      } else {
        existing.process.kill()
      }
    }
    if (!process) process = createCliProcess(options)
    if (process.isAlive()) this.startSpare(options, key)
    return process.run({
      stdin: options.stdin,
      timeoutMs: options.timeoutMs,
      signal: options.signal,
      timeoutKillSignal: options.timeoutKillSignal,
      onStdout: options.onStdout
    })
  }

  /** Start a spare now if none is warming for this launch key. */
  prewarm(options: CliProcessOptions): void {
    const key = buildCliProcessKey(options)
    if (this.spare && this.spare.key === key && this.spare.process.isAlive()) return
    this.dropSpare(true)
    this.startSpare(options, key)
  }

  /** Kill the warming spare and clear its idle timer. Safe to call twice. */
  drain(): void {
    this.dropSpare(true)
  }

  /** Number of live warming spares (0 or 1); diagnostics and tests. */
  get size(): number {
    return this.spare && this.spare.process.isAlive() ? 1 : 0
  }

  private takeSpare(): SpareEntry | undefined {
    const entry = this.spare
    this.spare = undefined
    if (entry) clearTimeout(entry.idleTimer)
    return entry
  }

  private dropSpare(kill: boolean): void {
    const entry = this.takeSpare()
    if (kill && entry) entry.process.kill()
  }

  private startSpare(options: CliProcessOptions, key: string): void {
    const process = createCliProcess(options)
    if (!process.isAlive()) return
    process.unref()
    const idleTimer = setTimeout(() => {
      if (this.spare?.process !== process) return
      this.spare = undefined
      process.kill()
    }, this.idleTimeoutMs)
    ;(idleTimer as { unref?: () => void }).unref?.()
    this.spare = { key, process, idleTimer }
  }
}

const defaultCliPool = new CliPool()

/** Run a CLI request using the shared warm spare pool (Claude CLI). */
export function runPooledCli(options: CliRunOptions): Promise<CliRunResult> {
  return defaultCliPool.run(options)
}

/** Start the shared warm spare for the next request, if none is warming. */
export function prewarmCli(options: CliProcessOptions): void {
  defaultCliPool.prewarm(options)
}

/**
 * Kill the shared warm spare and clear its timer. Call on app quit and
 * provider dispose (wiring is handed off in `tasks/TASK-36/report.md`).
 */
export function drainCliPool(): void {
  defaultCliPool.drain()
}
