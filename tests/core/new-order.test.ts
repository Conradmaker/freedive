import { describe, expect, it } from 'vitest'
import { announcesMore, firstOfNewOrder, saysItGoesOn } from '../../src/main/core/done-check'

describe('the first one of a list that was just put in order', () => {
  it('has to be looked up again', () => {
    expect(firstOfNewOrder('선크림 후기 좋은 순으로 정렬해서 첫 번째 거 담아줘', '후기 좋은 순')).toBe(true)
    expect(firstOfNewOrder('Sort by price and open the first one', 'Price: low to high')).toBe(true)
    expect(firstOfNewOrder('値段の安い順にして一番上のを開いて', '安い順')).toBe(true)
  })
  it('stands where nothing was put in order, or none is asked for by its place', () => {
    expect(firstOfNewOrder('검색해서 첫 번째 거 담아줘', '검색')).toBe(false)
    expect(firstOfNewOrder('후기 좋은 순으로 정렬하고 선크림 그늘 담아줘', '후기 좋은 순')).toBe(false)
    expect(firstOfNewOrder('첫 번째 거 담아줘', undefined)).toBe(false)
  })
})

describe('a done that says what comes next', () => {
  it('is no done', () => {
    expect(saysItGoesOn('가장 저렴한 무선 이어폰을 장바구니에 담고, 이어서 선크림 후기를 찾겠습니다.')).toBe(true)
    expect(saysItGoesOn("The earbuds are in the cart. Next, I'll look for the sunscreen.")).toBe(true)
  })
  it('is one where nothing is announced', () => {
    expect(saysItGoesOn('가장 저렴한 무선 이어폰을 장바구니에 담겠습니다.')).toBe(false)
    expect(saysItGoesOn('이어서 선크림도 담았습니다.')).toBe(false)
    expect(saysItGoesOn("I put it in the cart, then opened the reviews.")).toBe(false)
    expect(saysItGoesOn('이어서 결제할지 알려 주시면 진행하겠습니다.')).toBe(false)
    expect(saysItGoesOn(undefined)).toBe(false)
  })
})

describe('a part of the request that is only announced', () => {
  const asked = '무선 이어폰 제일 싼 거랑 선크림 후기 제일 좋은 거 하나씩 장바구니에 담아줘'
  const deeds = '무선 이어폰 한결 미니 파란색을 장바구니에 담았습니다. 무선 이어폰 검색 무선 이어폰 한결 미니 파란색 담기'
  it('is still to do', () => {
    expect(announcesMore(asked, '무선 이어폰 한결 미니 파란색을 장바구니에 담고, 선크림 후기를 찾아보겠습니다.', deeds)).toBe(true)
  })
  it('is done when something was done with it, or when nothing new is announced', () => {
    expect(announcesMore(asked, '무선 이어폰 한결 미니 파란색을 장바구니에 담고, 선크림 후기를 찾아보겠습니다.', `${deeds} 선크림 그늘 담기`)).toBe(false)
    expect(announcesMore(asked, '선크림 후기를 찾아보겠습니다.', deeds)).toBe(false)
    expect(announcesMore('후기 좋은 순으로 정렬해서 첫 번째 거 담아줘', '후기 좋은 순으로 정렬하고, 첫 번째 상품을 담겠습니다.', '후기 좋은 순 선크림 그늘 담기')).toBe(false)
  })
})
