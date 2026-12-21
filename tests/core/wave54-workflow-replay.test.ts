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

function harness(steps: string[], options: { failOpen?: boolean } = {}) {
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
      return { providerId: 'scripted', actions: [{ type: 'done', summary: 'Replied.' }] } as ProviderResponse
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
      isSecureFieldFocused: () => false
    },
    frames: { snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: 'AAAA', width: 640, height: 400, display, capturedAt: Date.now() }) },
    getProvider: () => provider,
    settings: () => settings,
    emit: (event) => events.push(event),
    sleep: async () => undefined,
    workflows: new WorkflowRegistry([{ name: 'morning', params: [], steps }]),
    maxSteps: 2,
    earlyStart: true,
    // Every sentence reads as finished and meant for Freedive, so only the new check keeps one from being planned.
    decider: { decide: async () => ({ answers: { addressed_to_agent: 1, intent_complete: 1 } }) as never }
  })
  const said = () => events.flatMap((e) => (e.type === 'transcript' && e.role === 'assistant' ? [e.text] : []))
  return { orchestrator, requests, executed: () => executed.filter((a) => a.type !== 'done'), said }
}

describe('TASK-54: a saved workflow runs its own steps without the model', () => {
  it('opens and scrolls with no model call when every step is one Freedive does itself', async () => {
    const h = harness(['open Safari', 'scroll down'])
    await h.orchestrator.sendText('run workflow morning')
    expect(h.requests).toHaveLength(0)
    expect(h.executed().map((a) => a.type)).toEqual(['open-app', 'scroll'])
    expect(h.said().at(-1)).toMatch(/Workflow “morning” done \(2 steps\)/)
  })

  it('hands the model the first step it needs and the rest, after the local steps ran', async () => {
    const h = harness(['open Safari', 'reply to the newest email politely', 'scroll down'])
    await h.orchestrator.sendText('run workflow morning')
    expect(h.executed()[0]?.type).toBe('open-app')
    expect(h.requests).toHaveLength(1)
    expect(JSON.stringify(h.requests[0])).toMatch(/steps 1-1 are already done/)
    expect(JSON.stringify(h.requests[0])).toMatch(/2\. reply to the newest email politely 3\. scroll down/)
  })

  it('stops at a step that failed instead of running the next on the wrong screen', async () => {
    const h = harness(['open Safari', 'scroll down'], { failOpen: true })
    await h.orchestrator.sendText('run workflow morning')
    expect(h.executed().map((a) => a.type)).toEqual(['open-app'])
    expect(h.requests).toHaveLength(0)
    expect(h.said().at(-1)).toMatch(/stopped at step 1: open Safari/)
  })

  it('sends a workflow whose first step needs the model as one goal, as before', async () => {
    const h = harness(['reply to the newest email politely', 'open Safari'])
    await h.orchestrator.sendText('run workflow morning')
    expect(h.requests).toHaveLength(1)
    expect(JSON.stringify(h.requests[0])).toMatch(/Run saved workflow \\"morning\\" in order: 1\. reply/)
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
