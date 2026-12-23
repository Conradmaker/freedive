import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { Provider } from '@shared/provider'
import type { ScreenElement } from '../../src/main/core/element-table'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import type { FocusedFieldInfo, Revealed } from '../../src/main/platform/types'

// TASK-76: the time after the deed, in a notes app with a menu bar and on a page that glides.
const display = { id: 1, name: 'd', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const control = (label: string, more: Partial<ScreenElement> = {}): ScreenElement => ({ role: 'Button', label, x: 500, y: 500, width: 80, height: 30, axHandle: `h:${label}`, pressable: true, ...more })
const named = (label: string): Action => ({ type: 'click', x: 0, y: 0, label, byName: true })
const cursor: FocusedFieldInfo = { role: 'TextArea', editable: true, secure: false, label: '본문' }

interface Desk {
  app?: string
  controls?: ScreenElement[]
  menu?: string[]
  /** What the window reads once its command ran. */
  says?: string
  /** Only the fine comparison sees that something changed. */
  faint?: boolean
  revealed?: Revealed
  /** Where the control is once the page stands still. */
  still?: ScreenElement[]
  pressFails?: boolean
  /** What was dragged leaves the list. */
  takes?: boolean
  /** The list after a click on the control of that name. */
  after?: Record<string, ScreenElement[]>
  asks?: boolean
  /** What the decision model answers, by the words it was asked with. */
  picks?: Record<string, string>
  /** How long the brain takes. */
  slow?: number
  /** Names further down the page. */
  below?: string[]
}

async function run(goal: string, replies: Array<{ actions: Action[]; left?: string }>, desk: Desk) {
  let [frame, clock, asked] = [0, 1_000_000, 0]
  let ran = false
  let cards = 0
  const picksAsked: string[] = []
  let view = desk.controls ?? []
  const did: Array<{ what: string; at: number }> = []
  let ended: { summary?: string; verification?: string } | undefined
  const note = (what: string): void => { did.push({ what, at: clock - 1_000_000 }); frame += 1 }
  const rest = [...replies]
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false } },
    plan: async (request) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      asked += 1
      if (desk.slow) await new Promise((resolve) => setTimeout(resolve, desk.slow))
      return { providerId: 'scripted', ...(rest.shift() ?? { actions: [{ type: 'done' }] }) }
    }
  } as Provider
  const front = { name: desk.app ?? '메모', title: '' }
  const menu = desk.menu?.map((path) => ({ path: path.split(' > ') })) ?? null
  const orchestrator: Orchestrator = new Orchestrator({
    now: () => clock,
    platform: {
      driver: {
        id: 'fake',
        execute: async (a) => { if (a.type === 'click' && desk.after?.[a.label ?? '']) view = desk.after[a.label ?? '']!; if (a.type === 'drag' && desk.takes) view = view.filter((one) => one.label !== a.from.label); if (a.type === 'type') ran = true; if (a.type !== 'done') note(a.type === 'click' ? `click ${a.label ?? ''}@${a.x},${a.y}` : a.type); return { ok: true } },
        releaseKeys: async () => undefined
      },
      activeApp: () => front,
      refreshActiveApp: async () => front,
      isSecureFieldFocused: () => false,
      focusedField: () => cursor,
      visibleElements: () => view,
      refreshElements: async () => view,
      readPageNames: async () => (desk.below ?? []).map((label) => ({ label, role: 'Link' })),
      readTexts: async () => (ran && desk.says ? ['제목 없음', desk.says] : ['제목 없음', '수정됨']),
      placeNamed: async () => null,
      revealNamed: async () => { if (!desk.revealed) return false; if (desk.still) view = desk.still; return desk.revealed },
      pressElement: async (handle) => { if (desk.pressFails) return false; note(`press ${handle}`); return true },
      menuCommands: () => menu,
      refreshMenu: async () => menu,
      pressMenu: async (path) => { note(path.join(' > ')); ran = true; return { ok: true } }
    },
    frames: {
      snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `f${frame}`, width: 640, height: 640, display, capturedAt: clock }),
      detailChange: async (a, b) => a.dataBase64 !== b.dataBase64,
      diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 || desk.faint ? { score: 0, changedRatio: 0 } : { score: 40, changedRatio: 0.5, frameScore: 40, frameChangedRatio: 0.5 })
    },
    getProvider: () => provider,
    ...(desk.picks ? { controlPicker: () => ({ id: 'fake', available: true, pick: async (text: string, elements: ReadonlyArray<{ id: number; label: string }>) => {
      picksAsked.push(text)
      const found = elements.find((one) => one.label === desk.picks![text])
      return found ? { element: found.id, confidence: 0.99 } : null
    } }) } : {}),
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: desk.asks ? 'risky-only' : 'full-access', actionSpeed: 'balanced', ttsEnabled: false, learnNames: false }),
    emit: (event) => {
      if (event.type === 'session.done') ended = event
      if (event.type === 'approval.request') { cards += 1; setTimeout(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: true, scope: 'once' }), 0) }
    },
    sleep: async (ms) => { clock += ms },
    maxSteps: 4
  })
  await orchestrator.sendText(goal)
  return { did, asked, ended, cards, picksAsked, took: clock - 1_000_000 }
}

