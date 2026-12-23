import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderRequest } from '@shared/provider'
import type { ScreenElement } from '../../src/main/core/element-table'
import { asItWasLeft, buttonsToKnow, leftToDo, namedApps, notKept, notUsed, openPart, requestShape, SHORT_REQUEST } from '../../src/main/core/long-request'
import { Orchestrator, type ObservedFrame } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { openedArea, sentAlready } from '../../src/main/core/typing-checks'

// TASK-66: long requests over two apps. gpt-6-luna closed the mail window to get at the app behind it, and wrote done
// with the form half filled or the reply unsent.

const apps = ['연습 장부', '연습 메일', 'Notes', 'Mail', 'Slack', 'Google Chrome', 'Visual Studio', 'Visual Studio Code', 'Freedive', 'Go'].map((name) => ({ name }))
const bill = '하버 포장에서 온 청구서를 연습 장부에 등록하고, 그 메일은 보관해 줘.'

describe('the apps a request names', () => {
  it.each([
    [bill, ['연습 장부']],
    ['연습장부에 등록해 줘', ['연습 장부']],
    ['슬랙에서 민수한테 답장 보내고 크롬으로 돌아와', ['Slack', 'Google Chrome']],
    ['Copy the total into Slack', ['Slack']],
    ['open it in Visual Studio Code', ['Visual Studio Code']],
    // Everyday words, unless they are said as an app's name.
    ['이 메일 보관해 줘', []],
    ['메일에 적힌 대로 고쳐 줘', []],
    ['메모에 적어 줘', ['Notes']],
    ['메모 앱에서 새로 만들어 줘', ['Notes']],
    ['write it down in Notes', ['Notes']],
    ['add notes to the slide', []],
    ['go to the next page', []],
    ['slackening the rope', []],
    ['Freedive 설정 열어', []]
  ])('%s → %j', (said, named) => expect(namedApps(said, apps)).toEqual(named))
})

describe('how long a request is', () => {
  it.each([
    [bill, true, true],
    ['물류팀 메일에 적힌 대로 주문들을 고쳐 줘', true, true],
    ['Change the orders as the mail from logistics says', true, true],
    ['소리 설정 열고 음소거 켜줘', true, false],
    ['Slack에 새 메시지 써 줘', true, false],
    ['슬랙 열어 줘', false, false],
    ['switch to Slack', false, false],
    ['저장 눌러 줘', false, false],
    ['delete the photo from the list', false, false]
  ])('%s', (said, parts, long) => expect(requestShape(said, apps)).toMatchObject({ parts, long }))
})

describe('the buttons of the app that was left', () => {
  const at = { x: 1, y: 1 }
  it('puts those the request speaks of first, and leaves out what is no button or too long', () => {
    const controls = [
      { role: 'Button', label: '답장', ...at }, { role: 'Row', label: '12월 청구서', ...at }, { role: 'Button', label: 'x', ...at },
      { role: 'Button', label: '보관', ...at }, { role: 'Button', label: '보관', ...at }, { role: 'Button', label: 'Show the whole conversation with everybody', ...at }
    ]
    expect(buttonsToKnow('그 메일은 보관해 줘', controls)).toEqual(['보관', '답장'])
    expect(buttonsToKnow('x', Array.from({ length: 30 }, (_, i) => ({ role: 'Button', label: `B ${i}` })))).toHaveLength(10)
  })
  it('is the same window with one row gone, and another one with most names gone', () => {
    const left = ['a', 'b', 'c', 'd']
    expect(asItWasLeft(left, ['b', 'c', 'd', 'new'].map((label) => ({ label })))).toBe(true)
    expect(asItWasLeft(left, ['c', 'd'].map((label) => ({ label })))).toBe(false)
  })
})

