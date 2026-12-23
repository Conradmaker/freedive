import { describe, expect, it } from 'vitest'
import { screenRecipient, shortProviderLabel } from '../../src/renderer/src/lib/provider-ui'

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

describe('screenRecipient', () => {
  it('names who gets the screen for each kind of brain', () => {
    expect(screenRecipient('demo')).toEqual({ kind: 'none' })
    expect(screenRecipient('plan-minimax', 'https://api.minimax.cn/v1')).toEqual({ kind: 'company', name: 'MiniMax' })
    expect(screenRecipient('cli-claude')).toEqual({ kind: 'company', name: 'Anthropic' })
    expect(screenRecipient('openai-realtime')).toEqual({ kind: 'company', name: 'OpenAI' })
    expect(screenRecipient('cli-antigravity')).toEqual({ kind: 'company', name: 'Google' })
    expect(screenRecipient('openai-compatible')).toBeNull()
    expect(screenRecipient('openai-compatible', 'http://127.0.0.1:1234/v1')).toEqual({ kind: 'local' })
    expect(screenRecipient('openai-compatible', 'https://openrouter.ai/api/v1')).toEqual({ kind: 'company', name: 'openrouter.ai' })
    expect(screenRecipient('openai-compatible', 'not a url')).toBeNull()
    expect(screenRecipient('anthropic', 'https://proxy.example.com/v1')).toEqual({ kind: 'company', name: 'proxy.example.com' })
  })
})
