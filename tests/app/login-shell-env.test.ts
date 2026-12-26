import type { SpawnSyncReturns } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  inheritLoginShellEnv,
  getLoginShellAddedPathDirs,
  getLoginShellEnvState,
  mergePathValues,
  rememberedLoginShellEnv,
  resetLoginShellEnvStateForTests,
  splitPathValue,
  type LoginShellEnvDependencies,
  type LoginShellEnvLogger
} from '../../src/main/app/login-shell-env'

const silentLogger: LoginShellEnvLogger = {
  info: () => undefined,
  warn: () => undefined
}

function makeSpawnResult(overrides: Partial<SpawnSyncReturns<string>> = {}): SpawnSyncReturns<string> {
  return {
    pid: 1234,
    output: ['', '', ''],
    stdout: '',
    stderr: '',
    status: 0,
    signal: null,
    ...overrides
  }
}

function fakeSpawn(
  handler: (
    shell: string,
    args: string[],
    options: { timeout?: number; env?: NodeJS.ProcessEnv }
  ) => Partial<SpawnSyncReturns<string>>
): { spawnSync: LoginShellEnvDependencies['spawnSync']; calls: Array<{ shell: string; args: string[]; options: { timeout?: number; env?: NodeJS.ProcessEnv } }> } {
  const calls: Array<{ shell: string; args: string[]; options: { timeout?: number; env?: NodeJS.ProcessEnv } }> = []
  const spawnSync = ((shell: string, args: string[], options: { timeout?: number; env?: NodeJS.ProcessEnv }) => {
    calls.push({ shell, args, options })
    return makeSpawnResult(handler(shell, args, options))
  }) as unknown as LoginShellEnvDependencies['spawnSync']
  return { spawnSync, calls }
}

function envOutput(mark: string, env: Record<string, string>): string {
  return `${mark}${JSON.stringify(env)}${mark}`
}

function extractMark(args: string[]): string {
  const command = args.at(-1) ?? ''
  const match = /-p '"([a-f0-9]+)" \+/.exec(command)
  if (!match?.[1]) throw new Error(`marker not found in command: ${command}`)
  return match[1]
}

