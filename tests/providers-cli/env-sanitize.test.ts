import { mkdtempSync, rmSync, writeFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  SUBSCRIPTION_CLI_STRIP_ENV_KEYS,
  checkCliAuthStatus,
  checkCliHealth,
  sanitizeCliEnv
} from '../../src/main/providers/cli/cli-runner'

const tempDirs: string[] = []

function makeExecutable(name: string, body: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-cli-test-'))
  tempDirs.push(dir)
  const path = join(dir, name)
  writeFileSync(path, `#!/bin/sh\n${body}\n`, { mode: 0o755 })
  chmodSync(path, 0o755)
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
    const script = makeExecutable('fake-cli', 'env | sort')
    const { runCli } = await import('../../src/main/providers/cli/cli-runner')
    const previous = {
      OPENAI_API_KEY: process.env['OPENAI_API_KEY'],
      ANTHROPIC_API_KEY: process.env['ANTHROPIC_API_KEY']
    }
    process.env['OPENAI_API_KEY'] = 'sk-should-not-leak'
    process.env['ANTHROPIC_API_KEY'] = 'sk-ant-should-not-leak'
    process.env['FREEDIVE_KEEP_ME'] = 'visible'
    try {
      const result = await runCli({ binary: script, args: [] })
      expect(result.code).toBe(0)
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
})

describe('CLI auth-state detection (official status commands only)', () => {
  it('detects codex login status output', async () => {
    const script = makeExecutable('codex', 'echo "Logged in with ChatGPT"')
    const status = await checkCliAuthStatus(script)
    expect(status.state).toBe('authenticated')
  })

  it('detects codex logged-out output', async () => {
    const script = makeExecutable('codex', 'echo "Not logged in. Please run codex login."')
    const status = await checkCliAuthStatus(script)
    expect(status.state).toBe('unauthenticated')
  })

  it('parses claude auth status JSON', async () => {
    const loggedIn = makeExecutable('claude', `printf '{"loggedIn": true}'`)
    expect((await checkCliAuthStatus(loggedIn)).state).toBe('authenticated')
    const loggedOut = makeExecutable('claude', `printf '{"loggedIn": false}'`)
    expect((await checkCliAuthStatus(loggedOut)).state).toBe('unauthenticated')
  })

  it('returns unknown (never fabricated) for missing binaries and agy', async () => {
    const missing = await checkCliAuthStatus('/definitely/not/a/real/binary-xyz')
    expect(missing.state).toBe('unknown')
    const agy = makeExecutable('agy', 'echo "1.5.2"')
    const status = await checkCliAuthStatus(agy)
    expect(status.state).toBe('unknown')
  })

  it('health check reports availability plus auth', async () => {
    const script = makeExecutable('codex', 'if [ "$1" = "--version" ]; then echo "codex 1.0"; else echo "Logged in with ChatGPT"; fi')
    const health = await checkCliHealth(script)
    expect(health.available).toBe(true)
    expect(health.version).toContain('codex')
    expect(health.auth.state).toBe('authenticated')
    const missing = await checkCliHealth('/definitely/not/a/real/binary-xyz')
    expect(missing.available).toBe(false)
    expect(missing.auth.state).toBe('unknown')
  })
})
