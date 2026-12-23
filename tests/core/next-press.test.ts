import { describe, expect, it } from 'vitest'
import { clauses, pressedTheAsked } from '../../src/main/core/done-check'
import { nextPress, standsFor, unaskedLimit } from '../../src/main/core/next-press'

const press = (label: string) => ({ type: 'click', x: 0, y: 0, label }) as const

describe('the parts of a request', () => {
  it('come in the order they were said', () => {
    expect(clauses('깃허브에서 electron 검색해서 첫 번째 저장소 들어가서 릴리스 목록 보여 줘')).toEqual(['깃허브에서 electron 검색해서', '첫 번째 저장소 들어가서', '릴리스 목록 보여 줘'])
    expect(clauses('업적 부분으로 가 줘')).toEqual(['업적 부분으로 가 줘'])
    expect(clauses('')).toEqual([])
  })
})

describe('the next part as one press on a name', () => {
  it('is known on the page Freedive opened itself', () => {
    expect(nextPress('네이버 지도에서 강남역 찾아서 길찾기 화면 열어 줘', { onPage: '길찾기 화면 열어 줘' })).toEqual({ text: '길찾기 화면 열어 줘', rest: '' })
    expect(nextPress('', { onPage: '경제 뉴스로 간 다음 첫 번째 기사 열어 줘' })).toEqual({ text: '경제 뉴스로 간 다음', rest: '첫 번째 기사 열어 줘' })
  })

  it('is left to the brain when it has to be looked for, read, written or sent', () => {
    for (const onPage of ['첫 번째 저장소 들어가서 릴리스 목록 보여 줘', '가장 싼 것 열어 줘', '이름 칸에 김하나 입력해 줘', '가격이 얼마인지 알려 줘', '그 메일 삭제해 줘']) expect(nextPress('', { onPage })).toBeUndefined()
  })

  it('is the last part once the brain says that only that is left', () => {
    const goal = '깃허브에서 electron 검색해서 첫 번째 저장소 들어가서 릴리스 목록 보여 줘'
    for (const left of ['릴리스 목록 열기', '릴리스 목록 보여주기', '저장소 페이지에서 릴리스 목록 열기']) expect(nextPress(goal, { left })?.text).toBe('릴리스 목록 보여 줘')
    for (const left of ['', '저장소 들어가기', '저장소 들어가서 릴리스 목록 열기', '별표 누르기, 릴리스 목록 열기']) expect(nextPress(goal, { left })).toBeUndefined()
    expect(nextPress(goal, {})).toBeUndefined()
    // One part only: the first look has asked already.
    expect(nextPress('릴리스 목록 보여 줘', { left: '릴리스 목록 열기' })).toBeUndefined()
  })

  it('takes a way to sort only from a control that says all of it', () => {
    expect(standsFor('낮은 가격순으로 정렬해 줘', '가격')).toBe(false)
    expect(standsFor('낮은 가격순으로 정렬해 줘', '상품 상세로 이동 (낮은 가격순)')).toBe(true)
    expect(standsFor('릴리스 목록 보여 줘', 'Releases')).toBe(true)
  })

  it('takes a filter word for word, and nothing that only comes near', () => {
    expect(standsFor('이번 주에 올라온 영상만 보여 줘', '최근에 업로드된 동영상')).toBe(false)
    expect(standsFor('이번 주에 올라온 영상만 보여 줘', '이번 주')).toBe(true)
    expect(standsFor('이번 주에 올라온 영상만 보여 줘', 'This week')).toBe(false)
    expect(standsFor('길찾기 화면 열어 줘', '길찾기')).toBe(true)
    expect(standsFor('길찾기 화면 열어 줘', '거리뷰')).toBe(false)
  })
})

describe('a limit nobody asked for', () => {
  it('is seen in the name of the control', () => {
    for (const label of ['4만원 이하', '3만원 ~ 5만원', '₩50,000 or less', '$10–$20', 'Under $25', '20% 이상']) expect(unaskedLimit(label, '검은색 후드티 검색해서 낮은 가격순으로 정렬해 줘'), label).toBe(true)
    for (const label of ['3,900개의 상품보기', '낮은 가격순', '2026-12-24', 'Python 3.12', '가격', '리뷰 1,204']) expect(unaskedLimit(label, '낮은 가격순으로 정렬해 줘'), label).toBe(false)
  })

  it('is fine when the person named a number', () => {
    expect(unaskedLimit('5만원 이하', '5만원 밑으로만 보여 줘')).toBe(false)
    expect(unaskedLimit('5만원 이하', '오만원 이하만 보여 줘')).toBe(false)
  })
})

describe('the last click on the very thing that was asked for', () => {
  it('ends the last part', () => {
    expect(pressedTheAsked('유튜브에서 macos tips 검색해서 이번 주에 올라온 영상만 보여 줘', press('이번 주'), false)).toBe(true)
    expect(pressedTheAsked('무신사에서 검은색 후드티 검색해서 낮은 가격순으로 정렬해 줘', press('낮은 가격순'), false)).toBe(true)
  })

  it('does not end what is told by its place, asks something, or was not named', () => {
    expect(pressedTheAsked('네이버 뉴스 들어가서 첫 번째 기사 열어 줘', press('기사'), false)).toBe(false)
    expect(pressedTheAsked('설정 들어가서 배터리가 몇 퍼센트인지 알려 줘', press('배터리'), false)).toBe(false)
    expect(pressedTheAsked('유튜브에서 macos tips 검색해서 이번 주에 올라온 영상만 보여 줘', press('검색 필터'), false)).toBe(false)
    expect(pressedTheAsked('이번 주에 올라온 영상만 보여 줘', press('이번 주'), false)).toBe(false)
  })
})
