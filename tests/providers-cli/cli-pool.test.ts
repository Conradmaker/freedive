import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  CLI_POOL_IDLE_TIMEOUT_MS,
  CliPool,
  drainCliPool
} from '../../src/main/providers/cli/cli-pool'
import { buildCliProcessKey } from '../../src/main/providers/cli/cli-runner'

const tmp = mkdtempSync(join(tmpdir(), 'freedive-cli-pool-test-'))
const onWindows = process.platform === 'win32'

afterAll(() => {
  drainCliPool()
  rmSync(tmp, { recursive: true, force: true })
})

function makeScript(name: string, body: string): string {
  if (onWindows) {
    const js = join(tmp, `${name}.cjs`)
    const cmd = join(tmp, `${name}.cmd`)
    writeFileSync(js, `${body}\n`, 'utf8')
    writeFileSync(cmd, `@echo off\r\n"${process.execPath}" "%~dp0${name}.cjs" %*\r\n`, 'utf8')
    return cmd
  }
  const path = join(tmp, name)
  writeFileSync(path, `#!${process.execPath}\n${body}\n`, { mode: 0o755 })
  chmodSync(path, 0o755)
  return path
}

/**
 * Fake CLI that answers one stdin payload with its pid and input, while
 * recording start/term/idle-exit markers. `--idle-exit <ms>` makes an unused
 * spare exit on its own, like a CLI that gives up waiting for input.
 */
const WARM_SCRIPT = `const fs = require('node:fs')
const args = process.argv.slice(2)
const log = args[args.indexOf('--log') + 1]
const idleIndex = args.indexOf('--idle-exit')
const idleMs = idleIndex >= 0 ? Number(args[idleIndex + 1]) : 0
const record = (line) => { try { fs.appendFileSync(log, line + '\\n') } catch {} }
record('start ' + process.pid)
process.on('SIGTERM', () => { record('term ' + process.pid); process.exit(0) })
let data = ''
let idleTimer
if (idleMs > 0) {
  idleTimer = setTimeout(() => { record('idle-exit ' + process.pid); process.exit(0) }, idleMs)
}
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => {
  if (idleTimer) { clearTimeout(idleTimer); idleTimer = undefined }
  data += chunk
})
process.stdin.on('end', () => {
  if (idleTimer) clearTimeout(idleTimer)
  process.stdout.write(JSON.stringify({ pid: process.pid, input: data }) + '\\n')
})`

const HANG_SCRIPT = `const fs = require('node:fs')
const args = process.argv.slice(2)
const log = args[args.indexOf('--log') + 1]
fs.appendFileSync(log, 'start ' + process.pid + '\\n')
process.stdout.write('pid ' + process.pid + '\\n')
setInterval(() => {}, 1000)`

function readLog(path: string): string[] {
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split(/\r?\n/).filter(Boolean)
}

function pidsWithPrefix(path: string, prefix: string): number[] {
  return readLog(path)
    .filter((line) => line.startsWith(`${prefix} `))
    .map((line) => Number(line.slice(prefix.length + 1)))
}

