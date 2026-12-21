import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import { Orchestrator, stalledAction, stalledRepeat } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

const display: DisplaySnapshot = {
  id: 1,
  name: 'Test',
  bounds: { x: 0, y: 0, width: 1000, height: 1000 },
  workArea: { x: 0, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: true
}

describe('TASK-54: what showed nothing is not tried again as is (Opensky ACT-16)', () => {
  const scroll = (direction: 'up' | 'down', amount: number, x?: number, y?: number): Action =>
    ({ type: 'scroll', direction, amount, ...(x !== undefined ? { x, y } : {}) }) as Action

  it('tells a stalled repeat from a new try', () => {
    const memory = [stalledAction(scroll('down', 3))]
    expect(stalledRepeat(scroll('down', 10), memory, false)).toBe('scroll')
    expect(stalledRepeat(scroll('up', 3), memory, false)).toBeUndefined()
    expect(stalledRepeat(scroll('down', 3, 800, 500), memory, false)).toBeUndefined()
    const typed = [stalledAction({ type: 'type', text: 'hello' })]
    expect(stalledRepeat({ type: 'type', text: 'hello again' }, typed, false)).toBe('type')
    expect(stalledRepeat({ type: 'type', text: 'hello' }, typed, true)).toBe('same')
    expect(stalledRepeat({ type: 'type', text: 'hi', element: 4 }, typed, false)).toBeUndefined()
    const pressed = [stalledAction({ type: 'key', keys: ['down'] }), stalledAction({ type: 'key', keys: ['enter'] })]
    expect(stalledRepeat({ type: 'key', keys: ['down'] }, pressed, false)).toBeUndefined()
    expect(stalledRepeat({ type: 'key', keys: ['enter'] }, pressed, false)).toBe('same')
    expect(stalledRepeat(scroll('down', 3), [], false)).toBeUndefined()
  })

  it('skips a second scroll down after one that changed nothing, and says why', async () => {
    const replies: ProviderResponse[] = [
      { providerId: 'scripted', actions: [scroll('down', 3)] },
      { providerId: 'scripted', actions: [scroll('down', 10)] },
      { providerId: 'scripted', actions: [{ type: 'done', summary: 'Reached the end.' }] }
    ]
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
        return replies.shift() ?? { providerId: 'scripted', actions: [{ type: 'done' }] }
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
        activeApp: () => ({ name: 'Safari', title: 'Long page' }),
        isSecureFieldFocused: () => false
      },
      frames: {
        snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: 'AAAA', width: 640, height: 400, display, capturedAt: Date.now() }),
        // The page is at its end: nothing on screen ever changes.
        diffFrames: async () => ({ score: 0, changedRatio: 0 })
      },
      getProvider: () => provider,
      settings: () => settings,
      emit: (event) => events.push(event),
      sleep: async () => undefined,
      maxSteps: 4
    })
    await orchestrator.sendText('find the comments at the bottom')
    expect(executed.filter((a) => a.type === 'scroll')).toHaveLength(1)
    expect(events.some((e) => e.type === 'action' && e.status === 'skipped' && e.detail === 'stalled')).toBe(true)
    expect(JSON.stringify(requests[2])).toMatch(/Scrolling that way there already showed no change/)
  })
})
