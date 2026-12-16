import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { checkCliBinary } from '../../src/main/providers/cli/cli-runner'
import {
  pathSearchDirs,
  resolveCliExecutable
} from '../../src/main/providers/cli/executable-resolution'

const tempDirs: string[] = []
const onWindows = process.platform === 'win32'

/** Windows PATHEXT candidates may report upper-case extensions (codex.CMD). */
function normPath(value: string): string {
  return onWindows ? value.toLowerCase() : value
}

function tempDir(root = tmpdir()): string {
  const dir = mkdtempSync(join(root, 'freedive-exec-test-'))
  tempDirs.push(dir)
  return dir
}

/** Create an executable fake CLI script (POSIX + Windows shim). */
function writeCli(dir: string, name: string, body: string, mode = 0o755): string {
  if (process.platform === 'win32') {
    const js = join(dir, `${name}.cjs`)
    const cmd = join(dir, `${name}.cmd`)
    writeFileSync(js, `${body}\n`, 'utf8')
    writeFileSync(cmd, `@echo off\r\n"${process.execPath}" "%~dp0${name}.cjs" %*\r\n`, 'utf8')
    return cmd
  }
  const path = join(dir, name)
  writeFileSync(path, `#!${process.execPath}\n${body}\n`, { mode })
  return path
}

function basePath(...dirs: string[]): string {
  // Keep the host's real CLI directories (/usr/local/bin, ~/.local/bin) out of
  // the test PATH so candidates come only from the temp dirs.
  const systemDirs = process.platform === 'win32' ? [] : ['/usr/bin', '/bin']
  return [...dirs, ...systemDirs].join(delimiter)
}

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true })
})

