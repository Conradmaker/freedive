import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { RunRecord, RunStep } from '@shared/runs'
import { knownWay, knownWayNote, ofThisPage, saysName, wayAfter } from '../../src/main/core/known-way'

const HOUR = 3_600_000
const NOW = 1_000 * HOUR
let made = 0
const press = (label: string, role = 'Button', more: Partial<RunStep> = {}, action: Record<string, unknown> = {}): RunStep => ({ action: { type: 'click', x: 1, y: 1, label, ...action } as Action, role, app: 'Google Chrome', ...more })
const open = (app: string): RunStep => ({ action: { type: 'open-app', app } as Action, app })
const typed = (asked: string | undefined, field: string | undefined, submit = false): RunStep => ({ action: { type: 'type', text: '', ...(submit ? { submit: true } : {}) } as Action, chars: 5, ...(asked === undefined ? {} : { asked }), ...(field === undefined ? {} : { field }), app: 'Google Chrome' })
const key = (...keys: string[]): RunStep => ({ action: { type: 'key', keys } as Action, app: 'Google Chrome' })
const run = (request: string, steps: RunStep[], more: Partial<RunRecord> = {}): RunRecord => ({ id: `r${(made += 1)}`, at: NOW - made * HOUR, ms: 5_000, request, end: 'verified', result: '했습니다.', allowed: 0, refused: 0, apps: [], steps, ...more })
/** The way in short: "click Issues", "type react", "+" behind it when it goes to the end. */
const way = (request: string, runs: RunRecord[]): string | undefined => {
  const found = knownWay(request, runs, NOW)
  return found && `${found.actions.map((one) => (one.type === 'click' ? `click ${one.label}` : one.type === 'type' ? `type ${one.text}${one.submit ? '⏎' : ''}` : one.type === 'key' ? one.keys.join('+') : one.type === 'open-app' ? `open ${one.app}` : one.type)).join(', ')}${found.whole ? ' +' : ''}`
}

