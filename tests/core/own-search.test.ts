import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import { parseLocalCommand } from '../../src/main/core/local-commands'
import { searchField, searchHere, searchedFor } from '../../src/main/core/own-search'
import type { ScreenElement } from '../../src/main/core/element-table'

// TASK-93: "무선 청소기 검색해 줘" in front of a shop is the shop's own box. The boxes are those of real pages (2026-12-26), as
// [role, name, middle x, y, width], everything in thousandths of the window.
const box = (role: string, label: string, x: number, y: number, width = 300): ScreenElement => ({ role, label, x, y, width, height: 20, axHandle: label })
const PAGES = {
  youtube: { title: '고양이 - YouTube', elements: [box('ComboBox', '검색', 359, 35), box('Button', '검색', 540, 35, 40), box('Button', '음성으로 검색', 580, 35, 30)] },
  danawa: { title: '노트북 : 다나와 통합검색', elements: [box('ComboBox', '전체 다나와 가격비교 상품 검색', 373, 93), box('TextField', '결과 내 재검색', 200, 420, 150), box('Link', '장바구니', 900, 20, 40)] },
  aladin: { title: '검색결과 - 알라딘', elements: [box('TextField', '검색', 297, 191), box('TextField', '결과내 검색', 120, 480, 90), box('Link', '장바구니', 850, 20, 40)] },
  rakuten: { title: '【楽天市場】イヤホン', elements: [box('TextField', 'キーワードから探す', 503, 76), box('Link', '買い物かご', 900, 30, 40)] },
  wikipedia: { title: 'Seoul - Wikipedia', elements: [box('SearchField', 'Search Wikipedia', 320, 41)] },
  github: { title: 'Search · electron - GitHub', elements: [box('Button', 'Search or jump to…', 700, 30, 200)] },
  hats: { title: '모자 | 작은가게', elements: [box('Button', '검색 레이어 열기', 900, 40, 30), box('Link', '장바구니', 940, 40, 30)] },
  article: { title: 'Bread for beginners', elements: [box('Link', 'Home', 50, 30)] }
} as const
const on = (page: keyof typeof PAGES, said: string, more: object = {}): Action[] | undefined =>
  searchHere(said, { platform: 'darwin', frontApp: 'Google Chrome', isBrowser: true, ...PAGES[page], ...more })?.actions
const types = (text: string, label: string): Action[] => [{ type: 'type', text, label, clear: true, submit: true }]

