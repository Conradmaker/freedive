import { describe, expect, it } from 'vitest'
import { ACTION_PLAN_JSON_SCHEMA, stripElementFromActionSchema, toStrictJsonSchema } from '@shared/action-schema'
import { PROVIDER_DESCRIPTORS } from '@shared/provider-descriptors'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderRequest } from '@shared/provider'
import { ActionStream } from '../../src/main/core/action-stream'
import { forgetWorkflowNote } from '../../src/main/core/memory'
import { Orchestrator, type ObservedFrame } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import { GEMINI_PLAN_SCHEMA } from '../../src/main/providers/gemini-plan-schema'

const DISPLAY = {
  id: 1,
  name: 'Main',
  bounds: { x: 0, y: 0, width: 1000, height: 1000 },
  workArea: { x: 0, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: true
}

function makeFrame(tag: string, at = 1000): ObservedFrame {
  return {
    mimeType: 'image/jpeg',
    dataBase64: Buffer.from(tag).toString('base64'),
    width: 1000,
    height: 1000,
    display: DISPLAY,
    capturedAt: at
  }
}

function makeProvider(plan: (req: ProviderRequest) => Promise<{ actions: unknown[]; say?: string }>): Provider {
  return {
    descriptor: {
      id: 'openai',
      label: 'Mock',
      kind: 'turn',
      transport: 'http',
      description: 'mock',
      capabilities: {
        vision: true,
        streaming: true,
        voiceInput: false,
        voiceOutput: false,
        structuredOutput: true,
        tools: false,
        requiresApiKey: false,
        requiresCli: false
      }
    },
    async plan(req) {
      const out = await plan(req)
      return { providerId: 'openai', actions: out.actions as never[], ...(out.say ? { say: out.say } : {}) }
    }
  }
}

describe('TASK-53 Wave 1: Actions-first streaming schema, ActionStream, runTurn deadlock fix & workflow persistence', () => {
  it('orders actions before say in ACTION_PLAN_JSON_SCHEMA, strict schema, and GEMINI_PLAN_SCHEMA', () => {
    expect(Object.keys(ACTION_PLAN_JSON_SCHEMA.properties)).toEqual(['actions', 'note', 'left', 'say'])
    const strict = toStrictJsonSchema(ACTION_PLAN_JSON_SCHEMA) as { required: string[]; properties: Record<string, unknown> }
    expect(Object.keys(strict.properties)).toEqual(['actions', 'note', 'left', 'say'])
    expect(strict.required).toEqual(['actions', 'note', 'left', 'say'])

    expect(Object.keys(GEMINI_PLAN_SCHEMA.properties)).toEqual(['actions', 'note', 'left', 'say'])
    expect(GEMINI_PLAN_SCHEMA.propertyOrdering).toEqual(['actions', 'note', 'left', 'say'])

    const rtStrict = toStrictJsonSchema(stripElementFromActionSchema(ACTION_PLAN_JSON_SCHEMA)) as {
      properties: { actions: { items: { anyOf: Array<{ properties: Record<string, unknown> }> } } }
    }
    for (const branch of rtStrict.properties.actions.items.anyOf) {
      expect(branch.properties['element']).toBeUndefined()
    }
  })

  it('ActionStream ignores nested "say" inside type.text and handles leading prose cleanly', () => {
    const actions: unknown[] = []
    const says: string[] = []
    const stream = new ActionStream(
      (action) => actions.push(action),
      (say) => says.push(say)
    )
    stream.push('Sure! {"actions":[{"type":"type","text":"he said \\"say\\": \\"fake\\" here"}')
    expect(says).toEqual([])
    expect(actions).toHaveLength(1)
    stream.push(',{"type":"done"}],"say":"Real reply"}')
    expect(actions).toHaveLength(2)
    expect(says).toEqual(['Real reply'])
    expect(stream.say).toBe('Real reply')
  })

  it('never leaks turnRunning=true deadlock when steered during pre-loop async waits', async () => {
    let lookupEntered = false
    let releaseLookup!: () => void
    const lookupBlocked = new Promise<string[]>((resolve) => {
      releaseLookup = () => resolve(['Dictation'])
    })
    const executed: string[] = []
    let planCalls = 0
    const provider = makeProvider(async () => {
      planCalls += 1
      return { actions: [{ type: 'scroll', direction: 'down', amount: 3 }, { type: 'done', summary: 'done' }] }
    })

    const orchestrator = new Orchestrator({
      platform: {
        driver: {
          id: 'mock',
          execute: async (a) => {
            executed.push(a.type)
            return { ok: true }
          },
          releaseKeys: async () => undefined
        },
        activeApp: () => ({ name: 'Safari' }),
        visibleElements: () => [{ role: 'Button', label: 'Dictation', x: 100, y: 100 }]
      },
      frames: { snapshot: async () => makeFrame('f1', 1000) },
      controlNames: async () => {
        lookupEntered = true
        return lookupBlocked
      },
      getProvider: () => provider,
      settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'openai', localCommands: true, ttsEnabled: false }),
      emit: () => undefined,
      now: () => 1100,
      sleep: async () => undefined
    })

    // Seed lastDisplay via an initial frame-taking turn so screenContext().elements is populated.
    await orchestrator.sendText('hello')
    planCalls = 0
    // Start a turn that awaits controlNames, then immediately steer while controlNames is blocked.
    const firstTurn = orchestrator.sendText('화면에서 받아쓰기 버튼 눌러줘')
    await new Promise((r) => setTimeout(r, 15))
    expect(lookupEntered).toBe(true)
    const steerTurn = orchestrator.steer('scroll up 2')
    releaseLookup()
    await Promise.all([firstTurn, steerTurn])

    // Subsequent turn MUST still execute (no permanent turnRunning deadlock!).
    await orchestrator.sendText('summarize the numbers on this page and scroll down')
    expect(planCalls).toBe(1)
    expect(executed).toContain('scroll')
  })

  it('delete workflow permanently removes the workflow memory note so it never resurrects', async () => {
    let memory: string[] = []
    const events: EngineEvent[] = []
    const provider = makeProvider(async () => ({ actions: [{ type: 'done' }] }))

    const orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'mock', execute: async () => ({ ok: true }), releaseKeys: async () => undefined },
        activeApp: () => ({ name: 'Notes' })
      },
      frames: { snapshot: async () => makeFrame('f', 1000) },
      remember: (note) => {
        if (!memory.includes(note)) memory = [...memory, note]
        return true
      },
      forgetWorkflow: (name) => {
        const res = forgetWorkflowNote(memory, name)
        memory = res.next
        return res.removed
      },
      getProvider: () => provider,
      settings: () => ({ ...DEFAULT_SETTINGS, memory, localCommands: true, ttsEnabled: false }),
      emit: (ev) => events.push(ev),
      now: () => 1100,
      sleep: async () => undefined
    })

    await orchestrator.sendText('save workflow standup: open Slack then type hi')
    expect(memory).toHaveLength(1)

    await orchestrator.sendText('delete workflow standup')
    expect(memory).toHaveLength(0)

    // Listing workflows on the next turn must stay empty (no resurrection!).
    events.length = 0
    await orchestrator.sendText('list workflows')
    const reply = events.find((e) => e.type === 'transcript' && e.role === 'assistant')
    expect(reply && reply.type === 'transcript' ? reply.text : '').toContain('No saved workflows')
  })

  it('reads updated settings mid-turn across multi-step loops and reports CLI streaming truthfully', async () => {
    const liveSettings: FreediveSettings = {
      ...DEFAULT_SETTINGS,
      providerId: 'openai',
      approvalMode: 'risky-only',
      actionSpeed: 'balanced',
      ttsEnabled: false
    }
    let step = 0
    const sleeps: number[] = []
    const provider = makeProvider(async () => {
      step += 1
      if (step === 1) {
        // User toggles speed to fast mid-turn.
        liveSettings.actionSpeed = 'fast'
        return { actions: [{ type: 'scroll', direction: 'down', amount: 2 }] }
      }
      return {
        actions: [
          { type: 'scroll', direction: 'down', amount: 1 },
          { type: 'scroll', direction: 'down', amount: 1 },
          { type: 'done', summary: 'finished' }
        ]
      }
    })

    let frameSeq = 0
    const orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'mock', execute: async () => ({ ok: true }), releaseKeys: async () => undefined },
        activeApp: () => ({ name: 'Safari' })
      },
      frames: {
        snapshot: async () => makeFrame(`f-${++frameSeq}`, 1000 + frameSeq * 10),
        diffFrames: async (a, b) =>
          a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 30, changedRatio: 0.2 }
      },
      getProvider: () => provider,
      settings: () => liveSettings,
      emit: () => undefined,
      maxSteps: 3,
      now: () => 1200,
      sleep: async (ms) => {
        sleeps.push(ms)
      }
    })

    await orchestrator.sendText('scroll through the whole article')
    // Step 2 inter-action delay must use updated `fast` (30ms), not stale `balanced` (100ms).
    expect(sleeps).toContain(30)
    expect(sleeps).not.toContain(100)

    const streamingClis = PROVIDER_DESCRIPTORS.filter((d) => d.kind === 'cli')
    expect(streamingClis.length).toBeGreaterThan(0)
    for (const cli of streamingClis) {
      expect(cli.capabilities.streaming).toBe(true)
    }
  })
})