describe('resolveCliExecutable', () => {
  it('finds the CLI on PATH with an absolute path and parsed semver', async () => {
    const binDir = tempDir()
    const script = writeCli(binDir, 'codex', 'console.log("codex-cli 0.172.0")')
    const env = { PATH: basePath(binDir) }
    const result = await resolveCliExecutable({
      providerId: 'cli-codex',
      env,
      candidateDirs: [binDir],
      loginShellAddedDirs: [],
      loginShellPath: '',
      probeTimeoutMs: 15_000
    })
    expect(result.ok).toBe(true)
    expect(normPath(result.path ?? '')).toBe(normPath(script))
    expect(result.version).toBe('0.172.0')
    expect(result.parsedVersion).toEqual([0, 172, 0])
    expect(result.source).toBe('path')
    expect(result.searchedDirs).toEqual([binDir])
    expect(
      result.candidates.map((candidate) => ({ ...candidate, path: normPath(candidate.path) }))
    ).toEqual([
      { path: normPath(script), ok: true, version: '0.172.0', parsedVersion: [0, 172, 0] }
    ])
  })

  it('prefers an explicit configured path over PATH and works without PATH dirs', async () => {
    const customDir = tempDir()
    const custom = writeCli(customDir, 'my-claude', 'console.log("2.1.332 (Claude Code)")')
    const env = { PATH: basePath() }
    const result = await resolveCliExecutable({
      providerId: 'cli-claude',
      configuredPath: custom,
      env,
      loginShellAddedDirs: [],
      loginShellPath: '',
      probeTimeoutMs: 15_000
    })
    expect(result.ok).toBe(true)
    expect(result.path).toBe(custom)
    expect(result.version).toBe('2.1.332')
    expect(result.source).toBe('configured')
    expect(result.searchedDirs).toEqual([customDir])
  })

  it('reports a missing configured literal path as missing', async () => {
    const dir = tempDir()
    const missing = join(dir, 'does-not-exist')
    const result = await resolveCliExecutable({
      providerId: 'cli-claude',
      configuredPath: missing,
      env: { PATH: basePath() },
      loginShellAddedDirs: [],
      loginShellPath: '',
      probeTimeoutMs: 15_000
    })
    expect(result.ok).toBe(false)
    expect(result.source).toBe('missing')
    expect(result.errorCode).toBe('missing')
    expect(result.foundButFailed).toBe(false)
    expect(result.detail).toContain(missing)
    expect(result.candidates).toEqual([
      { path: missing, ok: false, errorCode: 'missing', error: 'File does not exist' }
    ])
  })

  it('excludes a shim outside PATHEXT on Windows and flags a missing execute bit on POSIX', async () => {
    const binDir = tempDir()
    const script = writeCli(binDir, 'claude', 'console.log("2.1.300")', 0o644)
    const options = {
      providerId: 'cli-claude' as const,
      candidateDirs: [binDir],
      loginShellAddedDirs: [],
      loginShellPath: '',
      probeTimeoutMs: 15_000
    }
    const result = await resolveCliExecutable({
      ...options,
      env: { PATH: basePath(binDir), PATHEXT: '.EXE' }
    })
    expect(result.ok).toBe(false)
    if (onWindows) {
      expect(result.foundButFailed).toBe(false)
      expect(result.errorCode).toBe('missing')
      expect(result.searchedDirs).toEqual([binDir])
      expect(result.candidates).toEqual([])
      expect(result.detail).toContain('not found on PATH')
      const allowed = await resolveCliExecutable({
        ...options,
        env: { PATH: basePath(binDir), PATHEXT: '.EXE;.CMD' }
      })
      expect(normPath(allowed.path ?? '')).toBe(normPath(script))
      expect(allowed).toMatchObject({ ok: true, version: '2.1.300', source: 'path' })
      return
    }
    expect(result.foundButFailed).toBe(true)
    expect(result.errorCode).toBe('not-executable')
    expect(result.candidates[0]).toMatchObject({
      path: script,
      ok: false,
      errorCode: 'not-executable'
    })
    expect(result.detail).toContain('not executable')
  })

  it('classifies a probe timeout and partial stdout as failure', async () => {
    const binDir = tempDir()
    const slow = process.platform === 'win32'
      ? writeCli(binDir, 'codex', 'console.log("codex-cli 9.9.9"); setTimeout(() => {}, 5000)')
      : writeCli(binDir, 'codex', 'console.log("codex-cli 9.9.9"); setTimeout(() => {}, 5000)')
    const probe = await checkCliBinary(slow, ['--version'], 200)
    expect(probe.available).toBe(false)
    expect(probe.errorCode).toBe('timeout')

    const result = await resolveCliExecutable({
      providerId: 'cli-codex',
      env: { PATH: basePath(binDir) },
      candidateDirs: [binDir],
      loginShellAddedDirs: [],
      loginShellPath: '',
      probeTimeoutMs: 200
    })
    expect(result.ok).toBe(false)
    expect(result.foundButFailed).toBe(true)
    expect(result.errorCode).toBe('timeout')
    expect(normPath(result.candidates[0]!.path)).toBe(normPath(slow))
    expect(result.candidates[0]).toMatchObject({ ok: false, errorCode: 'timeout' })
  })

  it('treats a nonzero exit with stdout as a failed probe', async () => {
    const binDir = tempDir()
    const script = writeCli(
      binDir,
      'codex',
      'console.log("codex-cli 9.9.9"); process.exit(2)'
    )
    const probe = await checkCliBinary(script, ['--version'], 15_000)
    expect(probe.available).toBe(false)
    expect(probe.errorCode).toBe('probe-failed')

    const result = await resolveCliExecutable({
      providerId: 'cli-codex',
      env: { PATH: basePath(binDir) },
      candidateDirs: [binDir],
      loginShellAddedDirs: [],
      loginShellPath: '',
      probeTimeoutMs: 15_000
    })
    expect(result.ok).toBe(false)
    expect(result.foundButFailed).toBe(true)
    expect(result.errorCode).toBe('probe-failed')
  })

  it('falls through a broken first candidate and picks the next working one', async () => {
    const firstDir = tempDir()
    const secondDir = tempDir()
    const broken = writeCli(firstDir, 'codex', 'process.exit(1)')
    const working = writeCli(secondDir, 'codex', 'console.log("codex-cli 0.172.0")')
    const result = await resolveCliExecutable({
      providerId: 'cli-codex',
      env: { PATH: basePath(firstDir, secondDir) },
      candidateDirs: [firstDir, secondDir],
      loginShellAddedDirs: [],
      loginShellPath: '',
      probeTimeoutMs: 15_000
    })
    expect(result.ok).toBe(true)
    expect(normPath(result.path ?? '')).toBe(normPath(working))
    expect(result.candidates.map((candidate) => normPath(candidate.path))).toEqual([
      normPath(broken),
      normPath(working)
    ])
    expect(result.candidates[0]).toMatchObject({ ok: false, errorCode: 'probe-failed' })
    expect(normPath(result.candidates[1]!.path)).toBe(normPath(working))
    expect(result.candidates[1]).toMatchObject({ ok: true })
  })

  it('rejects relative Windows or world-writable POSIX candidates with CLI_UNTRUSTED_PATH', async () => {
    const binDir = tempDir(onWindows ? '.' : undefined)
    const script = writeCli(binDir, 'codex', 'console.log("codex-cli 0.172.0")')
    if (!onWindows) chmodSync(script, 0o777)
    const result = await resolveCliExecutable({
      providerId: 'cli-codex',
      env: { PATH: basePath(binDir) },
      candidateDirs: [binDir],
      loginShellAddedDirs: [],
      loginShellPath: '',
      probeTimeoutMs: 15_000
    })
    expect(result.ok).toBe(false)
    expect(result.foundButFailed).toBe(true)
    expect(result.errorCode).toBe('CLI_UNTRUSTED_PATH')
    expect(result.detail).toContain('CLI_UNTRUSTED_PATH')
    expect(normPath(result.candidates[0]!.path)).toBe(normPath(script))
    expect(result.candidates[0]).toMatchObject({
      ok: false,
      errorCode: 'CLI_UNTRUSTED_PATH'
    })
  })

  it('enforces the Antigravity minimum version (1.5.1)', async () => {
    const oldDir = tempDir()
    const oldScript = writeCli(oldDir, 'agy', 'console.log("1.5.0")')
    const old = await resolveCliExecutable({
      providerId: 'cli-antigravity',
      env: { PATH: basePath(oldDir) },
      candidateDirs: [oldDir],
      loginShellAddedDirs: [],
      loginShellPath: '',
      probeTimeoutMs: 15_000
    })
    expect(old.ok).toBe(false)
    expect(old.foundButFailed).toBe(true)
    expect(old.errorCode).toBe('unsupported-version')
    expect(normPath(old.path ?? '')).toBe(normPath(oldScript))
    expect(old.version).toBe('1.5.0')
    expect(old.detail).toContain('older than 1.5.1')

    const okDir = tempDir()
    writeCli(okDir, 'agy', 'console.log("agy 1.5.31")')
    const ok = await resolveCliExecutable({
      providerId: 'cli-antigravity',
      env: { PATH: basePath(okDir) },
      candidateDirs: [okDir],
      loginShellAddedDirs: [],
      loginShellPath: '',
      probeTimeoutMs: 15_000
    })
    expect(ok.ok).toBe(true)
    expect(ok.version).toBe('1.5.31')
    expect(ok.parsedVersion).toEqual([1, 5, 31])
  })

  it('marks binaries discovered in login-shell PATH dirs with source login-shell', async () => {
    const binDir = tempDir()
    writeCli(binDir, 'claude', 'console.log("2.1.332 (Claude Code)")')
    const result = await resolveCliExecutable({
      providerId: 'cli-claude',
      env: { PATH: basePath(binDir) },
      candidateDirs: [binDir],
      loginShellAddedDirs: [binDir],
      loginShellPath: '',
      probeTimeoutMs: 15_000
    })
    expect(result.ok).toBe(true)
    expect(result.source).toBe('login-shell')
  })

  it('suggests a login-shell path when the CLI is only on the captured login-shell PATH', async () => {
    const loginDir = tempDir()
    const script = writeCli(loginDir, 'claude', 'console.log("2.1.332 (Claude Code)")')
    const result = await resolveCliExecutable({
      providerId: 'cli-claude',
      env: { PATH: basePath() },
      candidateDirs: [],
      loginShellAddedDirs: [],
      loginShellPath: basePath(loginDir),
      probeTimeoutMs: 15_000
    })
    expect(result.ok).toBe(false)
    expect(result.errorCode).toBe('missing')
    expect(result.foundButFailed).toBe(false)
    expect(result.suggestion).toBeDefined()
    expect(normPath(result.suggestion!.path)).toBe(normPath(script))
    expect(result.suggestion!.version).toBe('2.1.332')
  })
})

describe('pathSearchDirs', () => {
  it('keeps only absolute directories and deduplicates while preserving order', () => {
    expect(pathSearchDirs({ PATH: ':relative:/usr/bin:/usr/bin/:/bin' }, 'darwin', '/Users/x')).toEqual([
      '/usr/bin',
      '/bin'
    ])
    expect(
      pathSearchDirs({ PATH: '"C:\\Tools";relative;D:\\bin;C:\\Tools' }, 'win32', 'C:\\Users\\x')
    ).toEqual(['C:\\Tools', 'D:\\bin'])
  })
})
