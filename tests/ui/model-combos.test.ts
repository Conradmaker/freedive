import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { COMPAT_PRESETS } from '@shared/compat-presets'
import { decisionService } from '@shared/decision-models'
import { COMBO_BRAINS, COMBO_DECIDERS, FIRST_CLICK, MODEL_PAIRS, PLAN_SETS, type ComboBrain, type ComboDecider } from '@shared/model-combos'
import { PROVIDER_DESCRIPTORS } from '@shared/provider-descriptors'
import type { ProviderStatusV2 } from '@shared/provider-status'
import { DEFAULT_SETTINGS_V2, type SettingsViewV2 } from '@shared/settings-v2'
import { brandOf } from '../../src/renderer/src/components/ProviderLogo'
import { comboGroups, comboHighlight, modelPairs, planCards, type ComboInput, type ComboNames } from '../../src/renderer/src/lib/model-combos'

const names: ComboNames = {
  plans: 'Plans',
  models: 'Models',
  own: 'Own',
  set: (id) => `line ${id}`,
  provider: (provider) => provider.id,
  untried: 'untried',
  local: 'here',
  cliDefault: 'default',
  without: 'no decision model',
  either: (places) => places.join(' or '),
  parts: (brain, quick) => (quick ? `${brain} + ${quick}` : brain),
  result: ({ reached, of, seconds }) => `${reached}/${of} ${seconds}`
}
const ready = (providerId: string, models?: string[]): ProviderStatusV2 => ({
  providerId,
  health: 'ready',
  layers: { configured: true, connected: true, authenticated: true },
  checkedAt: 1,
  ...(models ? { models: models.map((id) => ({ id })) } : {})
})
const key = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, { stored: true, active: 'stored' }])) as SettingsViewV2['providerKeySource']
const input = (statuses: ProviderStatusV2[], patch: Partial<SettingsViewV2> = {}): ComboInput => ({
  providers: PROVIDER_DESCRIPTORS,
  statuses: Object.fromEntries(statuses.map((one) => [one.providerId, one])),
  settings: { ...DEFAULT_SETTINGS_V2, providerId: 'demo', providers: {}, providerKeySource: {}, ...patch } as SettingsViewV2,
  names
})

const claude = ready('cli-claude', ['opus', 'fable', 'sonnet', 'haiku'])
const codex = ready('cli-codex', ['gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'])
const ollama = ready('plan-ollama', ['gemma4:31b', 'deepseek-v4.1-flash:1214', 'glm-5.3-flash'])
const go = ready('cli-opencode', ['opencode-go/muse-ember-1.1', 'opencode-go/hy4-flash', 'opencode-go/kimi-k3.2-flash'])
const withOllama = { providerKeySource: key('plan-ollama') } as Partial<SettingsViewV2>

const brains: ComboBrain[] = Object.values(COMBO_BRAINS)
const deciders: ComboDecider[] = Object.values(COMBO_DECIDERS)

