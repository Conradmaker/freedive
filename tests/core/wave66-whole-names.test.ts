import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderRequest } from '@shared/provider'
import { cleanWholeName, expectedControl, namedControl, type ScreenElement } from '../../src/main/core/element-table'
import { sanitizeEventForLog } from '../../src/main/core/event-log'
import { closesUnasked, requestShape } from '../../src/main/core/long-request'
import { Orchestrator, type ObservedFrame } from '../../src/main/core/orchestrator'
import { buildTurnPrompt } from '../../src/main/core/prompt'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { cutName, misnoted, misnotedNote, spokenOf } from '../../src/main/core/typing-checks'
import { mapRawAxElements } from '../../src/main/platform/macos-ax'

// TASK-66, from comparing with NOCA's rule that a value which looks cut is read whole before it is copied. Names went to
// the model cut at 60 characters without a mark: gpt-6-luna typed the cut one and said done, 2 times of 2.

const maple = 'Maple Street Elementary School — service agreement for the period January to December 2027, signed copy no. 5707'
const north = 'Northside Bakery Cooperative — service agreement for the period January to June 2027, signed copy no. 7548'
const ask = 'In “Name on the label”, enter the whole name of the Maple Street Elementary School agreement, then press Print label once.'
const row = (whole: string, y: number): ScreenElement => ({ role: 'Row', label: whole.slice(0, 64), whole, x: 200, y, width: 400, height: 40, axHandle: whole.slice(0, 5), pressable: true })
const labelField: ScreenElement = { role: 'TextField', label: 'Name on the label', x: 300, y: 480, width: 500, height: 30, axHandle: 'field', pressable: false }
const print: ScreenElement = { role: 'Button', label: 'Print label', x: 100, y: 580, width: 90, height: 30, axHandle: 'print', pressable: true }
const list = [labelField, print, row(maple, 240), row(north, 290)]

describe('a name longer than the list shows', () => {
  it('comes from the helper whole, beside the short one that tells controls apart', () => {
    const [one] = mapRawAxElements([{ role: 'Row', label: maple.slice(0, 64), whole: maple, cx: 10, cy: 10 }], { x: 0, y: 0, width: 100, height: 100 })
    expect(one).toMatchObject({ label: maple.slice(0, 64), whole: maple })
    expect(cleanWholeName('x'.repeat(400))).toHaveLength(300)
    expect(cleanWholeName(undefined)).toBe('')
  })
  it('is marked where the prompt cuts it, and whole when the request speaks of it', () => {
    const prompt = buildTurnPrompt({ userText: ask, activeApp: { name: 'Practice Lab' }, guard: true, excludedApps: [], mode: 'drive', approvalMode: 'risky-only', uiElements: list })
    expect(prompt).toContain(`"${maple}"`)
    expect(prompt).not.toContain(north)
    expect(prompt).toMatch(/"Northside Bakery Cooperative — service[^"]*…"/)
    expect(spokenOf('메이플 거리 학교 계약 이름 적어 줘', '메이플 거리 학교 — 2027년 계약')).toBe(true)
    expect(spokenOf('open the lake', maple)).toBe(false)
  })
  it('is found again by the cut name the model gives back', () => {
    const cut = `${maple.slice(0, 57)}…`
    expect(namedControl(cut, list)?.whole).toBe(maple)
    expect(expectedControl(cut, list)?.whole).toBe(maple)
    expect(namedControl(maple, list)?.whole).toBe(maple)
    expect(expectedControl(maple, list)?.whole).toBe(maple)
    expect(namedControl('Maple', list)?.whole).toBe(maple)
  })
  it('is given back when only its beginning is about to be typed', () => {
    expect(cutName(maple.slice(0, 58), list)).toBe(maple)
    expect(cutName(`${maple.slice(0, 57)}…`, list)).toBe(maple)
    // Its end made up.
    expect(cutName(north.replace('June', 'December'), list)).toBe(north)
    expect(cutName(maple, list)).toBeUndefined()
    expect(cutName('Maple Street', list)).toBeUndefined()
    expect(cutName(maple.slice(0, 58), list, [`type ${maple.slice(0, 58)}`])).toBeUndefined()
  })
})

