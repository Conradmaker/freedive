import { describe, expect, it } from 'vitest'
import { asksForOverlap, overlapsOn, slotsOn } from '../../src/main/core/overlaps'

const PAGE = `다온 캘린더
1월 11일 – 13일 회의
1월 11일 월요일
10:00 – 11:00 | 디자인 검토 | 주최 민아영 | 참석 | 참석 | 거절
10:30 – 11:00 | 보안 교육 | 주최 총무팀 | 참석 | 참석 | 거절
1월 12일 화요일
09:30 – 10:00 | 아침 점검 | 참석
10:00 – 11:30 | 예산 검토 | 참석
13:30 – 14:45 | 고객사 통화 | 참석
14:30 – 16:00 | 신제품 이름 회의 | 참석`

describe('what overlaps', () => {
  it('knows a request about it', () => {
    expect(['겹치는 회의 있어?', 'Do any of my meetings overlap?', '予定が重なっていないか見て', '有没有冲突的会议'].every(asksForOverlap)).toBe(true)
    expect(asksForOverlap('1월 12일 회의 다 거절해줘')).toBe(false)
  })

  it('tells the pairs of the day that is asked about, and not those that only touch', () => {
    const told = overlapsOn('1월 12일 회의 중에 시간이 겹치는 게 있으면 짧은 쪽을 거절해줘', PAGE)!
    expect(told).toContain('"고객사 통화" 13:30–14:45 (75 min) and "신제품 이름 회의" 14:30–16:00 (90 min)')
    expect(told).not.toContain('예산 검토')
    expect(told).not.toContain('보안 교육')
    expect(overlapsOn('겹치는 회의 알려줘', PAGE)).toContain('보안 교육')
  })

  it('says so when nothing does', () => {
    expect(overlapsOn('Do any overlap?', 'Mon, Jan 11\n9:00 AM – 10:00 AM | Standup\n10:00 – 11:00 AM | Review')).toBe('none of the 2 overlap')
    expect(overlapsOn('Do any overlap?', 'Nothing here')).toBeUndefined()
  })

  it('reads halves of the day, and a name on the next line', () => {
    expect(slotsOn('11:30 – 1:00 PM\nLunch talk\n오후 2:00 ~ 오후 3:30 | 면담').map(({ name, from, to }) => [name, from, to])).toEqual([['Lunch talk', 690, 780], ['면담', 840, 930]])
  })
})
