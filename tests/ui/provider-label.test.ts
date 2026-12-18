import { describe, expect, it } from 'vitest'
import { shortProviderLabel } from '../../src/renderer/src/lib/provider-ui'

describe('shortProviderLabel', () => {
  it('drops the bracketed note in ASCII and full-width brackets', () => {
    const labels: Record<string, string> = {
      'descriptors.cli-codex.label': 'Codex CLI (ChatGPT subscription)',
      'descriptors.cli-claude.label': 'Claude Code CLI（Claude サブスクリプション）',
      'descriptors.demo.label': '演示（离线）'
    }
    const t = (_ns: 'providers', key: string): string => labels[key] ?? `providers.${key}`
    expect(shortProviderLabel({ id: 'cli-codex' }, t)).toBe('Codex CLI')
    expect(shortProviderLabel({ id: 'cli-claude' }, t)).toBe('Claude Code CLI')
    expect(shortProviderLabel({ id: 'demo' }, t)).toBe('演示')
    expect(shortProviderLabel({ id: 'openai', label: 'OpenAI' }, t)).toBe('OpenAI')
  })
})
