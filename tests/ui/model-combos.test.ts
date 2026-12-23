import { describe, expect, it } from 'vitest'
import { decisionService } from '@shared/decision-models'
import { BEST_QUICK, MODEL_COMBOS } from '@shared/model-combos'
import { PROVIDER_DESCRIPTORS } from '@shared/provider-descriptors'
import type { ProviderStatusV2 } from '@shared/provider-status'
import { DEFAULT_SETTINGS_V2, type SettingsViewV2 } from '@shared/settings-v2'
import { comboGroups, type ComboNames } from '../../src/renderer/src/lib/model-combos'

const names: ComboNames = {
  best: 'Best',
  more: 'More',
  subscribe: 'Plans',
  subscribeMore: 'More plans',
  name: (id) => id,
  note: (id) => `plan ${id}`,
  provider: (provider) => provider.id,
  untried: 'untried',
  cliDefault: 'default',
  shares: (company) => `${company} hears the names.`,
  parts: (brain, quick) => (quick ? `${brain} + ${quick}` : brain),
  result: ({ reached, of, seconds }) => `${reached}/${of} ${seconds}`
}
const ready = (providerId: string, models?: ProviderStatusV2['models']): ProviderStatusV2 => ({
  providerId,
  health: 'ready',
  layers: { configured: true, connected: true, authenticated: true },
  checkedAt: 1,
  ...(models ? { models } : {})
})
const settings = (patch: Partial<SettingsViewV2> = {}): SettingsViewV2 => ({ ...DEFAULT_SETTINGS_V2, providerId: 'demo', providers: {}, providerKeySource: {}, ...patch }) as SettingsViewV2
const groups = (statuses: ProviderStatusV2[], patch: Partial<SettingsViewV2> = {}) =>
  comboGroups({ providers: PROVIDER_DESCRIPTORS, statuses: Object.fromEntries(statuses.map((one) => [one.providerId, one])), settings: settings(patch), names })
const row = (id: string, ...args: Parameters<typeof groups>) => groups(...args).flatMap((group) => group.rows).find((one) => one.key === `combo/${id}`)!
const ollamaKey = { providerKeySource: { 'plan-ollama': { stored: true, active: 'stored' } } } as Partial<SettingsViewV2>