describe('what is left', () => {
  it('reads the many ways to say that nothing is', () => {
    for (const none of ['', ' ', '없음', '없습니다.', 'none', 'Nothing left', '-', '남은 일 없음', 'なし', '无']) expect(leftToDo(none)).toBe('')
    expect(leftToDo('금액, 납부 기한 입력 후 저장')).toBe('금액, 납부 기한 입력 후 저장')
    expect(leftToDo('no reply sent yet')).toBe('no reply sent yet')
    expect(leftToDo(undefined)).toBeUndefined()
    // A check that nobody asked for is nothing left to do; one that was asked for, or that comes with more, is.
    const sort = '폴더 세 개를 만들고 파일을 맞는 폴더로 옮겨 줘'
    for (const check of ['각 폴더 안의 파일이 맞는지 확인하기', '저장됐는지 확인', '결과 확인', 'verify the result', 'check that the note was saved', 'make sure everything moved', '保存されたか確認する', '确认是否已保存']) expect(leftToDo(check, sort), check).toBe('')
    for (const more of ['메모 저장하고 확인', '남은 파일 옮긴 뒤 확인', 'save and verify', '사진 폴더 만들기', 'check the box and save']) expect(leftToDo(more, sort), more).toBe(more)
    expect(leftToDo('금액 확인', '청구서 금액 확인해서 메모에 적어 줘')).toBe('금액 확인')
    expect(leftToDo('계산기 결과 확인', '부가세를 뺀 금액이 얼마야')).toBe('계산기 결과 확인')
    expect(leftToDo('결과 확인')).toBe('결과 확인')
  })

  const type = (text: string, submit?: boolean): Action => ({ type: 'type', text, ...(submit ? { submit } : {}) })
  const click = (label: string): Action => ({ type: 'click', x: 1, y: 1, label })
  it('misses the button that makes a filled form count', () => {
    expect(notKept(bill, type('42,000'), false, ['취소', '저장'])).toBe('저장')
    expect(notKept(bill, click('포장재'), true, ['취소', '저장'])).toBe('저장')
    expect(notKept(bill, click('저장'), false, ['취소', '저장'])).toBeUndefined()
    expect(notKept(bill, type('42,000', true), false, ['저장'])).toBeUndefined()
    // Sending is only for a request that says so.
    expect(notKept('메모에 적어 줘', type('안녕'), false, ['보내기'])).toBeUndefined()
    expect(notKept('된다고 답장 보내 줘', type('됩니다'), false, ['보내기'])).toBe('보내기')
    // Return started a new line in the letter: its Send button can still be pressed (gemma4:31b, 2026-12-23).
    expect(notKept('된다고 답장 보내 줘', type('됩니다', true), false, ['저장', '보내기'])).toBe('보내기')
    expect(notKept('된다고 답장 보내 줘', type('됩니다', true), false, ['답장'])).toBeUndefined()
  })
  it('misses the button that is called what the request says to do', () => {
    expect(notUsed('일정에 넣고, 그 시간으로 된다고 답장 보내 줘', ['답장', '보관', '삭제'], ['저장'])).toBe('답장')
    expect(notUsed(bill, ['답장', '보관', '삭제'], ['저장'])).toBe('보관')
    expect(notUsed(bill, ['답장', '보관', '삭제'], ['저장', '보관'])).toBeUndefined()
    expect(notUsed('Enter the bill, then archive the mail', ['Reply', 'Archive'], [])).toBe('Archive')
    expect(notUsed('Move it to the archive and reports', ['Archive', 'Reports'], [])).toBeUndefined()
    expect(notUsed('저장 버튼 색을 바꿔 줘', ['저장'], [])).toBeUndefined()
  })
  it('asks about each thing once, and about a list of its own at most three times', () => {
    const shape = requestShape(bill, apps)
    const base = { request: bill, shape, left: '', toldLeft: 0, asked: new Set<string>(), fronts: ['연습 메일'], seen: ['보관'], buttons: [], acts: [] as Action[], picked: false }
    expect(openPart({ ...base, left: '메일 보관' })).toEqual({ why: 'left', what: '메일 보관' })
    expect(openPart({ ...base, left: '메일 보관', toldLeft: 3 })?.why).toBe('app')
    expect(openPart(base)).toEqual({ why: 'app', what: '연습 장부' })
    expect(openPart({ ...base, asked: new Set(['app']) })).toEqual({ why: 'button', what: '보관' })
    expect(openPart({ ...base, fronts: ['연습 장부'], acts: [click('보관')] })).toBeUndefined()
    expect(openPart({ ...base, fronts: ['연습 장부'], acts: [click('보관')], left: undefined })?.why).toBe('unsaid')
    expect(openPart({ ...base, shape: SHORT_REQUEST, left: 'x' })).toBeUndefined()
  })
})

