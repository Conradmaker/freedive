import { describe, expect, it } from 'vitest'
import type { PageName } from '../../src/main/core/page-names'
import type { Action } from '@shared/actions'
import type { ApprovalMode, EngineEvent } from '@shared/events'
import type { Provider } from '@shared/provider'
import { saysNotSeen, doneTooSoon, asksLeave, leftUnmarked, tookTheStep } from '../../src/main/core/done-check'
import { expectedControl, rankElementsForPrompt, type ScreenElement } from '../../src/main/core/element-table'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

// TASK-57 wave 7, from the first run on real sites: a cookie banner over a button cost six turns and the task, and every
// control out of view cost a turn of scrolling and looking.
const display = { id: 1, name: 'd', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const control = (label: string, y = 500, more: Partial<ScreenElement> = {}): ScreenElement => ({ role: 'Button', label, x: 500, y, width: 80, height: 30, axHandle: `h:${label}`, pressable: true, ...more })

async function run(replies: Action[][], options: { said?: string; inView?: ScreenElement[]; below?: ScreenElement[]; twin?: ScreenElement; names?: PageName[]; covered?: string[]; approval?: ApprovalMode; speed?: 'fast' | 'balanced'; app?: string; loads?: { looks: number; meanwhile: ScreenElement[]; then: ScreenElement[]; quiet?: boolean }; text?: () => string; arrives?: number } = {}) {
  let view = options.inView ?? [control('Sort')]
  let frame = 0
  let looksLeft = 0
  let clicked = false
  const seen: string[][] = []
  const did: string[] = []
  const places: number[] = []
  const revealed: string[] = []
  const order: string[] = []
  let coming: { reads: number; add: ScreenElement } | undefined
  const prompts: string[] = []
  const cards: string[] = []
  const rest = [...replies]
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false } },
    plan: async (request) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      prompts.push(request.prompt)
      order.push('reply')
      seen.push(view.map((el) => el.label))
      return { providerId: 'scripted', actions: rest.shift() ?? [{ type: 'done' }] }
    }
  }
  const orchestrator: Orchestrator = new Orchestrator({
    platform: {
      driver: { id: 'fake', execute: async (a) => { if (a.type === 'click') places.push(a.x); if (a.type !== 'done') did.push(a.type === 'click' ? `click ${a.label ?? ''}@${a.y}` : a.type); frame += 1; if (a.type === 'click' && options.loads && !clicked) { clicked = true; looksLeft = options.loads.looks; view = options.loads.meanwhile } return { ok: true } }, releaseKeys: async () => undefined },
      activeApp: () => ({ name: options.app ?? 'Google Chrome', title: 'Shop' }),
      isSecureFieldFocused: () => false,
      visibleElements: () => view,
      refreshElements: async () => {
        order.push('read')
        if (coming && (coming.reads -= 1) <= 0) { view = [...view, coming.add]; coming = undefined }
        return view
      },
      pressElement: async (handle) => { did.push(`press ${handle}`); frame += 1; return true },
      pressIfCovered: async (handle) => { if (!options.covered?.includes(handle)) return false; did.push(`press ${handle}`); return true },
      ...(options.names ? { readPageNames: async () => options.names! } : {}),
      ...(options.text ? { readPageText: async () => (options.loads && view === options.loads.then ? options.text!() : 'Nothing was looked for yet: write what you want in the box above') } : {}),
      revealNamed: async (label) => {
        revealed.push(label)
        order.push('reveal')
        const found = expectedControl(label, options.below ?? [])
        if (found && options.arrives) coming = { reads: options.arrives, add: found }
        else if (found) view = [...view, found, ...(options.twin ? [options.twin] : [])]
        return Boolean(found)
      }
    },
    frames: {
      // While it loads every look differs from the one before by something small: a spinner.
      snapshot: async () => { if (looksLeft > 0) { looksLeft -= 1; if (looksLeft === 0 && options.loads) view = options.loads.then } return ({ mimeType: 'image/jpeg', dataBase64: `f${frame}.${options.loads?.quiet && looksLeft > 0 ? 'q' : looksLeft}`, width: 640, height: 640, display, capturedAt: Date.now() }) },
      detailChange: async (a, b) => a.dataBase64 !== b.dataBase64,
      diffFrames: async (a, b) => (a.dataBase64.split('.')[0] === b.dataBase64.split('.')[0] ? { score: 0, changedRatio: 0 } : { score: 9, changedRatio: 0.2, frameScore: 9, frameChangedRatio: 0.2 })
    },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: options.approval ?? 'risky-only', actionSpeed: options.speed ?? 'balanced', ttsEnabled: false, learnNames: false }),
    emit: (event: EngineEvent) => {
      if (event.type === 'approval.request') { cards.push(event.request.action.type); setTimeout(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: true, scope: 'once' }), 0) }
    },
    sleep: async (ms) => { order.push(`sleep ${ms}`) },
    maxSteps: 4
  })
  await orchestrator.sendText(options.said ?? 'please do what this page needs next')
  return { did, places, revealed, prompts, cards, seen, order }
}
const named = (label: string): Action => ({ type: 'click', x: 0, y: 0, label, byName: true })
const listed = (label: string): Action => ({ type: 'click', x: 500, y: 500, label })

