import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  CLI_NOT_FOUND,
  CLI_UNTRUSTED_PATH,
  CliResolutionError,
  inspectTrustedCliPath,
  isTrustedPosixOwner,
  resolveTrustedCliBinary,
  trustedCliCandidateDirs
} from '../../src/main/providers/cli/cli-runner'
import { resolveCliExecutable } from '../../src/main/providers/cli/executable-resolution'

const tempDirs: string[] = []
const windows = process.platform === 'win32'

function tempDir(root = tmpdir()): string {
  const dir = mkdtempSync(join(root, 'freedive-resolution-test-'))
  tempDirs.push(dir)
  return dir
}

function writeExecutable(dir: string, name: string, mode = 0o755): string {
  mkdirSync(dir, { recursive: true })
  if (windows) {
    const cmd = join(dir, name + '.CMD')
    writeFileSync(cmd, '@echo off\r\necho test 1.0.0\r\n', 'utf8')
    return cmd
  }
  const path = join(dir, name)
  writeFileSync(path, '#!/bin/sh\necho test 1.0.0\n', { mode })
  chmodSync(path, mode)
  return path
}

async function expectResolutionError(
  promise: Promise<unknown>,
  code: string
): Promise<CliResolutionError> {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(CliResolutionError)
    expect((error as CliResolutionError).code).toBe(code)
    expect((error as Error).message).toContain(code)
    return error as CliResolutionError
  }
  throw new Error(`Expected rejection with ${code}`)
}

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true })
})

