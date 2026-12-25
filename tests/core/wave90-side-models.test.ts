import { describe, expect, it } from 'vitest'
import { cheapModel, chosenSide, sideModelNow } from '@shared/side-models'

const brain = (providerId: string, more: object = {}) => ({ providerId, kind: providerId.startsWith('cli-') ? 'cli' : 'turn', ...more })

describe('who does the small jobs (TASK-90)', () => {
  it('auto: the cheap model of the same company, as its list writes it', () => {
    expect(sideModelNow('auto', brain('cli-codex', { model: 'gpt-6.2-sol' }), ['gpt-6.2-sol', 'gpt-6-luna'])).toEqual({ providerId: 'cli-codex', model: 'gpt-6-luna' })
    expect(sideModelNow(undefined, brain('cli-claude', { model: 'opus' }), ['opus', 'sonnet'])).toEqual({ providerId: 'cli-claude', model: 'haiku' })
    expect(cheapModel('plan-minimax', ['MiniMax-M4', 'deepseek-flash'])).toBe('deepseek-flash')
    expect(cheapModel('plan-ollama', ['deepseek-v4.1-flash', 'gemma4:31b'])).toBe('deepseek-v4.1-flash')
  })

  it('auto: the main model itself where no cheap one is known, but no agent that starts anew for every question', () => {
    expect(sideModelNow('auto', brain('openai-compatible', { model: 'some-model' }), ['some-model'])).toEqual({ providerId: 'openai-compatible', model: 'some-model' })
    expect(sideModelNow('auto', brain('cli-copilot'), ['gpt-6-luna'])).toBeUndefined()
    // Its cheap model is only known to be there once the list is.
    expect(sideModelNow('auto', brain('cli-antigravity'), undefined)).toBeUndefined()
    expect(sideModelNow('auto', brain('cli-antigravity'), ['gemini-4-hydrogen-low'])).toEqual({ providerId: 'cli-antigravity', model: 'gemini-4-hydrogen-low' })
    expect(sideModelNow('brain', brain('cli-copilot'), undefined)).toEqual({ providerId: 'cli-copilot' })
  })

  it('a server on this computer is not asked beside its own work, and may be asked beside another one’s', () => {
    const local = brain('openai-compatible', { model: 'local', onThisComputer: true })
    for (const choice of ['auto', 'brain', 'openai-compatible/local']) expect(sideModelNow(choice, local, undefined)).toBeUndefined()
    expect(sideModelNow('openai-compatible/local', brain('plan-step'), undefined)).toEqual({ providerId: 'openai-compatible', model: 'local' })
  })

  it('reads a choice whose model has slashes of its own, or none', () => {
    expect(chosenSide('plan-openrouter/openai/gpt-6-luna')).toEqual({ providerId: 'plan-openrouter', model: 'openai/gpt-6-luna' })
    expect(chosenSide('cli-kimi/')).toEqual({ providerId: 'cli-kimi' })
    expect([chosenSide('auto'), chosenSide('brain'), chosenSide(undefined)]).toEqual([undefined, undefined, undefined])
  })
})
