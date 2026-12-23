import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { Provider, ProviderDescriptor } from '@shared/provider'
import { validateActionPlan } from '../../src/main/core/action-validation'
import { Orchestrator, type InputDriver } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

const display: DisplaySnapshot = {
  id: 1,
  name: 'Main',
  bounds: { x: 0, y: 0, width: 1000, height: 1000 },
  workArea: { x: 0, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: true
}

const descriptor: ProviderDescriptor = {
  id: 'expr-test',
  label: 'Expr Test',
  kind: 'turn',
  transport: 'offline',
  description: 'test',
  capabilities: {
    vision: true,
    streaming: false,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: false,
    requiresCli: false
  }
}

describe('expressive actions & AX proximity snapping (Iter 21)', () => {
  it('validates click modifiers and type{element, clear, submit}', () => {
    const res = validateActionPlan({
      actions: [
        { type: 'click', element: 2, modifiers: ['Command', 'shift', 'cmd'] },
        { type: 'type', text: 'freedive', element: 3, clear: true, submit: true }
      ]
    })
    expect(res.ok).toBe(true)
    expect(res.actions).toEqual([
      { type: 'click', x: 0, y: 0, element: 2, modifiers: ['cmd', 'shift'] },
      { type: 'type', text: 'freedive', element: 3, clear: true, submit: true }
    ])
  })

  it('executes type{element, clear, submit} in one turn: focus -> clear -> type -> Enter', async () => {
    const executed: Action[] = []
    const focused: string[] = []
    const driver: InputDriver = {
      id: 'fake',
      execute: async (action) => {
        executed.push(action)
        return { ok: true }
      },
      releaseKeys: async () => undefined
    }
    const provider: Provider = {
      descriptor,
      plan: async () => ({
        providerId: 'expr-test',
        actions: [
          { type: 'type', text: 'hello world', element: 1, clear: true, submit: true },
          { type: 'done', summary: 'Submitted' }
        ]
      })
    }
    const orchestrator = new Orchestrator({
      platform: {
        driver,
        activeApp: () => ({ name: 'Safari', title: 'Search' }),
        isSecureFieldFocused: () => false,
        visibleElements: () => [
          { role: 'TextField', label: 'Search', x: 400, y: 120, axHandle: '1:0' }
        ],
        focusElement: async (handle) => {
          focused.push(handle)
          return true
        }
      },
      frames: {
        snapshot: async () => ({
          mimeType: 'image/jpeg',
          dataBase64: 'AAA',
          width: 1000,
          height: 1000,
          display,
          capturedAt: Date.now()
        })
      },
      getProvider: () => provider,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        providerId: 'expr-test',
        approvalMode: 'full-access',
        localCommands: false
      }),
      emit: () => undefined
    })

    await orchestrator.sendText('search for hello world')
    expect(focused).toEqual(['1:0'])
    const mod = process.platform === 'darwin' ? 'cmd' : 'ctrl'
    expect(executed.map((a) => (a.type === 'key' ? `key:${a.keys.join('+')}` : a.type))).toEqual([
      `key:${mod}+a`,
      'key:backspace',
      'type',
      'key:enter',
      'done'
    ])
  })

  it('auto-snaps slightly-off coordinate click onto nearby unique AX control center', async () => {
    const executed: Action[] = []
    const driver: InputDriver = {
      id: 'fake',
      execute: async (action) => {
        executed.push(action)
        return { ok: true }
      },
      releaseKeys: async () => undefined
    }
    const provider: Provider = {
      descriptor,
      plan: async () => ({
        providerId: 'expr-test',
        actions: [{ type: 'click', x: 508, y: 392 }, { type: 'done' }]
      })
    }
    const orchestrator = new Orchestrator({
      platform: {
        driver,
        activeApp: () => ({ name: 'Safari' }),
        isSecureFieldFocused: () => false,
        visibleElements: () => [{ role: 'Button', label: 'Next', x: 500, y: 400 }]
      },
      frames: {
        snapshot: async () => ({
          mimeType: 'image/jpeg',
          dataBase64: 'AAA',
          width: 1000,
          height: 1000,
          display,
          capturedAt: Date.now()
        })
      },
      getProvider: () => provider,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        providerId: 'expr-test',
        approvalMode: 'full-access',
        localCommands: false
      }),
      emit: () => undefined
    })

    await orchestrator.sendText('advance the slide')
    const click = executed.find((a) => a.type === 'click')
    expect(click).toEqual({ type: 'click', x: 500, y: 400, label: 'Next' })
  })
})
