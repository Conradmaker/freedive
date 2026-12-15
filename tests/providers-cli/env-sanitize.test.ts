import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  SUBSCRIPTION_CLI_STRIP_ENV_KEYS,
  buildSpawnInvocation,
  checkCliAuthStatus,
  checkCliHealth,
  parseWindowsShim,
  runCli,
  sanitizeCliEnv
} from '../../src/main/providers/cli/cli-runner'

const tempDirs: string[] = []

const onWindows = process.platform === 'win32'

/**
 * Build a fake subscription CLI that `runCli` can actually spawn on this host:
 * - POSIX: an executable `#!/usr/bin/env node` script (direct spawn).
 * - Windows: a `.cjs` plus a `.cmd` shim in the standard npm shape, so
 *   `buildSpawnInvocation` exercises its real shim-resolution path
 *   (parseWindowsShim → node + script) instead of a shell.
 * `body` is JavaScript on both platforms (process.argv-based), so the same
 * scenarios run verbatim on macOS, Linux and Windows CI.
 */
function makeFakeCli(name: string, body: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-cli-test-'))
  tempDirs.push(dir)
  if (onWindows) {
    const js = join(dir, `${name}.cjs`)
    const cmd = join(dir, `${name}.cmd`)
    writeFileSync(js, `${body}\n`, 'utf8')
    writeFileSync(cmd, `@echo off\r\n"${process.execPath}" "%~dp0${name}.cjs" %*\r\n`, 'utf8')
    return cmd
  }
  const path = join(dir, name)
  writeFileSync(path, `#!/usr/bin/env node\n${body}\n`, { mode: 0o755 })
  return path
}

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true })
})

describe('CLI env sanitization', () => {
  it('strips BYOK provider keys and keeps the rest', () => {
    const cleaned = sanitizeCliEnv({
      PATH: '/usr/bin',
      HOME: '/home/user',
      OPENAI_API_KEY: 'sk-openai',
      ANTHROPIC_API_KEY: 'sk-ant',
      GEMINI_API_KEY: 'AIza',
      GOOGLE_API_KEY: 'AIza2',
      GOOGLE_GENERATIVE_AI_API_KEY: 'AIza3',
      OPENROUTER_API_KEY: 'sk-or',
      SOME_OTHER_VAR: 'keep-me'
    })
    expect(cleaned.PATH).toBe('/usr/bin')
    expect(cleaned.SOME_OTHER_VAR).toBe('keep-me')
    for (const key of SUBSCRIPTION_CLI_STRIP_ENV_KEYS.slice(0, 5)) {
      expect(cleaned[key], key).toBeUndefined()
    }
    expect(cleaned['OPENAI_API_KEY']).toBeUndefined()
    expect(cleaned['ANTHROPIC_API_KEY']).toBeUndefined()
    expect(cleaned['GEMINI_API_KEY']).toBeUndefined()
    expect(cleaned['GOOGLE_API_KEY']).toBeUndefined()
    expect(cleaned['GOOGLE_GENERATIVE_AI_API_KEY']).toBeUndefined()
  })

  it('is case-insensitive and does not mutate the input', () => {
    const input = { openai_api_key: 'sk-lower', Path: 'C:\\Windows' }
    const cleaned = sanitizeCliEnv(input)
    expect(cleaned['openai_api_key']).toBeUndefined()
    expect(cleaned.Path).toBe('C:\\Windows')
    expect(input.openai_api_key).toBe('sk-lower')
  })

  it('lists the required keys', () => {
    for (const required of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY']) {
      expect(SUBSCRIPTION_CLI_STRIP_ENV_KEYS).toContain(required)
    }
  })

  it('actually removes keys from a spawned subscription CLI environment', async () => {
    const script = makeFakeCli(
      'fake-cli',
      `for (const [k, v] of Object.entries(process.env).sort()) console.log(k + '=' + v)`
    )
    const previous = {
      OPENAI_API_KEY: process.env['OPENAI_API_KEY'],
      ANTHROPIC_API_KEY: process.env['ANTHROPIC_API_KEY']
    }
    process.env['OPENAI_API_KEY'] = 'sk-should-not-leak'
    process.env['ANTHROPIC_API_KEY'] = 'sk-ant-should-not-leak'
    process.env['FREEDIVE_KEEP_ME'] = 'visible'
    try {
      const result = await runCli({ binary: script, args: [] })
      expect(result.code, result.errorMessage ?? result.stderr).toBe(0)
      expect(result.stdout).not.toContain('sk-should-not-leak')
      expect(result.stdout).not.toContain('sk-ant-should-not-leak')
      expect(result.stdout).toContain('FREEDIVE_KEEP_ME=visible')
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key]
        else process.env[key] = value
      }
      delete process.env['FREEDIVE_KEEP_ME']
    }
  })

  // Windows-only: the fake CLI above is a `.cmd` shim; prove the production
  // runner resolves it to `node + script` (no cmd.exe shell) on win32, so
  // the spawn results above come from the real shim path, not a fallback.
  it.skipIf(!onWindows)(
    'resolves the Windows .cmd shim to node + script without a shell',
    async () => {
      const script = makeFakeCli('shimmed', 'console.log("shimmed-ok")')
      expect(script.endsWith('.cmd')).toBe(true)
      const shim = parseWindowsShim(
        '@echo off\r\n"' + process.execPath.replace(/\\/g, '\\\\') + '" "%~dp0shimmed.cjs" %*\r\n',
        script
      )
      expect(shim?.script).toBeTruthy()
      expect(existsSync(shim!.script!)).toBe(true)

      const invocation = buildSpawnInvocation(script, ['--version'])
      expect(invocation.verbatim).toBe(false)
      expect(invocation.command).toBe(process.execPath)
      expect(invocation.args[0]).toBe(shim!.script)
      expect(invocation.args).toContain('--version')

      const result = await runCli({ binary: script, args: ['--version'] })
      expect(result.code, result.errorMessage ?? result.stderr).toBe(0)
      expect(result.stdout).toContain('shimmed-ok')
    }
  )
})