describe('a control with something over it', () => {
  it('is pressed, not clicked; one in the open is clicked as before', async () => {
    expect((await run([[listed('Sort'), { type: 'done' }]], { covered: ['h:Sort'] })).did).toEqual(['press h:Sort'])
    expect((await run([[listed('Sort'), { type: 'done' }]])).did).toEqual(['click Sort@500'])
  })

  it('pressed once with nothing coming of it: the second time it is clicked', async () => {
    const { did } = await run([[listed('Sort')], [listed('Sort')], [{ type: 'done' }]], { covered: ['h:Sort'] })
    expect(did.slice(0, 2)).toEqual(['press h:Sort', 'click Sort@500'])
  })

  it('a click with a key held is never turned into a press', async () => {
    const { did } = await run([[{ ...listed('Sort'), modifiers: ['cmd'] } as Action, { type: 'done' }]], { covered: ['h:Sort'] })
    expect(did).toEqual(['click Sort@500'])
  })
})

describe('a control further down the page, by its name', () => {
  it('is scrolled to and clicked in one step', async () => {
    const { did, prompts } = await run([[named('Issues'), { type: 'done' }]], { below: [control('Issues (5k+)', 300)] })
    expect(prompts[0]).toContain('alone scrolls to it and clicks it')
    expect(did).toEqual(['click Issues (5k+)@300'])
  })

  it('known to be out of view is scrolled to at once, and looked for in short steps until it has arrived', async () => {
    const issues: PageName = { label: 'Issues', role: 'link' }
    const { did, order } = await run([[named('Issues'), { type: 'done' }]], { below: [control('Issues', 300)], names: [issues], arrives: 3 })
    expect(did).toEqual(['click Issues@300'])
    const at = order.indexOf('reveal')
    expect(order[at - 1], 'no look between the reply and the scroll').toBe('reply')
    expect(order.slice(at + 1, at + 6)).toEqual(['read', 'sleep 50', 'read', 'sleep 50', 'read'])
    // A name nobody read on the page may just have come up: one look first.
    const unknown = await run([[named('Issues'), { type: 'done' }]], { below: [control('Issues', 300)], names: [{ label: 'Wiki', role: 'link' }] })
    expect(unknown.order[unknown.order.indexOf('reveal') - 1]).toBe('read')
  })

  it('that is there twice, both to one place: either is clicked', async () => {
    const { did } = await run([[named('String Methods'), { type: 'done' }]], { below: [control('String Methods', 300)], twin: control('String Methods', 700) })
    expect(did).toEqual(['click String Methods@300'])
  })

  it('not on the page: nothing is clicked, and the model is told so', async () => {
    const { did, prompts } = await run([[named('Issues')], [{ type: 'done' }]])
    expect(did).toEqual([])
    expect(prompts[1]).toContain('in view or not')
  })

  it('never looked for when it would delete, send or pay: that is seen first', async () => {
    for (const label of ['Delete', 'Send', 'Pay now', '삭제']) {
      const { did, revealed } = await run([[named(label)], [{ type: 'done' }]], { below: [control(label, 300)] })
      expect([did, revealed], label).toEqual([[], []])
    }
  })

  it('after a click, the name is one in what that click opened, not one further down', async () => {
    const { did, revealed } = await run([[listed('Sort'), named('Low to high')], [{ type: 'done' }]], { below: [control('Low to high', 300)] })
    expect(did).toEqual(['click Sort@500'])
    expect(revealed).toEqual([])
  })

  it('unless the page had nothing of that name before the click: then it came with it, further down in the menu', async () => {
    const names = [{ label: 'Sort', role: 'Button' }, { label: 'Price', role: 'Link' }]
    const opened = await run([[listed('Sort'), named('Low to high'), { type: 'done' }]], { below: [control('Low to high', 300)], names })
    expect(opened.did).toEqual(['click Sort@500', 'click Low to high@300'])
    // There before the click, or one of several of that name: not what the click opened.
    for (const old of [{ label: 'Low to high', role: 'Link' }, { label: 'Low to high', role: 'Link', several: true as const }]) {
      const { did, revealed } = await run([[listed('Sort'), named('Low to high')], [{ type: 'done' }]], { below: [control('Low to high', 300)], names: [...names, old] })
      expect([did, revealed]).toEqual([['click Sort@500'], []])
    }
  })

  it('nor when the click before it showed nothing yet', async () => {
    const { revealed } = await run([[listed('Sort'), named('Low to high')], [{ type: 'done' }]], { covered: ['h:Sort'], below: [control('Low to high', 300)] })
    expect(revealed).toEqual([])
  })

  it('with "ask every time" the model is not offered it, and it is not done', async () => {
    const { prompts, revealed } = await run([[named('Issues')], [{ type: 'done' }]], { below: [control('Issues', 300)], approval: 'ask' })
    expect(prompts[0]).not.toContain('alone scrolls to it')
    expect(revealed).toEqual([])
  })
})