describe('what is recommended', () => {
  it('names providers and decision models that exist', () => {
    for (const { name, ways } of brains) for (const way of ways) expect(PROVIDER_DESCRIPTORS.some((provider) => provider.id === way.providerId), `${name} ${way.providerId}`).toBe(true)
    for (const { name, ways } of deciders) {
      for (const { mode, model } of ways) if (model) expect(decisionService(mode)?.models.some((one) => one.id === model), `${name} ${mode}`).toBe(true)
    }
  })

  it('needs one subscription or two, and has two or three pairs that come from just these', () => {
    for (const { id, plans, pairs, alone } of PLAN_SETS) {
      expect(plans.length, id).toBeLessThanOrEqual(2)
      expect([2, 3], id).toContain(pairs.length)
      for (const pair of pairs) {
        const brain: ComboBrain = COMBO_BRAINS[pair.brain]
        expect(brain.ways.some((way) => plans.some((plan) => plan === way.providerId)), `${id} ${pair.brain}`).toBe(true)
        // Without a decision model: none, or Claude's own quick one in its place.
        if (alone) expect([undefined, 'haiku'], id).toContain(pair.decider)
        else expect(['jev', 'clef'], id).toContain(pair.decider)
      }
    }
    expect(PLAN_SETS.some((set) => set.alone)).toBe(true)
  })

  it('has about fifteen popular models, each once, all with a number', () => {
    expect(MODEL_PAIRS.length).toBeGreaterThanOrEqual(14)
    expect(MODEL_PAIRS.length).toBeLessThanOrEqual(16)
    expect(new Set(MODEL_PAIRS.map((pair) => pair.brain)).size).toBe(MODEL_PAIRS.length)
    for (const { brain } of MODEL_PAIRS) {
      const { errands, osworld, name }: ComboBrain = COMBO_BRAINS[brain]
      if (brain !== 'local') expect(errands ?? osworld, name).toBeDefined()
    }
  })

  it('shows the numbers of docs/benchmarks.md, and the five errands add up to their mean', () => {
    const page = readFileSync('docs/benchmarks.md', 'utf8')
    for (const { name, errands, osworld } of brains) {
      if (!errands) continue
      const line = page.split('\n').find((one) => one.startsWith(`| ${name} |`) && one.includes(`| ${errands.reached}/${errands.of} | ${errands.seconds.toFixed(1)} s |`))
      expect(line, name).toBeDefined()
      if (osworld) expect(line, name).toContain(`| ${osworld.score.toFixed(1)}${osworld.part ? ' offline' : ''}, [${osworld.by}]`)
      expect(errands.each, name).toHaveLength(errands.of)
      expect(page, name).toContain(`| ${name} | ${errands.each!.map((one) => one.toFixed(1)).join(' | ')} | ${errands.seconds.toFixed(1)} |`)
      expect(Math.abs(errands.each!.reduce((sum, one) => sum + one, 0) / errands.of - errands.seconds), name).toBeLessThan(0.1)
    }
    expect(page).toContain(`| ${FIRST_CLICK.alone} → **${FIRST_CLICK.beside} s** (${FIRST_CLICK.pairs} pairs, sooner in 43) | ${FIRST_CLICK.whole} s |`)
  })

  it('has the mark of every provider, service and recommended model', () => {
    const file = (brand: string | undefined): boolean => brand !== undefined && existsSync(join('src/renderer/src/assets/brands', `${brand}.svg`))
    for (const { id } of PROVIDER_DESCRIPTORS) if (id !== 'demo' && id !== 'openai-compatible') expect(file(brandOf(id)), id).toBe(true)
    for (const { name } of brains) expect(file(brandOf('', name)), name).toBe(true)
    // Two small ones have none, and get their first letter.
    for (const { id, baseUrl } of COMPAT_PRESETS) if (!['trustedrouter', 'llamacpp'].includes(id)) expect(file(brandOf('openai-compatible', undefined, baseUrl)), id).toBe(true)
  })
})

describe('recommended plans', () => {
  const shape = (...args: Parameters<typeof input>) => planCards(input(...args)).map((card) => [card.id, card.ready])

  it('come with what is all there first, then what lacks one plan', () => {
    expect(shape([])[0]).toEqual(['claude-ollama', false])
    expect(shape([codex, ollama], withOllama).slice(0, 3)).toEqual([
      ['chatgpt-ollama', true],
      ['claude-ollama', false],
      ['step-ollama', false]
    ])
    // A single plan is no news to someone who has a set with it.
    expect(shape([codex, ollama], withOllama).at(-1)).toEqual(['ollama', true])
    expect(shape([ollama], withOllama)[0]).toEqual(['ollama', true])
  })

  it('keep to the plans of the set', () => {
    const card = planCards(input([claude, ollama], withOllama)).find((one) => one.id === 'claude-ollama')!
    expect(card.rows.map((row) => row.name)).toEqual(['Claude Sonnet 5.6 + clef', 'Gemma 4 31B + clef', 'Claude Opus 5.6 + clef'])
    expect(card.rows.every((row) => row.ready)).toBe(true)
    expect(card.rows[0]!.patch).toEqual({ providerId: 'cli-claude', provider: { providerId: 'cli-claude', model: null }, decider: 'clef', deciderServices: { clef: { model: 'clef' } } })
    expect(card.rows[2]!.patch.provider).toEqual({ providerId: 'cli-claude', model: 'opus' })
    // Ollama alone does not make the other plan's set ready, though one of its pairs would work.
    const half = planCards(input([ollama], withOllama)).find((one) => one.id === 'claude-ollama')!
    expect(half.ready).toBe(false)
    expect(half.plans.map((plan) => [plan.name, plan.ready])).toEqual([['Claude', false], ['Ollama Cloud', true]])
    expect(half.rows.map((row) => row.ready)).toEqual([false, true, false])
  })

  it('have a second best without a decision model', () => {
    const cards = planCards(input([claude, codex]), false)
    expect(cards.map((card) => card.id)).toEqual(['claude-chatgpt', 'minimax', 'claude', 'chatgpt'])
    expect(cards[0]!.rows.map((row) => row.name)).toEqual(['Claude Sonnet 5.6 + Claude Haiku', 'GPT-6.1 Terra'])
    expect(cards[0]!.rows.map((row) => row.patch.decider)).toEqual(['claude', 'off'])
  })

  it('say which plan gives what, and leave none of them out', () => {
    const gives = (id: string, withDecider: boolean) => planCards(input([]), withDecider).find((card) => card.id === id)!.gives.map(({ provider, model, as }) => `${provider.id}: ${model} (${as})`)
    expect(gives('claude-ollama', true)).toEqual(['cli-claude: Claude Sonnet 5.6 (brain)', 'plan-ollama: clef (quick)'])
    expect(gives('go', true)).toEqual(['cli-opencode: Muse Ember 1.1 (brain)', 'cli-opencode: jev-1.16 (quick)'])
    expect(gives('claude', false)).toEqual(['cli-claude: Claude Sonnet 5.6 (brain)', 'cli-claude: Claude Haiku (quick)'])
    expect(gives('claude-chatgpt', false)).toEqual(['cli-claude: Claude Sonnet 5.6 (brain)', 'cli-codex: GPT-6.1 Terra (brain)'])
    expect(gives('chatgpt', false)).toEqual(['cli-codex: GPT-6.1 Terra (brain)'])
  })

  it('know OpenCode without its Go plan', () => {
    const free = planCards(input([ready('cli-opencode', ['opencode/big-pickle'])])).find((card) => card.id === 'go')!
    expect(free.ready).toBe(false)
    expect(planCards(input([go])).find((card) => card.id === 'go')).toMatchObject({ ready: true, rows: [{ name: 'Muse Ember 1.1 + jev-1.16', patch: { decider: 'opencode' } }, {}, {}] })
  })
})