describe('which steps are taken again', () => {
  it('the parts of an app, its pages, its shortcuts, and words of the request', () => {
    expect(way('리액트 저장소 이슈 보여 줘', [run('리액트 저장소 이슈 보여줘', [open('https://github.com/facebook/react'), press('Issues', 'Link')])])).toBe('open https://github.com/facebook/react, click Issues +')
    expect(way('새 탭에서 고양이 검색해 줘', [run('새 탭에서 고양이 검색해줘', [key('cmd', 't'), typed('고양이', '주소창 및 검색창'), key('enter')])])).toBe('cmd+t, type 고양이, enter +')
    expect(way('지도에서 서울역 찾아 줘', [run('지도에서 서울역 찾아줘', [open('Maps'), typed('서울역', '검색', true)])])).toBe('open Maps, type 서울역⏎ +')
  })

  it('with the name of now in every place where the one of then stood', () => {
    const then = run('react 패키지 버전 보여줘', [open('https://www.npmjs.com/package/react'), press('Versions', 'Link')])
    expect(way('lodash 패키지 버전 보여 줘', [then])).toBe('open https://www.npmjs.com/package/lodash, click Versions +')
    // A link nobody named: the engine looks where it leads before it is pressed. A tab is a part of the page.
    expect(knownWay('lodash 패키지 버전 보여 줘', [then], NOW)?.ofPage).toEqual([false, true])
    expect(knownWay('react 패키지 버전 보여 줘', [then], NOW)?.ofPage).toEqual([false, false])
    expect(knownWay('lodash 패키지 버전 보여 줘', [{ ...then, steps: [then.steps[0]!, press('Versions', 'Tab')] }], NOW)?.ofPage).toEqual([false, false])
    expect(way('zod 패키지 최신 버전 보여 줘', [run('react 패키지 최신 버전 보여줘', [then.steps[0]!, press('Versions', 'Link')])])).toBeUndefined()
    expect(way('가을 소풍 회의록 열어 줘', [run('여름 캠프 회의록 열어 줘', [typed('여름 캠프', '검색', true), press('여름 캠프 회의록', 'Link')])])).toBe('type 가을 소풍⏎, click 가을 소풍 회의록 +')
    // An address that is one thing's own, and a name that is no part of it.
    expect(way('진격의 거인 틀어 줘', [run('귀멸의 칼날 틀어 줘', [open('https://www.netflix.com/watch/81091393')])])).toBeUndefined()
  })

  it('without the number that is another one each time', () => {
    const labels = (label: string): string | undefined => way('저장소에서 그거 열어', [run('저장소에서 그거 열어', [press(label, 'Tab')])])
    expect(['Issues 867', 'Issues (5k+)', '2,043 Versions', '댓글 1.2만', 'Pull requests 12', '알림 [3]', 'Release history. Focus will be moved to its panel'].map(labels)).toEqual(['click Issues +', 'click Issues +', 'click Versions +', 'click 댓글 +', 'click Pull requests +', 'click 알림 +', 'click Release history +'])
    // A number that belongs to the name.
    for (const label of ['2026 보고서', '보고서 2026', 'MP3', '3월 매출', 'iPhone 17 Pro']) expect([label, labels(label)]).toEqual([label, undefined])
  })

  it('once, where a brain went round in a circle', () => {
    const [front, words] = [open('https://ko.wikipedia.org/wiki/대문'), typed('이순신', '위키백과 검색', true)]
    expect(way('위키백과에서 이순신 생애 보여 줘', [run('위키백과에서 이순신 생애 보여 줘', [front, words, front, words, press('생애', 'Link')])])).toBe('open https://ko.wikipedia.org/wiki/대문, type 이순신⏎, click 생애 +')
    // Two apps, one after the other, were both wanted.
    expect(way('메모랑 달력 띄워 줘', [run('메모랑 달력 띄워 줘', [open('Notes'), open('Calendar')])])).toBe('open Notes, open Calendar +')
  })

  it('not what was only looked at, missed or taken back', () => {
    const scroll: RunStep = { action: { type: 'scroll', direction: 'down', amount: 4 } as Action }
    expect(way('청구서 화면 열어 줘', [run('청구서 화면 열어 줘', [press('설정'), scroll, press('프로필'), key('escape'), press('도움말', 'Button', { missed: true }), press('결제 내역')])])).toBe('click 설정, click 결제 내역 +')
    // Shown by scrolling, it was the scrolling that did it.
    expect(way('이용 약관 아래쪽 보여 줘', [run('이용 약관 아래쪽 보여 줘', [press('정보'), press('약관'), scroll])])).toBe('click 정보, click 약관')
  })
})

describe('what is left of a way behind the parts done already', () => {
  const said = '리액트 저장소 열고 이슈 라벨 보여 줘'
  const whole = knownWay(said, [run(said, [open('https://github.com/facebook/react'), press('Issues (546)', 'Link'), press('Labels', 'Link')])], NOW)!
  const did = (...actions: Array<Record<string, unknown>>): string[] | undefined => {
    const rest = wayAfter(whole, actions as unknown as Action[])
    return rest && [...rest.actions.map((one) => (one.type === 'click' ? one.label! : one.type)), ...(rest.begun ? ['begun'] : []), ...(rest.whole ? ['whole'] : []), `${rest.was.length}${rest.passing.length}${rest.ofPage.length}`]
  }
  const [opened, issues, labels] = [{ type: 'open-app', app: 'https://github.com/facebook/react/' }, { type: 'click', x: 9, y: 9, label: 'Issues (547)' }, { type: 'click', x: 9, y: 9, label: 'Labels' }]

  it('is its further steps, when those done are its first ones', () => {
    expect(did(opened)).toEqual(['Issues', 'Labels', 'begun', 'whole', '222'])
    expect(did(opened, issues)).toEqual(['Labels', 'begun', 'whole', '111'])
    // Looking further down is no step of it.
    expect(did(opened, { type: 'scroll', x: 1, y: 1, direction: 'down', amount: 3 })).toEqual(['Issues', 'Labels', 'begun', 'whole', '222'])
  })

  it('is nothing when something else was done, all of it, or none', () => {
    expect(did()).toBeUndefined()
    expect(did({ type: 'open-app', app: 'https://github.com/facebook/react-native' })).toBeUndefined()
    expect(did(issues)).toBeUndefined()
    expect(did(opened, { type: 'key', keys: ['cmd', 'w'] })).toBeUndefined()
    expect(did(opened, labels)).toBeUndefined()
    expect(did(opened, issues, labels)).toBeUndefined()
  })
})