describe('a page that is still loading', () => {
  const page = Array.from({ length: 20 }, (_, i) => control(`Item ${i}`, 100 + i * 30))
  const results = Array.from({ length: 20 }, (_, i) => control(`Result ${i}`, 100 + i * 30))
  const open: Action[][] = [[{ type: 'click', x: 500, y: 100, label: 'Item 0' }], [{ type: 'done' }]]

  it('is looked at again until it stands still, so the model sees the page and not its spinner', async () => {
    const { seen } = await run(open, { inView: page, loads: { looks: 9, meanwhile: page.slice(0, 3), then: results } })
    expect(seen[1]).toContain('Result 0')
  })

  it('is not waited for when only a banner or a video moves: every control has been there for a few looks', async () => {
    const { seen, order } = await run(open, { inView: page, loads: { looks: 40, meanwhile: results, then: page } })
    expect(seen[1]).toContain('Result 0')
    const from = order.lastIndexOf('click') // -1 when the harness does not note it: then every wait counts
    expect(order.slice(from + 1).filter((one) => one === 'sleep 150').length).toBeLessThanOrEqual(5)
  })

  it('after a search nothing has come up yet: the button looking pressed is no result', async () => {
    const box = control('상품 검색', 40, { role: 'SearchField' })
    const search = (field: string): Action[][] => [[{ type: 'click', x: 500, y: 40, label: field }, { type: 'type', text: '무선 이어폰', submit: true }], [{ type: 'done' }]]
    // The harness starts loading with the first click: the box itself.
    const loads = { looks: 14, meanwhile: [box, ...page], then: [box, ...page, control('이어폰 A 담기', 800)], quiet: true }
    expect((await run(search('상품 검색'), { inView: [box, ...page], loads })).seen[1]).toContain('이어폰 A 담기')
    // What was typed elsewhere is not a search: the next look is the usual one.
    const note = control('Note', 40, { role: 'TextField' })
    expect((await run(search('Note'), { inView: [note, ...page], loads: { ...loads, looks: 60, meanwhile: [note, ...page] } })).seen[1]).not.toContain('이어폰 A 담기')
  })

  it('its words are read again once it is there, and what is pressed is held against them', async () => {
    const goods = [['바람결', '31,500', '4.6'], ['한결 미니', '27,900', '3.9'], ['파도 프로', '89,000', '4.8']] as const
    const pick = (name: string): ScreenElement => control(`${name} 담기`, 300)
    const box = control('상품 검색', 40, { role: 'SearchField' })
    const shown = [box, ...page, ...goods.map(([name]) => pick(name))]
    const press = (name: string): Action => ({ type: 'click', x: 500, y: 300, label: `${name} 담기` })
    // The search runs without the brain (TASK-93): it is asked about the list that comes.
    const { prompts, did } = await run([[{ type: 'scroll', direction: 'down', amount: 3 }], [press('바람결'), { type: 'done' }], [press('한결 미니'), { type: 'done' }]], {
      said: '이어폰 검색해서 제일 싼 거 장바구니에 담아줘', inView: [box, ...page],
      loads: { looks: 14, meanwhile: [box, ...page], then: shown, quiet: true },
      text: () => goods.flatMap(([name, price, stars]) => [name, `${price}원`, `별점 ${stars}`, '담기']).join('\n')
    })
    expect(did[0]).toContain('상품 검색')
    expect(prompts[0]).toContain('27,900원')
    expect(did.filter((one) => one.includes('담기'))).toEqual([expect.stringContaining('한결 미니 담기')])
    expect(prompts[2]).toContain('this page has "한결 미니" at 27,900')
  })

  it('in another app the next look is the usual one', async () => {
    const { seen } = await run(open, { app: 'Notes', inView: page, loads: { looks: 9, meanwhile: page.slice(0, 3), then: results } })
    expect(seen[1]).toHaveLength(3)
  })

  it('a page that simply has fewer controls is taken as it is', async () => {
    const { seen } = await run(open, { inView: page, loads: { looks: 1, meanwhile: page.slice(0, 3), then: page.slice(0, 3) } })
    expect(seen[1]).toHaveLength(3)
  })
})