describe('a command of the menu bar, by its name alone', () => {
  const save = { actions: [{ type: 'type', text: '대구 4732' } as Action, named('저장'), { type: 'done', summary: '저장했습니다.' } as Action], left: '' }

  it('is run at once after typing, with no such button in the window', async () => {
    const { did } = await run('대구 4732 라고 적고 저장해 줘', [save], { menu: ['파일 > 저장'], says: '저장됨' })
    expect(did.map((one) => one.what)).toEqual(['type', '파일 > 저장'])
    expect(did[1]!.at - did[0]!.at).toBeLessThan(500)
  })

  it('gives way to the button of the window', async () => {
    const { did } = await run('대구 4732 라고 적고 저장해 줘', [save], { menu: ['파일 > 저장'], controls: [control('저장')] })
    expect(did.map((one) => one.what)).not.toContain('파일 > 저장')
  })

  it('ends the request once the window says so, however small the change', async () => {
    const said = await run('대구 4732 라고 적고 저장해 줘', [save], { menu: ['파일 > 저장'], says: '저장됨', faint: true })
    expect(said.asked).toBe(1)
    expect(said.took - said.did[1]!.at).toBeLessThan(400)
  })
})

describe('a link further down a page that glides', () => {
  const link: Revealed = { handle: 'revealed', role: 'Link', x: 500, y: 900 }
  const goal = '릴리스 목록 보여 줘'

  it('is pressed itself, not the place where it was seen', async () => {
    const { did } = await run(goal, [{ actions: [named('Releases')] }], { app: 'Google Chrome', revealed: link })
    expect(did[0]!.what).toBe('press revealed')
  })

  it('is clicked where it came to rest when it does not take the press', async () => {
    const { did } = await run(goal, [{ actions: [named('Releases')] }], { app: 'Google Chrome', revealed: link, pressFails: true, still: [control('Releases', { role: 'Link', y: 420, inPage: true })] })
    expect(did[0]!.what).toBe('click Releases@500,420')
  })
})

