import { describe, expect, it } from 'vitest'
import { buildGeminiRequest } from '../../src/main/providers/turn/gemini'
import { buildOpenAIResponsesRequest } from '../../src/main/providers/turn/openai'

// TASK-89: a question on the side is no plan. It gets no plan's schema, and leaves the cache of the requests alone.
describe('a question on the side', () => {
  it('OpenAI', () => {
    const [plan, aside] = [{ sessionId: 's' }, { aside: true }].map((more) => buildOpenAIResponsesRequest({ model: 'gpt-5-mini', prompt: 'JSON please', ...more }))
    expect(JSON.stringify(plan)).toContain('freedive_action_plan')
    expect(plan).toHaveProperty('prompt_cache_key')
    expect(aside).toMatchObject({ text: { format: { type: 'json_object' } } })
    expect(aside).not.toHaveProperty('prompt_cache_key')
  })
  it('Gemini', () => {
    const config = (aside?: true): object => buildGeminiRequest({ prompt: 'JSON please', ...(aside ? { aside } : {}) })['generationConfig'] as object
    expect(config()).toHaveProperty('responseSchema')
    expect(config(true)).not.toHaveProperty('responseSchema')
  })
})
