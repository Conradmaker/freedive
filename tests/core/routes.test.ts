import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { RunRecord } from '@shared/runs'
import { differsBy, routeFor, routeNote } from '../../src/main/core/routes'

// TASK-89: the way that worked is told for the next request of its kind.
const run = (request: string, actions: Array<Action | [Action]>, more: Partial<RunRecord> = {}): RunRecord => ({
  id: request, at: 0, ms: 6000, request, end: 'verified', allowed: 0, refused: 0, apps: [],
  steps: actions.map((one) => (Array.isArray(one) ? { action: one[0], missed: true as const } : { action: one })), ...more
})
const click = (label: string): Action => ({ type: 'click', x: 1, y: 1, label }) as Action
const NETFLIX = run('귀멸의 칼날 틀어줘', [{ type: 'open-app', app: 'https://www.netflix.com/search?q=%EA%B7%80%EB%A9%B8%EC%9D%98%20%EC%B9%BC%EB%82%A0' } as Action, click('나'), { type: 'scroll', x: 1, y: 1, dy: 300 } as unknown as Action, click('귀멸의 칼날'), click('재생')])

describe('requests of one kind', () => {
  it.each([
    ['진격의 거인 틀어줘', '귀멸의 칼날 틀어줘', '진격의 거인', '귀멸의 칼날'],
    ['play Attack on Titan', 'play Demon Slayer', 'attack on titan', 'demon slayer'],
    ['네이버에서 북한산 후기 찾아줘', '네이버에서 진관사 후기 찾아줘', '북한산', '진관사'],
    ['진격의 거인 틀어줘!', '진격의 거인 틀어줘', '', '']
  ])('%s / %s', (now, then, mine, theirs) => expect(differsBy(now, then)).toEqual({ now: mine, then: theirs }))
  it.each([['크롬 열어줘', '메일 보내줘'], ['진격의 거인 틀어줘', '틀어줘'], ['', '틀어줘']])('not %s / %s', (now, then) => expect(differsBy(now, then)).toBeNull())
})

describe('the way that worked', () => {
  it('is told with what is asked for now', () => {
    const route = routeFor('진격의 거인 틀어줘', [NETFLIX])!
    expect(route.steps).toEqual([`open-app "https://www.netflix.com/search?q=${encodeURIComponent('진격의 거인')}"`, 'click "나"', 'click "진격의 거인"', 'click "재생"'])
    expect(routeNote(route)).toContain('went well before')
  })
  it('stops where only a part of the old name stands', () => {
    const route = routeFor('진격의 거인 틀어줘', [run('귀멸의 칼날 틀어줘', [{ type: 'open-app', app: 'Netflix' } as Action, click('검색'), click('귀멸 1기'), click('재생')])])!
    expect(route.steps).toEqual(['open-app "Netflix"', 'click "검색"'])
  })
  it('takes the same request before one like it, and the shorter way', () => {
    const long = run('진격의 거인 틀어줘', [click('메뉴'), click('검색'), click('진격의 거인'), click('재생')])
    const short = run('진격의 거인 틀어줘', [click('진격의 거인'), click('재생')])
    expect(routeFor('진격의 거인 틀어줘', [NETFLIX, long, short])!.steps.length).toBe(2)
  })
  it('leaves out what failed, what was refused and what is one step', () => {
    expect(routeFor('진격의 거인 틀어줘', [{ ...NETFLIX, end: 'failed' }, { ...NETFLIX, refused: 1 }, { ...NETFLIX, end: 'unverified' }])).toBeUndefined()
    expect(routeFor('진격의 거인 틀어줘', [run('귀멸의 칼날 틀어줘', [[click('광고')], click('재생')])])).toBeUndefined()
  })
  it('belongs to what was asked for before the question', () => {
    const runs = [{ ...NETFLIX, request: '넷플릭스', at: 9000 }, { ...run('귀멸의 칼날 틀어줘', []), end: 'asked' as const, at: 1000, ms: 1200 }]
    expect(routeFor('진격의 거인 틀어줘', runs)!.steps.length).toBe(4)
    expect(routeFor('진격의 거인 틀어줘', [{ ...runs[0]!, at: 900_000 }, runs[1]!])).toBeUndefined()
  })
  it('leaves out a search that led nowhere, and knows words of the request itself', () => {
    const typed = (asked: string): RunRecord['steps'][number] => ({ action: { type: 'type', text: '', submit: true } as Action, chars: asked.length, asked })
    const base = run('선크림 담아줘', [])
    const route = routeFor('물티슈 담아줘', [{ ...base, steps: [{ action: click('검색') }, typed('선크림'), { action: click('검색') }, typed('선크림'), { action: click('담기') }] }])!
    expect(route.steps).toEqual(['click "검색"', 'type "물티슈" with submit', 'click "담기"'])
  })
  it('puts the words that found it into the address', () => {
    const open = { action: { type: 'open-app', app: 'https://www.netflix.com/search?q=Attack%20on%20Titan' } as Action }
    const route = routeFor('play Attack on Titan (진격의 거인)', [{ ...run('play Attack on Titan (진격의 거인)', []), steps: [open, { action: click('나') }, { action: { type: 'type', text: '', submit: true } as Action, asked: '진격의 거인' }, { action: click('진격의 거인') }] }])!
    expect(route.steps).toEqual([`open-app "https://www.netflix.com/search?q=${encodeURIComponent('진격의 거인')}"`, 'click "나"', 'click "진격의 거인"'])
  })
  it('never tells what was typed', () => {
    const route = routeFor('민수에게 메일 써줘', [run('지영에게 메일 써줘', [click('새 메일'), { type: 'type', text: 'secret words' } as Action, click('보내기')])])!
    expect(route.steps).toEqual(['click "새 메일"', 'type what this request asks for', 'click "보내기"'])
  })
})