describe('a number read wrong off the picture', () => {
  const mail = ['오늘 바뀐 주문입니다.\nA-1781: 출고 완료\nA-1763: 취소\nA-1757: 수량을 21개로\n나머지는 그대로 두세요.', 'A-1757 · 방석 · 접수 · 8개']
  it('is seen by the text that stands beside the same code', () => {
    expect(misnoted('A-1781 출고 완료, A-1763 취소, A-1757 수량 2개로 수정', mail)).toEqual({ code: 'A-1757', number: '2', right: ['21'] })
    expect(misnoted('A-1757 수량 21개로 변경. 나머지는 그대로', mail)).toBeUndefined()
    // Worked out, or about something else.
    expect(misnoted('A-1757 수량 5개', mail)).toBeUndefined()
    expect(misnoted('A-1781 출고 완료, 2건 남음', mail)).toBeUndefined()
    expect(misnoted('A-1999 수량 2개', mail)).toBeUndefined()
    expect(misnoted('INV-204: 42,500 USD', ['INV-204 total 42,000 USD'])).toEqual({ code: 'INV-204', number: '42500', right: ['42000'] })
    // Read wrong before: anything else is doubted as well.
    expect(misnoted('A-1757 수량 12개', mail)).toBeUndefined()
    expect(misnoted('A-1757 수량 12개', mail, 'A-1757')).toMatchObject({ number: '12' })
    expect(misnoted('A-1757 수량 21개', mail, 'A-1757')).toBeUndefined()
    expect(misnoted('INV-204: 42,000 USD, due 3/4', ['INV-204 total 42,000 USD due 3/14'])).toBeUndefined()
    expect(misnoted('수량 2개', mail)).toBeUndefined()
  })
  it('tells the brain that it differs, never what stands there', () => {
    const note = misnotedNote(misnoted('A-1757 수량 2개', mail)!)
    expect(note).toContain('has 2 digits, not 1')
    expect(note).not.toContain('21')
    expect(misnotedNote({ code: 'INV-204', number: '42500', right: ['42000'] })).toContain('the digits there are others')
  })
})

describe('closing a window nobody asked to close', () => {
  const apps = [{ name: '연습 주문' }]
  const key = (...keys: string[]): Action => ({ type: 'key', keys })
  it('is seen in a long request only', () => {
    const said = '물류팀 메일에 적힌 대로 연습 주문에서 주문들을 고쳐 줘.'
    expect(closesUnasked(said, requestShape(said, apps), key('cmd', 'w'))).toBe(true)
    expect(closesUnasked(said, requestShape(said, apps), key('cmd', 'q'))).toBe(true)
    expect(closesUnasked(said, requestShape(said, apps), key('cmd', 's'))).toBe(false)
    expect(closesUnasked(said, requestShape(said, apps), key('w'))).toBe(false)
    const asked = '연습 주문에서 주문을 고치고 창은 닫아 줘'
    expect(closesUnasked(asked, requestShape(asked, apps), key('cmd', 'w'))).toBe(false)
    expect(closesUnasked('이 탭 정리해', requestShape('이 탭 정리해', apps), key('cmd', 'w'))).toBe(false)
  })
})

const display = { id: 1, name: 'D', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }

async function run(said: string, replies: Array<{ actions: Action[]; left?: string }>, still: readonly string[] = [], texts: readonly string[] = []) {
  let look = 0
  const did: string[] = []
  const asked: ProviderRequest[] = []
  const events: EngineEvent[] = []
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', textFirst: true, capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true } } as unknown as Provider['descriptor'],
    plan: async (request) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      asked.push(request)
      return { providerId: 'scripted', ...(replies[asked.length - 1] ?? { actions: [{ type: 'done', summary: 'x' }], left: '' }) }
    }
  }
  const act = (what: string): void => {
    if (!still.includes(what)) look += 1
    did.push(what)
  }
  const orchestrator = new Orchestrator({
    platform: {
      driver: {
        id: 'fake',
        releaseKeys: async () => undefined,
        execute: async (action) => {
          act(action.type === 'type' ? `type ${action.text}` : action.type === 'key' ? action.keys.join('+') : 'label' in action ? `${action.type} ${action.label}` : action.type)
          return { ok: true }
        }
      },
      activeApp: () => ({ name: 'Practice Lab', title: 'Practice Lab' }),
      refreshActiveApp: async () => ({ name: 'Practice Lab', title: 'Practice Lab' }),
      isSecureFieldFocused: () => false,
      visibleElements: () => list,
      refreshElements: async () => list,
      pressElement: async (handle) => { act(`press ${handle}`); return true },
      reachesElement: async () => true,
      readTexts: async () => [...texts],
      installedApps: () => [{ name: 'Practice Lab' }],
      hasApp: () => true,
      resolveApp: (name) => ({ ok: true, app: { id: name, name, aliases: [] } })
    },
    frames: {
      snapshot: async (): Promise<ObservedFrame> => ({ mimeType: 'image/jpeg', dataBase64: `f${look}`, width: 1000, height: 1000, display, capturedAt: Date.now() }),
      diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 0.5, changedRatio: 0.5 })
    },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', actionSpeed: 'fast', ttsEnabled: false }),
    emit: (event) => void events.push(event),
    sleep: async () => undefined,
    maxSteps: 6
  })
  await orchestrator.sendText(said)
  return { did, asked: asked.map((request) => request.userPrompt ?? request.prompt), left: events.flatMap((event) => (event.type === 'progress' ? [event.left] : [])), verification: events.flatMap((event) => (event.type === 'session.done' ? [event.verification] : [])).at(-1) }
}