describe('where a letter is read', () => {
  const window = { x: 100, y: 50, width: 600, height: 800 }
  it.each([
    ['right of its list', { x: 200, y: 200, width: 200 }, { x: 300, y: 50, width: 400, height: 800 }],
    ['left of a list on the right', { x: 600, y: 200, width: 200 }, { x: 100, y: 50, width: 400, height: 800 }],
    ['in the whole window when the list filled it', { x: 400, y: 200, width: 580 }, window],
    ['in the whole window when the size of the row is not known', { x: 200, y: 200 }, window]
  ])('%s', (_, row, area) => expect(openedArea(row, window)).toEqual(area))
  it('nowhere in a window too small to hold one', () => expect(openedArea({ x: 10, y: 10, width: 5 }, { x: 0, y: 0, width: 50, height: 50 })).toBeUndefined())
})

const display = { id: 1, name: 'D', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const button = (label: string, x: number, y: number): ScreenElement => ({ role: 'Button', label, x, y, width: 80, height: 30, axHandle: label, pressable: true })
const screens: Record<string, ScreenElement[]> = {
  '연습 메일': [{ ...button('12월 청구서', 100, 200), role: 'Row' }, button('답장', 300, 400), button('보관', 400, 400), button('삭제', 500, 400)],
  '연습 장부': [button('새 청구서', 800, 100), button('저장', 400, 600)]
}

let letter = '청구 번호 NR-2394'

async function run(said: string, replies: Array<{ actions: Action[]; left?: string; say?: string }>, closeUp = false) {
  let front = '연습 메일'
  let look = 0
  const did: string[] = []
  const asked: ProviderRequest[] = []
  const events: EngineEvent[] = []
  const provider: Provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', textFirst: true, capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, closeUp } } as unknown as Provider['descriptor'],
    plan: async (request) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      asked.push(request)
      return { providerId: 'scripted', ...(replies[asked.length - 1] ?? { actions: [{ type: 'done', summary: 'x' }], left: '' }) }
    }
  }
  const orchestrator = new Orchestrator({
    platform: {
      driver: {
        id: 'fake',
        releaseKeys: async () => undefined,
        execute: async (action) => {
          look += 1
          if (action.type === 'open-app') front = action.app
          did.push(action.type === 'open-app' ? `open ${action.app}` : 'label' in action ? `${action.type} ${action.label}` : action.type)
          return { ok: true }
        }
      },
      activeApp: () => ({ name: front, title: front }),
      frontWindowBounds: () => ({ x: 50, y: 100, width: 800, height: 600 }),
      refreshActiveApp: async () => ({ name: front, title: front }),
      isSecureFieldFocused: () => false,
      visibleElements: () => screens[front]!,
      refreshElements: async () => screens[front]!,
      pressElement: async (handle) => { look += 1; did.push(`press ${handle}`); return true },
      reachesElement: async () => true,
      // The letter says its number once it is open.
      readTexts: async () => (front === '연습 메일' && did.length > 0 ? [letter] : []),
      installedApps: () => apps,
      hasApp: (name) => apps.some((app) => app.name === name),
      resolveApp: (name) => ({ ok: true, app: { id: name, name, aliases: [] } })
    },
    frames: {
      snapshot: async (): Promise<ObservedFrame> => ({ mimeType: 'image/jpeg', dataBase64: `f${look}`, width: 1000, height: 1000, display, capturedAt: Date.now() }),
      diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 0.5, changedRatio: 0.5 }),
      cropRegion: async (frame, rect) => ({ ...frame, dataBase64: `cut ${rect.x},${rect.y} ${rect.width}x${rect.height}` })
    },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', actionSpeed: 'fast', ttsEnabled: false }),
    emit: (event) => void events.push(event),
    sleep: async () => undefined,
    maxSteps: 8
  })
  await orchestrator.sendText(said)
  const end = events.findLast((event) => event.type === 'session.done')
  return { did, asked: asked.map((request) => request.userPrompt ?? request.prompt), frames: asked.map((request) => request.frame !== undefined), closeUps: asked.map((request) => request.frame?.closeUp?.dataBase64), verification: end?.type === 'session.done' ? end.verification : undefined }
}