describe('the page a way begins on', () => {
  const opens = (now: string, then: string, app: string): string | undefined => routeFor(now, [run(then, [{ type: 'open-app', app } as Action, click('열기')])])?.opens
  it('is opened at once when it is the same request, or the address has the new name in it', () => {
    expect(opens('재고 표 보여줘', '재고 표 보여줘', 'https://docs.practice.kr/stock')).toBe('https://docs.practice.kr/stock')
    expect(opens('네이버에서 북한산 찾아줘', '네이버에서 진관사 찾아줘', 'https://search.naver.com/search.naver?query=진관사')).toBe(`https://search.naver.com/search.naver?query=${encodeURIComponent('북한산')}`)
  })
  it.each([
    ['another site was said', '티빙에서 무빙 틀어줘', '웨이브에서 무빙 틀어줘', 'https://www.wavve.com/search?searchWord=무빙'],
    ["it is one thing's own page", '오늘 기사 보여줘', '오늘 기사 보여줘', 'https://news.practice.kr/article/20261224001'],
    ['it is an app', '표 정리해줘', '표 정리해줘', 'Numbers']
  ])('waits for the brain when %s', (_why, now, then, app) => expect(opens(now, then, app)).toBeUndefined())
  it('is not told as a step once it is open', () => {
    const route = routeFor('재고 표 보여줘', [run('재고 표 보여줘', [{ type: 'open-app', app: 'https://docs.practice.kr/stock' } as Action, click('열기')])])!
    expect(routeNote(route)).toContain('docs.practice.kr')
    expect(routeNote(route, true)).not.toContain('docs.practice.kr')
    expect(routeNote(route, true)).toContain('click "열기". The page they begin on has just been opened.')
  })
})

describe('the same request in other words of politeness (TASK-95)', () => {
  const same = { now: '', then: '' }
  it('is the same request', () => {
    const pairs = [
      ['다크모드 좀 켜 줘', '다크 모드 켜줘'], ['매출 자료 열어 주세요', '매출 자료를 열어줘'], ['이슈 탭 열어봐', '이슈 탭 열어'], ['please open the design channel', 'open the design channel'],
      ['can you open the design channel for me', 'open the design channel'], ['設定を開いてください', '設定を開いて'], ['请打开设置', '打开设置'], ['कृपया सेटिंग्स खोलो', 'सेटिंग्स खोलो']
    ] as const
    for (const [a, b] of pairs) expect([a, differsBy(a, b)]).toEqual([a, same])
  })
  it('and names are told apart without the small words behind them', () => {
    expect(differsBy('민수에게 메일 써줘', '지영에게 메일 써 주세요')).toEqual({ now: '민수', then: '지영' })
    expect(differsBy('넷플릭스에서 진격의 거인을 틀어 줘', '넷플릭스에서 귀멸의 칼날 틀어줘')).toEqual({ now: '진격의 거인', then: '귀멸의 칼날' })
    expect(differsBy('在Netflix上播放鱿鱼游戏', '在Netflix上播放黑暗荣耀')).toEqual({ now: '鱿鱼游戏', then: '黑暗荣耀' })
    // "마을" and "가을" end in no particle.
    expect(differsBy('한마을 지도 열어', '한마 지도 열어')).toEqual({ now: '한마을', then: '한마' })
    expect(differsBy('놔', '봐')).toBeNull()
  })
})