describe('what the Mac can see for itself', () => {
  it('reads the answer off the calculator, with no second question', async () => {
    const goal = '3,236.80은 부가세 19%가 포함된 금액이야. 계산기로 부가세를 뺀 금액을 구해 줘.'
    const sum = { type: 'type', text: '3236.80/1.19', submit: true } as Action
    const { asked, ended } = await run(goal, [{ actions: [sum], left: '계산 결과 알려 주기' }], { app: '계산기', says: '2,720' })
    expect(asked).toBe(1)
    expect(ended).toMatchObject({ summary: '3236.80/1.19 = 2,720', verification: 'verified' })
    // Something else is on show: the model looks.
    expect((await run(goal, [{ actions: [sum], left: '' }], { app: '계산기', says: '3,236.80' })).asked).toBe(2)
  })

  const files = ['a.pdf', 'b.pdf'].map((label, index) => control(label, { role: 'Row', y: 300 + index * 40 }))
  const into = (label: string): Action => ({ type: 'drag', from: { label }, to: { label: '청구서' } }) as unknown as Action
  const sort = { actions: [into('a.pdf'), into('b.pdf')], left: '' }

  it('takes files that left the list for put away, and asks when one is still there', async () => {
    const goal = '파일 창에서 a.pdf와 b.pdf를 청구서 폴더로 옮기고, 다른 파일은 그대로 둬 줘. 그리고 메모 앱은 열지 마.'
    const controls = [control('청구서', { role: 'Row', y: 200 }), ...files]
    expect((await run(goal, [sort], { app: 'Finder', controls, takes: true })).asked).toBe(1)
    expect((await run(goal, [sort], { app: 'Finder', controls })).asked).toBeGreaterThan(1)
  })

  const goal = '무신사에서 검은색 후드티 검색해서 낮은 가격순으로 정렬해 줘'
  const sorter = (label: string): ScreenElement => control(label, { x: 943, y: 409, inPage: true })
  const choice = control('상품 상세로 이동 (낮은 가격순)', { x: 923, y: 531, inPage: true })
  const pick = [{ actions: [named('무신사 추천순')], left: '낮은 가격순 고르기' }, { actions: [named('상품 상세로 이동 (낮은 가격순)')], left: '' }]
  const shop = (now: string, more: ScreenElement[] = []): Desk => ({
    app: 'Google Chrome',
    controls: [sorter('무신사 추천순')],
    after: { '무신사 추천순': [sorter('무신사 추천순'), choice], '상품 상세로 이동 (낮은 가격순)': [sorter(now), ...more] }
  })

  it('knows a choice that was taken by the control that names it now', async () => {
    expect((await run(goal, pick, shop('낮은 가격순'))).asked).toBe(2)
    // Still the old order, or a form that has yet to be saved: the model looks.
    expect((await run(goal, pick, shop('무신사 추천순'))).asked).toBe(3)
    expect((await run(goal, pick, shop('낮은 가격순', [control('저장', { y: 900 })]))).asked).toBe(3)
  })

  it('looks for the choice, not for words a done made up', async () => {
    const done = { type: 'done', summary: '낮은 가격순으로 정렬했습니다.', when: '정렬된 상품 목록' } as Action
    const said = [pick[0]!, { actions: [named('상품 상세로 이동 (낮은 가격순)'), done], left: '' }]
    const { asked, ended } = await run(goal, said, shop('낮은 가격순'))
    expect([asked, ended?.verification]).toEqual([2, 'verified'])
    expect((await run(goal, said, shop('무신사 추천순'))).asked).toBeGreaterThan(2)
  })
})

describe('the find bar of a browser', () => {
  it('takes a word and Return without a card, and a done after it is looked at once more', async () => {
    const keys = (...names: string[]): Action => ({ type: 'key', keys: names }) as Action
    const word = { type: 'type', text: '업적', submit: true } as Action
    const { cards, asked } = await run('위키백과에서 업적 부분으로 가 줘', [{ actions: [keys('cmd', 'f'), word, keys('Escape'), { type: 'done' }] }], { app: 'Google Chrome', asks: true })
    expect(cards).toBe(0)
    expect(asked).toBe(2)
    // The same words with Return anywhere else may send them.
    expect((await run('업적이라고 적어 줘', [{ actions: [word, { type: 'done' }] }], { app: 'Google Chrome', asks: true })).cards).toBe(1)
  })
})

