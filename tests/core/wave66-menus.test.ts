import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { Provider, ProviderRequest } from '@shared/provider'
import type { ScreenElement } from '../../src/main/core/element-table'
import { buttonMeant, countsAs, itemMeant, passesMenuBy } from '../../src/main/core/menu-choice'
import { Orchestrator, type ObservedFrame } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { toProviderResponse } from '../../src/main/providers/plan'

// TASK-66: in a native form with two pop-ups the second never opened (0 of 3 within 0.3 s of the first choice), and a menu
// left open took the next click for itself.

describe('the item of the open menu that was meant', () => {
  const items = ['접수', '출고 완료', '보류', '취소']
  it.each([
    ['재고가 올 때까지 보류', items, '보류'],
    ['보류', items, undefined],
    ['보류중', items, undefined],
    ['접수 또는 취소', items, undefined],
    ['Priority: Urgent', ['Low', 'High', 'Urgent'], 'Urgent'],
    // Less was asked for than the item does.
    ['Delete', ['Delete all', 'Rename'], undefined],
    ['Highest', ['High'], undefined],
    ['2023', ['2022년', '2023년', '2024년'], '2023년'],
    ['3명', ['1', '2', '3'], '3'],
    ['3', ['3개월', '3년'], undefined],
    ['2,500만 원 이하', ['2,000만원 이하', '2,500만원 이하'], '2,500만원 이하'],
    ['2022년', ['2021년 이후', '2022년 이후'], undefined],
    ['2022년식 이상', ['2021년 이후', '2022년 이후'], '2022년 이후'],
    ['2천5백만 원 이하', ['2,000만원 이하', '2,500만원 이하'], '2,500만원 이하'],
    ['2022년 이전', ['2021년 이후', '2022년 이후'], undefined],
    ['Under $30', ['$20 or less', '$30 or less'], '$30 or less']
  ])('%s', (asked, list, meant) => expect(itemMeant(asked, list)).toBe(meant))
  it('takes the item the request itself names', () => {
    const years = ['2021년 이후', '2022년 이후', '2023년 이후']
    expect(itemMeant('2022년', years, '2022년 이후에 나온 하이브리드')).toBe('2022년 이후')
    expect(itemMeant('2022년', years, '2022년에 나온 하이브리드')).toBeUndefined()
  })
  it('knows the button that a name made up beforehand can only mean', () => {
    expect(buttonMeant('장바구니 담기', ['담기', '수량 늘리기', '장바구니 6'])).toBe('담기')
    expect(buttonMeant('Add', ['Add to cart', 'Details'])).toBe('Add to cart')
    expect(buttonMeant('담기', ['찜하기', '선물하기'])).toBeUndefined()
    expect(buttonMeant('담기', ['장바구니 담기', '선물함 담기'])).toBeUndefined()
    expect(buttonMeant('Delete', ['Delete all'])).toBeUndefined()
    expect(buttonMeant('수량 증가', ['수량 줄이기', '수량 늘리기', '담기'])).toBe('수량 늘리기')
    expect(buttonMeant('Increase quantity', ['−', '+', 'Add'])).toBe('+')
    expect(buttonMeant('수량 증가', ['담기', '찜하기'])).toBeUndefined()
  })
  it('knows a counter from the button that puts it in', () => {
    expect(['수량 증가', '수량 줄이기', '장바구니 담기', '초대', 'Quantity', '+', '−'].map(countsAs)).toEqual(['more', 'fewer', 'puts', undefined, undefined, 'more', 'fewer'])
  })
  it('tells what an open menu would swallow', () => {
    const click: Action = { type: 'click', x: 1, y: 1 }
    expect(passesMenuBy(click, 'Row')).toBe(true)
    expect(passesMenuBy(click, 'MenuItem')).toBe(false)
    expect(passesMenuBy({ type: 'type', text: 'x' }, undefined)).toBe(true)
    // By place alone: it may well be the item.
    expect(passesMenuBy(click, undefined)).toBe(false)
  })
})

describe('what is left, wherever the brain put it', () => {
  const read = (body: unknown): string | undefined => toProviderResponse({ providerId: 'x', rawText: JSON.stringify(body) }).left
  it('is read beside the actions and in the done', () => {
    expect(read({ actions: [{ type: 'done', summary: 'a' }], left: ' 답장 ' })).toBe('답장')
    expect(read({ actions: [{ type: 'done', summary: 'a', left: '답장' }] })).toBe('답장')
    expect(read({ actions: [{ type: 'done', summary: 'a', left: '답장' }], left: '' })).toBe('답장')
    expect(read({ actions: [{ type: 'done', summary: 'a' }], left: '' })).toBe('')
    expect(read({ actions: [{ type: 'done', summary: 'a' }] })).toBeUndefined()
  })
})

