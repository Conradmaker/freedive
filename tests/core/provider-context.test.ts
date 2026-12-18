import { describe, expect, it } from 'vitest'
import { providerContext, providerErrorCode } from '../../src/main/core/orchestrator'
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

  it('says what kind of failure it was, so the UI can say what to do', () => {
    const cases: Array<[string, string]> = [
      ['HTTP 401: Incorrect API key provided', 'provider-auth'],
      ['OpenAI requires an API key. Add one in Settings or set OPENAI_API_KEY.', 'provider-auth'],
      ['Claude CLI reported an error: Not logged in · Please run /login', 'provider-auth'],
      ['HTTP 429: Rate limit reached for gpt-5', 'provider-rate'],
      ['Codex CLI failed (exit 1): You have hit your usage limit', 'provider-rate'],
      ['HTTP 404: The model `gpt-9` does not exist', 'provider-model'],
      ['HTTP 404: No endpoints found that support image input', 'provider-vision'],
      ['HTTP 400: Model does not support images. Please use a model that does.', 'provider-vision'],
      ['HTTP 500: this model is missing data required for image input', 'provider-vision'],
      ['HTTP 400: Qwen/Qwen3-8B is not a multimodal model', 'provider-vision'],
      ['Claude CLI timed out', 'provider-timeout'],
      ['This operation was aborted', 'provider-timeout'],
      ['fetch failed', 'provider-offline'],
      ['connect ECONNREFUSED 127.0.0.1:11434', 'provider-offline'],
      ['HTTP 529: Overloaded', 'provider-busy'],
      ['Provider returned an invalid action plan: actions[0].type', 'invalid-plan'],
      ['Claude CLI did not contain a JSON action plan', 'invalid-plan'],
      ['Something unexpected', 'provider-error']
    ]
    for (const [message, code] of cases) expect([message, providerErrorCode(message)]).toEqual([message, code])
  })
})
