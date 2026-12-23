import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { Provider } from '@shared/provider'
import type { ScreenElement } from '../../src/main/core/element-table'
import { Orchestrator, type ObservedFrame } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

// TASK-62: seven tasks in a native Mac window. "Done" put up "Save changes?" and did not answer until it was open; taken
// for a failed press, it was followed by a click on the same spot, which was "Don't Save" by then: the edit was gone.

const display = { id: 1, name: 'D', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const done: ScreenElement = { role: 'Button', label: 'Done', x: 500, y: 500, width: 80, height: 30, axHandle: 'done', pressable: true }

/** `shows`: what a press changes on the screen. 'corner': something small in its window, far from the button; 'elsewhere': in another window. */
async function run(options: { pressed: boolean | 'sent'; shows: 'beside' | 'corner' | 'elsewhere' | 'nothing'; inPage?: boolean; covered?: boolean; replies: Action[][] }) {
  const where = options.inPage === undefined ? {} : { inPage: options.inPage }
  const listed: ScreenElement[] = [{ ...done, ...where }, { role: 'TextField', label: 'Name', x: 200, y: 200, width: 200, height: 30, axHandle: 'name', ...where }]
  const press = (what: string, handle: string): boolean | 'sent' => { did.push(`${what} ${handle}`); if (options.shows !== 'nothing') look += 1; return options.pressed }
  const did: string[] = []
  const waits: number[] = []
  let calls = 0
  let look = 0
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false }, models: [], defaultModel: 'm' } as unknown as Provider['descriptor'],
    plan: async (request) => request.turnId.endsWith('-pick') ? { providerId: 'scripted', actions: [] } : { providerId: 'scripted', actions: options.replies[calls++] ?? [{ type: 'done', summary: 'Done.' }] }
  }
  const orchestrator = new Orchestrator({
    platform: {
      driver: { id: 'fake', execute: async (a) => { if (a.type !== 'done') did.push(a.type); return { ok: true } }, releaseKeys: async () => undefined },
      activeApp: () => ({ name: 'Practice Lab', title: 'Practice Lab' }),
      isSecureFieldFocused: () => false,
      visibleElements: () => listed,
      refreshElements: async () => listed,
      pressElement: async (handle) => press('press', handle),
      ...(options.covered ? { pressIfCovered: async (handle: string) => press('press under', handle) } : {})
    },
    frames: {
      snapshot: async (): Promise<ObservedFrame> => ({ mimeType: 'image/jpeg', dataBase64: `f${look}`, width: 1000, height: 1000, display, capturedAt: Date.now() }),
      detailChange: async (a, b, _top, within) => a.dataBase64 !== b.dataBase64 && (within === undefined || within.right - within.left > 900 || options.shows === 'beside' || (options.shows === 'corner' && within.left < 200 && within.right > 560)),
      diffFrames: async () => ({ score: 0, changedRatio: 0 })
    },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'risky-only', actionSpeed: options.covered ? 'balanced' : 'fast', ttsEnabled: false, learnNames: false }),
    emit: () => undefined,
    sleep: async (ms) => { waits.push(ms) },
    maxSteps: 4
  })
  await orchestrator.sendText('finish what is open here please')
  return { did, waits, calls }
}
const click: Action = { type: 'click', x: 500, y: 500, label: 'Done' }

describe('a press the app has not answered yet', () => {
  it('is not followed by a click on the same spot', async () => {
    expect((await run({ pressed: 'sent', shows: 'corner', inPage: false, replies: [[click]] })).did).toEqual(['press done'])
  })
  it('is clicked the next time when nothing came of it', async () => {
    expect((await run({ pressed: 'sent', shows: 'nothing', inPage: false, replies: [[click], [click]] })).did).toEqual(['press done', 'click'])
  })
  it('that was refused is a click, as before', async () => {
    expect((await run({ pressed: false, shows: 'corner', inPage: false, replies: [[click]] })).did).toEqual(['press done', 'click'])
  })
})

describe('something small that changed far from the button', () => {
  const both: Action[][] = [[click, { type: 'done', summary: 'Done.' }]]
  it('is what an answered press did in the app’s own window: no second look, no second question', async () => {
    const ran = await run({ pressed: true, shows: 'corner', inPage: false, replies: both })
    expect(ran.calls).toBe(1)
    expect(ran.waits.filter((ms) => ms >= 120)).toEqual([])
  })
  it('is not its doing when it changed in another window', async () => {
    const ran = await run({ pressed: true, shows: 'elsewhere', inPage: false, replies: both })
    expect(ran.waits.filter((ms) => ms >= 120).length).toBeGreaterThan(0)
  })
  it('may be anything in a page, after a late answer, or where it is not known which of them it is', async () => {
    for (const options of [{ pressed: true as const, inPage: true }, { pressed: 'sent' as const, inPage: false }, { pressed: true as const }]) {
      const ran = await run({ ...options, shows: 'corner', replies: both })
      expect(ran.waits.filter((ms) => ms >= 120).length, JSON.stringify(options)).toBeGreaterThan(0)
    }
  })
})

describe('a control that something else lies over', () => {
  it('is pressed again, not clicked: a click would go to what lies on top', async () => {
    expect((await run({ pressed: true, covered: true, shows: 'beside', replies: [[click, click, click]] })).did).toEqual(['press under done', 'press under done', 'press under done'])
  })
  it('is clicked the next time only when the press did nothing', async () => {
    expect((await run({ pressed: true, covered: true, shows: 'nothing', replies: [[click], [click]] })).did).toEqual(['press under done', 'click'])
  })
})