describe('a done written with the click that goes there', () => {
  const soon = (said: string, label: string): boolean => doneTooSoon(said, { type: 'click', x: 1, y: 1, label }, false)
  it('is taken when the place asked for is what was clicked, in another language too', () => {
    for (const [said, label] of [
      ['목차에서 보안 항목으로 가 줘', 'Security'],
      ['이 문서에서 Forms 부분으로 가 줘', 'Forms'],
      ['이 저장소 이슈 목록 열어 줘', 'Issues (5k+)'],
      ['go to the security section in this document please', '보안']
    ] as const) expect(soon(said, label), said).toBe(false)
  })
  it('is taken for one step on, once that step is made; a second one is never asked for', async () => {
    for (const [said, label] of [
      ['다음 논문 목록으로 넘겨 줘', '51-100'],
      ['다음 페이지로 넘겨 주세요', '2'],
      ['go to the next page of posts', 'Older posts'],
      ['次のページへ', '次へ']
    ] as const) expect([soon(said, label), tookTheStep(said, { type: 'click', x: 1, y: 1, label })], said).toEqual([false, true])
    for (const [said, label] of [
      ['다음 주 일정 보여 줘', '2'],
      ['로그인한 다음에 설정 열어 줘', '2'],
      ['다음 페이지로 두 번 넘겨 줘', '2'],
      ['go to the next page and open the first result', '2'],
      ['다음 논문 목록으로 넘겨 줘', 'more'],
      ['다음 논문 목록으로 넘겨 줘', 'Computer Science']
    ] as const) expect(tookTheStep(said, { type: 'click', x: 1, y: 1, label }), said).toBe(false)
  })

  it('is not when more was asked, or something on the way was clicked', () => {
    for (const [said, label] of [
      ['설정 화면에서 보안 항목으로 가 줘', 'General'],
      ['보안 항목에서 비밀번호 변경 화면 열어 줘', 'Security'],
      ['목차에서 보안 항목으로 가서 첫 문단 요약해 줘', 'Security'],
      ['이 저장소에서 제일 오래된 이슈 열어 줘', 'Issues (5k+)']
    ] as const) expect(soon(said, label), said).toBe(true)
  })
})

