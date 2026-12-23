import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  clearModelCatalogCacheForTests,
  claudeModelsForVersion,
  getCliModelCatalog,
  parseAntigravityModelsOutput,
  parseOpencodeModelsOutput
} from '../../src/main/providers/cli/model-catalog'
import { listCliModels, readAcpModels, readClaudeModels, readCodexModels } from '../../src/main/providers/cli/live-models'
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

describe('parseOpencodeModelsOutput', () => {
  it('lists provider/model lines, the OpenCode Go subscription first', () => {
    const stdout = ['Fetching…', 'ollama-cloud/kimi-k3', 'opencode-go/gpt-6-luna', 'opencode/big-pickle', 'opencode-go/gpt-6-luna', 'ERROR  no/spaces here'].join('\n')
    expect(parseOpencodeModelsOutput(stdout).map((model) => model.id)).toEqual(['opencode-go/gpt-6-luna', 'ollama-cloud/kimi-k3', 'opencode/big-pickle'])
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

describe('models asked of the CLI itself', () => {
  it('reads each protocol: only what this brain can use, ids and names only', () => {
    expect(
      readCodexModels({
        data: [
          { model: 'gpt-a', displayName: 'GPT A', inputModalities: ['text', 'image'] },
          { model: 'gpt-blind', inputModalities: ['text'] },
          { model: 'gpt-hidden', hidden: true },
          { id: 'gpt-b' }
        ]
      })
    ).toEqual([{ id: 'gpt-a', label: 'GPT A' }, { id: 'gpt-b', label: 'gpt-b' }])
    expect(readClaudeModels({ account: { email: 'someone@example.test' }, models: [{ value: 'default', displayName: 'Default' }, { value: 'sonnet', displayName: 'Sonnet 5.5', description: 'x' }] })).toEqual([
      { id: 'sonnet', label: 'Sonnet 5.5' }
    ])
    expect(readAcpModels({ models: { availableModels: [{ modelId: 'auto', name: 'Auto' }] } })).toEqual([{ id: 'auto', label: 'Auto' }])
    expect(readAcpModels({ configOptions: [{ category: 'thought_level', options: [{ value: 'low' }] }, { category: 'model', options: [{ name: 'Go', options: [{ value: 'opencode-go/x', name: 'Go / X' }] }] }] })).toEqual([
      { id: 'opencode-go/x', label: 'Go / X' }
    ])
    for (const read of [readCodexModels, readClaudeModels, readAcpModels]) expect(read(undefined)).toEqual([])
  })

  it('asks a real process, and gives up on one that says nothing or stops', async () => {
    const codex = writeScript(
      'codex',
      `const rl = require('node:readline').createInterface({ input: process.stdin })
       rl.on('line', (line) => {
         const message = JSON.parse(line)
         if (message.method === 'initialize') console.log(JSON.stringify({ id: message.id, result: {} }))
         if (message.method === 'model/list') console.log(JSON.stringify({ id: message.id, result: { data: [{ model: 'gpt-new', displayName: 'GPT New' }, { model: 'gpt-new' }] } }))
       })`
    )
    expect(await listCliModels('cli-codex', codex)).toEqual([{ id: 'gpt-new', label: 'GPT New' }])
    expect(await listCliModels('cli-codex', writeScript('codex', 'process.exit(3)'))).toEqual([])
    expect(await listCliModels('cli-codex', writeScript('codex', 'process.stdin.resume()'), 150)).toEqual([])
    expect(await listCliModels('cli-codex', '/missing/codex')).toEqual([])
  })

  it('OpenCode: names from its session, Go first; the `models` command when it gives none', async () => {
    const base = { providerId: 'cli-opencode' as const, resolvedPath: '/x/opencode', version: '1' }
    const runModels = async () => ({ ok: true, stdout: 'ollama-cloud/kimi-k3' })
    const listed = await getCliModelCatalog({ ...base, runModels, listModels: async () => [{ id: 'stepfun-ai-step-plan/step-5', label: 'Step 5' }, { id: 'opencode-go/gpt-6-luna', label: 'Go / Luna' }] })
    expect(listed.models.map((model) => model.label)).toEqual(['Go / Luna', 'Step 5'])
    expect((await getCliModelCatalog({ ...base, refresh: true, runModels, listModels: async () => [] })).models).toEqual([{ id: 'ollama-cloud/kimi-k3', label: 'ollama-cloud/kimi-k3' }])
  })
})

describe('getCliModelCatalog', () => {
  it('asks Codex and Claude Code once a day; the curated Claude list and nothing for Codex when they do not answer', async () => {
    let calls = 0
    const listModels = async () => (calls++, [{ id: 'new-model', label: 'New' }])
    const codex = { providerId: 'cli-codex' as const, resolvedPath: '/x/codex', version: '1' }
    expect(await getCliModelCatalog({ ...codex, listModels })).toMatchObject({ models: [{ id: 'new-model' }], source: 'cli' })
    await getCliModelCatalog({ ...codex, listModels })
    expect(calls).toBe(1)
    const silent = async () => []
    expect(await getCliModelCatalog({ ...codex, version: '2', listModels: silent })).toEqual({ models: [] })
    expect(await getCliModelCatalog({ providerId: 'cli-claude', resolvedPath: '/x/claude', version: '2', parsedVersion: [2, 1, 332], listModels: silent })).toMatchObject({ source: 'curated' })
  })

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
