// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProviderDescriptor } from '@shared/provider'
import type { ProviderStatusV2 } from '@shared/provider-status'
import { PROVIDER_DESCRIPTORS } from '@shared/provider-descriptors'
import { DEFAULT_SETTINGS_V2, type SettingsViewV2 } from '@shared/settings-v2'
import { __setBridgeForTests } from '../../src/renderer/src/bridge'
import { ModelSwitcher } from '../../src/renderer/src/components/ModelSwitcher'
import { I18nProvider } from '../../src/renderer/src/i18n'
import { brainGroups, foldRows, quickGroups, searchModels, sideGroups, type QuickNames } from '../../src/renderer/src/lib/model-list'
import { useAppStore } from '../../src/renderer/src/store/app-store'
import { useSetupStore } from '../../src/renderer/src/store/setup-store'

const ready = (providerId: string, models?: ProviderStatusV2['models']): ProviderStatusV2 => ({
  providerId,
  health: 'ready',
  layers: { configured: true, connected: true, authenticated: true },
  checkedAt: 1,
  ...(models ? { models } : {})
})
const ollama = Array.from({ length: 25 }, (_, at) => ({ id: `cloud-model-${at + 1}` }))
const statuses: Record<string, ProviderStatusV2> = {
  'plan-step': ready('plan-step', [{ id: 'step-5' }, { id: 'step-3.7-flash' }]),
  'plan-minimax': ready('plan-minimax', [{ id: 'MiniMax-Blind', vision: false }, { id: 'MiniMax-M3.1-Flash-highspeed' }, { id: 'MiniMax-M3.1-Flash' }]),
  'plan-ollama': ready('plan-ollama', ollama),
  'cli-claude': ready('cli-claude', [{ id: 'claude-opus-5-5', label: 'Opus 5.5' }]),
  'cli-codex': { ...ready('cli-codex'), health: 'unauthenticated' }
}
const settings = (patch: Partial<SettingsViewV2> = {}): SettingsViewV2 =>
  ({
    ...DEFAULT_SETTINGS_V2,
    providerId: 'plan-step',
    providers: { 'plan-step': {}, 'cli-claude': { model: 'claude-opus-5-5' } },
    providerKeySource: { 'plan-ollama': { stored: true, active: 'stored' } },
    ...patch
  }) as SettingsViewV2

const groups = (patch: Partial<SettingsViewV2> = {}, speeds: Record<string, number> = {}) =>
  brainGroups({
    providers: PROVIDER_DESCRIPTORS,
    statuses,
    settings: settings(patch),
    activeId: patch.providerId ?? 'plan-step',
    speeds,
    label: (provider: ProviderDescriptor) => provider.label,
    cliDefaultName: 'CLI default'
  })

describe('model list', () => {
  it('has every model of the connected providers only, the one in use first', () => {
    expect(groups().map((group) => group.key)).toEqual(['plan-step', 'cli-claude', 'plan-minimax', 'plan-ollama'])
    expect(groups({ providerId: 'cli-claude' })[0]!.rows.map((row) => [row.name, row.current])).toEqual([
      ['Opus 5.5', true],
      ['CLI default', false]
    ])
  })

  it('marks the default as the current model when none was chosen, and picking switches provider and model together', () => {
    const [step, , minimax] = groups()
    expect(step!.rows.map((row) => [row.name, row.current, Boolean(row.recommended)])).toEqual([
      ['step-5', true, true],
      ['step-3.7-flash', false, false]
    ])
    // The quicker one that costs more is never the default; a model that cannot see comes last.
    expect(minimax!.rows.map((row) => row.name)).toEqual(['MiniMax-M3.1-Flash', 'MiniMax-M3.1-Flash-highspeed', 'MiniMax-Blind'])
    expect(minimax!.rows[2]!.blind).toBe(true)
    expect(minimax!.rows[0]!.patch).toEqual({ providerId: 'plan-minimax', provider: { providerId: 'plan-minimax', model: 'MiniMax-M3.1-Flash' } })
    // A CLI's own choice is saved as no model at all.
    expect(groups()[1]!.rows.find((row) => row.name === 'CLI default')!.patch.provider).toEqual({ providerId: 'cli-claude', model: null })
  })

  it('keeps a model name typed in by hand, and counts times measured without a model to the default', () => {
    const [step] = groups({ providers: { 'plan-step': { model: 'step-next' } } }, { 'plan-step/': 1200, 'plan-step/step-next': 900 })
    expect(step!.rows.map((row) => [row.name, row.current, row.ms])).toEqual([
      ['step-next', true, 900],
      ['step-5', false, 1200],
      ['step-3.7-flash', false, undefined]
    ])
  })

  it('folds a long provider with the current one in sight, and searches all of it', () => {
    const long = groups({ providers: { 'plan-ollama': { model: 'cloud-model-20' } } }).find((group) => group.key === 'plan-ollama')!
    expect(foldRows(long.rows)).toHaveLength(6)
    const current = long.rows.map((row) => ({ ...row, current: row.name === 'cloud-model-20' }))
    expect(foldRows(current).at(-1)!.name).toBe('cloud-model-20')
    expect(searchModels(groups(), 'model-25')[0]!.rows.map((row) => row.name)).toEqual(['cloud-model-25'])
  })

  it.each([
    ['flash', ['step-3.7-flash', 'MiniMax-M3.1-Flash', 'MiniMax-M3.1-Flash-highspeed']],
    ['플래시 미니맥스', ['MiniMax-M3.1-Flash', 'MiniMax-M3.1-Flash-highspeed']],
    ['클로드', ['CLI default', 'Opus 5.5']],
    ['claude-opus', ['Opus 5.5']],
    ['anthropic', ['CLI default', 'Opus 5.5']],
    ['nothing like it', []]
  ])('finds "%s" by model name, id or provider, as written or as said', (query, names) => {
    expect(searchModels(groups(), query).flatMap((group) => group.rows.map((row) => row.name))).toEqual(names)
  })

  it('finds a provider by its name in Hangul from the first syllables on', () => {
    expect(searchModels(groups(), '올라마')).toHaveLength(1)
    expect(searchModels(groups(), '올라')[0]!.rows).toHaveLength(25)
  })
})