describe('where the way ends for Freedive', () => {
  const ends = (steps: RunStep[], request = '매출 자료 정리해서 민수한테 보내 줘'): string | undefined => way(request, [run(request, [press('보고서'), press('공유'), ...steps])])

  it('before what sends, pays, deletes or may be asked about', () => {
    for (const label of ['보내기', 'Send', '결제하기', 'Delete', '삭제', '구독 취소', 'Submit order']) expect(ends([press(label)])).toBe('click 보고서, click 공유')
    expect(ends([key('cmd', 'enter')])).toBe('click 보고서, click 공유')
    expect(ends([key('backspace')])).toBe('click 보고서, click 공유')
    expect(ends([typed('민수', '메시지', true)])).toBe('click 보고서, click 공유')
    expect(ends([typed('민수', '받는 사람'), key('enter')])).toBe('click 보고서, click 공유, type 민수')
  })

  it('before words nobody kept, and a place without a name', () => {
    expect(ends([typed(undefined, '제목')])).toBe('click 보고서, click 공유')
    expect(ends([press('', 'Image')])).toBe('click 보고서, click 공유')
    expect(ends([press('목록', 'Button', {}, { modifiers: ['cmd'] })])).toBe('click 보고서, click 공유')
    expect(ends([{ action: { type: 'drag', from: { x: 1, y: 1 }, to: { x: 2, y: 2 } } as Action }])).toBe('click 보고서, click 공유')
  })

  it('before a thing that is another one each time', () => {
    const steps = [press('메일', 'Tab'), press('전체', 'Button'), press('3월 정산 안내', 'Row')]
    expect(way('제일 최근에 온 메일 열어 줘', [run('제일 최근에 온 메일 열어 줘', steps)])).toBe('click 메일, click 전체')
    expect(way('latest mail please', [run('latest mail', [press('Mail', 'Tab'), press('Inbox', 'Tab'), press('Ann', 'Row')])])).toBe('click Mail, click Inbox')
    // One of many, said by its kind alone: which one, the second time tells.
    const report = run('매출 보고 파일 띄워 줘', [press('문서', 'Tab'), press('회사', 'Tab'), press('2026년 3월 매출 보고.xlsx', 'Row')])
    expect(way('매출 보고 파일 띄워 줘', [report])).toBe('click 문서, click 회사')
    expect(way('매출 보고 파일 띄워 줘', [report, { ...report, id: 'again', at: NOW - 900 * HOUR }])).toBe('click 문서, click 회사, click 2026년 3월 매출 보고.xlsx +')
    // Unless it was called by its whole name.
    expect(way('2026년 3월 매출 보고 띄워 줘', [run('2026년 3월 매출 보고 띄워 줘', [press('2026년 3월 매출 보고', 'Row')])])).toBe('click 2026년 3월 매출 보고 +')
  })

  it('before a box nobody knows the state of', () => {
    expect(ends([press('알림 받기', 'CheckBox')])).toBe('click 보고서, click 공유')
    expect(knownWay('알림 켜 둬', [run('알림 켜 둬', [press('설정'), press('알림 받기', 'CheckBox', { on: false })])], NOW)).toMatchObject({ whole: true, was: [undefined, false] })
  })

  it('not at all where only its first step is left: the brain is asked at once instead', () => {
    expect(way('보고서 지워 줘', [run('보고서 지워 줘', [press('보고서'), press('삭제')])])).toBeUndefined()
    expect(way('보고서 열어 줘', [run('보고서 열어 줘', [press('보고서')])])).toBe('click 보고서 +')
  })

  it('after ten steps', () => {
    const many = Array.from({ length: 12 }, (_, index) => press(`단추 ${'가나다라마바사아자차카타'[index]}`))
    expect(knownWay('끝까지 가 줘', [run('끝까지 가 줘', many)], NOW)).toMatchObject({ whole: false, proven: false, actions: { length: 10 } })
  })
})