describe('recommended combinations', () => {
  it('name providers, models and decision models that exist', () => {
    expect(new Set(MODEL_COMBOS.map((combo) => combo.id)).size).toBe(MODEL_COMBOS.length)
    for (const { id, providerId, quick: chosen } of MODEL_COMBOS) {
      expect(PROVIDER_DESCRIPTORS.some((provider) => provider.id === providerId), id).toBe(true)
      for (const quick of chosen === 'best' ? BEST_QUICK : [chosen]) {
        const service = decisionService(quick.mode)
        if (quick.model) expect(service?.models.some((model) => model.id === quick.model), id).toBe(true)
      }
    }
  })

  const shape = (...args: Parameters<typeof groups>) => groups(...args).map((group) => [group.label, group.rows.map((one) => one.key.slice('combo/'.length))])

  it('recommends the one that fits what is connected, then what else works, then other plans', () => {
    expect(shape([ready('plan-minimax'), ready('plan-step', [{ id: 'step-5' }])])).toEqual([
      ['Best', ['step']],
      ['More', ['minimax']],
      ['More plans', ['sure', 'chatgpt', 'quickest']]
    ])
    expect(shape([ready('plan-minimax'), ready('cli-claude')])[0]).toEqual(['Best', ['sure']])
    expect(groups([ready('cli-claude')])[0]!.rows[0]).toMatchObject({ recommended: true, name: 'sure' })
    // Two brains: one can take over from the other. That is a need of its own, never the general answer.
    expect(row('unbroken', [ready('cli-claude'), ready('cli-codex')]).patch).toMatchObject({ providerId: 'cli-claude', decider: 'connected', brainRouting: 'backup' })
  })

  it('names the plans to get first when there is none, and what needs no plan', () => {
    expect(shape([])).toEqual([['Plans', ['sure', 'chatgpt', 'step', 'private']]])
    expect(groups([])[0]!.rows[0]).toMatchObject({ name: 'plan sure', id: 'sure · Claude Sonnet', result: '5/5 5.7', connect: 'cli-claude', patch: {} })
  })

  it('takes the best measured decision model that is connected', () => {
    const quick = (statuses: ProviderStatusV2[], patch: Partial<SettingsViewV2> = {}) => row('sure', [ready('cli-claude'), ...statuses], patch)
    expect(quick([]).patch).toMatchObject({ decider: 'auto' })
    expect(quick([ready('plan-ollama')], ollamaKey)).toMatchObject({ id: 'Claude Sonnet + clef', patch: { decider: 'clef' } })
    expect(quick([ready('plan-ollama'), ready('cli-opencode')], ollamaKey)).toMatchObject({ id: 'Claude Sonnet + jev-1.16', note: 'plan sure · OpenCode hears the names.', patch: { decider: 'opencode' } })
  })

  it('still has an answer for a brain we have not measured, and says so', () => {
    const [best] = groups([ready('gemini', [{ id: 'gemini-x', label: 'Gemini X' }])])
    expect(best!.rows[0]).toMatchObject({ key: 'combo/own-gemini', name: 'gemini', note: 'untried', patch: { providerId: 'gemini' } })
    expect(best!.rows[0]).not.toHaveProperty('result')
  })

  it('sets the brain and the quick click together, and says what the second company gets', () => {
    const both = row('step', [ready('plan-step', [{ id: 'step-3.7-flash' }, { id: 'step-5' }]), ready('plan-ollama')], ollamaKey)
    expect(both.patch).toEqual({
      providerId: 'plan-step',
      provider: { providerId: 'plan-step', model: 'step-5' },
      decider: 'clef',
      deciderServices: { clef: { model: 'clef' } },
      brainRouting: 'fixed'
    })
    expect(both.id).toBe('Step 5 + clef')
    expect(both.note).toBe('plan step · Ollama hears the names.')
    // Its own company's: nothing new to say.
    expect(row('quickest', [ready('plan-ollama', [{ id: 'gemma4:31b' }])], ollamaKey).note).toBe('plan quickest')
  })

  it('names the model it really sets where the measured one is not sold, without our numbers', () => {
    const go = (models: ProviderStatusV2['models']) => row('opencode', [ready('cli-opencode', models)])
    expect(go([{ id: 'opencode-go/gpt-6-luna' }, { id: 'opencode-go/muse-ember-1.1' }])).toMatchObject({ id: 'Muse Ember 1.1 + jev-1.16', result: '5/5 5.9', patch: { provider: { model: 'opencode-go/muse-ember-1.1' } } })
    const without = go([{ id: 'opencode-go/gpt-6-luna', label: 'GPT-6 Luna' }])
    expect(without).toMatchObject({ id: 'default + jev-1.16', patch: { provider: { model: null } } })
    expect(without).not.toHaveProperty('result')
  })

  it('leaves the quick click to choose for itself without its key', () => {
    const alone = row('step', [ready('plan-step', [{ id: 'step-5' }])])
    expect(alone.patch).toMatchObject({ providerId: 'plan-step', decider: 'auto' })
    expect(alone.patch).not.toHaveProperty('deciderServices')
    expect(alone).toMatchObject({ id: 'Step 5', note: 'plan step' })
  })

  it('knows the one in use, down to the quick click', () => {
    const statuses = [ready('plan-step', [{ id: 'step-5' }]), ready('plan-ollama')]
    const using = { ...ollamaKey, providerId: 'plan-step', providers: { 'plan-step': { model: 'step-5' } }, decider: 'clef', deciderServices: { clef: { model: 'clef' } } } as Partial<SettingsViewV2>
    expect(row('step', statuses, using).current).toBe(true)
    expect(row('step', statuses, { ...using, decider: 'off' }).current).toBe(false)
    expect(row('step', statuses, { ...using, brainRouting: 'backup' }).current).toBe(false)
  })

  it('offers "only on this computer" for a server on this computer, never for one elsewhere', () => {
    const at = (baseUrl: string) => row('private', [ready('openai-compatible', [{ id: 'qwen3.5:4b' }])], { providers: { 'openai-compatible': { baseUrl, model: 'qwen3.5:4b' } } } as Partial<SettingsViewV2>)
    expect(at('http://localhost:11434/v1')).toMatchObject({ id: 'qwen3.5:4b', patch: { providerId: 'openai-compatible', decider: 'off', brainRouting: 'fixed' } })
    // It is no "only here" then, and nothing else is measured: the plans come first.
    expect(at('https://openrouter.ai/api/v1')).toMatchObject({ connect: 'openai-compatible', patch: {} })
  })
})