const names: QuickNames = {
  howToChoose: 'How',
  auto: 'Automatic',
  autoNote: '',
  connected: 'Quickest',
  connectedNote: (name) => name ?? 'none',
  off: 'Off',
  notConnected: 'Not connected',
  mode: (mode) => mode
}

describe('quick click list', () => {
  it('has the ways to choose, then one row for each decision model that works with what is connected', () => {
    const list = quickGroups(settings(), statuses, names)
    expect(list.map((group) => [group.key, group.rows.map((row) => row.name)])).toEqual([
      ['how', ['Automatic', 'Quickest', 'Off']],
      ['clef', ['clef', 'clef-2']],
      ['claude', ['Claude Haiku']]
    ])
    expect(list[0]!.rows[0]!.current).toBe(true)
    expect(list[0]!.rows[1]!.note).toBe('clef')
  })

  it('picking a model sets the service and its model, and keeps the rest of its settings', () => {
    const cloudflare = { accountId: 'a'.repeat(32) }
    const view = settings({
      decider: 'cloudflare',
      deciderServices: { cloudflare },
      providerKeySource: { 'decider-cloudflare': { stored: true, active: 'stored' } } as never
    })
    const group = quickGroups(view, {}, names).find((entry) => entry.key === 'cloudflare')!
    expect(group.rows.map((row) => row.current)).toEqual([true, false, false])
    expect(group.rows[1]!.patch).toEqual({ decider: 'cloudflare', deciderServices: { cloudflare: { ...cloudflare, model: 'clef-flash' } } })
  })

  it('still shows the chosen one when its key is gone, and says so', () => {
    const group = quickGroups(settings({ decider: 'perplexity', providerKeySource: {} as never }), {}, names).find((entry) => entry.key === 'perplexity')!
    expect(group.rows[0]).toMatchObject({ current: true, note: 'Not connected' })
  })
})

