import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { Provider } from '@shared/provider'
import type { ScreenElement } from '../../src/main/core/element-table'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { POINTS_WITH_MOUSE } from '../../src/main/core/prompt'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

// TASK-57: two displays, the mouse on one and the window being used on the other (Opensky looks at the window's).

const display = (id: number, x: number): DisplaySnapshot => ({
  id,
  name: `D${id}`,
  bounds: { x, y: 0, width: 1000, height: 1000 },
  workArea: { x, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: id === 1
})
const displays = [display(1, 0), display(2, 1000)]

/** One window on each display, both with a "Save"; `front` is the one in use. Positions are of the whole desk. */
function desk(replies: Action[][], options: { mouseOn?: number; openMoves?: boolean } = {}) {
  let front = 2
  let pointer = false
  let shown = 0
  const pressed: Array<{ type: string; x?: number; on: number }> = []
  const where = (): DisplaySnapshot => displays[(pointer ? (options.mouseOn ?? 1) : front) - 1]!
  const controls = (bounds?: { x: number }): ScreenElement[] =>
    [{ role: 'Button', label: 'Save', x: (front === 1 ? 300 : 1700) - (bounds?.x ?? 0), y: 400, width: 80, height: 30 }].filter((el) => el.x >= 0 && el.x <= 1000)
  const provider: Provider = {
    descriptor: {
      id: 'scripted', label: 'scripted', kind: 'turn', transport: 'offline', description: 'test',
      capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false }
    },
    plan: async () => ({ providerId: 'scripted', actions: replies.shift() ?? [{ type: 'done' }] })
  }
  const orchestrator: Orchestrator = new Orchestrator({
    platform: {
      driver: {
        id: 'fake',
        execute: async (action, context) => {
          if (action.type === 'done') return { ok: true }
          pressed.push({ type: action.type, ...('x' in action && action.x !== undefined ? { x: action.x } : {}), on: context.display.id })
          shown += 1
          if (action.type === 'open-app' && options.openMoves) front = front === 1 ? 2 : 1
          return { ok: true }
        },
        releaseKeys: async () => undefined
      },
      activeApp: () => ({ name: front === 1 ? 'Notes' : 'Mail', title: '' }),
      isSecureFieldFocused: () => false,
      visibleElements: (bounds) => controls(bounds),
      refreshElements: async (bounds) => controls(bounds)
    },
    frames: {
      snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `f${where().id}.${shown}`, width: 640, height: 640, display: where(), capturedAt: Date.now() }),
      currentDisplay: () => where(),
      followPointer: (on) => void (pointer = on),
      diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 9, changedRatio: 0.2, frameScore: 9, frameChangedRatio: 0.2 })
    },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', localCommands: true, ttsEnabled: false }),
    emit: () => undefined,
    sleep: async () => undefined,
    maxSteps: 4
  })
  return { orchestrator, pressed, use: (id: number) => void (front = id) }
}

describe('two displays', () => {
  it('presses the control of the window in use, also right after another display was worked on', async () => {
    const { orchestrator, pressed, use } = desk([])
    await orchestrator.sendText('click Save')
    use(1)
    await orchestrator.sendText('click Save')
    expect(pressed.map(({ x, on }) => ({ x, on }))).toEqual([{ x: 700, on: 2 }, { x: 300, on: 1 }])
  })

  it('finds the next control by name in an app that opened on the other display', async () => {
    const { orchestrator, pressed } = desk([[{ type: 'open-app', app: 'Notes' }, { type: 'click', x: 0, y: 0, label: 'Save', byName: true } as Action], [{ type: 'done' }]], { openMoves: true })
    await orchestrator.sendText('put the shopping list away in Notes')
    expect(pressed.filter((p) => p.type === 'click')).toEqual([{ type: 'click', x: 300, on: 1 }])
  })

  it('never presses a point read off the first display on the second', async () => {
    const { orchestrator, pressed } = desk([[{ type: 'open-app', app: 'Notes' }, { type: 'click', x: 555, y: 555 }], [{ type: 'done' }]], { openMoves: true })
    await orchestrator.sendText('put the shopping list away in Notes')
    expect(pressed.map((p) => p.type)).toEqual(['open-app'])
  })

  it('tells pointing with the mouse from talking about something', () => {
    for (const text of ['이거 눌러줘', 'what is this', 'click here', 'ここを押して', '这个是什么']) expect(POINTS_WITH_MOUSE.test(text), text).toBe(true)
    for (const text of ['open Notes and write it there', '그거 저장해줘', 'save that', '메일 보내줘']) expect(POINTS_WITH_MOUSE.test(text), text).toBe(false)
  })
})
