import { describe, expect, it, vi } from 'vitest'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import type { Provider } from '@shared/provider'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

const { MacOsDriver } = await import('../../src/main/platform/macos')

const display = { id: 1, name: 'd', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }

describe('Stop during a drag (TASK-57)', () => {
  const drag = async (stopAfter?: number) => {
    const posted: Array<[number, number, number]> = []
    const abort = new AbortController()
    const native = {
      source: 'hid',
      CGEventCreateMouseEvent: vi.fn((_s: unknown, type: number, at: { x: number; y: number }) => ({ type, ...at })),
      CGEventSetIntegerValueField: vi.fn(),
      CGEventSetFlags: vi.fn(),
      CGEventPost: vi.fn((_tap: number, event: { type: number; x: number; y: number }) => {
        posted.push([event.type, Math.round(event.x), Math.round(event.y)])
        if (posted.length === stopAfter) abort.abort()
      }),
      CFRelease: vi.fn()
    }
    const driver = new MacOsDriver()
    ;(driver as unknown as { native: typeof native }).native = native
    const result = await driver.execute({ type: 'drag', from: { x: 100, y: 100 }, to: { x: 800, y: 800 }, durationMs: 60 }, { dryRun: false, signal: abort.signal, display, onAnchor: () => undefined })
    return { result, posted }
  }
  const DOWN = 1, UP = 2

  it('puts what it holds back where it was, and never lets go at the target', async () => {
    const { result, posted } = await drag(4)
    expect(result).toMatchObject({ ok: false, detail: 'Stopped' })
    expect(posted.filter(([type]) => type === UP)).toEqual([[UP, 100, 100]])
  })

  it('presses nothing when Stop came first, and drops at the target when nothing stops it', async () => {
    expect((await drag(1)).posted.some(([type]) => type === DOWN)).toBe(false)
    expect((await drag()).posted.at(-1)).toEqual([UP, 800, 800])
  })
})

describe('typing a number into a slider (TASK-57)', () => {
  const run = async (action: Action, options: { takes?: boolean; label?: string } = {}) => {
    const slider = { role: 'Slider', label: options.label ?? 'Volume', x: 300, y: 300, axHandle: '1:0', value: '0.20' }
    const set: string[][] = []
    const driven: string[] = []
    const prompts: string[] = []
    let cards = 0
    const replies: Action[][] = [[action], [{ type: 'done' }]]
    const provider: Provider = {
      descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false } },
      plan: async (request) => {
        if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
        prompts.push(request.prompt)
        return { providerId: 'scripted', actions: replies.shift() ?? [{ type: 'done' }] }
      }
    }
    const orchestrator: Orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'fake', execute: async (a) => { driven.push(a.type); return { ok: true } }, releaseKeys: async () => undefined },
        activeApp: () => ({ name: 'Music', title: '' }),
        isSecureFieldFocused: () => false,
        visibleElements: () => [slider],
        setElement: async (handle, value) => { set.push([handle, value]); return options.takes === false ? undefined : '0.70' }
      },
      frames: {
        snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `f${set.length}${driven.length}`, width: 640, height: 640, display, capturedAt: Date.now() }),
        diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 9, changedRatio: 0.2, frameScore: 9, frameChangedRatio: 0.2 })
      },
      getProvider: () => provider,
      settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'risky-only', localCommands: false, ttsEnabled: false }),
      emit: (event: EngineEvent) => {
        if (event.type !== 'approval.request') return
        cards += 1
        setTimeout(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: false, scope: 'once' }), 0)
      },
      sleep: async () => undefined,
      maxSteps: 3
    })
    await orchestrator.sendText('소리를 칠십 퍼센트로 맞춰줄래')
    return { set, driven: driven.filter((type) => type !== 'done'), prompts, cards }
  }

  it('sets it through accessibility: no keys, no drag, no card, and the next step reads the new value', async () => {
    const { set, driven, prompts, cards } = await run({ type: 'type', element: 1, text: '70%' })
    expect(set).toEqual([['1:0', '70%']])
    expect(driven).toEqual([])
    expect(cards).toBe(0)
    expect(prompts[0]).toContain('To set a Slider')
  })

  it('says how else to do it when the slider does not take a number, and types no words into one', async () => {
    const refused = await run({ type: 'type', element: 1, text: '70' }, { takes: false })
    expect(refused.driven).toEqual([])
    expect(refused.prompts[1]).toContain('arrow keys')
    const words = await run({ type: 'type', element: 1, text: 'loud' })
    expect(words.set).toEqual([])
    expect(words.driven).toEqual([])
  })
})