describe('side jobs list', () => {
  const list = (patch: Partial<SettingsViewV2> = {}, known = statuses) =>
    sideGroups({
      providers: PROVIDER_DESCRIPTORS,
      statuses: known,
      settings: settings(patch),
      activeId: patch.providerId ?? 'plan-step',
      names: {
        howToChoose: 'How',
        auto: 'Automatic',
        now: (model) => `cheap: ${model}`,
        itself: 'itself',
        brain: 'Same',
        none: 'nobody',
        result: ({ kept, of }) => `${kept}/${of}`,
        resultTitle: 'kept',
        notConnected: 'Not connected',
        cliDefault: 'CLI default',
        label: (provider) => provider.label
      }
    })

  it('says who does them now, then has each connected provider with its cheap model first', () => {
    const known = { ...statuses, 'plan-step': ready('plan-step', [{ id: 'step-5' }, { id: 'step-3.7-flash' }, { id: 'deepseek-v4.1-flash' }]) }
    const [how, step, claude] = list({}, known)
    expect(how!.rows.map((row) => [row.name, row.note, row.current])).toEqual([
      ['Automatic', 'cheap: deepseek-v4.1-flash', true],
      ['Same', undefined, false]
    ])
    expect(step!.rows.map((row) => [row.name, Boolean(row.recommended), row.result])).toEqual([
      ['deepseek-v4.1-flash', true, '39/39'],
      ['step-5', false, '38/39'],
      ['step-3.7-flash', false, '15/15']
    ])
    expect(step!.rows[0]!.patch).toEqual({ sideModel: 'plan-step/deepseek-v4.1-flash' })
    // Claude Code takes the family's name, whatever its list has.
    expect(claude!.rows[0]).toMatchObject({ name: 'haiku', recommended: true, patch: { sideModel: 'cli-claude/haiku' } })
    expect(claude!.rows.find((row) => row.name === 'CLI default')!.patch).toEqual({ sideModel: 'cli-claude/' })
  })

  it('without a cheap one the main model does it; a live voice and a server on this computer have nobody', () => {
    expect(list()[0]!.rows[0]!.note).toBe('itself')
    const live = list({ providerId: 'openai-realtime' })
    expect(live[0]!.rows.map((row) => row.note)).toEqual(['nobody', 'nobody'])
    expect(live.map((group) => group.key)).not.toContain('openai-realtime')
    const local = { providerId: 'openai-compatible', providers: { 'openai-compatible': { baseUrl: 'http://localhost:11434/v1', model: 'local' } } }
    const known = { ...statuses, 'openai-compatible': ready('openai-compatible', [{ id: 'local' }]) }
    expect(list(local, known)[0]!.rows[0]!.note).toBe('nobody')
    expect(list(local, known).map((group) => group.key)).not.toContain('openai-compatible')
    expect(list({ ...local, providerId: 'plan-step' }, known).map((group) => group.key)).toContain('openai-compatible')
  })

  it('still shows the chosen one when it is no longer connected, and says so', () => {
    const gone = list({ sideModel: 'cli-codex/gpt-6-luna' }).find((group) => group.key === 'cli-codex')!
    expect(gone.rows.find((row) => row.current)).toMatchObject({ name: 'gpt-6-luna', note: 'Not connected' })
  })
})