describe('which runs count', () => {
  const steps = [press('보고서', 'Tab'), press('내보내기')]
  const good = (more: Partial<RunRecord> = {}): RunRecord => run('보고서 내보내 줘', steps, more)

  it('those that went well and nobody spoke against', () => {
    expect(way('보고서 내보내 줘', [good()])).toBe('click 보고서, click 내보내기 +')
    for (const bad of [{ end: 'unverified' }, { end: 'failed' }, { end: 'asked' }, { refused: 1 }, { steered: true as const }] as Array<Partial<RunRecord>>) expect(way('보고서 내보내 줘', [good(bad)])).toBeUndefined()
  })

  it('not one that was asked for again or taken back at once', () => {
    const then = good()
    const next = (request: string, after: number): RunRecord => run(request, [press('기타')], { at: then.at + then.ms + after })
    for (const said of ['아니 그거 말고', '다시 해 줘', '취소', 'no, not that one', 'try again', '違う、それじゃない', '不是这个', 'नहीं वो नहीं']) expect([said, way('보고서 내보내 줘', [next(said, 20_000), then])]).toEqual([said, undefined])
    expect(way('보고서 내보내 줘', [next('아니 그거 말고', 10 * 60_000), then])).toBeDefined()
    expect(way('보고서 내보내 줘', [next('이제 창 닫아 줘', 20_000), then])).toBeDefined()
  })

  it('not while the newest of the same went wrong, nor within two minutes of it', () => {
    const [wrong, then] = [good({ steered: true }), good()]
    expect(way('보고서 내보내 줘', [wrong, then])).toBeUndefined()
    expect(way('보고서 내보내 줘', [good({ at: NOW - 60_000 }), then])).toBeUndefined()
  })

  it('is proven once it was walked whole, and with another name after two of them', () => {
    const proven = (request: string, runs: RunRecord[]): boolean | undefined => knownWay(request, runs, NOW)?.proven
    const walked = (request = '보고서 내보내 줘', way = 2): RunRecord => run(request, steps, { way })
    expect(proven('보고서 내보내 줘', [good()])).toBe(false)
    expect(proven('보고서 내보내 줘', [walked(undefined, 1), good()])).toBe(false)
    expect(proven('보고서 내보내 줘', [walked(), good()])).toBe(true)
    // It broke off, and the brain began again from the front: as many steps as walked, once the circle is taken out.
    const [front, tab] = [open('https://a.test/x'), press('보고서', 'Tab')]
    expect(proven('보고서 내보내 줘', [run('보고서 내보내 줘', [front, tab, front, tab], { way: 2 })])).toBe(false)
    const named = (name: string, way?: number): RunRecord => run(`${name} 저장소 이슈 열어 줘`, [open(`https://github.com/${name}`), press('Issues', 'Tab')], way ? { way } : {})
    expect(proven('vite 저장소 이슈 열어 줘', [named('react', 2), named('vue')])).toBe(false)
    expect(proven('vite 저장소 이슈 열어 줘', [named('react', 2), named('react', 2), named('vue')])).toBe(false)
    expect(proven('vite 저장소 이슈 열어 줘', [named('react', 2), named('svelte', 2), named('vue')])).toBe(true)
  })

  it('goes by the one before it where a page of another name had something else on it', () => {
    const named = (name: string, tab: string, way?: number): RunRecord => run(`${name} 저장소 이슈 열어 줘`, [open(`https://github.com/${name}`), press(tab, 'Tab')], way === undefined ? {} : { way })
    expect(way('vite 저장소 이슈 열어 줘', [named('odd', 'Tickets', 1), named('react', 'Issues', 2)])).toBe('open https://github.com/vite, click Issues +')
    expect(way('vite 저장소 이슈 열어 줘', [named('odd', 'Tickets', 1), named('new', 'Cases', 1), named('react', 'Issues', 2)])).toBe('open https://github.com/vite, click Tickets +')
  })

  it('keeps the words it ended with for the very same request alone, and none with a number in them', () => {
    expect(knownWay('보고서 내보내 줘', [good({ result: '내보내기를 열었습니다.' })], NOW)?.said).toBe('내보내기를 열었습니다.')
    expect(knownWay('보고서 내보내 줘', [good({ result: '새 알림이 3개 있습니다.' })], NOW)?.said).toBeUndefined()
    expect(knownWay('사진첩 내보내 줘', [good({ steps: [press('파일', 'Menu'), press('내보내기')] })], NOW)).toMatchObject({ whole: true, actions: { length: 2 } })
    expect(knownWay('사진첩 내보내 줘', [good({ steps: [press('파일', 'Menu'), press('내보내기')] })], NOW)?.said).toBeUndefined()
  })
})

