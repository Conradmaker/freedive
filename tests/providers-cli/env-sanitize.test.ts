import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  SUBSCRIPTION_CLI_STRIP_ENV_KEYS,
  buildSpawnInvocation,
  checkCliHealth,
  parseWindowsShim,
  runCli,
  sanitizeCliEnv
} from '../../src/main/providers/cli/cli-runner'

const tempDirs: string[] = []

const onWindows = process.platform === 'win32'

/**
 * Build a fake subscription CLI that `runCli` can actually spawn on this host:
 * - POSIX: an executable script with an absolute node shebang (`#!<execPath>`),
 *   so it still runs when the sanitized child PATH omits the node directory.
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
  writeFileSync(path, `#!${process.execPath}\n${body}\n`, { mode: 0o755 })
  return path
}

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true })
})

describe('CLI env sanitization', () => {
  it("keeps a moved Claude sign-in folder and drops an outer Claude Code session's markers (Paseo #12254)", () => {
    const cleaned = sanitizeCliEnv({
      HOME: '/home/user',
      CLAUDE_CONFIG_DIR: '/home/user/.claude-work',
      CLAUDECODE: '1',
      CLAUDE_CODE_ENTRYPOINT: 'cli',
      CLAUDE_CODE_SSE_PORT: '51234'
    })
    expect(cleaned['CLAUDE_CONFIG_DIR']).toBe('/home/user/.claude-work')
    expect(cleaned['CLAUDECODE']).toBeUndefined()
    expect(cleaned['CLAUDE_CODE_ENTRYPOINT']).toBeUndefined()
    expect(cleaned['CLAUDE_CODE_SSE_PORT']).toBeUndefined()
  })

  it('allows only the trimmed allowlist and strips BYOK/arbitrary secrets', () => {
    const cleaned = sanitizeCliEnv({
      PATH: '/usr/bin:/tmp',
      HOME: '/home/user',
      CODEX_HOME: '/home/user/.codex',
      LANG: 'ko_KR.UTF-8',
      LC_ALL: 'ko_KR.UTF-8',
      SSL_CERT_FILE: '/etc/certs.pem',
      HTTP_PROXY: 'http://proxy.local:8080',
      NO_PROXY: 'localhost',
      NODE_EXTRA_CA_CERTS: '/etc/ca.pem',
      OPENAI_API_KEY: 'sk-openai',
      ANTHROPIC_API_KEY: 'sk-ant',
      GEMINI_API_KEY: 'AIza',
      GOOGLE_API_KEY: 'AIza2',
      GOOGLE_GENERATIVE_AI_API_KEY: 'AIza3',
      OPENROUTER_API_KEY: 'sk-or',
      FOO_SECRET: 'super-secret',
      SOME_OTHER_VAR: 'drop-me'
    })
    expect(cleaned['HOME']).toBe('/home/user')
    expect(cleaned['CODEX_HOME']).toBe('/home/user/.codex')
    expect(cleaned['LANG']).toBe('ko_KR.UTF-8')
    expect(cleaned['LC_ALL']).toBe('ko_KR.UTF-8')
    expect(cleaned['SSL_CERT_FILE']).toBe('/etc/certs.pem')
    expect(cleaned['HTTP_PROXY']).toBe('http://proxy.local:8080')
    expect(cleaned['NO_PROXY']).toBe('localhost')
    expect(cleaned['NODE_EXTRA_CA_CERTS']).toBe('/etc/ca.pem')
    expect(cleaned['SOME_OTHER_VAR']).toBeUndefined()
    expect(cleaned['FOO_SECRET']).toBeUndefined()
    for (const key of SUBSCRIPTION_CLI_STRIP_ENV_KEYS.slice(0, 5)) {
      expect(cleaned[key], key).toBeUndefined()
    }
    expect(cleaned['OPENAI_API_KEY']).toBeUndefined()
    expect(cleaned['ANTHROPIC_API_KEY']).toBeUndefined()
    expect(cleaned['GEMINI_API_KEY']).toBeUndefined()
    expect(cleaned['GOOGLE_API_KEY']).toBeUndefined()
    expect(cleaned['GOOGLE_GENERATIVE_AI_API_KEY']).toBeUndefined()
    // PATH is rebuilt from trusted directories only: /tmp is world-writable.
    if (onWindows) {
      expect(cleaned['PATH']).toContain('System32')
      expect(cleaned['PATH']?.split(';')).not.toContain('/tmp')
    } else {
      expect(cleaned['PATH']).toContain('/usr/bin')
      expect(cleaned['PATH']?.split(':')).not.toContain('/tmp')
    }
  })

  it('is case-insensitive and does not mutate the input', () => {
    const input = {
      openai_api_key: 'sk-lower',
      http_proxy: 'http://proxy.local:3128',
      home: '/home/user'
    }
    const cleaned = sanitizeCliEnv(input)
    expect(cleaned['openai_api_key']).toBeUndefined()
    expect(cleaned['http_proxy']).toBe('http://proxy.local:3128')
    expect(cleaned['home']).toBe('/home/user')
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
      ANTHROPIC_API_KEY: process.env['ANTHROPIC_API_KEY'],
      TERM: process.env['TERM']
    }
    process.env['OPENAI_API_KEY'] = 'sk-should-not-leak'
    process.env['ANTHROPIC_API_KEY'] = 'sk-ant-should-not-leak'
    process.env['FREEDIVE_KEEP_ME'] = 'visible'
    process.env['TERM'] = 'freedive-test-term'
    try {
      const result = await runCli({ binary: script, args: [] })
      expect(result.code, result.errorMessage ?? result.stderr).toBe(0)
      expect(result.stdout).not.toContain('sk-should-not-leak')
      expect(result.stdout).not.toContain('sk-ant-should-not-leak')
      expect(result.stdout).not.toContain('FREEDIVE_KEEP_ME')
      expect(result.stdout).toContain('TERM=freedive-test-term')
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

describe('CLI health check', () => {
  it('reports availability, normalized version and auth', async () => {
    const script = makeFakeCli(
      'codex',
      `if (process.argv.includes('--version')) console.log('codex-cli 1.2.3'); else console.log('Logged in using ChatGPT')`
    )
    const health = await checkCliHealth('cli-codex', script, 15_000)
    expect(health.available).toBe(true)
    expect(health.version).toBe('1.2.3')
    expect(health.versionRaw).toBe('codex-cli 1.2.3')
    expect(health.parsedVersion).toEqual([1, 2, 3])
    expect(health.auth.state).toBe('authenticated')
    const missing = await checkCliHealth(
      'cli-codex',
      join(tmpdir(), 'freedive-definitely-missing-binary-xyz')
    )
    expect(missing.available).toBe(false)
    expect(missing.errorCode).toBe('missing')
    expect(missing.auth.state).toBe('unknown')
  })
})