describe('recommended model pairs', () => {
  const row = (brain: string, ...args: Parameters<typeof input>) => modelPairs(input(...args)).find((one) => one.key === `models/${brain}`)!

  it('say where to get a model that is not there', () => {
    expect(row('sonnet', [])).toMatchObject({ name: 'Claude Sonnet 5.6 + jev-1.16', id: 'Claude or anthropic', from: [{ name: 'Claude', ready: false }, { name: 'anthropic' }, { name: 'api-openrouter' }], ready: false, connect: 'cli-claude', result: '5/5 5.7', osworld: { by: 'llm-stats.com' }, patch: {} })
  })

  it('put those that work right now first', () => {
    const rows = modelPairs(input([codex]))
    expect(rows.slice(0, 2).map((one) => one.key)).toEqual(['models/terra', 'models/sol'])
    expect(rows.slice(2).some((one) => one.ready)).toBe(false)
  })

  it('go by time or by score, and what has no number comes last', () => {
    const order = (by: 'time' | 'score') => modelPairs(input([]), true, by).map((one) => one.key.replace('models/', ''))
    expect(order('time').slice(0, 3)).toEqual(['gemma', 'glmFlash', 'deepseek'])
    expect(order('score').slice(0, 4)).toEqual(['opus', 'sonnet', 'ember', 'argon'])
    // Without a score: the quicker first.
    expect(order('score').slice(7, 9)).toEqual(['gemma', 'glmFlash'])
    for (const by of ['time', 'score'] as const) expect(order(by).at(-1)).toBe('local')
    // What works right now stays on top.
    expect(modelPairs(input([codex]), true, 'score').slice(0, 2).map((one) => one.key)).toEqual(['models/terra', 'models/sol'])
  })

  it('take the decision model asked for, else the best one connected, else none, and say so', () => {
    expect(row('sonnet', [claude]).patch).toMatchObject({ decider: 'auto' })
    expect(row('sonnet', [claude])).toMatchObject({ name: 'Claude Sonnet 5.6', id: 'Claude · no decision model' })
    expect(row('sonnet', [claude, ollama], withOllama)).toMatchObject({ name: 'Claude Sonnet 5.6 + clef', id: 'Claude · Ollama', patch: { decider: 'clef' } })
    expect(row('sonnet', [claude, ollama, go], withOllama)).toMatchObject({ name: 'Claude Sonnet 5.6 + jev-1.16', patch: { decider: 'opencode', deciderServices: { opencode: { model: 'jev-1.16' } } } })
    // Its own company's: nothing new to say.
    expect(row('gemma', [ollama], withOllama).id).toBe('Ollama Cloud')
  })

  it('do both with one OpenRouter key', () => {
    const openrouter = ready('api-openrouter', ['anthropic/claude-sonnet-5.6', 'google/gemma-4-31b-it'])
    expect(row('sonnet', [openrouter], { providerKeySource: key('api-openrouter') })).toMatchObject({
      name: 'Claude Sonnet 5.6 + jev-1.16',
      id: 'api-openrouter',
      patch: { providerId: 'api-openrouter', provider: { model: 'anthropic/claude-sonnet-5.6' }, decider: 'openrouter', deciderServices: { openrouter: { model: 'typesafe/jev-1.16' } } }
    })
  })

  it('work without a decision model as well', () => {
    const alone = modelPairs(input([claude, ollama], withOllama), false)
    expect(alone).toHaveLength(MODEL_PAIRS.length)
    expect(alone.every((one) => one.quick === undefined)).toBe(true)
    expect(alone.find((one) => one.key === 'models/sonnet')).toMatchObject({ name: 'Claude Sonnet 5.6', id: 'Claude', patch: { decider: 'off' } })
  })

  it('show the numbers of the connection they are taken from', () => {
    expect(row('deepseek', [ollama], withOllama)).toMatchObject({ result: '5/5 5.4', ranOn: 'Ollama Cloud' })
    expect(row('deepseek', [ready('plan-minimax', ['DeepSeek-Flash'])])).toMatchObject({ result: '5/5 9.3', ranOn: 'MiniMax' })
  })

  it('know the one in use, down to the decision model', () => {
    const using = { ...withOllama, providerId: 'cli-codex', providers: { 'cli-codex': { model: 'gpt-6.1-terra' } }, decider: 'clef', deciderServices: { clef: { model: 'clef' } } } as Partial<SettingsViewV2>
    expect(row('terra', [codex, ollama], using).current).toBe(true)
    expect(row('terra', [codex, ollama], { ...using, decider: 'off' }).current).toBe(false)
    expect(row('sol', [codex, ollama], using).current).toBe(false)
  })

  it('offer "only on this computer" for a server on this computer, never for one elsewhere', () => {
    const at = (baseUrl: string) => row('local', [ready('openai-compatible', ['qwen3.5:4b'])], { providers: { 'openai-compatible': { baseUrl, model: 'qwen3.5:4b' } } } as Partial<SettingsViewV2>)
    expect(at('http://localhost:11434/v1')).toMatchObject({ name: 'qwen3.5:4b', id: 'here', patch: { providerId: 'openai-compatible', decider: 'off' } })
    expect(at('https://openrouter.ai/api/v1')).toMatchObject({ ready: false, connect: 'openai-compatible', patch: {} })
  })
})

