import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  checkCliAuthStatus,
  parseOpencodeAuthStatus,
  parsePlainAuthStatus,
  parseAntigravityAuthStatus,
  parseClaudeAuthStatus,
  parseCodexAuthStatus,
  redactCliOutput,
  sanitizeAuthDetail
} from '../../src/main/providers/cli/cli-runner'

const tempDirs: string[] = []

function writeCli(name: string, body: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-auth-test-'))
  tempDirs.push(dir)
  if (process.platform === 'win32') {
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

const FAKE_PII_EMAIL = 'jane.doe@example.com'
const FAKE_ORG_ID = 'org-1234567890abcdef'
const FAKE_ORG_NAME = 'Acme Secret Org'

describe('auth status parsing (pure)', () => {
  it('parses codex status text and never trusts exit codes in the parser', () => {
    expect(parseCodexAuthStatus('Logged in using ChatGPT')).toEqual({
      state: 'authenticated',
      account: 'chatgpt',
      method: 'ChatGPT',
      detail: 'Logged in with ChatGPT'
    })
    expect(parseCodexAuthStatus('Logged in using an API key')).toEqual({
      state: 'authenticated',
      account: 'api-key',
      method: 'API key',
      detail: 'Logged in with API key'
    })
    expect(parseCodexAuthStatus('Not logged in. Please run codex login.')).toEqual({
      state: 'unauthenticated',
      account: 'signed-out',
      detail: 'Not signed in'
    })
    expect(parseCodexAuthStatus('something unexpected')).toMatchObject({
      state: 'unknown',
      account: 'unknown'
    })
  })

  it('parses claude JSON with allowlisted fields only (no PII)', () => {
    const payload = JSON.stringify(
      {
        loggedIn: true,
        authMethod: 'claude.ai',
        apiProvider: 'firstParty',
        loginExpiresAt: '2026-12-26T16:04:42.422Z',
        email: FAKE_PII_EMAIL,
        orgId: FAKE_ORG_ID,
        orgName: FAKE_ORG_NAME,
        subscriptionType: 'pro',
        storedClaudeAiLogin: true,
        planTier: 'pro'
      },
      null,
      2
    )
    const status = parseClaudeAuthStatus(payload)
    expect(status).toMatchObject({
      state: 'authenticated',
      account: 'chatgpt',
      method: 'claude.ai',
      plan: 'Claude Pro',
      detail: 'Claude Pro · claude.ai',
      expiresAt: '2026-12-26T16:04:42.422Z'
    })
    const serialized = JSON.stringify(status)
    expect(serialized).not.toContain(FAKE_PII_EMAIL)
    expect(serialized).not.toContain(FAKE_ORG_ID)
    expect(serialized).not.toContain(FAKE_ORG_NAME)
    expect(serialized).not.toContain('storedClaudeAiLogin')
  })

  it('handles claude logged-out, broken JSON and missing fields as unknown, not heuristics', () => {
    expect(parseClaudeAuthStatus(JSON.stringify({ loggedIn: false, authMethod: 'none' }))).toMatchObject({
      state: 'unauthenticated',
      account: 'signed-out'
    })
    expect(parseClaudeAuthStatus('not json at all').state).toBe('unknown')
    expect(parseClaudeAuthStatus('{"loggedIn": true').state).toBe('unknown')
    expect(parseClaudeAuthStatus(JSON.stringify({ authMethod: 'claude.ai' })).state).toBe('unknown')
    // Text heuristics are gone: a "signed in" string inside non-JSON output stays unknown.
    expect(parseClaudeAuthStatus('Signed in successfully').state).toBe('unknown')
    // API-key sign-in is classified separately so the UI can warn.
    expect(
      parseClaudeAuthStatus(JSON.stringify({ loggedIn: true, authMethod: 'api-key' }))
    ).toMatchObject({ state: 'authenticated', account: 'api-key' })
  })

  it('parses antigravity exit contract and keeps only the method, dropping emails', () => {
    const signedIn = parseAntigravityAuthStatus(
      0,
      `Signed in as ${FAKE_PII_EMAIL} (Google OAuth).`
    )
    expect(signedIn).toEqual({
      state: 'authenticated',
      account: 'chatgpt',
      method: 'Google OAuth',
      detail: 'Google OAuth'
    })
    expect(JSON.stringify(signedIn)).not.toContain(FAKE_PII_EMAIL)

    expect(parseAntigravityAuthStatus(1, 'Not signed in.')).toEqual({
      state: 'unauthenticated',
      account: 'signed-out',
      detail: 'Not signed in'
    })
    expect(parseAntigravityAuthStatus(0, 'Not signed in.')).toMatchObject({
      state: 'unauthenticated',
      account: 'signed-out'
    })
    expect(parseAntigravityAuthStatus(2, 'boom').state).toBe('unknown')
    expect(parseAntigravityAuthStatus(null, '')).toMatchObject({ state: 'unknown' })
  })
})

describe('sanitization', () => {
  it('redacts emails, org ids, bearer tokens and API keys', () => {
    const redacted = redactCliOutput(
      `Signed in as ${FAKE_PII_EMAIL} with Bearer abcdef1234567890 org-abcdef123456 sk-ant-abcdefghijklmnop`
    )
    expect(redacted).not.toContain(FAKE_PII_EMAIL)
    expect(redacted).not.toContain('Bearer abcdef1234567890')
    expect(redacted).not.toContain('sk-ant-abcdefghijklmnop')
    expect(redacted).not.toContain('org-abcdef123456')
    expect(redacted).toContain('[redacted]')
  })

  it('sanitizeAuthDetail returns undefined when only redacted material remains', () => {
    expect(sanitizeAuthDetail(`Signed in as ${FAKE_PII_EMAIL}`) ?? '').not.toContain(FAKE_PII_EMAIL)
    expect(sanitizeAuthDetail(FAKE_PII_EMAIL)).toBeUndefined()
    expect(sanitizeAuthDetail('Google OAuth')).toBe('Google OAuth')
  })
})

describe('checkCliAuthStatus (official commands, providerId-keyed)', () => {
  it('runs codex login status and parses logged-in / logged-out regardless of exit code', async () => {
    const loggedIn = writeCli(
      'codex',
      `if (process.argv.slice(2).join(' ') !== 'login status') process.exit(9)
       console.log('Logged in using ChatGPT')`
    )
    expect(await checkCliAuthStatus('cli-codex', loggedIn, 15_000)).toEqual({
      state: 'authenticated',
      account: 'chatgpt',
      method: 'ChatGPT',
      detail: 'Logged in with ChatGPT'
    })

    const loggedOutZero = writeCli('codex', `console.log('Not logged in. Please run codex login.')`)
    expect((await checkCliAuthStatus('cli-codex', loggedOutZero, 15_000)).state).toBe('unauthenticated')

    const loggedOutNonZero = writeCli(
      'codex',
      `console.log('Not logged in. Please run codex login.'); process.exit(1)`
    )
    expect((await checkCliAuthStatus('cli-codex', loggedOutNonZero, 15_000)).state).toBe(
      'unauthenticated'
    )
  })

  it('runs claude auth status, handles pretty JSON and strips PII', async () => {
    const claude = writeCli(
      'claude',
      `if (process.argv.slice(2).join(' ') !== 'auth status') process.exit(9)
       process.stdout.write(JSON.stringify({
         loggedIn: true,
         authMethod: 'claude.ai',
         loginExpiresAt: '2026-12-26T16:04:42.422Z',
         email: '${FAKE_PII_EMAIL}',
         orgId: '${FAKE_ORG_ID}',
         orgName: '${FAKE_ORG_NAME}',
         subscriptionType: 'pro',
         storedClaudeAiLogin: true,
         planTier: 'pro'
       }, null, 2))`
    )
    const status = await checkCliAuthStatus('cli-claude', claude, 15_000)
    expect(status).toMatchObject({
      state: 'authenticated',
      account: 'chatgpt',
      method: 'claude.ai',
      plan: 'Claude Pro',
      detail: 'Claude Pro · claude.ai'
    })
    const serialized = JSON.stringify(status)
    expect(serialized).not.toContain(FAKE_PII_EMAIL)
    expect(serialized).not.toContain(FAKE_ORG_ID)
    expect(serialized).not.toContain(FAKE_ORG_NAME)

    const loggedOut = writeCli(
      'claude',
      `process.stdout.write(JSON.stringify({ loggedIn: false, authMethod: 'none' }, null, 2))`
    )
    expect(await checkCliAuthStatus('cli-claude', loggedOut, 15_000)).toMatchObject({
      state: 'unauthenticated',
      account: 'signed-out'
    })
  })

  it('runs agy login --status, extracts Google OAuth and drops the email', async () => {
    const agy = writeCli(
      'agy',
      `if (process.argv.slice(2).join(' ') !== 'login --status') process.exit(9)
       console.log('Signed in as ${FAKE_PII_EMAIL} (Google OAuth).')`
    )
    const status = await checkCliAuthStatus('cli-antigravity', agy, 15_000)
    expect(status).toEqual({
      state: 'authenticated',
      account: 'chatgpt',
      method: 'Google OAuth',
      detail: 'Google OAuth'
    })
    expect(JSON.stringify(status)).not.toContain(FAKE_PII_EMAIL)

    const signedOut = writeCli(
      'agy',
      `if (process.argv.slice(2).join(' ') !== 'login --status') process.exit(9)
       console.log('Not signed in.'); process.exit(1)`
    )
    expect(await checkCliAuthStatus('cli-antigravity', signedOut, 15_000)).toMatchObject({
      state: 'unauthenticated',
      account: 'signed-out'
    })
  })

  it('keys detection by providerId, not by the executable filename', async () => {
    // A binary with an unrelated filename still uses the Antigravity command.
    const custom = writeCli(
      'totally-custom-tool',
      `if (process.argv.slice(2).join(' ') !== 'login --status') process.exit(9)
       console.log('Signed in as user@example.com (Google OAuth).')`
    )
    const status = await checkCliAuthStatus('cli-antigravity', custom, 15_000)
    expect(status).toMatchObject({ state: 'authenticated', method: 'Google OAuth' })

    // A file literally named "codex" is probed with claude's command when
    // providerId is cli-claude.
    const namedCodex = writeCli(
      'codex',
      `if (process.argv.slice(2).join(' ') !== 'auth status') process.exit(9)
       process.stdout.write(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' }))`
    )
    const claudeStatus = await checkCliAuthStatus('cli-claude', namedCodex, 15_000)
    expect(claudeStatus).toMatchObject({ state: 'authenticated', method: 'claude.ai' })
  })

  it('returns unknown on timeout and missing binaries', async () => {
    const slow = writeCli('codex', 'console.log("Logged in using ChatGPT"); setTimeout(() => {}, 5000)')
    const timedOut = await checkCliAuthStatus('cli-codex', slow, 150)
    expect(timedOut.state).toBe('unknown')
    expect(timedOut.error).toContain('Timed out')

    const missing = await checkCliAuthStatus(
      'cli-claude',
      join(tmpdir(), 'freedive-definitely-missing-binary-xyz'),
      15_000
    )
    expect(missing.state).toBe('unknown')
    expect(missing.error).toBeTruthy()
  })
})

describe('parseOpencodeAuthStatus', () => {
  it('knows signed in, signed out and an older opencode, and keeps no account label', () => {
    const list = JSON.stringify([
      { id: 'opencode', name: 'OpenCode', connections: [{ type: 'credential', id: 'x', label: 'someone@example.com', method: 'oauth' }] },
      { id: 'other', name: 'Other', connections: [] }
    ])
    const status = parseOpencodeAuthStatus(list)
    expect(status).toMatchObject({ state: 'authenticated', detail: 'OpenCode' })
    expect(JSON.stringify(status)).not.toContain('example.com')
    expect(parseOpencodeAuthStatus('[]').state).toBe('unauthenticated')
    expect(parseOpencodeAuthStatus('0 credentials').state).toBe('unknown')
  })
})

describe('parsePlainAuthStatus (Devin, Kiro)', () => {
  it('reads one line of plain text, and keeps nothing of it', () => {
    const signedIn = parsePlainAuthStatus('Logged in as someone@example.com (Team plan)')
    expect(signedIn).toMatchObject({ state: 'authenticated', detail: 'Signed in' })
    expect(JSON.stringify(signedIn)).not.toContain('example.com')
    expect(parsePlainAuthStatus('Not logged in').state).toBe('unauthenticated')
    expect(parsePlainAuthStatus('You are not signed in. Run login first.').state).toBe('unauthenticated')
    expect(parsePlainAuthStatus('command not found').state).toBe('unknown')
  })
})
