import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, effectiveMode } from '../../src/main/core/settings'

describe('effectiveMode', () => {
  it('acts by default with a real provider (Skydive model)', () => {
    expect(DEFAULT_SETTINGS.mode).toBe('drive')
    expect(effectiveMode({ providerId: 'openai', mode: 'drive' })).toBe('drive')
  })

  it('respects the user rehearsal switch', () => {
    expect(effectiveMode({ providerId: 'openai', mode: 'dry-run' })).toBe('dry-run')
  })

  it('the offline Demo provider always rehearses', () => {
    expect(effectiveMode({ providerId: 'demo', mode: 'drive' })).toBe('dry-run')
  })
})
