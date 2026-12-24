import { describe, expect, it } from 'vitest'
import { pageFirst } from '../../src/main/core/page-first'
import { designToDraw } from '../../src/main/core/page-to-design'
import { looksSince, onlyLooksNote } from '../../src/main/core/step-ledger'
import { asksForSums, sumsWorkedOut, workOut } from '../../src/main/core/sums'
import type { Action } from '../../src/shared/actions'

describe('sums are worked out by Freedive, not by the brain (TASK-85)', () => {
  it('knows a request that needs one', () => {
    for (const said of ['이 주문들 금액 다 더하면 얼마야?', '이번 달 지출 합계 알려줘', '세 금액을 더해서 합계를 메모에 적어 줘', '전부 얼마야', 'add them up for me', 'what is the total?', '合計はいくら？', '一共多少钱', 'कुल कितना है']) expect(asksForSums(said), said).toBe(true)
    for (const said of ['연습 청구서의 합계 금액을 연습 메모에 적고 저장해 줘.', 'copy the total into the note', '이 후기 읽고 주차 어떤지 알려줘', 'open the calendar', '이 주문 취소해줘', '이거 얼마야?']) expect(asksForSums(said), said).toBe(false)
  })

  it('reads arithmetic and nothing else', () => {
    expect(workOut('12,600+17,800+32,000+9,600+15,200+8,900+54,000+47,500')).toBe(197600)
    expect(workOut('(80 + 95) / 2')).toBe(87.5)
    expect(workOut('3 × -2 − 1')).toBe(-7)
    expect(workOut('$1,200 + $300')).toBe(1500)
    for (const text of ['alert(1)', '1+', '(1+2', '1/0', '2**8', '', 'a+b', '1..2', '('.repeat(60) + '1' + ')'.repeat(60)]) expect(workOut(text), text).toBeUndefined()
  })

  it('puts the result where the working stands, plain in what is typed', () => {
    const { text, action } = sumsWorkedOut()
    expect(text('합계는 {{12600+17800}}원입니다.')).toBe('합계는 30,400원입니다.')
    expect(text('on average {{(80+95)/2}}')).toBe('on average 87.5')
    expect(text('{{user.name}} stays')).toBe('user.name stays')
    expect(action({ type: 'type', text: '=SUM\t{{12600+17800}}' })).toEqual({ type: 'type', text: '=SUM\t30400' })
    expect(action({ type: 'done', summary: '{{1+2}}' })).toEqual({ type: 'done', summary: '3' })
    expect(action({ type: 'scroll', direction: 'down', amount: 3 })).toEqual({ type: 'scroll', direction: 'down', amount: 3 })
  })

  it('puts a total right that stands beside its own working, and the same one said after it', () => {
    const { text } = sumsWorkedOut()
    expect(text('총합은 208,000원입니다. (12,600 + 17,800 + 32,000 + 9,600 + 15,200 + 8,900 + 54,000 + 47,500)')).toContain('총합은 197,600원입니다.')
    expect(text('모두 더하면 총 208,000원입니다.')).toBe('모두 더하면 총 197,600원입니다.')
    // Right already, or not clear which number is the total: left as it is.
    const fresh = sumsWorkedOut()
    expect(fresh.text('30,400원 (12,600 + 17,800 + 0)')).toBe('30,400원 (12,600 + 17,800 + 0)')
    expect(fresh.text('2026년 25,000원, 26,000원 (10,000 + 8,000 + 9,000)')).toBe('2026년 25,000원, 26,000원 (10,000 + 8,000 + 9,000)')
  })
})

describe('a design is drawn whole (TASK-85)', () => {
  it('only when a new thing is to be drawn in a design app', () => {
    for (const said of ['피그마에 모바일 앱 로그인 화면 하나 디자인해줘', '피그마에 카페 포스터 그려줘', 'design a pricing page in Figma', 'Figmaにログイン画面を作って']) expect(designToDraw(said), said).toBe(true)
    for (const said of ['피그마 깔아줘', '피그마에 네이버 메인페이지 클론해서 프레임 만들어줘', '피그마에 있는 로그인 화면에 버튼 하나 추가해줘', '로그인 화면 만들어줘', '피그마에서 버튼 만드는 방법 알려줘', 'open my login page in Figma']) expect(designToDraw(said), said).toBe(false)
  })
})

describe('blogs with no site named (TASK-85)', () => {
  const opens = (said: string): string | undefined => {
    const action = pageFirst(said)?.action
    return action ? decodeURIComponent(action.app) : undefined
  }
  it('are looked for where they are written', () => {
    expect(opens('진관사 템플스테이 다녀온 사람 블로그 찾아서 참가비 얼마였는지 알려줘')).toBe('https://search.naver.com/search.naver?ssc=tab.blog.all&query=진관사 템플스테이 후기')
    expect(opens('제주 흑돼지 맛집 블로그 후기 찾아줘')).toContain('ssc=tab.blog.all&query=제주 흑돼지 맛집')
  })
  it('but not one’s own, another site’s, or a blog that is open', () => {
    for (const said of ['내 블로그 보여줘', '티스토리 맛집 블로그 찾아줘', '구글에서 리액트 블로그 찾아줘', '이 블로그 글 읽어줘', '우리 회사 블로그 찾아줘']) expect(opens(said) ?? '', said).not.toContain('tab.blog.all')
  })
})

describe('one’s own subscriptions, however it is said (TASK-85)', () => {
  it('open by address', () => {
    for (const said of ['YouTubeで登録しているチャンネルを教えて', '유튜브에서 내가 구독하고 있는 채널 알려줘', 'which channels am I subscribed to on YouTube?', '打开YouTube看看我订阅了哪些频道']) expect(pageFirst(said)?.action.app, said).toBe('https://www.youtube.com/feed/channels')
  })
})

describe('scrolling on and on (TASK-85)', () => {
  it('is told to go elsewhere after five', () => {
    const scroll: Action = { type: 'scroll', direction: 'down', amount: 4 }
    const typed: Action = { type: 'type', text: '진관사', submit: true }
    expect(looksSince([typed, scroll, scroll])).toBe(2)
    expect(onlyLooksNote(typed, 2)).toContain('you have only scrolled')
    expect(onlyLooksNote(typed, 5)).toContain('Do not scroll again')
  })
})
