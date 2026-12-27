import { describe, expect, it, vi } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderDescriptor, ProviderRequest, ProviderResponse } from '@shared/provider'
import {
  canEarlyStart,
  classifyEarlyAction,
  partitionEarlyActions,
  transcriptMatchesPartial
} from '../../src/main/core/early-start'
import { Orchestrator, type DispatchContext, type InputDriver } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

const display: DisplaySnapshot = {
  id: 1,
  name: 'Test Display',
  bounds: { x: 0, y: 0, width: 1000, height: 1000 },
  workArea: { x: 0, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: true
}

class FakeDriver implements InputDriver {
  readonly id = 'fake'
  executed: Action[] = []
  async execute(action: Action, _ctx: DispatchContext) {
    this.executed.push(action)
    return { ok: true, detail: 'executed' }
  }
  async releaseKeys(): Promise<void> {}
}

const descriptor: ProviderDescriptor = {
  id: 'scripted',
  label: 'Scripted',
  kind: 'turn',
  transport: 'offline',
  description: 'test',
  capabilities: {
    vision: false,
    streaming: false,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: false,
    requiresCli: false
  }
}

interface HarnessOptions {
  mode?: 'dry-run' | 'drive'
  earlyStart?: boolean
  actions?: Action[]
  planDelayMs?: number
}

function makeHarness(options: HarnessOptions = {}) {
  const driver = new FakeDriver()
  const events: EngineEvent[] = []
  let settings: FreediveSettings = {
    ...DEFAULT_SETTINGS,
    mode: options.mode ?? 'drive',
    providerId: 'scripted',
    localCommands: false,
    approvalMode: 'full-access'
  }
  const calls: { prompt: string; aborted: () => boolean }[] = []
  const provider: Provider = {
    descriptor,
    plan: async (request: ProviderRequest): Promise<ProviderResponse> => {
      calls.push({ prompt: request.prompt, aborted: () => request.signal.aborted })
      if (options.planDelayMs) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, options.planDelayMs)
          request.signal.addEventListener('abort', () => {
            clearTimeout(timer)
            resolve()
          }, { once: true })
        })
      }
      return {
        providerId: 'scripted',
        actions: options.actions ?? [{ type: 'scroll', direction: 'down', amount: 3 }],
        latency: { inferenceMs: 0 }
      }
    }
  }
  const orchestrator = new Orchestrator({
    platform: {
      driver,
      activeApp: () => ({ name: 'Mail' }),
      isSecureFieldFocused: () => false
    },
    frames: {
      snapshot: async () => ({
        mimeType: 'image/jpeg',
        dataBase64: 'AAAA',
        width: 100,
        height: 100,
        display,
        capturedAt: Date.now()
      })
    },
    getProvider: () => provider,
    settings: () => settings,
    emit: (event) => events.push(event),
    earlyStart: options.earlyStart ?? true
  })
  return {
    orchestrator,
    driver,
    events,
    calls,
    setMode(mode: FreediveSettings['mode']) {
      settings = { ...settings, mode }
    }
  }
}

function earlyEvents(events: EngineEvent[]) {
  return events.filter((e) => e.type === 'session.earlyStart')
}