describe('login-shell-env', () => {
  it('splits and merges PATH values without losing existing dirs', () => {
    expect(splitPathValue(':/usr/bin::/bin:', 'darwin')).toEqual(['/usr/bin', '/bin'])
    expect(splitPathValue('"C:\\Tools";;C:\\Windows', 'win32')).toEqual(['C:\\Tools', 'C:\\Windows'])

    const { merged, addedDirs } = mergePathValues(
      '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/opt/homebrew/bin',
      '/usr/bin:/bin:/Applications/Freedive.app/Contents/MacOS',
      'darwin'
    )
    expect(merged).toBe(
      '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/Applications/Freedive.app/Contents/MacOS'
    )
    expect(addedDirs).toEqual(['/opt/homebrew/bin', '/usr/local/bin'])
  })

  it('skips on windows and when disabled', () => {
    resetLoginShellEnvStateForTests()
    const win = inheritLoginShellEnv({ platform: 'win32', env: {}, logger: silentLogger })
    expect(win).toMatchObject({ applied: false, skipped: true, skipReason: 'windows' })

    const disabled = inheritLoginShellEnv({
      platform: 'darwin',
      env: { FREEDIVE_SKIP_LOGIN_SHELL_ENV: '1', PATH: '/usr/bin:/bin' },
      logger: silentLogger
    })
    expect(disabled).toMatchObject({ applied: false, skipped: true, skipReason: 'disabled' })
    expect(disabled.pathDirsBefore).toBe(2)
  })

  it('applies the interactive login shell env, keeps existing PATH, and restores electron vars', () => {
    resetLoginShellEnvStateForTests()
    const env: NodeJS.ProcessEnv = {
      HOME: '/Users/test',
      PATH: '/usr/bin:/bin:/Applications/Freedive.app/Contents/MacOS',
      ELECTRON_RUN_AS_NODE: 'original'
    }
    const { spawnSync, calls } = fakeSpawn((_shell, args, options) => {
      expect(options.env?.['ELECTRON_RUN_AS_NODE']).toBe('1')
      expect(options.env?.['ELECTRON_NO_ATTACH_CONSOLE']).toBe('1')
      const mark = extractMark(args)
      const payload = {
        PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin',
        SHELL: '/bin/zsh',
        LANG: 'ko_KR.UTF-8',
        PWD: '/Users/test',
        SHLVL: '1',
        ELECTRON_RUN_AS_NODE: 'leaked',
        ELECTRON_NO_ATTACH_CONSOLE: 'leaked'
      }
      // Simulate noisy rc output around the marked payload.
      return { stdout: `welcome\n${envOutput(mark, payload)}\nbye\n` }
    })

    const result = inheritLoginShellEnv({
      platform: 'darwin',
      env,
      spawnSync,
      shell: '/bin/zsh',
      nodePath: '/Applications/Freedive.app/Contents/MacOS/Freedive',
      logger: silentLogger
    })

    expect(result).toMatchObject({
      applied: true,
      skipped: false,
      attemptKind: 'interactive',
      shell: '/bin/zsh',
      pathChanged: true,
      addedPathDirs: ['/opt/homebrew/bin', '/usr/local/bin'],
      pathDirsBefore: 3,
      pathDirsAfter: 5
    })
    expect(env['PATH']).toBe(
      '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/Applications/Freedive.app/Contents/MacOS'
    )
    expect(env['LANG']).toBe('ko_KR.UTF-8')
    // TASK-26 P0-2: only PATH and locale come from the login shell.
    expect(env['SHELL']).toBeUndefined()
    expect(env['PWD']).toBeUndefined()
    expect(env['SHLVL']).toBeUndefined()
    // Original Electron state restored; shell leakage removed.
    expect(env['ELECTRON_RUN_AS_NODE']).toBe('original')
    expect(env['ELECTRON_NO_ATTACH_CONSOLE']).toBeUndefined()

    expect(calls).toHaveLength(1)
    expect(calls[0]!.shell).toBe('/bin/zsh')
    expect(calls[0]!.args.slice(0, 3)).toEqual(['-i', '-l', '-c'])
    expect(calls[0]!.args[3]).toContain("'/Applications/Freedive.app/Contents/MacOS/Freedive'")
    expect(calls[0]!.options.timeout).toBe(15_000)
  })

  it('falls back to the non-interactive login shell when interactive fails', () => {
    const env: NodeJS.ProcessEnv = { PATH: '/usr/bin:/bin' }
    let attempt = 0
    const { spawnSync, calls } = fakeSpawn((_shell, args) => {
      attempt += 1
      if (attempt === 1) return { status: 1, stderr: 'zsh: no such file' }
      const mark = extractMark(args)
      return { stdout: envOutput(mark, { PATH: '/usr/local/bin:/usr/bin' }) }
    })

    const result = inheritLoginShellEnv({
      platform: 'darwin',
      env,
      spawnSync,
      shell: '/bin/zsh',
      nodePath: '/usr/bin/node',
      timeoutMs: 4000,
      logger: silentLogger
    })

    expect(result.applied).toBe(true)
    expect(result.attemptKind).toBe('non-interactive')
    expect(calls.map((call) => call.args.slice(0, -1))).toEqual([
      ['-i', '-l', '-c'],
      ['-l', '-c']
    ])
    expect(calls[1]!.options.timeout).toBeGreaterThan(0)
    expect(calls[1]!.options.timeout).toBeLessThanOrEqual(4000)
    expect(env['PATH']).toBe('/usr/local/bin:/usr/bin:/bin')
  })

  it('does not change the environment when all attempts fail', () => {
    resetLoginShellEnvStateForTests()
    const env: NodeJS.ProcessEnv = { PATH: '/usr/bin:/bin', HOME: '/Users/test' }
    const { spawnSync, calls } = fakeSpawn(() => ({
      status: null,
      signal: 'SIGKILL',
      error: Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' })
    }))

    const result = inheritLoginShellEnv({
      platform: 'darwin',
      env,
      spawnSync,
      shell: '/bin/zsh',
      timeoutMs: 1000,
      logger: silentLogger
    })

    expect(calls).toHaveLength(2)
    expect(result.applied).toBe(false)
    expect(result.skipped).toBe(false)
    expect(result.errorCode).toBe('timeout')
    expect(env).toEqual({ PATH: '/usr/bin:/bin', HOME: '/Users/test' })
  })

  it('rejects output without the marker and tries the next attempt', () => {
    const env: NodeJS.ProcessEnv = { PATH: '/usr/bin' }
    let attempt = 0
    const { spawnSync } = fakeSpawn((_shell, args) => {
      attempt += 1
      if (attempt === 1) return { stdout: 'no marker here' }
      const mark = extractMark(args)
      return {
        stdout: envOutput(mark, {
          PATH: '/opt/bin:/usr/bin',
          LC_ALL: 'ko_KR.UTF-8',
          TERM_PROGRAM: 'iTerm'
        })
      }
    })

    const result = inheritLoginShellEnv({
      platform: 'darwin',
      env,
      spawnSync,
      shell: '/bin/zsh',
      timeoutMs: 1000,
      logger: silentLogger
    })

    expect(result.applied).toBe(true)
    expect(result.attemptKind).toBe('non-interactive')
    expect(env['LC_ALL']).toBe('ko_KR.UTF-8')
    expect(env['TERM_PROGRAM']).toBeUndefined()
  })

  it('uses FREEDIVE_SHELL_ENV_TIMEOUT_MS and SHELL from the provided env', () => {
    const env: NodeJS.ProcessEnv = {
      PATH: '/usr/bin',
      SHELL: '/bin/bash',
      FREEDIVE_SHELL_ENV_TIMEOUT_MS: '6000'
    }
    const { spawnSync, calls } = fakeSpawn(() => ({ status: 0, stdout: '' }))
    const result = inheritLoginShellEnv({
      platform: 'darwin',
      env,
      spawnSync,
      timeoutMs: undefined,
      logger: silentLogger
    })
    expect(result.shell).toBe('/bin/bash')
    expect(calls[0]!.options.timeout).toBe(3000)
    expect(calls[1]!.options.timeout).toBeLessThanOrEqual(6000)
  })
})

