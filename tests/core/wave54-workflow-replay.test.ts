import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import { WorkflowRegistry } from '../../src/main/core/workflows'

const display: DisplaySnapshot = {
  id: 1,
  name: 'Test',
  bounds: { x: 0, y: 0, width: 1000, height: 1000 },
  workArea: { x: 0, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: true
}

function harness(steps: string[], options: { failOpen?: boolean; controlAfterLooks?: number } = {}) {
  let looks = 0
  let clock = 1_000_000
  const requests: ProviderRequest[] = []
  const provider: Provider = {
    descriptor: {
      id: 'scripted',
      label: 'Scripted',
      kind: 'turn',
      transport: 'offline',
      description: 'test',
      capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false }
    },
    plan: async (request) => {
      requests.push(request)
      return { providerId: 'scripted', actions: [{ type: 'key', keys: ['cmd', 'r'] }, { type: 'done', summary: 'Replied.' }] } as ProviderResponse
    }
  }
  const executed: Action[] = []
  const events: EngineEvent[] = []
  const settings: FreediveSettings = { ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', localCommands: true, ttsEnabled: false }
  const orchestrator = new Orchestrator({
    platform: {
      driver: {
        id: 'fake',
        execute: async (action) => {
          executed.push(action)
          if (options.failOpen && action.type === 'open-app') return { ok: false, detail: 'could not open' }
          return { ok: true }
        },
        releaseKeys: async () => undefined
      },
      activeApp: () => ({ name: 'Finder', title: 'Desktop' }),
      isSecureFieldFocused: () => false,
      ...(options.controlAfterLooks !== undefined
        ? {
            // "New Message" shows up only after a few looks, as a window that is still opening.
            refreshElements: async () =>
              (looks += 1) >= (options.controlAfterLooks as number)
                ? [{ role: 'Button', label: 'New Message', x: 100, y: 100 }]
                : [{ role: 'Button', label: 'Inbox', x: 50, y: 50 }]
          }
        : {})
    },
    frames: { snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: 'AAAA', width: 640, height: 400, display, capturedAt: Date.now() }) },
    getProvider: () => provider,
    settings: () => settings,
    emit: (event) => events.push(event),
    // A clock that moves only when Freedive waits, so a 4 s wait takes no real time.
    now: () => clock,
    sleep: async (ms: number) => {
      clock += ms
    },
    workflows: new WorkflowRegistry([{ name: 'morning', params: [], steps }]),
    maxSteps: 2,
    earlyStart: true,
    // Every sentence reads as finished and meant for Freedive, so only the new check keeps one from being planned.
    decider: { decide: async () => ({ answers: { addressed_to_agent: 1, intent_complete: 1 } }) as never }
  })
  const said = () => events.flatMap((e) => (e.type === 'transcript' && e.role === 'assistant' ? [e.text] : []))
  return { orchestrator, requests, executed: () => executed.filter((a) => a.type !== 'done'), said, looks: () => looks }
}

describe('TASK-54: a saved workflow runs its own steps without the model', () => {
  it('opens and scrolls with no model call when every step is one Freedive does itself', async () => {
    const h = harness(['open Safari', 'scroll down'])
    await h.orchestrator.sendText('run workflow morning')
    expect(h.requests).toHaveLength(0)
    expect(h.executed().map((a) => a.type)).toEqual(['open-app', 'scroll'])
    expect(h.said().at(-1)).toMatch(/Workflow “morning” done \(2 steps\)/)
  })

  it('hands the model only the step it needs, then runs the next local step itself (TASK-55)', async () => {
    const h = harness(['open Safari', 'reply to the newest email politely', 'scroll down'])
    await h.orchestrator.sendText('run workflow morning')
    expect(h.executed()[0]?.type).toBe('open-app')
    expect(h.requests).toHaveLength(1)
    expect(JSON.stringify(h.requests[0])).toMatch(/steps 1-1 are already done/)
    expect(JSON.stringify(h.requests[0])).toMatch(/Now do only step 2\. reply to the newest email politely, then stop/)
    expect(JSON.stringify(h.requests[0])).not.toMatch(/3\. scroll down/)
    expect(h.executed().map((a) => a.type)).toContain('scroll')
  })

  it('hands the model the rest when no later step is surely local', async () => {
    const h = harness(['open Safari', 'reply to the newest email politely', 'archive it'])
    await h.orchestrator.sendText('run workflow morning')
    expect(h.requests).toHaveLength(1)
    expect(JSON.stringify(h.requests[0])).toMatch(/Now do in order: 2\. reply to the newest email politely 3\. archive it/)
  })

  it('stops at a step that failed instead of running the next on the wrong screen', async () => {
    const h = harness(['open Safari', 'scroll down'], { failOpen: true })
    await h.orchestrator.sendText('run workflow morning')
    expect(h.executed().map((a) => a.type)).toEqual(['open-app'])
    expect(h.requests).toHaveLength(0)
    expect(h.said().at(-1)).toMatch(/stopped at step 1: open Safari/)
  })

  it('a first step that needs the model goes alone when the next one opens an app itself', async () => {
    const h = harness(['reply to the newest email politely', 'open Safari'])
    await h.orchestrator.sendText('run workflow morning')
    expect(h.requests).toHaveLength(1)
    expect(JSON.stringify(h.requests[0])).toMatch(/Run saved workflow \\"morning\\"\. Now do only step 1\. reply to the newest email politely, then stop/)
    expect(h.executed().map((a) => a.type)).toContain('open-app')
  })

  it('does not plan a workflow or memory command ahead while it is still being said', async () => {
    const h = harness(['open Safari'])
    await h.orchestrator.startSession()
    await h.orchestrator.prefetchPlan('run workflow morning')
    await h.orchestrator.prefetchPlan('remember that my standup is at ten')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(h.requests).toHaveLength(0)
    // A request the model does plan is still asked ahead.
    await h.orchestrator.prefetchPlan('reply to the newest email politely')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(h.requests.length).toBeGreaterThan(0)
  })
})

describe('TASK-55: a workflow step can wait for a control (Opensky `wait for`)', () => {
  it('reads "wait for X" and "X 나올 때까지 기다려"', async () => {
    const { parseWaitFor } = await import('../../src/main/core/workflows')
    expect(parseWaitFor('wait for New Message')).toBe('New Message')
    expect(parseWaitFor('wait until the "Send" button appears')).toBe('Send')
    expect(parseWaitFor('보내기 버튼 나올 때까지 기다려')).toBe('보내기')
    expect(parseWaitFor('open Mail')).toBeUndefined()
  })

  it('waits for the control, then runs the next step with no model', async () => {
    const h = harness(['open Mail', 'wait for New Message', 'scroll down'], { controlAfterLooks: 3 })
    await h.orchestrator.sendText('run workflow morning')
    expect(h.requests).toHaveLength(0)
    expect(h.looks()).toBeGreaterThanOrEqual(3)
    expect(h.executed().map((a) => a.type)).toEqual(['open-app', 'scroll'])
    expect(h.said().at(-1)).toMatch(/Workflow “morning” done \(3 steps\)/)
  })

  it('stops when the control never shows up', async () => {
    const h = harness(['open Mail', 'wait for New Message', 'scroll down'], { controlAfterLooks: 1_000_000 })
    await h.orchestrator.sendText('run workflow morning')
    expect(h.executed().map((a) => a.type)).toEqual(['open-app'])
    expect(h.said().at(-1)).toMatch(/stopped at step 2: “New Message” did not appear/)
  })
})
