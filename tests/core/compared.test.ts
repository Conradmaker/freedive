import { describe, expect, it } from 'vitest'
import { beyondOrder, comparedAgainst, comparedInWords, comparedLeft, comparedOn, comparesNumbers, firstOf, orderedOn } from '../../src/main/core/compared'

const STOCK = `카페 재고
품목 | 남은 수량 | 최소 수량 | 발주
원두 하우스블렌드 | 4봉 | 6봉 | 발주
원두 디카페인 | 5봉 | 3봉 | 발주
우유 1L | 18개 | 12개 | 발주
오트밀크 | 6개 | 6개 | 발주
바닐라 시럽 | 1병 | 2병 | 발주
캐러멜 소스 | 1병 | 2병 | 발주 취소`

describe('rows picked by comparing numbers', () => {
  it('compares two columns', () => {
    const found = comparedOn('최소 수량보다 적게 남은 것들 전부 발주 넣어줘', STOCK)!
    expect(found.by).toBe('남은 수량 < 최소 수량')
    expect(found.rows.map(({ name, last }) => [name, last])).toEqual([['원두 하우스블렌드', '발주'], ['바닐라 시럽', '발주'], ['캐러멜 소스', '발주 취소']])
    expect(comparedLeft(found, [{ row: '원두 하우스블렌드 · 4봉', label: '발주' }])).toEqual(['바닐라 시럽'])
    expect(comparedLeft(found, [{ row: '원두 하우스블렌드', label: '발주' }, { row: '바닐라 시럽', label: '발주' }])).toEqual([])
    expect(comparedAgainst(found, '오트밀크 · 6개')).toBe('오트밀크')
    expect(comparedAgainst(found, '바닐라 시럽')).toBeUndefined()
    expect(comparedInWords(found)).toContain('3 of 6 rows')
  })

  it('compares with a number', () => {
    const goods = '무선 마우스 | 18,900원 | 담기\n기계식 키보드 | 89,000원 | 담기\nUSB 허브 | 30,000원 | 담기'
    expect(comparedOn('3만 원 이하인 거 다 담아줘', goods)?.rows.map((one) => one.name)).toEqual(['무선 마우스', 'USB 허브'])
    expect(comparedOn('3만원 미만만 담아줘', goods)?.rows.map((one) => one.name)).toEqual(['무선 마우스'])
    const plans = 'Name | Price | Used\nTunes | $10.99 | 3 days\nClasses | $24.00 | 40 days\nNews | $8.00 | 90 days'
    expect(comparedOn('Cancel everything over $10', plans)?.rows.map((one) => one.name)).toEqual(['Tunes', 'Classes'])
    expect(comparedOn('End the ones that cost less than $9', plans)?.rows.map((one) => one.name)).toEqual(['News'])
  })

  it('calls a row by its name, though that holds a number', () => {
    const page = '품목 | 남은 수량 | 최소 수량 | 발주\n주방 세제 | 2통 | 3통 | 발주 취소\n쓰레기봉투 50L | 12장 | 20장 | 발주\n행주 | 10장 | 10장 | 발주'
    const found = comparedOn('최소 수량보다 적은 거 다 발주해줘', page)!
    expect(found.rows.map((one) => one.name)).toEqual(['주방 세제', '쓰레기봉투 50L'])
    expect(comparedLeft(found, [{ row: '쓰레기봉투 50L', label: '발주' }])).toEqual([])
  })

  it('takes two comparisons together', () => {
    const goods = 'Lamp | $25.00 | 4.8 stars | Save\nRug | $18.00 | 3.9 stars | Save\nDesk | $90.00 | 4.9 stars | Save'
    const found = comparedOn('Save everything under $30 with at least 4 stars', goods)!
    expect(found.rows.map((one) => one.name)).toEqual(['Lamp'])
    expect(found.others.map((one) => one.name).sort()).toEqual(['Desk', 'Rug'])
  })

  it('says nothing where it cannot be told', () => {
    expect(comparedOn('재고 다 발주해줘', STOCK)).toBeUndefined()
    expect(comparedOn('5개 이상 남은 것', 'a | 2개 | 3개\nb | 4개 | 5개')).toBeUndefined()
    expect(comparedOn('최소 수량보다 적은 것', '회의 | 10:00\n점심 | 12:00')).toBeUndefined()
  })

  it('knows a request that compares', () => {
    expect(['최소 수량보다 적은 것 전부', '4점 이상만 찜해줘', 'everything under $30', '30件以下のもの'].every(comparesNumbers)).toBe(true)
    expect(['디자인팀 전부 초대해줘', 'follow all of them'].some(comparesNumbers)).toBe(false)
  })

  const CARS = `연식
가격
매물 6대
한빛 세단
2020년식 | 휘발유 | 71,200km | 매물 1058
1,180만원 | 비교함 담기
누리 해치백
2022년식 | 하이브리드 | 52,800km | 매물 1057
1,720만원 | 비교함 담기
누리 해치백
2023년식 | 휘발유 | 19,900km | 매물 1054
1,690만원 | 비교함 담기
가온 SUV
2023년식 | 전기 | 26,500km | 매물 1056
3,390만원 | 비교함 담기
매물 더 보기`

  it('reads cards of several lines, and puts them in order', () => {
    const told = orderedOn('2천5백만 원 안 넘는 차로 주행거리 제일 짧은 두 대 비교함에 담아줘', CARS)!
    expect(told).toContain('least km first: 1) 19,900km: 누리 해치백, 2023년식, 휘발유, 매물 1054, 1,690만원')
    const found = comparedOn('2천5백만 원 안 넘는 차 다 담아줘', CARS)!
    expect(found.others.map((one) => one.name)).toEqual(['가온 SUV'])
    expect(comparedAgainst(found, '26,500km · 매물 1056')).toBe('가온 SUV')
    expect(comparedAgainst(found, '52,800km · 매물 1057')).toBeUndefined()
  })

  it('leaves out of the order what does not fit, by number and by kind', () => {
    const more = CARS.replace('매물 더 보기', '한빛 세단\n2023년식 | 하이브리드 | 24,700km | 매물 1042\n2,390만원 | 비교함 담기\n누리 해치백\n2020년식 | 하이브리드 | 11,900km | 매물 1043\n1,980만원 | 비교함 담기\n매물 더 보기')
    const told = orderedOn('2022년 이후에 나온 하이브리드 중에 2천5백만 원 안 넘는 차로, 주행거리 제일 짧은 두 대 비교함에 담아줘', more)!
    expect(told).toContain('2 of the 6 rows shown fit')
    expect(told).toContain('1) 24,700km: 한빛 세단')
    expect(told).toContain('2) 52,800km: 누리 해치백')
    expect(told).not.toContain('3)')
    expect(orderedOn('휘발유 말고 주행거리 제일 짧은 차', more)).toContain('the 6 rows shown')
    expect(orderedOn('휘발유 중에 주행거리 제일 짧은 차', more)).toContain('2 of the 6 rows shown fit "휘발유"')
  })

  it('puts nothing in order where the request does not say by what', () => {
    expect(orderedOn('제일 좋은 차 골라줘', CARS)).toBeUndefined()
    expect(orderedOn('주행거리 짧은 차 있어?', CARS)).toBeUndefined()
    expect(orderedOn('리뷰가 제일 많은 곳', '가 식당 | 리뷰 120개\n나 식당 | 리뷰 1,300개\n다 식당 | 리뷰 90개')).toContain('most 리뷰 first: 1) 리뷰 1,300개: 나 식당')
  })
})