describe.skipIf(process.platform === 'win32')('the environment of the last start', () => {
  let dir: string
  let file: string
  let shell: string
  /** A shell whose profile sets this PATH, and then runs what it is asked. */
  const profile = (lines: string): void => writeFileSync(shell, `#!/bin/sh\n${lines}\nfor last; do :; done\neval "$last"\n`, { mode: 0o755 })
  const start = (env: NodeJS.ProcessEnv, more: LoginShellEnvDependencies = {}) => rememberedLoginShellEnv(file, { platform: 'darwin', env, shell, nodePath: process.execPath, timeoutMs: 10_000, logger: silentLogger, ...more })
  const kept = (): Record<string, string> => JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>

  beforeEach(() => {
    resetLoginShellEnvStateForTests()
    dir = mkdtempSync(join(tmpdir(), 'freedive-shell-'))
    file = join(dir, 'home', 'shell-env.json')
    shell = join(dir, 'shell')
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('waits for the shell the first time and keeps only PATH and the locale, for this person alone', async () => {
    profile('export PATH="/tools/bin:$PATH" LANG=ko_KR.UTF-8 SERVICE_TOKEN=not-kept')
    const env: NodeJS.ProcessEnv = { PATH: '/usr/bin:/bin' }
    const { asked } = start(env)
    expect(env['PATH']).toBe('/tools/bin:/usr/bin:/bin')
    expect(kept()).toMatchObject({ LANG: 'ko_KR.UTF-8', PATH: '/tools/bin:/usr/bin:/bin' })
    expect(readFileSync(file, 'utf8')).not.toMatch(/SERVICE_TOKEN|not-kept/)
    expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(await asked).toBe(false)
  })

  it('uses it at once after that, and hears from the shell later', async () => {
    profile('export PATH="/tools/bin:$PATH"')
    start({ PATH: '/usr/bin:/bin' })
    // Since then one folder came and one went.
    profile('export PATH="/newer/bin:$PATH"')
    const env: NodeJS.ProcessEnv = { PATH: '/usr/bin:/bin' }
    const { asked } = start(env, { spawnSync: (() => { throw new Error('nothing may wait for the shell') }) as unknown as LoginShellEnvDependencies['spawnSync'] })
    expect(env['PATH']).toBe('/tools/bin:/usr/bin:/bin')
    expect(getLoginShellAddedPathDirs()).toEqual(['/tools/bin'])
    expect(await asked).toBe(true)
    expect(env['PATH']).toBe('/newer/bin:/usr/bin:/bin')
    expect(kept()['PATH']).toBe('/newer/bin:/usr/bin:/bin')
    expect(getLoginShellAddedPathDirs()).toEqual(['/newer/bin'])
  })

  it('says so when nothing changed, and keeps what it has when the shell fails', async () => {
    profile('export PATH="/tools/bin:$PATH"')
    start({ PATH: '/usr/bin:/bin' })
    expect(await start({ PATH: '/usr/bin:/bin' }).asked).toBe(false)
    profile('exit 3')
    const env: NodeJS.ProcessEnv = { PATH: '/usr/bin:/bin' }
    expect(await start(env).asked).toBe(false)
    expect(env['PATH']).toBe('/tools/bin:/usr/bin:/bin')
    expect(getLoginShellEnvState()).toMatchObject({ applied: true, addedPathDirs: ['/tools/bin'] })
  })

  it('asks the shell when the file is no use', () => {
    profile('export PATH="/tools/bin:$PATH"')
    start({ PATH: '/usr/bin:/bin' })
    writeFileSync(file, '{"PATH":7}')
    const env: NodeJS.ProcessEnv = { PATH: '/usr/bin:/bin' }
    start(env)
    expect(env['PATH']).toBe('/tools/bin:/usr/bin:/bin')
    expect(kept()['PATH']).toBe('/tools/bin:/usr/bin:/bin')
  })
})
