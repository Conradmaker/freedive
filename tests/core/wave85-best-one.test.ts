import { describe, expect, it } from 'vitest'
import { answerBeaten, bestBy, betterOne as better, betterPage, candidatesIn, goodsOn } from '../../src/main/core/best-one'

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

  it('counts what it comes to, postage and all', () => {
    const shops = '하나상회 선크림 맑음 50ml: 14,800원 + 배송비 3,000원 = 17,800원; 두리마트 선크림 맑음 50ml: 13,900원 + 배송비 0원 = 13,900원; 세모스토어 선크림 맑음 50ml: 13,200원 + 배송비 2,500원 = 15,700원. 최저가: 두리마트 13,900원.'
    expect(candidatesIn(shops).map((one) => one.price)).toEqual([17800, 13900, 15700])
    // The button says only what it is; whose it is stands in the window's title.
    expect(betterOne('선크림 맑음 제일 싼 데서 담아줘', shops, '선크림 - 세모스토어 선크림 맑음 50ml 담기')?.better).toContain('두리마트')
    expect(betterOne('선크림 맑음 제일 싼 데서 담아줘', shops, '선크림 - 두리마트 선크림 맑음 50ml 담기')).toBeUndefined()
    expect(betterOne('선크림 맑음 제일 싼 데서 담아줘', shops, '선크림 맑음 50ml 담기')).toBeUndefined()
  })

  it('leaves out what is at another time of day', () => {
    const trains = candidatesIn('10:05 출발 19,900원, 13:20 출발 15,900원, 08:40 출발 24,800원')
    expect(better('오전 중에 제일 싼 기차', trains, '10:05 출발 기차 선택')).toBeUndefined()
    expect(better('오전 중에 제일 싼 기차', trains, '08:40 출발 기차 선택')?.better).toContain('10:05')
    expect(better('제일 싼 기차', trains, '10:05 출발 기차 선택')?.better).toContain('13:20')
  })

  it('opens the page of the best one by the note', () => {
    const note = candidatesIn('선크림 맑음 배송비 포함 총액: 하나상회 14,800+3,000=17,800원, 두리마트 13,900+0=13,900원, 세모스토어 13,200+2,500=15,700원. 최저가는 두리마트 13,900원.')
    expect(note.slice(0, 3)).toEqual([{ name: '하나상회', price: 17800 }, { name: '두리마트', price: 13900 }, { name: '세모스토어', price: 15700 }])
    const said = '선크림 맑음을 배송비까지 해서 제일 싸게 파는 데서 담아줘'
    expect(betterPage(said, note, '세모스토어 선크림')).toBe('두리마트')
    expect(betterPage(said, note, '두리마트 선크림')).toBeUndefined()
    expect(betterPage(said, note, '메모장')).toBeUndefined()
    expect(betterPage('선크림 담아줘', note, '세모스토어 선크림')).toBeUndefined()
  })

  it('tells the same thing in several shops apart by the shop (TASK-89)', () => {
    const shops = candidatesIn('하나상회: 선크림 맑음 50ml 14,800원 + 배송비 3,000원 = 17,800원, 두리마트: 선크림 맑음 50ml 13,900원 + 배송비 0원 = 13,900원, 세모스토어: 선크림 맑음 50ml 13,200원 + 배송비 2,500원 = 15,700원. 가장 싼 곳은 세모스토어입니다.')
    expect(shops.map((one) => one.name)).toEqual(['하나상회 선크림 맑음 50ml', '두리마트 선크림 맑음 50ml', '세모스토어 선크림 맑음 50ml'])
    expect(betterPage('선크림 맑음을 배송비까지 해서 제일 싸게 파는 데서 담아줘', shops, '세모스토어 선크림')).toBe('두리마트 선크림 맑음 50ml')
    expect(candidatesIn('하나상회는 17,800원, 두리마트는 13,900원').map((one) => one.name)).toEqual(['하나상회', '두리마트'])
    expect(candidatesIn('검색 결과: 가방 9,000원, 모자 7,000원').map((one) => one.name)).toEqual(['가방', '모자'])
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

  it('sees an answer that beats itself (TASK-88)', () => {
    const said = '점심 나오고 초등학생도 갈 수 있는 것 중에 제일 싼 게 뭔지랑 어디서 모이는지 알려줘'
    const wrong = '점심이 나오고 초등학생도 갈 수 있는 상품은 동굴과 폭포(64,000원), 귤밭과 돌담길(58,000원), 섬 속의 섬(73,000원)입니다. 가장 싼 것은 동굴과 폭포로, 한 사람 64,000원입니다.'
    expect(answerBeaten(said, wrong)?.better).toContain('귤밭과 돌담길 58,000')
    expect(answerBeaten(said, wrong.replace('폭포로, 한 사람 64,000원', '돌담길로, 한 사람 58,000원'))).toBeUndefined()
    expect(answerBeaten(said, '가장 싼 것은 귤밭과 돌담길로 58,000원입니다. 숲 해설 산책은 39,000원이지만 점심이 없습니다.')).toBeUndefined()
    expect(answerBeaten('제일 싼 이어폰 알려줘', '제일 싼 것은 한결 미니로 27,900원입니다. 배송비는 3,000원입니다.')?.better).toBeUndefined()
    expect(answerBeaten('Which is the cheapest?', 'Desk lamp $24.50, floor lamp $19. The cheapest is the desk lamp at $24.50.')?.better).toContain('floor lamp 19')
    expect(answerBeaten('제일 비싼 거 알려줘', '파도 89,000원, 소리샘 39,000원. 제일 비싼 것은 소리샘 39,000원입니다.')?.better).toContain('파도')
  })
  it('reads what a written-out sum comes to, by the name before it', () => {
    const known = candidatesIn('하나상회: 14800+3000=17800원, 두리마트: 13900+0=13900원, 세모스토어: 13200+2500=15700원. 가장 저렴한 곳은 세모스토어입니다.')
    expect(known.map((one) => [one.name, one.price])).toEqual([['하나상회', 17800], ['두리마트', 13900], ['세모스토어', 15700]])
    expect(better('배송비까지 해서 제일 싼 데서 담아줘', known, '세모스토어 선크림 맑음 담기')?.better).toContain('두리마트')
  })
})
