import { afterEach, describe, expect, it } from 'vitest'
import { DecisionPickers } from '../../src/main/app/decision-pickers'
import type { FreediveSettings } from '../../src/main/core/settings'

const made: DecisionPickers[] = []
afterEach(() => made.splice(0).forEach((pickers) => pickers.close()))

function pickers(input: { settings?: Partial<FreediveSettings>; saved?: Record<string, string>; env?: Record<string, string>; connected?: string[]; status?: number }): DecisionPickers {
  const settings = (input.settings ?? {}) as FreediveSettings
  const one = new DecisionPickers({
    settings: () => settings,
    brain: (id) => (settings.providers?.[id] ?? {}) as FreediveSettings,
    key: (id) => input.saved?.[id] ?? input.env?.[id],
    savedKey: (id) => input.saved?.[id],
    connected: () => input.connected ?? [],
    fetchImpl: () => (async () => new Response('{"answers":{}}', { status: input.status ?? 200 })) as unknown as typeof fetch
  })
  made.push(one)
  return one
}

const controls = [{ id: 1, role: 'button', label: 'OK', x: 1, y: 1 }]
const ask = (picker: ReturnType<DecisionPickers['for']>) => picker!.pick('확인 눌러 줘', controls, new AbortController().signal).catch(() => null)

describe('which decision model answers beside the brain', () => {
  it('keeps to the brain’s own company by itself', () => {
    const auto = pickers({ saved: { 'plan-ollama': 'k', gemini: 'g', openai: 'o' } })
    expect(auto.for('cli-claude')?.id).toBe('cli-claude:haiku')
    expect(auto.for('cli-opencode')?.id).toBe('opencode:jev-1.16')
    expect(auto.for('plan-ollama')?.id).toBe('clef:clef')
    expect(auto.for('gemini')?.id).toBe('gemini-decisions:gemini-decision-2')
    expect(auto.for('openai')?.id).toBe('openai-decisions:gpt-6-luna')
    // Keys saved for a brain are not used for another company's brain unasked.
    expect(auto.for('cli-codex')).toBeUndefined()
    // On an address of one's own the vendor is not asked.
    expect(pickers({ settings: { providers: { gemini: { baseUrl: 'https://proxy.example/v1' } } }, saved: { gemini: 'g' } }).for('gemini')).toBeUndefined()
  })

  it('uses a service by itself when its key was saved for deciding, but not one lying in the environment', () => {
    expect(pickers({ saved: { 'decider-typesafe': 'k' } }).for('cli-codex')?.id).toBe('typesafe:jev-1.16.0')
    expect(pickers({ env: { 'decider-typesafe': 'k' } }).for('cli-codex')).toBeUndefined()
    // Nor is OpenCode started unasked for another company's brain.
    expect(pickers({ env: { 'decider-opencode': 'k' }, connected: ['cli-opencode'] }).for('cli-codex')).toBeUndefined()
    // Chosen by name, the one in the environment is meant.
    expect(pickers({ settings: { decider: 'typesafe' }, env: { 'decider-typesafe': 'k' } }).for('cli-codex')?.id).toBe('typesafe:jev-1.16.0')
  })

  it('uses the OpenRouter key of the brain when OpenRouter was chosen by name', () => {
    expect(pickers({ settings: { decider: 'openrouter' }, saved: { 'api-openrouter': 'k' } }).for('cli-codex')?.id).toMatch(/^openrouter:/)
    expect(pickers({ settings: { decider: 'openrouter' } }).for('cli-codex')).toBeUndefined()
    // A key saved for the brain does not put OpenRouter beside another company's brain unasked.
    expect(pickers({ saved: { 'api-openrouter': 'k' } }).for('cli-codex')).toBeUndefined()
  })

  it('takes the quickest connected one when asked to, and the next while that one cannot answer', async () => {
    const all = pickers({ settings: { decider: 'connected' }, saved: { 'plan-ollama': 'k', gemini: 'g' }, connected: ['cli-claude'], status: 402 })
    const first = all.for('cli-codex')
    expect(first?.id).toBe('gemini-decisions:gemini-decision-2')
    await ask(first)
    const second = all.for('cli-codex')
    expect(second?.id).toBe('clef:clef')
    await ask(second)
    expect(all.for('cli-codex')?.id).toBe('cli-claude:haiku')
    // OpenCode signed in counts as connected; nothing connected is nothing asked.
    expect(pickers({ settings: { decider: 'connected' }, connected: ['cli-opencode'] }).for('cli-codex')?.id).toBe('opencode:jev-1.16')
    expect(pickers({ settings: { decider: 'connected' }, env: { gemini: 'g' } }).for('cli-codex')).toBeUndefined()
  })

  it('keeps one of each, follows the settings, and is off when told so', () => {
    const settings = { decider: 'clef' } as FreediveSettings
    const one = pickers({ settings, saved: { 'plan-ollama': 'k', 'decider-cloudflare': 'c' } })
    const kept = one.for('cli-codex')
    expect(one.for('gemini')).toBe(kept)
    settings.deciderServices = { clef: { model: 'clef-2' } }
    expect(one.for('gemini')?.id).toBe('clef:clef-2')
    // Cloudflare needs the account as well as the key.
    settings.decider = 'cloudflare'
    expect(one.for('gemini')).toBeUndefined()
    settings.deciderServices = { cloudflare: { accountId: '0123456789abcdef0123456789abcdef' } }
    expect(one.for('gemini')?.id).toBe('cloudflare:clef-2')
    settings.decider = 'off'
    expect(one.for('gemini')).toBeUndefined()
  })

  it('asks a server of one’s own without a key, and refuses an address that is not safe', () => {
    const own = (baseUrl: string) => pickers({ settings: { decider: 'systemone', deciderServices: { systemone: { baseUrl, model: 'clef-flash' } } } }).for('cli-codex')
    expect(own('localhost:11434/v1')?.id).toBe('systemone:clef-flash')
    expect(own('http://example.com/v1')).toBeUndefined()
    const compat = pickers({ settings: { decider: 'compat', providers: { 'openai-compatible': { baseUrl: 'http://localhost:11434/v1', model: 'clef-flash' } } } as never })
    expect(compat.for('cli-codex')?.id).toBe('systemone:clef-flash')
  })
})