describe('a request in several parts on the web', () => {
  const web = { app: 'Google Chrome', slow: 30 }
  const opened: Action = { type: 'click', x: 0, y: 0, label: 'electron/electron', element: 1 } as Action

  it('has its last press found by the decision model, sooner than by the brain', async () => {
    const { did, asked, picksAsked, ended } = await run('깃허브에서 저장소 목록 열고 electron 들어가서 릴리스 목록 보여 줘', [{ actions: [opened], left: '릴리스 목록 열기' }, { actions: [{ type: 'scroll', direction: 'down', amount: 3 } as Action] }], {
      ...web,
      controls: [control('electron/electron', { role: 'Link', inPage: true })],
      after: { 'electron/electron': [control('Releases', { role: 'Link', inPage: true }), control('Issues', { role: 'Link', y: 700, inPage: true })] },
      picks: { '릴리스 목록 보여 줘': 'Releases' }
    })
    expect(picksAsked).toContain('릴리스 목록 보여 줘')
    expect(did.map((one) => one.what).join()).toMatch(/electron.*Releases/)
    expect(asked).toBeLessThanOrEqual(2)
    expect(ended?.verification).toBe('verified')
  })

  it('finds it further down the page as well, and takes nothing that only comes near', async () => {
    const goal = '깃허브에서 저장소 목록 열고 electron 들어가서 릴리스 목록 보여 줘'
    const desk = { ...web, controls: [control('electron/electron', { role: 'Link', inPage: true })], after: { 'electron/electron': [control('Issues', { role: 'Link', inPage: true })] }, revealed: { handle: 'below', role: 'Link', x: 500, y: 900 } as Revealed }
    const replies = [{ actions: [opened], left: '릴리스 목록 열기' }, { actions: [{ type: 'wait', ms: 1000 } as Action] }]
    expect((await run(goal, replies, { ...desk, below: ['Releases', 'Contributors'], picks: { '릴리스 목록 보여 줘': 'Releases' } })).did.map((one) => one.what)).toContain('press below')
    const near = await run('유튜브에서 구독 목록 열고 macOS 들어가서 이번 주에 올라온 영상만 보여 줘', [{ actions: [opened], left: '이번 주에 올라온 영상만 보기' }, { actions: [{ type: 'wait', ms: 1000 } as Action] }], { ...desk, after: { 'electron/electron': [control('최근에 업로드된 동영상')] }, picks: { '이번 주에 올라온 영상만 보여 줘': '최근에 업로드된 동영상' } })
    expect(near.picksAsked).toContain('이번 주에 올라온 영상만 보여 줘')
    expect(near.did.map((one) => one.what).join()).not.toContain('최근에')
  })

  it('does not ask it while more than that is left', async () => {
    const { picksAsked } = await run('깃허브에서 저장소 목록 열고 electron 들어가서 릴리스 목록 보여 줘', [{ actions: [opened], left: '별표 누르고 릴리스 목록 열기' }], { ...web, controls: [control('electron/electron')], after: { 'electron/electron': [control('Releases')] }, picks: {} })
    expect(picksAsked).not.toContain('릴리스 목록 보여 줘')
  })

  it('is over with the click on the very thing it names last', async () => {
    const { asked, ended } = await run('검은색 후드티 목록 열고 이번 주에 올라온 것만 보여 줘', [{ actions: [named('이번 주')], left: '' }], { ...web, controls: [control('이번 주')] })
    expect([asked, ended?.verification]).toEqual([1, 'verified'])
  })

  it('sets no limit that nobody asked for', async () => {
    const { did, asked } = await run('검은색 후드티 목록 열고 낮은 가격순으로 정렬해 줘', [{ actions: [named('4만원 이하')], left: '낮은 가격순 정렬' }, { actions: [named('낮은 가격순')], left: '' }], { ...web, controls: [control('4만원 이하'), control('낮은 가격순', { y: 200 })] })
    expect(did.map((one) => one.what).join()).not.toContain('4만원')
    expect(did.map((one) => one.what).join()).toContain('낮은 가격순')
    expect(asked).toBe(2)
  })
})
