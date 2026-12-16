import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  clearModelCatalogCacheForTests,
  claudeModelsForVersion,
  getCliModelCatalog,
  parseAntigravityModelsOutput
} from '../../src/main/providers/cli/model-catalog'
import { normalizeSettings } from '../../src/main/core/settings'

const tempDirs: string[] = []

function writeScript(name: string, body: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-catalog-test-'))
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

beforeEach(() => {
  clearModelCatalogCacheForTests()
})

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true })
})

describe('parseAntigravityModelsOutput', () => {
  it('parses TSV rows, ignores progress/ANSI/noise, dedupes and caps', () => {
    const stdout = [
      '\u001b[2mFetching available models...\u001b[0m',
      '',
      'id\tlabel',
      'gemini-4-neon-high\tGemini 4 Neon (High)',
      'claude-opus-5-5-low\tClaude Opus 5.5 (Low)',
      'not a tsv line',
      'gemini-4-neon-high\tGemini 4 Neon (High)',
      '-bad-id\tIgnored',
      'agy-fast\tAGY Fast\tExtra column'
    ].join('\n')
    expect(parseAntigravityModelsOutput(stdout)).toEqual([
      { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
      { id: 'claude-opus-5-5-low', label: 'Claude Opus 5.5 (Low)' },
      { id: 'agy-fast', label: 'AGY Fast' }
    ])
  })

  it('returns an empty list for noise-only output', () => {
    expect(parseAntigravityModelsOutput('Fetching available models...\n\n')).toEqual([])
  })
})

describe('claudeModelsForVersion', () => {
  it('filters the curated manifest by minimum CLI version', () => {
    expect(claudeModelsForVersion(undefined).map((model) => model.id)).toEqual([
      'claude-opus-5-5',
      'claude-fable-5-2',
      'claude-sonnet-5-5',
      'claude-haiku-5-5'
    ])
    expect(claudeModelsForVersion([2, 1, 270])).toEqual([])
    expect(claudeModelsForVersion([2, 1, 300]).map((model) => model.id)).toEqual([
      'claude-opus-5-5',
      'claude-sonnet-5-5',
      'claude-haiku-5-5'
    ])
    expect(claudeModelsForVersion([2, 1, 332]).map((model) => model.id)).toEqual([
      'claude-opus-5-5',
      'claude-fable-5-2',
      'claude-sonnet-5-5',
      'claude-haiku-5-5'
    ])
  })
})

describe('getCliModelCatalog', () => {
  it('returns no fabricated models for codex and a curated list for claude', async () => {
    expect(await getCliModelCatalog({ providerId: 'cli-codex' })).toEqual({ models: [] })
    const claude = await getCliModelCatalog({
      providerId: 'cli-claude',
      parsedVersion: [2, 1, 332]
    })
    expect(claude.source).toBe('curated')
    expect(claude.models.length).toBe(4)
  })

  it('caches agy models per resolved path+version for 24h and refreshes on demand', async () => {
    let now = 1_000
    let calls = 0
    let mode: 'ok' | 'fail' = 'ok'
    let models = [
      { id: 'model-a', label: 'Model A' },
      { id: 'model-b', label: 'Model B' }
    ]
    const runModels = async () => {
      calls += 1
      if (mode === 'fail') return { ok: false, error: 'agy models timed out' }
      return {
        ok: true,
        stdout: `Fetching available models...\n\n${models.map((m) => `${m.id}\t${m.label}`).join('\n')}`
      }
    }
    const base = {
      providerId: 'cli-antigravity' as const,
      resolvedPath: '/opt/homebrew/bin/agy',
      version: '1.5.31',
      now: () => now,
      runModels
    }

    const first = await getCliModelCatalog(base)
    expect(first).toMatchObject({
      models: [
        { id: 'model-a', label: 'Model A' },
        { id: 'model-b', label: 'Model B' }
      ],
      source: 'cli',
      fetchedAt: 1_000
    })
    expect(calls).toBe(1)

    // Within TTL: no new run.
    now = 2_000
    const cached = await getCliModelCatalog(base)
    expect(cached.models).toEqual(first.models)
    expect(calls).toBe(1)

    // Manual refresh bypasses TTL and replaces the list.
    models = [{ id: 'model-c', label: 'Model C' }]
    now = 3_000
    const refreshed = await getCliModelCatalog({ ...base, refresh: true })
    expect(refreshed.models).toEqual([{ id: 'model-c', label: 'Model C' }])
    expect(calls).toBe(2)

    // Failure keeps the last good list and marks it incomplete.
    mode = 'fail'
    now = 4_000
    const failed = await getCliModelCatalog({ ...base, refresh: true })
    expect(failed).toMatchObject({
      models: [{ id: 'model-c', label: 'Model C' }],
      source: 'cli',
      fetchedAt: 3_000,
      incomplete: true,
      error: 'agy models timed out'
    })
    expect(calls).toBe(3)

    // Version or path change invalidates the cache key.
    mode = 'ok'
    models = [{ id: 'model-d', label: 'Model D' }]
    const changedVersion = await getCliModelCatalog({ ...base, version: '1.5.32' })
    expect(changedVersion.models).toEqual([{ id: 'model-d', label: 'Model D' }])
    expect(calls).toBe(4)
  })

  it('reports incomplete with an empty list when there is no cached list yet', async () => {
    const result = await getCliModelCatalog({
      providerId: 'cli-antigravity',
      resolvedPath: '/missing/agy',
      version: '1.5.31',
      runModels: async () => ({ ok: false, error: 'ENOENT' })
    })
    expect(result).toMatchObject({
      models: [],
      source: 'cli',
      incomplete: true,
      error: 'ENOENT'
    })
  })

  it('runs `agy models` end to end with sanitized output parsing', async () => {
    const script = writeScript(
      'agy',
      `if (process.argv.slice(2).join(' ') !== 'models') process.exit(9)
       console.log('Fetching available models...')
       console.log('')
       console.log('gemini-4-neon-high\\tGemini 4 Neon (High)')
       console.log('claude-opus-5-5-low\\tClaude Opus 5.5 (Low)')`
    )
    const result = await getCliModelCatalog({
      providerId: 'cli-antigravity',
      resolvedPath: script,
      version: '1.5.31',
      timeoutMs: 15_000
    })
    expect(result.source).toBe('cli')
    expect(result.models).toEqual([
      { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
      { id: 'claude-opus-5-5-low', label: 'Claude Opus 5.5 (Low)' }
    ])
  })
})

describe('legacy CLI placeholder migration', () => {
  it('normalizes placeholder models to undefined (CLI default)', () => {
    for (const [providerId, placeholder] of [
      ['cli-codex', 'codex-cli'],
      ['cli-claude', 'claude-cli'],
      ['cli-antigravity', 'antigravity-cli']
    ] as const) {
      const { settings } = normalizeSettings({
        providerId,
        model: placeholder,
        providers: { [providerId]: { model: placeholder } }
      })
      expect(settings.model).toBeUndefined()
      expect(settings.providers?.[providerId]?.model).toBeUndefined()
    }
    const studioAgy = normalizeSettings({
      providerId: 'cli-antigravity',
      providers: { 'cli-antigravity': { model: 'agy-cli' } }
    })
    expect(studioAgy.settings.providers?.['cli-antigravity']).toBeUndefined()
  })

  it('keeps real model ids intact', () => {
    const { settings } = normalizeSettings({
      providerId: 'cli-antigravity',
      providers: { 'cli-antigravity': { model: 'gemini-4-neon-high' } }
    })
    expect(settings.providers?.['cli-antigravity']?.model).toBe('gemini-4-neon-high')
    expect(settings.model).toBe('gemini-4-neon-high')
  })
})
