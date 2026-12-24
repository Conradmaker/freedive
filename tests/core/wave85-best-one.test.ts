import { describe, expect, it } from 'vitest'
import { bestBy, betterOne as better, candidatesIn, goodsOn } from '../../src/main/core/best-one'

const betterOne = (said: string, note: string, label: string): ReturnType<typeof better> => better(said, candidatesIn(note), label)

const note = '무선 이어폰 검색 결과: 소리샘 A1 검은색 39,000원(4.1), 소리샘 A1 흰색 42,000원(4.1), 바람결 흰색 35,500원(4.6), 바람결 검은색 31,500원(4.6), 파도 프로 흰색 89,000원(4.8), 한결 미니 파란색 27,900원(3.9).'

describe('what is pressed is held against what was written down (TASK-85)', () => {
  it('reads candidates as brains write them', () => {
    expect(candidatesIn(note)).toHaveLength(6)
    expect(candidatesIn(note)[5]).toEqual({ name: '한결 미니 파란색', price: 27900, stars: 3.9 })
    expect(candidatesIn('- Desk lamp: $24.50\n- Floor lamp: $1,120.00')).toEqual([{ name: 'Desk lamp', price: 24.5 }, { name: 'Floor lamp', price: 1120 }])
    expect(candidatesIn('선크림 그늘 21,000원, 별점 4.9; 선크림 해변 12,000원, 별점 4.0')).toEqual([{ name: '선크림 그늘', price: 21000, stars: 4.9 }, { name: '선크림 해변', price: 12000, stars: 4 }])
    expect(candidatesIn('장바구니에 담았다. 다음은 선크림')).toEqual([])
  })

  it('finds the one that is cheaper, dearer or better liked', () => {
    expect(betterOne('무선 이어폰 제일 싼 거 담아줘', note, '무선 이어폰 바람결 검은색 담기')?.better).toContain('한결 미니 파란색')
    expect(betterOne('제일 비싼 이어폰 담아줘', note, '무선 이어폰 바람결 흰색 담기')?.better).toContain('파도 프로')
    expect(betterOne('put the cheapest lamp in my cart', 'Desk lamp $24.50, Floor lamp $19', 'Add Desk lamp to cart')?.better).toContain('Floor lamp')
    expect(betterOne('후기 제일 좋은 이어폰 담아줘', note, '무선 이어폰 한결 미니 파란색 담기')?.better).toContain('파도 프로')
  })

  it('reads the goods off a page that lists them alike, and only there', () => {
    const page = ['연습 상점', '검색', '장바구니 1', '추천순 ▾', '선크림 맑음', '50ml · 15,000원', '별점 4.5', '담기', '선크림 그늘', '60ml · 21,000원', '별점 4.9', '담기', '선크림 해변', '50ml · 12,000원', '별점 4.0', '담기'].join('\n')
    expect(goodsOn(page)).toEqual([{ name: '선크림 맑음 50ml', price: 15000, stars: 4.5 }, { name: '선크림 그늘 60ml', price: 21000, stars: 4.9 }, { name: '선크림 해변 50ml', price: 12000, stars: 4 }])
    const both = better('무선 이어폰 제일 싼 거랑 선크림 후기 제일 좋은 거 담아줘', goodsOn(page), '선크림 맑음 50ml 담기')
    expect(both?.better).toContain('"선크림 그늘 60ml" at 21,000 rated 4.9')
    expect(better('선크림 후기 제일 좋은 거 담아줘', goodsOn(page), '선크림 그늘 60ml 담기')).toBeUndefined()
    // An old price beside one of them: not alike any more.
    expect(goodsOn(page.replace('60ml · 21,000원', '25,000원\n60ml · 21,000원'))).toEqual([])
    expect(goodsOn('합계 12,000원')).toEqual([])
    expect(goodsOn('오늘 12,000원을 썼다\n그리고\n내일은 9,000원을 쓴다')).not.toContainEqual(expect.objectContaining({ stars: expect.anything() }))
  })

  it('keeps to what the request also asks for', () => {
    expect(betterOne('흰색 이어폰 중에 제일 싼 거 담아줘', note, '무선 이어폰 바람결 흰색 담기')).toBeUndefined()
    expect(betterOne('흰색 이어폰 중에 제일 싼 거 담아줘', note, '무선 이어폰 소리샘 A1 흰색 담기')?.better).toContain('바람결 흰색')
  })

  it('says nothing where the choice is right, or it cannot tell', () => {
    const both = '무선 이어폰 제일 싼 거랑 선크림 후기 제일 좋은 거 하나씩 담아줘'
    expect(bestBy(both)).toEqual(['cheap', 'liked'])
    for (const [said, label] of [
      ['무선 이어폰 제일 싼 거 담아줘', '무선 이어폰 한결 미니 파란색 담기'],
      [both, '무선 이어폰 한결 미니 파란색 담기'],
      [both, '무선 이어폰 파도 프로 흰색 담기'],
      ['무선 이어폰 제일 싼 거 담아줘', '담기'],
      ['무선 이어폰 제일 싼 거 담아줘', '선크림 그늘 담기'],
      ['바람결 이어폰 담아줘', '무선 이어폰 바람결 흰색 담기']
    ] as const) expect(betterOne(said, note, label), `${said} / ${label}`).toBeUndefined()
  })
})