const press = (label: string): Action => ({ type: 'click', x: 0, y: 0, label, byName: true })
const done: Action = { type: 'done', summary: '끝' }

describe('a long request in the engine', () => {
  it('names the app behind, asks for what is left and shows the screen from the start', async () => {
    const { asked, frames } = await run(bill, [{ actions: [press('보관')], left: '장부에 등록' }])
    expect(frames[0]).toBe(true)
    expect(asked[0]).toContain('Not in front now: "연습 장부" (named in the request)')
    expect(asked[0]).toContain('add "left"')
    expect(asked[0]).not.toContain('Google Chrome')
    expect(asked[1]).toContain('Still to do, as you wrote it after the last step: "장부에 등록"')
  })
  it('does not take a done while the brain says that something is left', async () => {
    const { did, asked, verification } = await run(bill, [
      { actions: [{ type: 'open-app', app: '연습 장부' }, press('새 청구서')], left: '입력하고 저장, 메일 보관' },
      { actions: [press('저장'), done], left: '메일 보관' },
      { actions: [{ type: 'open-app', app: '연습 메일' }, press('보관'), done], left: '' }
    ])
    // The way back to the mail it began with, which the request does not name.
    expect(asked[1]).toContain('Not in front now: "연습 메일" (where you were before; its buttons when you left: "보관", "답장", "삭제")')
    expect(asked[1]).toContain('add click{label} with that name right after open-app')
    expect(asked[2]).toContain('also that this is still to do: "메일 보관"')
    expect(did.filter((one) => one.includes('보관'))).toHaveLength(1)
    expect(asked).toHaveLength(3)
    expect(verification).toBe('verified')
  })
  it('does not press a remembered button in a window that shows something else by now', async () => {
    const before = screens['연습 메일']!
    const back = {
      left: '',
      get actions(): Action[] {
        screens['연습 메일'] = [button('보관', 400, 400), button('다른 메일', 100, 200)]
        return [{ type: 'open-app', app: '연습 메일' }, press('보관')]
      }
    }
    try {
      const { did, asked } = await run(bill, [{ actions: [{ type: 'open-app', app: '연습 장부' }], left: '등록, 보관' }, back])
      expect(did.filter((one) => one.includes('보관'))).toHaveLength(0)
      expect(asked[2]).toContain('no longer shows what it showed when you left it, so "보관" was not pressed')
    } finally {
      screens['연습 메일'] = before
    }
  })
  it('sends a reply back that only tells the next step, once', async () => {
    const tells = { actions: [], left: '등록, 보관', say: '장부로 가서 확인해야 합니다.' }
    const { did, asked } = await run(bill, [tells, { actions: [{ type: 'open-app', app: '연습 장부' }], left: '등록, 보관' }, tells, tells])
    expect(asked[1]).toContain('but no action, so nothing happened')
    expect(did).toEqual(['open 연습 장부'])
    expect(asked).toHaveLength(4)
    // A question is for the user.
    expect((await run(bill, [{ ...tells, say: '어느 청구서인가요?' }])).asked).toHaveLength(1)
  })
  it('holds back a day that nobody offered, and shows the window magnified', async () => {
    const [ledger, before] = [screens['연습 장부']!, letter]
    screens['연습 장부'] = [...ledger, { ...button('1월 12일 화', 500, 300), role: 'MenuItem' }, { ...button('1월 14일 목', 500, 340), role: 'MenuItem' }]
    letter = '되는 시간을 알려 주세요.\n- 1월 11일 월요일 16:00\n- 1월 14일 목요일 15:00'
    try {
      const { did, asked, closeUps } = await run('메일로 물어본 회의 시간 중에 비어 있는 때를 골라 연습 장부에 넣고 답장해 줘', [
        { actions: [press('12월 청구서')], left: '등록, 답장' },
        { actions: [{ type: 'open-app', app: '연습 장부' }], left: '등록, 답장' },
        { actions: [press('1월 12일 화'), press('저장')], left: '답장' },
        { actions: [press('1월 14일 목'), press('저장')], left: '답장' }
      ], true)
      expect(did.join()).not.toContain('1월 12일')
      expect(asked[3]).toContain('"1월 12일 화" is none of the times offered')
      expect(asked[3]).not.toContain('1월 11일')
      expect(closeUps[3]).toBe('cut 50,100 800x600')
      expect(did.join()).toContain('1월 14일 목')
    } finally {
      screens['연습 장부'] = ledger
      letter = before
    }
  })
  it('shows the second app magnified the first time, when the request is about a time', async () => {
    const go = [
      { actions: [press('12월 청구서')], left: '등록, 답장' },
      { actions: [{ type: 'open-app', app: '연습 장부' } as Action], left: '등록, 답장' },
      { actions: [press('저장')], left: '답장' },
      { actions: [done], left: '' }
    ]
    const { asked, closeUps } = await run('메일로 물어본 회의 시간 중에 비어 있는 때를 골라 연습 장부에 넣고 답장해 줘', go, true)
    expect(closeUps[2]).toBe('cut 50,100 800x600')
    expect(asked[2]).toContain('A second image magnifies this window')
    expect(closeUps[3]).toBeUndefined()
    // A bill is no calendar.
    expect((await run(bill, go, true)).closeUps[2]).toBeUndefined()
  })
  it('asks once about an app that was never in front', async () => {
    const { asked } = await run(bill, [{ actions: [press('보관'), done], left: '' }, { actions: [done], left: '' }])
    expect(asked[1]).toContain('the request names "연습 장부" and that app was never in front')
    expect(asked).toHaveLength(2)
  })
  it('knows what an app said that was left in the same reply', async () => {
    const { did, asked } = await run(bill, [
      { actions: [press('답장'), { type: 'open-app', app: '연습 장부' }], left: '등록, 보관' },
      { actions: [{ type: 'type', text: 'NR-2394' }], left: '저장, 보관' }
    ])
    expect(did[2]).toMatch(/^type/)
    expect(asked.join()).not.toContain('read off the small picture')
    const other = await run(bill, [{ actions: [press('답장'), { type: 'open-app', app: '연습 장부' }], left: '등록, 보관' }, { actions: [{ type: 'type', text: 'NR-2399' }], left: '저장, 보관' }])
    expect(other.asked.join()).toContain('read off the small picture')
  })
  it('looks at the letter it opened before it goes to the other app', async () => {
    const { did, asked } = await run(bill, [
      { actions: [press('12월 청구서'), { type: 'open-app', app: '연습 장부' }], left: '등록, 보관' },
      { actions: [{ type: 'open-app', app: '연습 장부' }], left: '등록, 보관' }
    ])
    expect(asked[1]).toContain('"12월 청구서" is open now, and you have not seen it yet')
    expect(did.slice(0, 2)).toEqual([expect.stringContaining('12월 청구서'), 'open 연습 장부'])
    // A button did its work: nothing to read there.
    const other = await run(bill, [{ actions: [press('보관'), { type: 'open-app', app: '연습 장부' }], left: '등록' }])
    expect(other.asked.join()).not.toContain('you have not seen it yet')
  })
  it('is told to finish when it wrote that nothing is left, instead of going on to things nobody asked for', async () => {
    const { asked } = await run(bill, [
      { actions: [{ type: 'open-app', app: '연습 장부' }], left: '등록, 보관' },
      { actions: [press('저장')], left: '' },
      { actions: [press('저장')], left: '보관' }
    ])
    expect(asked[2]).toContain('You wrote that nothing is left to do')
    expect(asked[1]).not.toContain('You wrote that nothing is left to do')
    expect(asked[3]).not.toContain('You wrote that nothing is left to do')
  })
  it('does not put away a letter nobody has read yet, and says so once', async () => {
    const { did, asked } = await run(bill, [
      { actions: [press('12월 청구서'), press('보관')], left: '등록' },
      { actions: [press('보관')], left: '등록' }
    ])
    expect(asked[1]).toContain('"12월 청구서" is open now, and you have not seen it yet')
    expect(did.slice(0, 2)).toEqual([expect.stringContaining('12월 청구서'), expect.stringContaining('보관')])
    // Answering needs no such look: the letter stays where it is.
    expect((await run(bill, [{ actions: [press('12월 청구서'), press('답장')], left: '등록' }])).did.join()).toContain('답장')
  })
  describe('the same words sent twice', () => {
    const hello: Action = { type: 'type', text: '내일 3시에 봐요' }
    const enter: Action = { type: 'key', keys: ['enter'] }
    const typed = (did: string[]): number => did.filter((one) => one === 'type').length

    it('are held back once, whichever way they went out', async () => {
      const before = screens['연습 메일']!
      screens['연습 메일'] = [...before, button('보내기', 600, 400)]
      for (const send of [[hello, enter], [{ ...hello, submit: true } as Action], [hello, press('보내기')]]) {
        const { did, asked } = await run('민수한테 내일 3시에 보자고 답장해 줘', [{ actions: send, left: '' }, { actions: [{ ...hello, text: ' 내일  3시에 봐요' }, enter], left: '' }])
        expect(typed(did)).toBe(1)
        // The Return after it does not go out alone either.
        expect(did.filter((one) => one === 'key').length).toBeLessThanOrEqual(1)
        expect(asked[2]).toContain('you sent exactly these words a moment ago')
      }
      screens['연습 메일'] = before
    })
    it('go to a second person, and out again when the model stands by it', async () => {
      const other = await run('민수랑 지은이한테 내일 3시에 보자고 보내 줘', [{ actions: [hello, enter], left: '지은' }, { actions: [press('12월 청구서'), hello, enter], left: '' }])
      expect(typed(other.did)).toBe(2)
      const again = await run('같은 말을 두 번 보내 줘', [{ actions: [hello, enter], left: '한 번 더' }, { actions: [hello, enter], left: '' }, { actions: [hello, enter], left: '' }])
      expect(typed(again.did)).toBe(2)
    })
    it('are no message where Return only ends a line', async () => {
      const { did } = await run('장부에 같은 줄을 두 개 적어 줘', [
        { actions: [{ type: 'open-app', app: '연습 장부' }, hello, enter], left: '한 줄 더' },
        { actions: [hello, enter], left: '' }
      ])
      expect(typed(did)).toBe(2)
    })
    it('compares the words, not their spacing or case', () => {
      expect(sentAlready('On my  way ', 'slack', { app: 'slack', text: 'on my way' })).toBe(true)
      expect(sentAlready('On my way!', 'slack', { app: 'slack', text: 'on my way' })).toBe(false)
      expect(sentAlready('on my way', 'mail', { app: 'slack', text: 'on my way' })).toBe(false)
      expect(sentAlready('', 'slack', { app: 'slack', text: '' })).toBe(false)
    })
  })
  it('sends what it opened magnified beside the screen, once', async () => {
    const replies = [
      { actions: [press('12월 청구서')], left: '등록, 보관' },
      { actions: [press('답장')], left: '등록, 보관' },
      { actions: [done], left: '' }
    ]
    const { asked, closeUps } = await run(bill, replies, true)
    // The list is 80 wide at 100: the letter stands to the right of it, to the window's edge.
    expect(closeUps.slice(0, 3)).toEqual([undefined, 'cut 140,100 710x600', undefined])
    expect(asked[1]).toContain('A second image magnifies what you opened')
    // Also when it wrote done along with the click, as gpt-6-luna does.
    const early = await run(bill, [{ actions: [press('12월 청구서'), done], left: '등록, 보관' }, ...replies.slice(1)], true)
    expect(early.closeUps[1]).toBe('cut 140,100 710x600')
    expect((await run(bill, replies)).closeUps.every((one) => one === undefined)).toBe(true)
  })
  it('leaves a short request as it was', async () => {
    const { asked } = await run('보관 버튼 눌러 줘', [{ actions: [press('보관'), done] }])
    expect(asked.length).toBeLessThanOrEqual(1)
    expect(asked.join()).not.toContain('add "left"')
  })
})

describe('"look at" what was asked to be shown', () => {
  it('is still to do, and no check of what was done', () => {
    const asked = '깃허브에서 electron 검색해서 첫 번째 저장소 들어가서 릴리스 목록 보여 줘'
    expect(leftToDo('릴리스 목록 확인', asked)).toBe('릴리스 목록 확인')
    expect(leftToDo('check the open issues', 'go to the repository and show me the open issues')).toBe('check the open issues')
    for (const check of ['결과 확인', '화면 확인', '릴리스 목록이 열렸는지 확인', 'verify the result']) expect(leftToDo(check, asked), check).toBe('')
  })
})