describe('the first ones of an order', () => {
  it.each<[string, number | undefined]>([
    ['2022년 이후에 나온 하이브리드 중에 2천5백만 원 안 넘는 차로, 주행거리 제일 짧은 두 대 비교함에 담아줘', 2], ['리뷰가 제일 많은 3곳 저장해줘', 3], ['add the two cheapest flights', 2],
    ['一番安いホテルを2つ保存して', 2], ['제일 싼 거 담아줘', undefined], ['open the page', undefined]
  ])('%s: %s', (request, many) => expect(firstOf(request)).toBe(many))
  const page = '가 식당 | 리뷰 120개 | 저장\n나 식당 | 리뷰 1,300개 | 저장\n다 식당 | 리뷰 90개 | 저장\n라 식당 | 리뷰 400개 | 저장\n마 식당 | 리뷰 400개 | 저장'
  it('tells a row that is not one of them, and lets an equal one be', () => {
    const request = '리뷰가 제일 많은 2곳 저장해줘'
    expect(beyondOrder(request, page, '가 식당')?.first).toEqual(['나 식당, 저장 (리뷰 1,300개)', '라 식당, 저장 (리뷰 400개)'])
    expect(beyondOrder(request, page, '나 식당')).toBeUndefined()
    expect(beyondOrder(request, page, '마 식당')).toBeUndefined()
    expect(beyondOrder('리뷰 많은 곳 저장해줘', page, '가 식당')).toBeUndefined()
  })
})
