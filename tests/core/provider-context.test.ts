import { describe, expect, it } from 'vitest'
import { providerContext } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

describe('provider errors name the brain that failed (Freefall 0.3.0)', () => {
  it('names the provider, model and server', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      providerId: 'openai-compatible',
      providers: { 'openai-compatible': { model: 'llama3.2', baseUrl: 'localhost:11434/v1' } }
    }
    expect(providerContext(settings)).toMatch(/· llama3\.2 · localhost:11434$/)
  })

  it('leaves out what is not set', () => {
    expect(providerContext({ ...DEFAULT_SETTINGS, providerId: 'demo', providers: {} })).not.toContain('·')
  })
})
