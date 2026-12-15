import { describe, expect, it } from 'vitest'
import { resolveSmokeTargets, runCliSmoke, SMOKE_CLI_PROMPT } from '../../src/cli/smoke-cli'

describe('resolveSmokeTargets', () => {
  it('expands "all" and empty selectors to every CLI provider', () => {
    expect(resolveSmokeTargets('all')).toEqual(['cli-codex', 'cli-claude', 'cli-antigravity'])
    expect(resolveSmokeTargets('  ')).toEqual(['cli-codex', 'cli-claude', 'cli-antigravity'])
  })

  it('maps short names and accepts full provider ids', () => {
    expect(resolveSmokeTargets('Codex')).toEqual(['cli-codex'])
    expect(resolveSmokeTargets('claude')).toEqual(['cli-claude'])
    expect(resolveSmokeTargets('antigravity')).toEqual(['cli-antigravity'])
    expect(resolveSmokeTargets('cli-claude')).toEqual(['cli-claude'])
  })

  it('keeps the smoke prompt read-only', () => {
    expect(SMOKE_CLI_PROMPT).toContain('synthetic UI screenshot')
    expect(SMOKE_CLI_PROMPT).toContain('Do not propose clicks, typing')
  })
})

describe('runCliSmoke', () => {
  it('reports unknown providers without launching anything', async () => {
    const results = await runCliSmoke({ selector: 'does-not-exist' })
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ provider: 'does-not-exist', ok: false, error: 'Unknown provider id' })
    expect(results[0]?.durationMs).toBe(0)
  })
})
