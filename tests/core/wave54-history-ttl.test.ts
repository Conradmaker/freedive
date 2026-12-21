import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

const display: DisplaySnapshot = {
  id: 1,
  name: 'Test',
  bounds: { x: 0, y: 0, width: 1000, height: 1000 },
  workArea: { x: 0, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: true
}

function harness(plan: (request: ProviderRequest, call: number) => Action[]) {
  const requests: ProviderRequest[] = []
  const events: EngineEvent[] = []
  let clock = 1_000_000
  let shot = 0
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
      return { providerId: 'scripted', actions: plan(request, requests.length) } as ProviderResponse
    }
  }
  const settings: FreediveSettings = { ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', localCommands: false, ttsEnabled: false }
  const orchestrator = new Orchestrator({
    platform: {
      driver: { id: 'fake', execute: async () => ({ ok: true }), releaseKeys: async () => undefined },
      activeApp: () => ({ name: 'Safari', title: 'Search' }),
      isSecureFieldFocused: () => false
    },
    frames: {
      // The page never changes.
      snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: 'same', width: 640, height: 400, display, capturedAt: clock + (shot += 1) }),
      diffFrames: async () => ({ score: 0, changedRatio: 0 })
    },
    getProvider: () => provider,
    settings: () => settings,
    emit: (event) => events.push(event),
    sleep: async () => undefined,
    now: () => clock,
    maxSteps: 2
  })
  return { orchestrator, requests, events, advance: (ms: number) => (clock += ms) }
}

const done: Action[] = [{ type: 'done', summary: 'ok' } as Action]

describe('TASK-54: an earlier request is context for half an hour (Freefall HISTORY_TTL_S)', () => {
  it('keeps the previous request for a follow-up a few minutes later', async () => {
    const h = harness(() => done)
    await h.orchestrator.sendText('find the weather in Seoul')
    h.advance(5 * 60_000)
    await h.orchestrator.sendText('now for Busan')
    expect(h.requests.at(-1)?.history?.some((e) => e.text.includes('weather in Seoul'))).toBe(true)
  })

  it('drops it after half an hour', async () => {
    const h = harness(() => done)
    await h.orchestrator.sendText('find the weather in Seoul')
    h.advance(31 * 60_000)
    await h.orchestrator.sendText('now for Busan')
    expect(h.requests.at(-1)?.history ?? []).toEqual([])
  })
})

describe('TASK-54: Return that changed nothing points at the Submit button (Freefall)', () => {
  it('says so in the next step', async () => {
    const h = harness((_, call) => (call === 1 ? [{ type: 'key', keys: ['enter'] } as Action] : done))
    await h.orchestrator.sendText('search it')
    const second = h.requests[1]
    expect(second?.prompt ?? '').toContain('No visible change after pressing Return')
  })
})