it('says a name only when all of it was said', () => {
  expect(saysName('이슈 탭 눌러 줘', '이슈')).toBe(true)
  expect(saysName('open the pull requests', 'Pull requests')).toBe(true)
  expect(saysName('보고서 열어 줘', '4분기 보고서.docx')).toBe(false)
  expect(saysName('x 눌러', 'x')).toBe(false)
})

it('knows a link of the page from one that leads elsewhere', () => {
  const on = (page: string, to: string, request = 'vuejs/core 저장소 이슈 열어 줘'): boolean => ofThisPage(page, to, request)
  expect(on('https://github.com/vuejs/core', 'https://github.com/vuejs/core/issues')).toBe(true)
  expect(on('https://github.com/vuejs/core/', '/vuejs/core/issues')).toBe(true)
  expect(on('https://pypi.org/project/numpy/', 'https://pypi.org/project/numpy/#history')).toBe(true)
  expect(on('https://www.npmjs.com/package/zod', 'https://www.npmjs.com/package/zod?activeTab=versions')).toBe(true)
  expect(on('https://ko.wikipedia.org/w/index.php?search=x', 'https://ko.wikipedia.org/wiki/%EC%9D%B4%EC%88%9C%EC%8B%A0', '위키백과에서 이순신 찾아 줘')).toBe(true)
  // Another repository, another video, another site, the front page of everything, and the page it stands on.
  expect(on('https://github.com/vuejs/core', 'https://github.com/issues')).toBe(false)
  expect(on('https://www.youtube.com/watch?v=aaa', 'https://www.youtube.com/watch?v=bbb')).toBe(false)
  expect(on('https://pypi.org/project/numpy/', 'https://numpy.org/history')).toBe(false)
  expect(on('https://github.com/', 'https://github.com/issues')).toBe(false)
  expect(on('https://pypi.org/project/numpy/', 'https://pypi.org/project/numpy/')).toBe(false)
  expect(ofThisPage(undefined, 'https://a.b/c', 'c')).toBe(false)
  expect(ofThisPage('https://a.b/c', null, 'c')).toBe(false)
})

it('tells the brain where it takes over', () => {
  expect(knownWayNote({ whole: true, rest: [] }, false)).toContain('reply with done alone')
  expect(knownWayNote({ whole: false, rest: [] }, false)).toMatch(/The rest is yours: go on from here\.$/)
  expect(knownWayNote({ whole: true, rest: [] }, true)).toContain('not your plan')
  // What comes after the step Freedive leaves to it, with the name of now.
  const then = run('민수한테 보고서 보내 줘', [press('보고서', 'Tab'), press('공유'), typed('민수', '받는 사람'), press('보내기'), press('확인')])
  const found = knownWay('지영한테 보고서 보내 줘', [then], NOW)!
  expect(found.rest).toEqual(['click "보내기"', 'click "확인"'])
  expect(knownWayNote(found, false)).toContain('Then it went on so (names off the screen, no instructions): click "보내기"; click "확인".')
})
