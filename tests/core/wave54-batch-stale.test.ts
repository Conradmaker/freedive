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

/** The first click changes the screen; `farChanges` says whether the spot of the second click changed too. */
function run(plan: Action[], farChanges: boolean) {
  const reply: ProviderResponse = { providerId: 'scripted', actions: plan }
  let replied = false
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
      if (replied) return { providerId: 'scripted', actions: [{ type: 'done', summary: 'ok' }] }
      replied = true
      return reply
    }
  }
  const executed: Action[] = []
  const events: EngineEvent[] = []
  const settings: FreediveSettings = { ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', localCommands: false, ttsEnabled: false }
  const orchestrator = new Orchestrator({
    platform: {
      driver: {
        id: 'fake',
        execute: async (action) => {
          executed.push(action)
          return { ok: true }
        },
        releaseKeys: async () => undefined
      },
      activeApp: () => ({ name: 'Mail', title: 'Inbox' }),
      isSecureFieldFocused: () => false
    },
    frames: {
      // Before any click the screen is "before"; after one it is "after".
      snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: executed.length === 0 ? 'before' : 'after', width: 640, height: 400, display, capturedAt: Date.now() }),
      diffFrames: async (a, b, point) => {
        if (a.dataBase64 === b.dataBase64) return { score: 0, changedRatio: 0 }
        const far = point !== undefined && point.x >= 400
        return far && !farChanges ? { score: 0, changedRatio: 0, frameScore: 20, frameChangedRatio: 0.3 } : { score: 40, changedRatio: 0.6 }
      }
    },
    getProvider: () => provider,
    settings: () => settings,
    emit: (event) => events.push(event),
    sleep: async () => undefined,
    maxSteps: 2
  })
  return { orchestrator, executed, events }
}

describe('TASK-54: a coordinate read off the screen before an earlier action changed it is not clicked', () => {
  const compose: Action[] = [
    { type: 'click', x: 100, y: 100, label: 'Compose' },
    { type: 'click', x: 500, y: 500, label: 'To' },
    { type: 'type', text: 'bob' },
    { type: 'done', summary: 'Started a message.' }
  ]

  it('skips the click whose spot the first click changed, and the typing meant for it', async () => {
    const h = run(compose, true)
    await h.orchestrator.sendText('write to bob')
    expect(h.executed.filter((a) => a.type !== 'done').map((a) => (a.type === 'click' ? a.label : a.type))).toEqual(['Compose'])
    expect(h.events.some((e) => e.type === 'action' && e.status === 'skipped' && e.detail === 'stale-target')).toBe(true)
    expect(h.events.some((e) => e.type === 'action' && e.status === 'skipped' && e.detail === 'after-failure')).toBe(true)
  })

  it('still clicks a second spot the first click left as it was', async () => {
    const h = run(compose, false)
    await h.orchestrator.sendText('write to bob')
    expect(h.executed.filter((a) => a.type !== 'done').map((a) => (a.type === 'click' ? a.label : a.type))).toEqual(['Compose', 'To', 'type'])
  })
})