async function waitFor(condition: () => boolean, timeoutMs = 4000): Promise<void> {
  const started = Date.now()
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error('timed out waiting for condition')
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

async function waitForDead(pid: number, timeoutMs = 4000): Promise<void> {
  await waitFor(() => !isPidAlive(pid), timeoutMs)
}

interface WarmResult {
  pid: number
  input: string
}

describe('cli pool launch keys', () => {
  it('keys by executable, args, cwd and sanitized env only', () => {
    const base = {
      binary: process.execPath,
      args: ['-e', '1'],
      cwd: tmp,
      env: { ...process.env, LANG: 'en_US.UTF-8' }
    }
    expect(buildCliProcessKey(base)).toBe(buildCliProcessKey({ ...base, env: { ...base.env } }))
    expect(buildCliProcessKey(base)).not.toBe(buildCliProcessKey({ ...base, args: ['-e', '2'] }))
    expect(buildCliProcessKey(base)).not.toBe(buildCliProcessKey({ ...base, cwd: join(tmp, 'nested') }))
    expect(buildCliProcessKey(base)).not.toBe(
      buildCliProcessKey({ ...base, env: { ...base.env, LANG: 'ko_KR.UTF-8' } })
    )
    // BYOK keys are stripped before keying, so they cannot split warm reuse.
    expect(buildCliProcessKey(base)).toBe(
      buildCliProcessKey({ ...base, env: { ...base.env, OPENAI_API_KEY: 'sk-secret' } })
    )
    expect(buildCliProcessKey(base)).toBe(
      buildCliProcessKey({ ...base, env: { ...base.env, ANTHROPIC_API_KEY: 'sk-ant-secret' } })
    )
  })
})

describe('cli warm pool', () => {
  it('drains the spare after 60s by default', () => {
    expect(CLI_POOL_IDLE_TIMEOUT_MS).toBe(60_000)
  })

  it('reuses the warm spare and refills it for the next request', async () => {
    const log = join(tmp, 'reuse.log')
    const script = makeScript('warm-reuse', WARM_SCRIPT)
    const options = { binary: script, args: ['--log', log], timeoutMs: 10_000 }
    const pool = new CliPool({ idleTimeoutMs: 5000 })
    try {
      const first = await pool.run({ ...options, stdin: 'first' })
      expect(first).toMatchObject({ code: 0, timedOut: false, aborted: false })
      const firstResult = JSON.parse(first.stdout) as WarmResult
      expect(firstResult.input).toBe('first')

      await waitFor(() => new Set(pidsWithPrefix(log, 'start')).size >= 2)
      const sparePid = pidsWithPrefix(log, 'start').find((pid) => pid !== firstResult.pid)
      expect(sparePid).toBeDefined()

      const second = await pool.run({ ...options, stdin: 'second' })
      const secondResult = JSON.parse(second.stdout) as WarmResult
      expect(secondResult).toEqual({ pid: sparePid, input: 'second' })

      await waitFor(() => new Set(pidsWithPrefix(log, 'start')).size >= 3)
      expect(pool.size).toBe(1)
    } finally {
      pool.drain()
    }
  })

  it('kills a spare with a different launch key and spawns fresh', async () => {
    const log = join(tmp, 'mismatch.log')
    const script = makeScript('warm-mismatch', WARM_SCRIPT)
    const pool = new CliPool({ idleTimeoutMs: 5000 })
    try {
      const first = await pool.run({
        binary: script,
        args: ['--log', log, '--tag', 'a'],
        stdin: 'a',
        timeoutMs: 10_000
      })
      const firstPid = (JSON.parse(first.stdout) as WarmResult).pid
      await waitFor(() => pidsWithPrefix(log, 'start').some((pid) => pid !== firstPid))
      const sparePid = pidsWithPrefix(log, 'start').find((pid) => pid !== firstPid)
      expect(sparePid).toBeDefined()

      const second = await pool.run({
        binary: script,
        args: ['--log', log, '--tag', 'b'],
        stdin: 'b',
        timeoutMs: 10_000
      })
      const secondPid = (JSON.parse(second.stdout) as WarmResult).pid
      expect(secondPid).not.toBe(firstPid)
      expect(secondPid).not.toBe(sparePid)
      await waitForDead(sparePid ?? -1)
    } finally {
      pool.drain()
    }
  })

  it('drains the idle spare after idleTimeoutMs', async () => {
    const log = join(tmp, 'idle.log')
    const script = makeScript('warm-idle', WARM_SCRIPT)
    // Long enough for the spare to boot even under a loaded test runner, then
    // short enough to drain in-test.
    const pool = new CliPool({ idleTimeoutMs: 2500 })
    try {
      const first = await pool.run({ binary: script, args: ['--log', log], stdin: 'x', timeoutMs: 10_000 })
      const firstPid = (JSON.parse(first.stdout) as WarmResult).pid
      await waitFor(() => pidsWithPrefix(log, 'start').some((pid) => pid !== firstPid), 8000)
      const sparePid = pidsWithPrefix(log, 'start').find((pid) => pid !== firstPid)
      expect(sparePid).toBeDefined()
      await waitForDead(sparePid ?? -1, 8000)
      await waitFor(() => pool.size === 0, 8000)
    } finally {
      pool.drain()
    }
  })

  it('falls back to a fresh spawn when the warm spare exited while idle', async () => {
    const log = join(tmp, 'dead-spare.log')
    const script = makeScript('warm-dead-spare', WARM_SCRIPT)
    const options = {
      binary: script,
      args: ['--log', log, '--idle-exit', '600'],
      timeoutMs: 10_000
    }
    const pool = new CliPool({ idleTimeoutMs: 5000 })
    try {
      const first = await pool.run({ ...options, stdin: 'first' })
      const firstPid = (JSON.parse(first.stdout) as WarmResult).pid
      await waitFor(() => pidsWithPrefix(log, 'idle-exit').length >= 1, 5000)
      const deadPid = pidsWithPrefix(log, 'idle-exit')[0]
      expect(deadPid).not.toBe(firstPid)
      await waitForDead(deadPid ?? -1)
      await waitFor(() => pool.size === 0)

      const second = await pool.run({ ...options, stdin: 'second' })
      const secondResult = JSON.parse(second.stdout) as WarmResult
      expect(secondResult.input).toBe('second')
      expect(secondResult.pid).not.toBe(deadPid)
    } finally {
      pool.drain()
    }
  })

  it('kills an aborted request process', async () => {
    const log = join(tmp, 'abort.log')
    const script = makeScript('warm-abort', HANG_SCRIPT)
    const pool = new CliPool({ idleTimeoutMs: 5000 })
    const controller = new AbortController()
    try {
      const pending = pool.run({
        binary: script,
        args: ['--log', log],
        stdin: 'never',
        timeoutMs: 10_000,
        signal: controller.signal
      })
      await waitFor(() => new Set(pidsWithPrefix(log, 'start')).size >= 2)
      const startedPids = [...new Set(pidsWithPrefix(log, 'start'))]
      controller.abort()
      const result = await pending
      expect(result.aborted).toBe(true)
      await waitFor(() => startedPids.some((pid) => !isPidAlive(pid)))
      // The aborted request process died while the warm spare stayed alive.
      expect(pool.size).toBe(1)
    } finally {
      pool.drain()
    }
  })
})