describe('a done nobody can have seen the reason for', () => {
  const soon = (said: string, last: Action): boolean => doneTooSoon(said, last, false)
  it('is not taken with a scroll, unless scrolling was the request', () => {
    const scroll: Action = { type: 'scroll', direction: 'down', amount: 8 }
    for (const said of ['다음 논문 목록으로 넘겨 줘', '댓글 보여 줘', 'show me the reviews', 'レビューを見せて']) expect(soon(said, scroll), said).toBe(true)
    for (const said of ['아래로 내려 줘', '맨 아래로 가 줘', '스크롤 좀 해 줘', 'scroll down a bit', 'go to the bottom of the page', '下にスクロールして', '往下滚一点']) expect(soon(said, scroll), said).toBe(false)
  })

  it('is looked at when the same thing had to be pressed twice, once', async () => {
    const releases = (y: number): Action => ({ type: 'click', x: 777, y, label: 'Releases' })
    const said = 'show me the releases'
    // Without the first press the same done is taken: the name clicked is the place asked for.
    expect((await run([[releases(448), { type: 'done' }]], { said })).prompts).toHaveLength(1)
    const { prompts, did } = await run([[releases(448)], [releases(410), { type: 'done' }], [{ type: 'done' }]], { said })
    expect(did).toEqual(['click Releases@448', 'click Releases@410'])
    expect(prompts).toHaveLength(3)
    expect(prompts[2]).toContain('whose result you had not seen')
  })
})

describe('a question that only asks leave', () => {
  it('"or another way?" is no choice, and "could not find" is not the end of looking', () => {
    const asked = "이 화면에서 영어판 문서로 이동하는 링크나 언어 선택 메뉴를 찾지 못했습니다. 영어 위키백과의 'South Korea' 문서를 새 탭에서 열어 드릴까요, 아니면 다른 방법을 원하시나요?"
    expect(saysNotSeen(asked)).toBe(true)
    for (const q of [asked, 'Shall I open the English article, or would you like another way?', '설정에서 바꿔 드릴까요? 아니면 다른 방법을 원하시나요?']) expect(asksLeave(q), q).toBe(true)
    for (const q of ['첫 번째를 열까요, 아니면 다른 파일을 열까요?', '이 파일을 삭제할까요, 아니면 다른 방법을 원하시나요?', 'Should I open the red one or the other one?']) expect(asksLeave(q), q).toBe(false)
  })

  it('is told apart from a choice, and from what is hard to take back', () => {
    for (const q of ['영어판 위키백과 문서로 이동할까요? 대상 링크로 이동해 드릴까요?', 'Shall I open the English version?', 'Do you want me to switch it to dark mode?', '영어 문서 링크를 찾아 클릭할까요? 아니면 주소창에 주소를 직접 입력할까요?', 'Should I use the menu or the shortcut?', '英語版を開きましょうか？']) expect(asksLeave(q), q).toBe(true)
    for (const q of ['집 번호를 바꿀까요, 아니면 회사 번호를 바꿀까요?', 'Which of the two should I open?', '이 파일을 삭제할까요?', 'Should I send it to Minsu?', '연락처가 두 개가 있는데 첫 번째를 열까요?', '어떤 앱을 열까요?']) expect(asksLeave(q), q).toBe(false)
  })

  it('is answered with "do it", once', async () => {
    const ask: Action = { type: 'ask', question: '영어판으로 이동할까요?' }
    const { did, prompts } = await run([[ask], [listed('Sort'), { type: 'done' }]])
    expect(prompts[1]).toContain('You asked leave')
    expect(did).toEqual(['click Sort@500'])
    expect((await run([[ask], [ask]])).prompts).toHaveLength(2)
  })
})

describe('typing, with something still to be marked', () => {
  const type = (text: string): Action => ({ type: 'type', text })
  it('is not the end of the request', () => {
    for (const said of ['할 일에 우유 사기랑 세탁소 가기 추가하고 우유 사기는 끝낸 걸로 표시해 줘', 'add milk and laundry, then mark milk as done', '회의 추가하고 완료 처리해 줘', 'add eggs and tick it off'])
      expect(leftUnmarked(said, type('우유 사기')), said).toBe(true)
    for (const said of ['할 일에 우유 사기 추가해 줘', 'write "all done" in the note', '검색창에 완료 표시 방법 찾아 줘', 'add a note that the work is complete'])
      expect(leftUnmarked(said, type('완료 표시 방법')), said).toBe(false)
    expect(leftUnmarked('우유 사기는 완료 표시해 줘', { type: 'click', x: 1, y: 1, label: '우유 사기' })).toBe(false)
  })

  it('is looked at once more before the done is taken', async () => {
    const { prompts } = await run([[type('milk'), { type: 'done' }], [{ type: 'done' }]], { said: 'add milk to the list and mark it as done', approval: 'full-access' })
    expect(prompts).toHaveLength(2)
    expect(prompts[1]).toContain('whose result you had not seen')
  })
})