describe('early-start gate', () => {
  it('requires enabled + Drive + both scores >= 0.7 (fail-closed on null)', () => {
    const base = { addressed_to_agent: 0.8, intent_complete: 0.9 } as const
    expect(canEarlyStart({ enabled: true, mode: 'drive', answers: { ...base, target: null, step_done: null, risk: null, needs_replan: null } })).toBe(true)
    expect(canEarlyStart({ enabled: false, mode: 'drive', answers: { ...base, target: null, step_done: null, risk: null, needs_replan: null } })).toBe(false)
    expect(canEarlyStart({ enabled: true, mode: 'dry-run', answers: { ...base, target: null, step_done: null, risk: null, needs_replan: null } })).toBe(false)
    expect(canEarlyStart({ enabled: true, mode: 'drive', answers: { addressed_to_agent: 0.69, intent_complete: 0.9, target: null, step_done: null, risk: null, needs_replan: null } })).toBe(false)
    expect(canEarlyStart({ enabled: true, mode: 'drive', answers: { addressed_to_agent: null, intent_complete: 0.9, target: null, step_done: null, risk: null, needs_replan: null } })).toBe(false)
  })

  it('classifies only reversible/navigation actions as early-safe', () => {
    const reversible: Action[] = [
      { type: 'scroll', direction: 'down', amount: 3 },
      { type: 'move', x: 1, y: 2 },
      { type: 'annotate', annotation: { kind: 'circle', x: 1, y: 2, radius: 4 } },
      { type: 'wait', ms: 100 },
      { type: 'say', text: 'hi' },
      { type: 'open-app', app: 'Mail' },
      { type: 'key', keys: ['arrowdown'] }
    ]
    for (const action of reversible) {
      expect(classifyEarlyAction(action).reversible, action.type).toBe(true)
    }
    const deferred: Action[] = [
      { type: 'type', text: 'delete everything' },
      { type: 'key', keys: ['enter'] },
      { type: 'key', keys: ['cmd', 'c'] },
      { type: 'key', keys: ['cmd', 'backspace'] },
      { type: 'click', x: 500, y: 500 },
      { type: 'drag', from: { x: 1, y: 1 }, to: { x: 2, y: 2 } }
    ]
    for (const action of deferred) {
      expect(classifyEarlyAction(action).reversible, action.type).toBe(false)
    }
  })

  it('partitions a mixed plan, executing only the reversible subset', () => {
    const actions: Action[] = [
      { type: 'scroll', direction: 'down', amount: 2 },
      { type: 'type', text: 'send it' },
      { type: 'click', x: 1, y: 1 }
    ]
    const { executable, deferred } = partitionEarlyActions(actions)
    expect(executable.map((a) => a.type)).toEqual(['scroll'])
    expect(deferred.map((d) => d.action.type)).toEqual(['type', 'click'])
  })

  it('does nothing before what comes ahead of it: only the beginning is taken', () => {
    const [down, press, up]: Action[] = [{ type: 'scroll', x: 500, y: 500, direction: 'down', amount: 3 }, { type: 'click', x: 1, y: 1 }, { type: 'scroll', x: 500, y: 500, direction: 'up', amount: 3 }]
    const { executable, deferred } = partitionEarlyActions([down!, press!, up!])
    expect(executable).toEqual([down])
    expect(deferred.map(({ action, reason }) => [action, reason])).toEqual([[press, expect.any(String)], [up, 'it comes after one that waits']])
  })

  it('matches finals that continue the partial and rejects divergences', () => {
    expect(transcriptMatchesPartial('scroll down', 'scroll down please')).toBe(true)
    expect(transcriptMatchesPartial('open the mail', 'open the mail app')).toBe(true)
    expect(transcriptMatchesPartial('scroll down', 'delete the draft')).toBe(false)
    expect(transcriptMatchesPartial('', 'scroll down')).toBe(false)
  })
})

describe('early start in the orchestrator', () => {
  it('executes only reversible actions before the final transcript (Drive, enabled)', async () => {
    const h = makeHarness({
      earlyStart: true,
      actions: [
        { type: 'scroll', direction: 'down', amount: 3 },
        { type: 'type', text: 'secret draft' },
        { type: 'key', keys: ['cmd', 'enter'] }
      ]
    })
    await h.orchestrator.handlePartialTranscript('scroll down and send')
    expect(h.driver.executed.map((a) => a.type)).toEqual(['scroll'])
    expect(earlyEvents(h.events).some((e) => e.phase === 'started')).toBe(true)
  })

  it('does nothing when the off-switch is on', async () => {
    const h = makeHarness({ earlyStart: false })
    await h.orchestrator.handlePartialTranscript('scroll down')
    expect(h.driver.executed).toHaveLength(0)
    expect(earlyEvents(h.events)).toHaveLength(0)
  })

  it('does nothing in dry-run mode even when enabled', async () => {
    const h = makeHarness({ earlyStart: true, mode: 'dry-run' })
    await h.orchestrator.handlePartialTranscript('scroll down')
    expect(h.driver.executed).toHaveLength(0)
  })

  it('commits when the final transcript matches the partial without duplicate execution or duplicate model call', async () => {
    const h = makeHarness({ earlyStart: true })
    await h.orchestrator.handlePartialTranscript('scroll down')
    expect(h.driver.executed).toEqual([{ type: 'scroll', direction: 'down', amount: 3 }])
    expect(h.calls).toHaveLength(1)
    await h.orchestrator.sendText('scroll down')
    const phases = earlyEvents(h.events).map((e) => e.phase)
    expect(phases).toContain('started')
    expect(phases).toContain('committed')
    // Already completed during early start: zero duplicate scroll and zero duplicate LLM call.
    expect(h.driver.executed).toEqual([{ type: 'scroll', direction: 'down', amount: 3 }])
    expect(h.calls).toHaveLength(1)
  })

  it('skips already-executed reversible prefix when a mixed early plan commits', async () => {
    const h = makeHarness({
      earlyStart: true,
      actions: [
        { type: 'scroll', direction: 'down', amount: 3 },
        { type: 'type', text: 'hello' }
      ]
    })
    await h.orchestrator.handlePartialTranscript('scroll down and type hello')
    expect(h.driver.executed.map((a) => a.type)).toEqual(['scroll'])
    await h.orchestrator.sendText('scroll down and type hello')
    expect(h.driver.executed.map((a) => a.type)).toEqual(['scroll', 'type'])
  })

  it('discards via epoch bump when the final transcript diverges', async () => {
    const h = makeHarness({ earlyStart: true })
    await h.orchestrator.handlePartialTranscript('scroll down')
    const epochAfterPartial = h.orchestrator.snapshot.epoch
    await h.orchestrator.sendText('delete the selected text instead')
    expect(h.orchestrator.snapshot.epoch).toBeGreaterThan(epochAfterPartial)
    const phases = earlyEvents(h.events).map((e) => e.phase)
    expect(phases).toContain('discarded')
  })

  it('discards when a later partial changes direction', async () => {
    const h = makeHarness({ earlyStart: true })
    await h.orchestrator.handlePartialTranscript('scroll down')
    await h.orchestrator.handlePartialTranscript('actually open the calendar')
    const phases = earlyEvents(h.events).map((e) => e.phase)
    expect(phases).toContain('started')
    expect(phases).toContain('discarded')
  })

  it('emits transcript.partial and decision.detail events for UI consumption', async () => {
    const h = makeHarness({ earlyStart: true })
    await h.orchestrator.handlePartialTranscript('scroll down')
    expect(h.events.some((e) => e.type === 'transcript.partial')).toBe(true)
    expect(h.events.some((e) => e.type === 'decision.detail')).toBe(true)
    // The compact legacy 'decision' verdict is emitted on the final turn.
    await h.orchestrator.sendText('scroll down')
    expect(h.events.some((e) => e.type === 'decision')).toBe(true)
  })

  it('stop() during a provisional plan prevents late execution', async () => {
    const h = makeHarness({ earlyStart: true, planDelayMs: 60 })
    const provisional = h.orchestrator.handlePartialTranscript('scroll down')
    await vi.waitFor(() => {
      expect(earlyEvents(h.events).some((e) => e.phase === 'started')).toBe(true)
    })
    await h.orchestrator.stop('user')
    await provisional
    // The provider call was aborted mid-flight; nothing may execute afterwards.
    expect(h.driver.executed).toHaveLength(0)
  })
})

