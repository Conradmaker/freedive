import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderResponse } from '@shared/provider'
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

/**
 * The model plans [open-app Notes, type, done] in one reply. The new window starts drawing at once (the pixel
 * check passes), but Notes only becomes the app in front a few looks later, as a real launch does.
 */
function harness(lagLooks: number) {
  const plan: Action[] = [
    { type: 'open-app', app: 'Notes', label: 'Notes' } as Action,
    { type: 'type', text: 'hello', label: 'note' } as Action,
    { type: 'done', summary: 'written' } as Action
  ]
  let calls = 0
  const provider: Provider = {
    descriptor: {
      id: 'scripted',
      label: 'Scripted',
      kind: 'turn',
      transport: 'offline',
      description: 'test',
      capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false }
    },
    plan: async () => {
      calls += 1
      return { providerId: 'scripted', actions: calls === 1 ? plan : [{ type: 'done', summary: 'stopped' }] } as ProviderResponse
    }
  }
  let front = 'Finder'
  let shot = 0
  let opening: { looks: number } | undefined
  const typedIn: string[] = []
  const events: EngineEvent[] = []
  const settings: FreediveSettings = { ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', localCommands: false, ttsEnabled: false }
  const look = () => {
    if (opening && --opening.looks <= 0) {
      front = 'Notes'
      opening = undefined
    }
    return { name: front, title: 'Window' }
  }
  const orchestrator = new Orchestrator({
    platform: {
      driver: {
        id: 'fake',
        execute: async (action) => {
          if (action.type === 'open-app') opening = { looks: lagLooks }
          if (action.type === 'type') typedIn.push(front)
          return { ok: true }
        },
        releaseKeys: async () => undefined
      },
      activeApp: look,
      refreshActiveApp: async () => look(),
      resolveApp: async (query: string) => ({ ok: true, app: { name: query, path: `/Applications/${query}.app` } }) as never,
      isSecureFieldFocused: () => false
    },
    frames: {
      snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `frame${(shot += 1)}`, width: 640, height: 400, display, capturedAt: Date.now() }),
      // Every look differs: the opening window is drawing.
      diffFrames: async () => ({ score: 10, changedRatio: 0.2 })
    },
    getProvider: () => provider,
    settings: () => settings,
    emit: (event) => {
      events.push(event)
      // The person allows opening Notes (a new app asks once, even with full access).
      if (event.type === 'approval.request') queueMicrotask(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: true }))
    },
    sleep: async () => undefined,
    maxSteps: 2
  })
  const skipped = () =>
    events.flatMap((e) => (e.type === 'action' && e.status === 'skipped' ? [`${e.action.type}:${e.detail ?? ''}`] : []))
  return { orchestrator, typedIn, skipped }
}

describe('TASK-54: typing the model planned right after opening an app waits for that app', () => {
  it('types into Notes once it is in front, not into the app it left', async () => {
    const h = harness(8)
    await h.orchestrator.sendText('write hello in a new note')
    expect(h.typedIn).toEqual(['Notes'])
  })

  it('types nothing when the app never comes to the front', async () => {
    const h = harness(1_000)
    await h.orchestrator.sendText('write hello in a new note')
    expect(h.typedIn).toEqual([])
    expect(h.skipped()).toContain('type:not-in-front')
  })
})