describe('a click by place, near a control', () => {
  const near = (label: string | undefined): Action => ({ type: 'click', x: 487, y: 500, ...(label ? { label } : {}) })
  it('goes to its middle when the name fits or none was given, not when it is another control', async () => {
    const at = async (label: string | undefined, listedAs: string): Promise<number> => {
      const { places } = await run([[near(label), { type: 'done' }]], { inView: [control(listedAs, 500)] })
      return places[0]!
    }
    expect(await at('닫기', 'Close')).toBe(500)
    expect(await at(undefined, 'My ads')).toBe(500)
    expect(await at('닫기', 'My ads')).toBe(487)
    expect(await at('Close', '내 광고 센터')).toBe(487)
  })
})

describe('the name a plan expects', () => {
  it('may carry a count, unless one has just the name or several have counts', () => {
    expect(expectedControl('Issues', [control('Issues (5k+)'), control('Issues guide')])?.label).toBe('Issues (5k+)')
    // With the count in front, and not where a date or a whole sentence stands there.
    expect(expectedControl('Versions', [control('2,043 Versions'), control('Old versions')])?.label).toBe('2,043 Versions')
    expect(expectedControl('Versions', [control('2026-12-24 Versions'), control('See all Versions')])).toBeUndefined()
    expect(expectedControl('Issues', [control('Issues 17,339'), control('Issues')])?.label).toBe('Issues')
    expect(expectedControl('Page', [control('Page 1'), control('Page 2')])).toBeUndefined()
    expect(expectedControl('Delete', [control('Delete draft')])).toBeUndefined()
    expect(expectedControl('More', [control('More', 500, { role: 'Row' }), control('More', 500, { role: 'Link' })])?.role).toBe('Link')
    expect(expectedControl('More', [control('More', 500, { role: 'Link' }), control('More', 900, { role: 'Link' })])).toBeUndefined()
    // A name told cut short comes back so; a short one is no part of a longer.
    const long = 'Release history. Focus will be moved to the release history panel below'
    expect(expectedControl(long.slice(0, 64), [control(long)])?.label).toBe(long)
    expect(expectedControl('Release history', [control(long)])?.label).toBe(long)
    expect(expectedControl('Release history', [control(long), control('Release history')])?.label).toBe('Release history')
    expect(expectedControl('Release', [control(long)])).toBeUndefined()
  })
})

describe('which controls of a long page the model is shown', () => {
  it('the ones the request names, in either language, before those nearer the top', () => {
    const many = Array.from({ length: 200 }, (_, i) => control(`Story ${i}`, 100 + i * 4, { role: 'Link' }))
    const page = [...many, control('Preferences', 950, { role: 'Link' }), control('배송 조회', 960, { role: 'Link' })]
    const shown = (said: string): string[] => rankElementsForPrompt(page, null, 80, said).map((el) => el.label)
    expect(shown('')).not.toContain('배송 조회')
    expect(shown('배송 조회해 줘')).toContain('배송 조회')
    expect(shown('설정 열어 줘')).toContain('Preferences')
    expect(shown('배송 조회해 줘')).toHaveLength(80)
  })
})

describe('an address written after the address bar was opened (TASK-85)', () => {
  const box = control('검색', 300, { role: 'SearchField' })
  const steps = (text: string): Action[][] => [[{ type: 'key', keys: ['cmd', 'l'] }, { type: 'type', text, element: 1, clear: true, submit: true }], [{ type: 'done' }]]
  it('goes there, not into the page’s own search box', async () => {
    expect((await run(steps('https://www.youtube.com/feed/channels'), { inView: [box] })).did.filter((one) => one.startsWith('click'))).toEqual([])
    // Words for that box still go into it.
    expect((await run(steps('무선 이어폰'), { inView: [box] })).did).toContain('click 검색@300')
  })
})