describe('looking something up where one is', () => {
  it("goes into the page's own box, whatever that is called", () => {
    expect(on('youtube', '고양이 목욕시키는 영상 검색해 줘')).toEqual(types('고양이 목욕시키는 영상', '검색'))
    expect(on('danawa', '무선 청소기 검색해 줘')).toEqual(types('무선 청소기', '전체 다나와 가격비교 상품 검색'))
    expect(on('aladin', '추리 소설 검색')).toEqual(types('추리 소설', '검색'))
    expect(on('rakuten', 'ワイヤレスイヤホンを検索して')).toEqual(types('ワイヤレスイヤホン', 'キーワードから探す'))
    expect(on('wikipedia', 'search for the joseon dynasty')).toEqual(types('the joseon dynasty', 'Search Wikipedia'))
  })
  it('"찾아 줘" only where there are things to find: a shop, videos', () => {
    expect(on('danawa', '제습기 찾아 줘')).toEqual(types('제습기', '전체 다나와 가격비교 상품 검색'))
    expect(on('youtube', 'find some lofi beats')).toEqual(types('lofi beats', '검색'))
    expect(on('wikipedia', 'find the references')).toBeUndefined()
  })
  it('presses what hides the box, and writes once the cursor stands in it', () => {
    expect(on('hats', '비니 검색해 줘')).toEqual([{ type: 'click', x: 900, y: 40, label: '검색 레이어 열기' }])
    expect(on('hats', '비니 검색해 줘', { field: { role: 'TextField', label: '검색어 입력' } })).toEqual([{ type: 'type', text: '비니', clear: true, submit: true }])
  })
  it('a page without one but known to search opens its results, any other leaves it to the web', () => {
    expect(on('github', 'search for playwright')).toEqual([{ type: 'open-app', app: 'https://github.com/search?q=playwright', browser: 'Google Chrome' }])
    expect(on('youtube', 'lofi 검색해 줘', { elements: [] })).toEqual([{ type: 'open-app', app: 'https://www.youtube.com/results?search_query=lofi', browser: 'Google Chrome' }])
    expect(on('article', 'search for sourdough')).toBeUndefined()
    expect(parseLocalCommand('search for sourdough', { platform: 'darwin', frontApp: 'Google Chrome', ...PAGES.article })?.actions).toEqual([{ type: 'open-app', app: 'https://www.google.com/search?q=sourdough', browser: 'Google Chrome' }])
  })
  it('words on the page are found with the browser', () => {
    expect(on('article', '이 페이지에서 환불 찾아 줘')).toEqual([{ type: 'key', keys: ['cmd', 'f'] }, { type: 'type', text: '환불' }])
    expect(on('article', 'find the word yeast on this page')).toEqual([{ type: 'key', keys: ['cmd', 'f'] }, { type: 'type', text: 'yeast' }])
    // Read, not matched.
    expect(on('article', 'find the part where they talk about the rising time on this page')).toBeUndefined()
  })
  it('one box out of two alike is nobody\'s to choose', () => {
    expect(searchField([box('TextField', 'Search flights', 300, 100), box('TextField', 'Search hotels', 300, 200)])).toBeUndefined()
    expect(searchField([box('TextField', 'Search', 300, 100), box('TextField', 'Search', 300, 102)])?.label).toBe('Search')
  })
  it('an app is asked its own way: the box first, the words when the cursor is there', () => {
    const music = { platform: 'darwin', frontApp: '음악', isBrowser: false, elements: [] }
    expect(searchHere('재즈 찾아 줘', music)).toMatchObject({ actions: [{ type: 'key', keys: ['cmd', 'f'] }], opens: true })
    expect(searchHere('재즈 찾아 줘', { ...music, field: { role: 'SearchField', label: '검색' } })?.actions).toEqual([{ type: 'type', text: '재즈', clear: true, submit: true }])
    // In Notes "검색해 줘" may mean the web; said of the app it does not.
    const notes = { platform: 'darwin', frontApp: 'Notes', isBrowser: false, elements: [] }
    expect(searchHere('회의록 검색해 줘', notes)).toBeNull()
    expect(searchHere('여기서 회의록 검색해 줘', notes)?.opens).toBe(true)
    expect(searchHere('회의록 검색해 줘', { ...notes, here: true })?.opens).toBe(true)
  })
})

describe('what is to be looked up', () => {
  it.each([
    ['어 그 고양이 목욕시키는 영상 좀 찾아봐', '고양이 목욕시키는 영상'],
    ['무선 마우스로 다시 검색해 줘', '무선 마우스'],
    ['겨울 이불 찾아봐 퀸 사이즈로', '겨울 이불 퀸 사이즈'],
    ['검색창에 전기장판 쳐 줘', '전기장판'],
    ['can you look up how to tie a tie please', 'how to tie a tie'],
    ['show me some cat videos', 'cat videos'],
    ['加湿器で探し直して', '加湿器'],
    ['帮我搜一下红烧肉怎么做', '红烧肉怎么做'],
    ['पनीर की रेसिपी सर्च करो', 'पनीर की रेसिपी']
  ])('%s', (said, words) => expect(searchedFor(said)?.words).toBe(words))
  it.each([
    ['이거 검색해 줘', 'the screen tells what'],
    ['제일 싼 거 찾아 줘', 'one of them has to be chosen'],
    ['5만원 이하 노트북 찾아 줘', 'a limit is a filter'],
    ['환불 규정 찾아 줘', 'a page of the shop'],
    ['유튜브 탭 찾아 줘', 'a part of the browser'],
    ['search google for flights', 'another place'],
    ['무선 마우스 검색해서 담아 줘', 'more than a search'],
    ['두 번째 거 아니 세 번째 거 찾아 줘', 'put right'],
    ['검색 기록 지워 줘', 'about searching']
  ])('%s: none (%s)', (said) => expect(searchedFor(said)).toBeUndefined())
})