const click = (label: string): Action => ({ type: 'click', x: 0, y: 0, label, byName: true })
const done: Action = { type: 'done', summary: 'Printed.' }

describe('in the engine', () => {
  it('holds the cut name once, gives the whole one, and does not ask for it again after it was typed', async () => {
    const { did, asked } = await run(ask, [
      { actions: [{ type: 'type', element: 1, text: maple.slice(0, 58), clear: true } as Action, click('Print label'), done], left: '' },
      { actions: [{ type: 'type', element: 1, text: maple, clear: true } as Action, click('Print label'), done], left: '' }
    ])
    expect(asked[1]).toContain('the name you were about to type is cut short')
    expect(asked[1]).toContain(maple)
    expect(did.filter((one) => one.startsWith('type'))).toEqual([`type ${maple}`])
    expect(did.filter((one) => one === 'press print')).toHaveLength(1)
    expect(asked).toHaveLength(2)
  })
  it('goes on after ⌘C, which changes nothing on screen', async () => {
    const { did } = await run(ask, [{ actions: [{ type: 'key', keys: ['cmd', 'c'] }, click('Print label')], left: 'paste it' }], ['cmd+c'])
    expect(did.slice(0, 2)).toEqual(['cmd+c', 'press print'])
  })
  it('holds back closing the window once', async () => {
    const { did, asked } = await run(ask, [{ actions: [{ type: 'key', keys: ['cmd', 'w'] }], left: 'all of it' }])
    expect(did).not.toContain('cmd+w')
    expect(asked[1]).toContain('does not ask to close or quit anything')
  })
  it('holds back a number that was read wrong, and does not call the end verified while it stands', async () => {
    const said = 'As the mail says, change the order A-1757 in Practice Lab.'
    const typeCount = (text: string): Action => ({ type: 'type', element: 1, text, clear: true }) as Action
    const texts = ['A-1757: 21 pieces please']
    const right = await run(said, [
      { actions: [click('Print label')], left: 'A-1757 to 2 pieces' },
      { actions: [typeCount('12'), done], left: '' },
      { actions: [typeCount('21'), click('Print label')], left: 'look at it' },
      { actions: [done], left: '' }
    ], [], texts)
    expect(right.asked[1]).toContain('You wrote down 2 for A-1757')
    expect(right.did.filter((one) => one.startsWith('type'))).toEqual(['type 21'])
    expect(right.asked.join()).not.toContain('21 pieces')
    expect(right.verification).toBe('verified')
    const wrong = await run(said, [
      { actions: [click('Print label')], left: 'A-1757 to 2 pieces' },
      { actions: [done], left: '' }, { actions: [done], left: '' }, { actions: [done], left: '' }
    ], [], texts)
    expect(wrong.verification).toBe('unverified')
  })
  it('tells the screen what is left of a long request, and the log only how long that is', async () => {
    const { left } = await run(ask, [{ actions: [click('Print label')], left: 'check it' }, { actions: [done], left: 'none' }])
    expect(left).toEqual(['check it', ''])
    expect((await run('Print label 눌러 줘', [{ actions: [click('Print label'), done], left: 'x' }])).left).toEqual([])
    expect(sanitizeEventForLog({ type: 'progress', sessionId: 's', left: 'pay Kim 40,000', at: 1 })).toMatchObject({ left: '[left 14 chars]' })
  })
})
