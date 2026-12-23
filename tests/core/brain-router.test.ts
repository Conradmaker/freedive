import { describe, expect, it } from 'vitest'
import { BrainRouter } from '../../src/main/core/brain-router'

const all = ['cli-claude', 'cli-codex', 'cli-antigravity', 'openai-compatible']

describe('brain routing', () => {
  it('stays with the chosen brain unless the person allowed another', () => {
    const router = new BrainRouter(() => 0)
    router.failed('cli-antigravity', 'provider-rate')
    expect(router.pick({ routing: 'fixed', chosen: 'cli-antigravity', connected: all })).toBe('cli-antigravity')
    expect(router.next({ routing: 'fixed', connected: all, tried: ['cli-antigravity'] })).toBeUndefined()
  })

  it('keeps the chosen brain in charge, and comes back to it when its rest is over', () => {
    let now = 0
    const router = new BrainRouter(() => now)
    const pick = (): string => router.pick({ routing: 'backup', chosen: 'cli-antigravity', connected: all })
    expect(pick()).toBe('cli-antigravity')
    router.failed('cli-antigravity', 'provider-rate')
    expect(pick()).toBe('cli-claude')
    router.failed('cli-claude', 'provider-auth')
    expect(router.next({ routing: 'backup', connected: all, tried: ['cli-claude'] })).toBe('cli-codex')
    now += 10 * 60_000 + 1
    expect(pick()).toBe('cli-antigravity')
    router.failed('cli-antigravity', 'provider-auth')
    router.forgive('cli-antigravity')
    expect(pick()).toBe('cli-antigravity')
    // Nobody else is connected: the chosen one is asked again, and says what is wrong.
    router.failed('cli-antigravity', 'provider-rate')
    expect(router.pick({ routing: 'backup', chosen: 'cli-antigravity', connected: ['cli-antigravity'] })).toBe('cli-antigravity')
  })

  it('takes the quickest, by its own numbers once it has three', () => {
    const router = new BrainRouter(() => 0)
    const pick = (current?: string): string => router.pick({ routing: 'fastest', chosen: 'cli-antigravity', connected: all, ...(current ? { current } : {}) })
    expect(pick()).toBe('cli-claude')
    // A local model that turns out quick here is only known to be so after it was used.
    for (const ms of [900, 5000, 800]) router.answered('openai-compatible', ms)
    expect(router.expectedMs('openai-compatible')).toBe(900)
    expect(pick('cli-claude')).toBe('openai-compatible')
    router.answered('cli-claude', 9000)
    expect(router.expectedMs('cli-claude')).toBe(1650)
  })

  it('does not change brains for a small difference', () => {
    const router = new BrainRouter(() => 0)
    for (let i = 0; i < 5; i += 1) router.answered('cli-codex', 1500)
    expect(router.pick({ routing: 'fastest', chosen: 'cli-claude', connected: all, current: 'cli-claude' })).toBe('cli-claude')
    for (let i = 0; i < 5; i += 1) router.answered('cli-codex', 1000)
    expect(router.pick({ routing: 'fastest', chosen: 'cli-claude', connected: all, current: 'cli-claude' })).toBe('cli-codex')
  })
})