describe('planning at the pause before speech ends (prefetch)', () => {
  it('starts the plan at the pause, and the turn for the same sentence takes it: one model call', async () => {
    const h = makeHarness({ planDelayMs: 30 })
    await h.orchestrator.startSession()
    await h.orchestrator.prefetchPlan('scroll down')
    expect(h.calls).toHaveLength(1)
    await h.orchestrator.sendText('Scroll down.')
    expect(h.calls).toHaveLength(1)
    expect(h.driver.executed).toEqual([{ type: 'scroll', direction: 'down', amount: 3 }])
  })

  it('drops it when the user goes on speaking or says something else', async () => {
    const h = makeHarness({ planDelayMs: 30 })
    await h.orchestrator.startSession()
    await h.orchestrator.prefetchPlan('scroll down')
    h.orchestrator.cancelPrefetch()
    expect(h.calls[0]?.aborted()).toBe(true)
    await h.orchestrator.sendText('scroll down')
    expect(h.calls).toHaveLength(2)

    await h.orchestrator.prefetchPlan('scroll down')
    await h.orchestrator.sendText('scroll down to the comments')
    expect(h.calls[2]?.aborted()).toBe(true)
    expect(h.calls).toHaveLength(4)
  })

  it('the turn takes the plan started from the words heard while speaking, if the sentence ends there', async () => {
    const h = makeHarness({ planDelayMs: 300, actions: [{ type: 'scroll', direction: 'down', amount: 3 }] })
    await h.orchestrator.startSession()
    // The plan is still on its way when the final transcript arrives.
    const provisional = h.orchestrator.handlePartialTranscript('scroll down')
    await vi.waitFor(() => expect(h.calls).toHaveLength(1), { interval: 5 })
    // The pause after it asks for the same words: no second request.
    await h.orchestrator.prefetchPlan('scroll down.')
    await h.orchestrator.sendText('Scroll down')
    await provisional
    expect(h.calls).toHaveLength(1)
    expect(h.calls[0]?.aborted()).toBe(false)
    // Done once, by the turn: not again by the provisional plan.
    expect(h.driver.executed).toEqual([{ type: 'scroll', direction: 'down', amount: 3 }])
  })

  it('never prefetches with "start while speaking" off, or outside Drive', async () => {
    const off = makeHarness({ earlyStart: false })
    await off.orchestrator.startSession()
    await off.orchestrator.prefetchPlan('scroll down')
    expect(off.calls).toHaveLength(0)
    const dry = makeHarness({ mode: 'dry-run' })
    await dry.orchestrator.startSession()
    await dry.orchestrator.prefetchPlan('scroll down')
    expect(dry.calls).toHaveLength(0)
  })
})
