import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { Provider, ProviderRequest } from '@shared/provider'
import type { ScreenElement } from '../../src/main/core/element-table'
import { validateActionPlan } from '../../src/main/core/action-validation'
import { Orchestrator, type ObservedFrame } from '../../src/main/core/orchestrator'
import { assessAction } from '../../src/main/core/risk'
import { standsAsListed } from '../../src/main/core/typing-checks'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

// TASK-65: four drags at fixed places in one reply each moved the rows the next was aimed at. By name they are found again.

const display = { id: 1, name: 'D', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const ROW = 50
const TOP = 200

/** A list in a window that reorders as its rows are dropped, like the ones of the lab. */
async function reorder(rows: string[], replies: Action[][], listed = true, goal = 'Put the list in order') {
  const world = { rows: [...rows], look: 0 }
  const place = (row: string): { x: number; y: number } => ({ x: 120, y: TOP + world.rows.indexOf(row) * ROW })
  const elements = (): ScreenElement[] => (listed ? world.rows : []).map((label) => ({ role: 'Cell', label, ...place(label), width: 200, height: ROW, inPage: false }))
  const asked: ProviderRequest[] = []
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false }, models: [], defaultModel: 'm' } as unknown as Provider['descriptor'],
    plan: async (request) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      asked.push(request)
      return { providerId: 'scripted', actions: replies[asked.length - 1] ?? [{ type: 'done', summary: 'Sorted.' }] }
    }
  }
  const ran: Action[] = []
  const orchestrator = new Orchestrator({
    platform: {
      driver: {
        id: 'fake',
        execute: async (action) => {
          ran.push(action)
          if (action.type === 'drag') {
            world.look += 1
            const [moved] = world.rows.splice(Math.round((action.from.y - TOP) / ROW), 1)
            // Between two rows: the gap nearest to where it was dropped, as it stood before the row was taken out.
            const before = rows.length - [...Array(rows.length).keys()].filter((i) => TOP + i * ROW > action.to.y).length
            const from = Math.round((action.from.y - TOP) / ROW)
            world.rows.splice(before > from ? before - 1 : before, 0, moved!)
          }
          return { ok: true }
        },
        releaseKeys: async () => undefined
      },
      activeApp: () => ({ name: 'Practice Lab', title: 'Practice Lab' }),
      isSecureFieldFocused: () => false,
      visibleElements: elements,
      refreshElements: async () => elements(),
      placeNamed: async (label) => (world.rows.includes(label) ? place(label) : null)
    },
    frames: {
      snapshot: async (): Promise<ObservedFrame> => ({ mimeType: 'image/jpeg', dataBase64: `f${world.look}`, width: 1000, height: 1000, display, capturedAt: Date.now() }),
      diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 0.5, changedRatio: 0.5 })
    },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', actionSpeed: 'fast', ttsEnabled: false, learnNames: false, localCommands: false }),
    emit: () => undefined,
    sleep: async () => undefined,
    maxSteps: 4
  })
  await orchestrator.sendText(goal)
  return { rows: world.rows, ran, asked }
}
const read = (...actions: unknown[]): Action[] => {
  const plan = validateActionPlan({ actions })
  expect(plan.errors).toEqual([])
  return plan.actions
}