describe('the one thing to say elsewhere, and the short list', () => {
  it('is the recommended pair in use, else the best one that is there, else the plans to begin with', () => {
    expect(comboHighlight(input([]))).toMatchObject({ kind: 'start', card: { id: 'claude-ollama' } })
    expect(comboHighlight(input([codex, ollama], withOllama))).toMatchObject({ kind: 'best', row: { name: 'GPT-6.1 Terra + clef' } })
    expect(comboHighlight(input([codex]))).toMatchObject({ kind: 'best', row: { name: 'GPT-6.1 Terra' } })
    const using = { ...withOllama, providerId: 'plan-ollama', providers: { 'plan-ollama': { model: 'gemma4:31b' } }, decider: 'clef' } as Partial<SettingsViewV2>
    expect(comboHighlight(input([codex, ollama], using))).toMatchObject({ kind: 'current', row: { name: 'Gemma 4 31B + clef' } })
  })

  it('has the same two sections', () => {
    const groups = comboGroups(input([codex, ollama], withOllama))
    expect(groups.map((group) => group.label)).toEqual(['Plans', 'Models'])
    expect(groups[0]!.rows).toHaveLength(4)
    expect(groups[0]!.rows[0]).toMatchObject({ name: 'ChatGPT + Ollama Cloud', id: 'GPT-6.1 Terra + clef', patch: { providerId: 'cli-codex' } })
    // The missing plan is what a click leads to.
    expect(groups[0]!.rows[1]).toMatchObject({ name: 'Claude + Ollama Cloud', connect: 'cli-claude' })
    // One plan and no decision model: the second best comes first.
    expect(comboGroups(input([claude]))[0]!.rows[0]).toMatchObject({ name: 'Claude', id: 'Claude Sonnet 5.6 + Claude Haiku' })
  })

  it('still has an answer for a brain that is in no recommendation, and says so', () => {
    const [own] = comboGroups(input([ready('gemini', ['gemini-x'])]))
    expect(own).toMatchObject({ label: 'Own', rows: [{ key: 'own/gemini', id: 'gemini-3.5-flash-lite', note: 'untried', patch: { providerId: 'gemini' } }] })
  })
})