const display = { id: 1, name: 'D', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const control = (label: string, y: number, role = 'Button', extra: Partial<ScreenElement> = {}): ScreenElement => ({ role, label, x: 300, y, width: 80, height: 30, axHandle: `${role} ${label}`, pressable: true, ...extra })

async function run(said: string, replies: Action[][], places: Record<string, number> = {}) {
  const values: Record<string, string> = { 상태: '접수', 담당: '없음' }
  const lists: Record<string, string[]> = { 상태: ['접수', '보류', '취소'], 담당: ['없음', '하준'] }
  let open: string | undefined
  let look = 0
  const did: string[] = []
  const slept: number[] = []
  const asked: ProviderRequest[] = []
  const labels: string[] = []
  const elements = (): ScreenElement[] => [
    control('A-1', 100, 'Row'), control('상태', 200, 'PopUpButton', { value: values['상태']! }), control('담당', 300, 'PopUpButton', { value: values['담당']! }), control('저장', places['저장'] ?? 400),
    ...(open ? lists[open]!.map((label, at) => control(label, 500 + at * 30, 'MenuItem')) : [])
  ]
  const press = (handle: string): void => {
    look += 1
    const [role, ...name] = handle.split(' ')
    const label = name.join(' ')
    did.push(open && role !== 'MenuItem' ? `swallowed ${label}` : label)
    if (open) {
      if (role === 'MenuItem') values[open] = label
      open = undefined
    } else if (role === 'PopUpButton') open = label
  }
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true } } as unknown as Provider['descriptor'],
    plan: async (request) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      asked.push(request)
      return { providerId: 'scripted', actions: replies[asked.length - 1] ?? [{ type: 'done', summary: 'x' }] }
    }
  }
  const orchestrator = new Orchestrator({
    platform: {
      driver: {
        id: 'fake',
        releaseKeys: async () => undefined,
        execute: async (action) => {
          if (action.type === 'key') { look += 1; did.push(action.keys.join('+')); open = undefined }
          else if ('label' in action && action.label) press(elements().find((one) => one.label === action.label)?.axHandle ?? `Button ${action.label}`)
          return { ok: true }
        }
      },
      activeApp: () => ({ name: 'Lab', title: 'Lab' }),
      isSecureFieldFocused: () => false,
      visibleElements: () => elements(),
      refreshElements: async () => elements(),
      pressElement: async (handle) => { press(handle); return true },
      reachesElement: async () => true
    },
    frames: {
      snapshot: async (): Promise<ObservedFrame> => ({ mimeType: 'image/jpeg', dataBase64: `f${look}`, width: 1000, height: 1000, display, capturedAt: Date.now() }),
      diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 0.5, changedRatio: 0.5 })
    },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', actionSpeed: 'fast', ttsEnabled: false }),
    emit: (event) => {
      if (event.type === 'action' && event.action.type === 'click' && event.status === 'done') labels.push(event.action.label ?? '')
    },
    sleep: async (ms) => void slept.push(ms),
    maxSteps: 6
  })
  await orchestrator.sendText(said)
  return { did, labels, slept, values, asked: asked.map((request) => request.userPrompt ?? request.prompt) }
}

const click = (label: string): Action => ({ type: 'click', x: 0, y: 0, label, byName: true })
const done: Action = { type: 'done', summary: '끝' }

describe('pop-up menus in the engine', () => {
  it('lets one menu close before it presses the next', async () => {
    const { slept, values } = await run('상태는 보류, 담당은 하준으로 바꾸고 저장해', [[click('상태'), click('보류'), click('담당'), click('하준'), click('저장'), done]])
    expect(values).toEqual({ 상태: '보류', 담당: '하준' })
    expect(slept.some((ms) => ms > 200 && ms <= 340)).toBe(true)
  })
  it('takes the item whose name is in what was asked for', async () => {
    const { did, values } = await run('상태를 재고가 올 때까지 보류로 바꾸고 저장해', [[click('상태'), click('재고가 올 때까지 보류'), click('저장'), done]])
    expect(values['상태']).toBe('보류')
    expect(did).toEqual(['상태', '보류', '저장'])
  })
  it('is told by the item, not by the button that lies under the menu', async () => {
    const { labels } = await run('담당을 하준으로 바꿔', [[click('담당'), click('하준'), done]], { 저장: 530 })
    expect(labels).toContain('하준')
    expect(labels.join()).not.toContain('저장')
  })
  it('says what the menu has, and closes it before anything else is clicked', async () => {
    const { did, asked } = await run('A-1 상태를 대기로 바꾸고 저장해', [[click('상태'), click('대기'), click('저장')], [click('A-1'), click('상태'), click('보류'), click('저장'), done]])
    expect(asked[1]).toContain('The menu "상태" is open and has no "대기". It has: "접수", "보류", "취소"')
    expect(did.slice(0, 3)).toEqual(['상태', 'escape', 'A-1'])
    expect(did.join()).not.toContain('swallowed')
  })
})