describe('resolveTrustedCliBinary (TASK-26 P0-1)', () => {
  it('returns an explicit absolute path with source config', async () => {
    const home = tempDir()
    const dir = tempDir()
    const script = writeExecutable(dir, 'my-cli')
    const result = await resolveTrustedCliBinary(script, { home, env: { PATH: '' } })
    expect(result).toEqual({ path: script, source: 'config' })
  })

  it('rejects relative explicit paths with CLI_UNTRUSTED_PATH', async () => {
    const home = tempDir()
    const error = await expectResolutionError(
      resolveTrustedCliBinary('./my-cli', { home, env: { PATH: '' } }),
      CLI_UNTRUSTED_PATH
    )
    expect(error.code).toBe(CLI_UNTRUSTED_PATH)
  })

  it('searches POSIX install dirs before PATH and Windows System32 after PATH', async () => {
    const home = tempDir()
    const envPathDir = tempDir()
    const installDir = windows ? join(home, 'System32') : join(home, '.local', 'bin')
    const installed = writeExecutable(installDir, 'freedive-order-cli')
    const onPath = writeExecutable(envPathDir, 'freedive-order-cli')
    const env = { PATH: envPathDir, SystemRoot: home }
    const result = await resolveTrustedCliBinary('freedive-order-cli', { home, env })
    expect(result).toEqual(windows ? { path: onPath, source: 'path' } : { path: installed, source: 'candidate' })
    if (windows) {
      const fallback = await resolveTrustedCliBinary('freedive-order-cli', { home, env: { ...env, PATH: '' } })
      expect(fallback).toEqual({ path: installed, source: 'path' })
    }
  })

  it('orders .bun before reversed nvm node versions, before PATH dirs', async () => {
    // nvm only: highest version first (reverse lexicographic).
    const homeNvm = tempDir()
    writeExecutable(join(homeNvm, '.nvm', 'versions', 'node', 'v20.11.0', 'bin'), 'freedive-nvm-cli')
    writeExecutable(join(homeNvm, '.nvm', 'versions', 'node', 'v22.3.0', 'bin'), 'freedive-nvm-cli')
    if (windows) {
      // Verify POSIX discovery order even when the host has no POSIX owner IDs.
      const order = [
        join(homeNvm, '.bun', 'bin'),
        join(homeNvm, '.nvm', 'versions', 'node', 'v22.3.0', 'bin'),
        join(homeNvm, '.nvm', 'versions', 'node', 'v20.11.0', 'bin'),
        '/freedive-path'
      ]
      const dirs = trustedCliCandidateDirs({ PATH: '/freedive-path' }, { home: homeNvm, platform: 'darwin' })
      expect(dirs.map(({ dir }) => dir).filter((dir) => order.includes(dir))).toEqual(order)
      return
    }
    const nvmResult = await resolveTrustedCliBinary('freedive-nvm-cli', {
      home: homeNvm,
      platform: 'darwin',
      env: { PATH: '' }
    })
    expect(nvmResult.path).toBe(
      join(homeNvm, '.nvm', 'versions', 'node', 'v22.3.0', 'bin', 'freedive-nvm-cli')
    )

    // .bun comes before nvm; PATH comes after all well-known dirs.
    const homeBun = tempDir()
    const envPathDir = tempDir()
    writeExecutable(join(homeBun, '.bun', 'bin'), 'freedive-nvm-cli')
    writeExecutable(join(homeBun, '.nvm', 'versions', 'node', 'v22.3.0', 'bin'), 'freedive-nvm-cli')
    writeExecutable(envPathDir, 'freedive-nvm-cli')
    const bunResult = await resolveTrustedCliBinary('freedive-nvm-cli', {
      home: homeBun,
      platform: 'darwin',
      env: { PATH: envPathDir }
    })
    expect(bunResult).toEqual({
      path: join(homeBun, '.bun', 'bin', 'freedive-nvm-cli'),
      source: 'candidate'
    })
  })

  it('falls through to PATH in order when the home directory is empty', async () => {
    const homeEmpty = tempDir()
    const pathOne = tempDir()
    const pathTwo = tempDir()
    const first = writeExecutable(pathOne, 'freedive-path-cli')
    writeExecutable(pathTwo, 'freedive-path-cli')
    const pathResult = await resolveTrustedCliBinary('freedive-path-cli', {
      home: homeEmpty,
      env: { PATH: [pathOne, pathTwo].join(delimiter) }
    })
    expect(pathResult).toEqual({
      path: first,
      source: 'path'
    })
  })

  it('rejects owner mismatch, group/world writable modes, and allows wheel/admin group writes', () => {
    expect(isTrustedPosixOwner({ uid: 501, gid: 20, mode: 0o755 }, 501)).toBe(true)
    expect(isTrustedPosixOwner({ uid: 0, gid: 0, mode: 0o755 }, 501)).toBe(true)
    // owner mismatch
    expect(isTrustedPosixOwner({ uid: 502, gid: 20, mode: 0o755 }, 501)).toBe(false)
    // world-writable
    expect(isTrustedPosixOwner({ uid: 501, gid: 20, mode: 0o777 }, 501)).toBe(false)
    // group-writable by a non-wheel/admin group
    expect(isTrustedPosixOwner({ uid: 501, gid: 20, mode: 0o775 }, 501)).toBe(false)
    // Homebrew-style admin (gid 80) group write is allowed
    expect(isTrustedPosixOwner({ uid: 501, gid: 80, mode: 0o775 }, 501)).toBe(true)
    expect(isTrustedPosixOwner({ uid: 501, gid: 0, mode: 0o775 }, 501)).toBe(true)
  })

  it('rejects a relative Windows shim or a world-writable POSIX executable with CLI_UNTRUSTED_PATH', async () => {
    const home = tempDir()
    const binDir = windows ? tempDir('.') : join(home, '.local', 'bin')
    const script = writeExecutable(binDir, 'freedive-untrusted-cli', 0o777)
    expect(inspectTrustedCliPath(script)).toMatchObject({
      ok: false,
      reason: 'CLI_UNTRUSTED_PATH'
    })
    await expectResolutionError(
      resolveTrustedCliBinary(windows ? script : 'freedive-untrusted-cli', { home, env: { PATH: '' } }),
      CLI_UNTRUSTED_PATH
    )
  })

  it('maps an untrusted CLI candidate to errorCode CLI_UNTRUSTED_PATH in resolution', async () => {
    const binDir = tempDir(windows ? '.' : undefined)
    writeExecutable(binDir, 'codex', 0o777)
    const result = await resolveCliExecutable({
      providerId: 'cli-codex',
      env: { PATH: '' },
      candidateDirs: [binDir],
      loginShellAddedDirs: [],
      loginShellPath: '',
      probeTimeoutMs: 15_000
    })
    expect(result.ok).toBe(false)
    expect(result.foundButFailed).toBe(true)
    expect(result.errorCode).toBe('CLI_UNTRUSTED_PATH')
    expect(result.detail).toContain('CLI_UNTRUSTED_PATH')
  }, 10_000)

  it('ignores relative, empty and current-folder PATH entries', async () => {
    const home = tempDir()
    const cwd = tempDir()
    writeExecutable(cwd, 'freedive-cwd-cli')
    const dirs = trustedCliCandidateDirs(
      { PATH: ['.', 'relative', '', cwd].join(delimiter) },
      { home, cwd }
    ).map((entry) => entry.dir)
    expect(dirs).not.toContain('.')
    expect(dirs).not.toContain('relative')
    expect(dirs).not.toContain('')
    expect(dirs).not.toContain(cwd)
    await expectResolutionError(
      resolveTrustedCliBinary('freedive-cwd-cli', {
        home,
        cwd,
        env: { PATH: ['.', 'relative', cwd].join(delimiter) }
      }),
      CLI_NOT_FOUND
    )
  })

  it('reports missing binaries as CLI_NOT_FOUND', async () => {
    const home = tempDir()
    await expectResolutionError(
      resolveTrustedCliBinary('freedive-definitely-missing-cli', {
        home,
        env: { PATH: '' }
      }),
      CLI_NOT_FOUND
    )
  })

  it('includes Windows System32 and PATHEXT candidates for win32', () => {
    const dirs = trustedCliCandidateDirs(
      { PATH: 'C:\\Tools;relative;.\\local', SystemRoot: 'C:\\Windows' },
      { home: 'C:\\Users\\test', cwd: 'C:\\Users\\test', platform: 'win32' }
    ).map((entry) => entry.dir)
    expect(dirs).toContain('C:\\Tools')
    expect(dirs).toContain('C:\\Windows\\System32')
    expect(dirs).not.toContain('relative')
    expect(dirs).not.toContain('.\\local')
  })

  it.skipIf(process.platform !== 'win32')(
    'resolves npm-style .cmd shims on Windows',
    async () => {
      const home = tempDir()
      const binDir = tempDir()
      const cmd = join(binDir, 'freedive-cmd-cli.CMD')
      writeFileSync(cmd, '@echo off\r\necho 1.0.0\r\n', 'utf8')
      const result = await resolveTrustedCliBinary('freedive-cmd-cli', {
        home,
        platform: 'win32',
        env: { PATH: binDir, PATHEXT: '.EXE;.CMD' }
      })
      expect(result.path.toLowerCase()).toBe(cmd.toLowerCase())
      expect(result.source).toBe('path')
      expect(dirname(result.path).toLowerCase()).toBe(binDir.toLowerCase())
    }
  )
})