describe('ModelSwitcher', () => {
  const invoke = vi.fn()
  const updateSettingsV2 = vi.fn(async () => ({ view: settings(), warnings: [] }))
  beforeEach(() => {
    invoke.mockReset().mockImplementation(async (channel: string, id?: string) => {
      if (channel === 'app.getState') return { modelSpeeds: { 'plan-step/step-5': 1240 } }
      if (channel === 'settings.getV2') return settings()
      if (channel === 'providers.checkV2') return ready(String(id), id === 'cli-codex' ? [{ id: 'gpt-new' }] : undefined)
      return undefined
    })
    updateSettingsV2.mockClear()
    __setBridgeForTests({ kind: 'electron', invoke, onEvent: () => () => undefined } as never)
    useAppStore.setState({ providers: PROVIDER_DESCRIPTORS, settings: { providerId: 'plan-step' } as never, phase: 'idle', screen: 'session', pendingApproval: undefined })
    useSetupStore.setState({ settingsV2: settings(), statusesV2: statuses, modelSpeeds: {}, asking: 0, updateSettingsV2 })
  })
  afterEach(() => {
    cleanup()
    __setBridgeForTests(undefined)
    useSetupStore.setState(useSetupStore.getInitialState(), true)
    useAppStore.setState({ settings: undefined, providers: [], screen: 'session' })
  })
  const show = (disabled = false) =>
    render(
      <I18nProvider initialLocale="en">
        <ModelSwitcher disabled={disabled} />
      </I18nProvider>
    )
  const marked = (): string => {
    const id = screen.getByTestId('model-search').getAttribute('aria-activedescendant')
    return document.getElementById(id ?? '')?.textContent ?? ''
  }

  it('names the model and provider in use, opens on it with the focus in the search', async () => {
    show()
    const button = screen.getByRole('button', { name: 'Model: step-5 StepFun Step Plan' })
    fireEvent.click(button)
    expect(screen.getByRole('combobox', { name: 'Search models' })).toHaveFocus()
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('step-5')
    expect(marked()).toContain('step-5')
    await waitFor(() => expect(screen.getByRole('option', { selected: true })).toHaveTextContent('usually 1.2 s'))
    expect(screen.getByRole('group', { name: 'Ollama Cloud' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /OpenAI/ })).toBeNull()
  })

  it('walks with the arrow keys, picks with Enter and gives the focus back', () => {
    show()
    fireEvent.click(screen.getByTestId('model-picker'))
    const search = screen.getByTestId('model-search')
    fireEvent.change(search, { target: { value: 'flash' } })
    expect(marked()).toContain('step-3.7-flash')
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    expect(marked()).toContain('MiniMax-M3.1-Flash')
    // Enter that only finishes a syllable picks nothing.
    fireEvent.keyDown(search, { key: 'Enter', isComposing: true })
    expect(updateSettingsV2).not.toHaveBeenCalled()
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(updateSettingsV2).toHaveBeenCalledWith({ providerId: 'plan-minimax', provider: { providerId: 'plan-minimax', model: 'MiniMax-M3.1-Flash' } })
    expect(screen.queryByTestId('model-switcher')).toBeNull()
    expect(screen.getByTestId('model-picker')).toHaveFocus()
  })

  it('Escape closes only the list', () => {
    const behind = vi.fn()
    window.addEventListener('keydown', behind)
    show()
    fireEvent.click(screen.getByTestId('model-picker'))
    fireEvent.keyDown(screen.getByTestId('model-search'), { key: 'Escape' })
    window.removeEventListener('keydown', behind)
    expect(screen.queryByTestId('model-switcher')).toBeNull()
    expect(screen.getByTestId('model-picker')).toHaveFocus()
    expect(behind).not.toHaveBeenCalled()
  })

  it('unfolds a long provider in place', () => {
    show()
    fireEvent.click(screen.getByTestId('model-picker'))
    const cloud = within(screen.getByRole('group', { name: 'Ollama Cloud' }))
    expect(cloud.getAllByRole('option')).toHaveLength(7)
    fireEvent.click(cloud.getByRole('option', { name: 'Show all 25 models' }))
    expect(cloud.getAllByRole('option')).toHaveLength(25)
    expect(marked()).toBe('cloud-model-7')
    expect(screen.getByTestId('model-switcher')).toBeInTheDocument()
  })

  it('the quick click has its own list, and its models are saved apart from the brain', () => {
    show()
    fireEvent.click(screen.getByTestId('model-picker'))
    fireEvent.click(screen.getByRole('radio', { name: 'Quick click' }))
    expect(screen.getByText(/It never sees the screen/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: /^clef-2/ }))
    expect(updateSettingsV2).toHaveBeenCalledWith({ decider: 'clef', deciderServices: { clef: { model: 'clef-2' } } })
  })

  it('the side jobs have their own list, and picking one leaves the main model alone', () => {
    show()
    fireEvent.click(screen.getByTestId('model-picker'))
    fireEvent.click(screen.getByRole('radio', { name: 'Background' }))
    expect(screen.getByText(/not screenshots/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: /^step-3\.7-flash/ }))
    expect(updateSettingsV2).toHaveBeenCalledWith({ sideModel: 'plan-step/step-3.7-flash' })
  })

  it('leads to Providers to connect more', () => {
    show()
    fireEvent.click(screen.getByTestId('model-picker'))
    fireEvent.click(screen.getByRole('button', { name: /Connect another model/ }))
    expect(useAppStore.getState().screen).toBe('providers')
  })

  it('asks once about a provider not checked yet, and only where there is something to ask', async () => {
    useSetupStore.setState({ statusesV2: { ...statuses, 'cli-codex': { ...statuses['cli-codex']!, health: 'unknown', checkedAt: 0 } } })
    const asked = (): string[] => invoke.mock.calls.filter(([channel]) => channel === 'providers.checkV2').map(([, id]) => String(id))
    show()
    fireEvent.click(screen.getByTestId('model-picker'))
    await waitFor(() => expect(screen.getByRole('option', { name: /^gpt-new/ })).toBeInTheDocument())
    await waitFor(() => expect(useSetupStore.getState().asking).toBe(0))
    expect(asked()).toContain('cli-codex')
    // No key: nothing to ask. Known already: nothing to ask.
    expect(asked().filter((id) => ['openai', 'anthropic', 'plan-kimi', 'plan-step', 'cli-claude', 'demo'].includes(id))).toEqual([])
    const before = asked().length
    fireEvent.click(screen.getByTestId('model-picker'))
    fireEvent.click(screen.getByTestId('model-picker'))
    await act(async () => undefined)
    expect(asked()).toHaveLength(before)
  })

  it('cannot be opened during a run, says why, and closes when one starts', () => {
    const { rerender } = show(true)
    expect(screen.getByTestId('model-picker')).toBeDisabled()
    expect(screen.getByTestId('model-picker')).toHaveAttribute('title', 'You can switch once this task ends.')
    const again = (disabled: boolean): void =>
      rerender(
        <I18nProvider initialLocale="en">
          <ModelSwitcher disabled={disabled} />
        </I18nProvider>
      )
    again(false)
    fireEvent.click(screen.getByTestId('model-picker'))
    expect(screen.getByTestId('model-switcher')).toBeInTheDocument()
    again(true)
    expect(screen.queryByTestId('model-switcher')).toBeNull()
  })
})