describe('dragging by name or number', () => {
  const rows = ['roster', 'lunch', 'badges', 'room']
  it('finds each row where the drag before it left it', async () => {
    const drags = read(
      { type: 'drag', from: { element: 4 }, to: { element: 1, side: 'above' } },
      { type: 'drag', from: { element: 2 }, to: { element: 4, side: 'below' } },
      { type: 'drag', from: { element: 3 }, to: { element: 1, side: 'above' } }
    )
    const { rows: now, ran } = await reorder(rows, [drags])
    expect(now).toEqual(['room', 'lunch', 'badges', 'roster'])
    expect(ran.filter((a) => a.type === 'drag')).toHaveLength(3)
    // Never at the placeholder, and just inside the edge it was dropped at.
    expect(ran[0]).toMatchObject({ from: { x: 120, y: 350 }, to: { x: 120, y: 178 } })
  })

  it('tells the brain the order it left, in words', async () => {
    const drags = read({ type: 'drag', from: { element: 4 }, to: { element: 1, side: 'above' } }, { type: 'drag', from: { element: 3 }, to: { element: 2, side: 'above' } }, { type: 'done', summary: 'Sorted.' })
    const { rows: now, asked } = await reorder(rows, [drags])
    expect(now).toEqual(['room', 'roster', 'badges', 'lunch'])
    expect(asked[1]?.userPrompt).toContain('The order now, top to bottom: 1. "room", 2. "roster", 3. "badges", 4. "lunch".')
  })

  it('tells the order too when the reply ended with its drags: "Done" was pressed on a wrong one (TASK-85)', async () => {
    const drags = read({ type: 'drag', from: { element: 4 }, to: { element: 1, side: 'above' } }, { type: 'drag', from: { element: 3 }, to: { element: 2, side: 'above' } })
    const { asked } = await reorder(rows, [drags])
    expect(asked[1]?.userPrompt).toContain('The order now, top to bottom: 1. "room", 2. "roster", 3. "badges", 4. "lunch".')
    const { asked: after } = await reorder(rows, [drags, read({ type: 'drag', from: { label: 'lunch' }, to: { label: 'room', side: 'above' } })])
    expect(after[2]?.userPrompt).toContain('The order now, top to bottom: 1. "lunch", 2. "room", 3. "roster", 4. "badges".')
    const { asked: one } = await reorder(rows, [drags.slice(0, 1)])
    expect(one[1]?.userPrompt).not.toContain('The order now')
  })

  it('goes on by itself when the list stands as the request writes it (TASK-85)', async () => {
    const goal = 'Reorder the list so that it reads: 1. room, 2. roster, 3. badges, 4. lunch. Then you are done.'
    const right = read({ type: 'drag', from: { element: 4 }, to: { element: 1, side: 'above' } }, { type: 'drag', from: { element: 3 }, to: { element: 2, side: 'above' } }, { type: 'done', summary: 'Sorted.' })
    const good = await reorder(rows, [right], true, goal)
    expect(good.rows).toEqual(['room', 'roster', 'badges', 'lunch'])
    expect(good.asked).toHaveLength(1)
    const wrong = read({ type: 'drag', from: { element: 4 }, to: { element: 1, side: 'above' } }, { type: 'drag', from: { element: 3 }, to: { element: 1, side: 'above' } }, { type: 'done', summary: 'Sorted.' })
    expect((await reorder(rows, [wrong], true, goal)).asked[1]?.userPrompt).toContain('The order now, top to bottom')
  })

  it('compares only an order that is written out, each row once', () => {
    expect(standsAsListed('1. Water plants, 2. Order lunch, 3. Send invites', ['Water plants', 'Order lunch', 'Send invites'])).toBe(true)
    expect(standsAsListed('1. Water plants, 2. Order lunch, 3. Send invites', ['Order lunch', 'Water plants', 'Send invites'])).toBe(false)
    expect(standsAsListed('Move badges up', ['room', 'badges', 'lunch'])).toBe(false)
    expect(standsAsListed('It reads a, b, c. Reverse it.', ['a', 'b', 'c'])).toBe(false)
    expect(standsAsListed('Now room, badges, lunch; I want lunch first, then room, badges', ['room', 'badges', 'lunch'])).toBe(false)
  })

  it('finds rows by their words when nothing lists them', async () => {
    const { rows: now } = await reorder(rows, [read({ type: 'drag', from: { label: 'room' }, to: { label: 'roster', side: 'above' } }, { type: 'drag', from: { label: 'badges' }, to: { label: 'lunch', side: 'above' } })], false)
    expect(now).toEqual(['room', 'roster', 'badges', 'lunch'])
  })

  it('says which end it cannot find, and drags nothing', async () => {
    const { rows: now, ran, asked } = await reorder(rows, [read({ type: 'drag', from: { label: 'payroll' }, to: { element: 1 } }, { type: 'drag', from: { element: 2 }, to: { element: 1 } })])
    expect(now).toEqual(rows)
    expect(ran.filter((a) => a.type === 'drag')).toEqual([])
    expect(asked[1]?.userPrompt).toContain('give x and y for "payroll"')
  })

  it('asks before something goes into the bin', () => {
    expect(assessAction({ type: 'drag', from: { x: 1, y: 1 }, to: { x: 9, y: 9, label: 'Trash' } }).risk).toBe('destructive')
    expect(assessAction({ type: 'drag', from: { x: 1, y: 1 }, to: { x: 9, y: 9, label: 'Archive' } }).risk).toBe('safe')
  })
})
