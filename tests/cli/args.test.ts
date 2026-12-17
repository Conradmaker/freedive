import { describe, expect, it } from 'vitest'
import { cliHelpText, DEFAULT_BENCH_ITERATIONS, parseCliArgs } from '../../src/cli/args'

describe('parseCliArgs', () => {
  it('defaults to help with safe flags', () => {
    const parsed = parseCliArgs([])
    expect(parsed).toMatchObject({
      command: 'help',
      json: false,
      live: false,
      iterations: DEFAULT_BENCH_ITERATIONS,
      provider: 'all',
      write: true,
      verbose: false,
      unknown: [],
      warnings: []
    })
  })

  it('skips the bare -- that `pnpm cli -- doctor` forwards', () => {
    expect(parseCliArgs(['--', 'doctor'])).toMatchObject({ command: 'doctor', unknown: [] })
  })

  it('parses every known command', () => {
    for (const command of ['help', 'doctor', 'self-test', 'bench', 'smoke-cli', 'version'] as const) {
      expect(parseCliArgs([command]).command).toBe(command)
    }
  })

  it('parses boolean flags in any position', () => {
    const parsed = parseCliArgs(['bench', '--json', '--verbose', '--no-write', '--live'])
    expect(parsed).toMatchObject({
      command: 'bench',
      json: true,
      verbose: true,
      write: false,
      live: true
    })
  })

  it('parses --iterations as a separate argument and with equals', () => {
    expect(parseCliArgs(['bench', '--iterations', '50']).iterations).toBe(50)
    expect(parseCliArgs(['bench', '--iterations=7']).iterations).toBe(7)
    expect(parseCliArgs(['bench', '--iterations=2.9']).iterations).toBe(2)
  })

  it('warns and keeps the default for invalid iterations', () => {
    for (const value of ['0', '-3', '99999', 'abc']) {
      const parsed = parseCliArgs(['bench', `--iterations=${value}`])
      expect(parsed.iterations).toBe(DEFAULT_BENCH_ITERATIONS)
      expect(parsed.warnings).toHaveLength(1)
      expect(parsed.warnings[0]).toContain('invalid --iterations')
    }
  })

  it('parses --provider in both forms and normalizes it', () => {
    expect(parseCliArgs(['smoke-cli', '--provider', 'Claude']).provider).toBe('claude')
    expect(parseCliArgs(['smoke-cli', '--provider=codex']).provider).toBe('codex')
    const missing = parseCliArgs(['smoke-cli', '--provider=  '])
    expect(missing.provider).toBe('all')
    expect(missing.warnings[0]).toContain('Missing value for --provider')
  })

  it('maps --help/-h and --version/-v', () => {
    expect(parseCliArgs(['--help']).command).toBe('help')
    expect(parseCliArgs(['doctor', '-h']).command).toBe('help')
    expect(parseCliArgs(['-v']).command).toBe('version')
    expect(parseCliArgs(['version', '--version']).command).toBe('version')
  })

  it('records unknown flags, unknown commands and extra positionals', () => {
    const parsed = parseCliArgs(['frobnicate', '--bogus'])
    expect(parsed.command).toBe('help')
    expect(parsed.unknown).toEqual(['frobnicate', '--bogus'])
    expect(parseCliArgs(['doctor', 'extra']).unknown).toEqual(['extra'])
  })
})

describe('cliHelpText', () => {
  it('documents every command and the environment overrides', () => {
    const text = cliHelpText()
    for (const needle of [
      'doctor',
      'self-test --live',
      'bench',
      'smoke-cli',
      'version',
      '--json',
      '--provider',
      'FREEDIVE_HOME',
      'FREEDIVE_FORCE_DRY_RUN'
    ]) {
      expect(text).toContain(needle)
    }
  })
})