describe('CLI auth-state detection (official status commands only)', () => {
  it('detects codex login status output', async () => {
    const script = makeFakeCli('codex', 'console.log("Logged in with ChatGPT")')
    const status = await checkCliAuthStatus(script)
    expect(status.state).toBe('authenticated')
  })

  it('detects codex logged-out output', async () => {
    const script = makeFakeCli('codex', 'console.log("Not logged in. Please run codex login.")')
    const status = await checkCliAuthStatus(script)
    expect(status.state).toBe('unauthenticated')
  })

  it('parses claude auth status JSON', async () => {
    const loggedIn = makeFakeCli('claude', 'process.stdout.write(JSON.stringify({ loggedIn: true }))')
    expect((await checkCliAuthStatus(loggedIn)).state).toBe('authenticated')
    const loggedOut = makeFakeCli('claude', 'process.stdout.write(JSON.stringify({ loggedIn: false }))')
    expect((await checkCliAuthStatus(loggedOut)).state).toBe('unauthenticated')
  })

  it('returns unknown (never fabricated) for missing binaries and agy', async () => {
    const missing = await checkCliAuthStatus(join(tmpdir(), 'freedive-definitely-missing-binary-xyz'))
    expect(missing.state).toBe('unknown')
    const agy = makeFakeCli('agy', 'console.log("1.5.2")')
    const status = await checkCliAuthStatus(agy)
    expect(status.state).toBe('unknown')
  })

  it('health check reports availability plus auth', async () => {
    const script = makeFakeCli(
      'codex',
      `if (process.argv.includes('--version')) console.log('codex 1.0'); else console.log('Logged in with ChatGPT')`
    )
    const health = await checkCliHealth(script)
    expect(health.available).toBe(true)
    expect(health.version).toContain('codex')
    expect(health.auth.state).toBe('authenticated')
    const missing = await checkCliHealth(join(tmpdir(), 'freedive-definitely-missing-binary-xyz'))
    expect(missing.available).toBe(false)
    expect(missing.auth.state).toBe('unknown')
  })
})
