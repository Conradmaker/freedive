import { describe, expect, it } from 'vitest'
import { hourTooMany, canPage, dayIn, dayShown, monthsAway } from '../../src/main/core/calendar'

const month = (m: number, days: number, name = (d: number): string => `${m}월 ${d}일`): string[] => Array.from({ length: days }, (_, at) => name(at + 1))

describe('a day months away (TASK-88)', () => {
  it('reads the day in a name, however it is written', () => {
    expect(dayIn('3월 14일')).toEqual({ month: 3, day: 14 })
    expect(dayIn('2027년 3월 14일 일요일')).toEqual({ month: 3, day: 14, year: 2027 })
    expect(dayIn('Sunday, March 14, 2027')).toEqual({ month: 3, day: 14, year: 2027 })
    expect(dayIn('14 March 2027')).toEqual({ month: 3, day: 14, year: 2027 })
    expect(dayIn('2027-03-14')).toEqual({ month: 3, day: 14, year: 2027 })
    expect(dayIn('3月14日')).toEqual({ month: 3, day: 14 })
    for (const none of ['14', '기차 찾기', '13월 40일', 'Maybe 3 of them', '10:05 기차 선택', 'May']) expect(dayIn(none), none).toBeUndefined()
  })

  it('tells how far and by which button', () => {
    const december = ['이전 달', '다음 달', ...month(12, 31), '기차 찾기']
    expect(monthsAway('3월 14일', december)).toEqual({ button: '다음 달', times: 3 })
    expect(monthsAway('2027년 11월 2일', ['이전 달', '다음 달', ...month(12, 31, (d) => `2027년 12월 ${d}일`)])).toEqual({ button: '이전 달', times: 1 })
    expect(monthsAway('March 14, 2027', ['Previous month', 'Next month', ...month(1, 31, (d) => `January ${d}, 2027`)])).toEqual({ button: 'Next month', times: 2 })
    expect(canPage(december)).toBe(true)
  })

  it('says nothing where it cannot tell', () => {
    // Days without their month, no button, the month in view already, or years off.
    expect(monthsAway('3월 14일', ['다음 달', ...month(12, 31, String)])).toBeUndefined()
    expect(monthsAway('3월 14일', month(12, 31))).toBeUndefined()
    expect(monthsAway('12월 14일', ['다음 달', ...month(12, 31)])).toBeUndefined()
    expect(monthsAway('2031년 3월 14일', ['다음 달', ...month(12, 31, (d) => `2026년 12월 ${d}일`)])).toBeUndefined()
    expect(monthsAway('기차 찾기', ['다음 달', ...month(12, 31)])).toBeUndefined()
    expect(canPage(['다음 달', '3월 14일 회의'])).toBe(false)
  })

  it('finds the day under the name it has there', () => {
    const names = ['다음 달', ...month(3, 31, (d) => `2027년 3월 ${d}일 (선택 가능)`)]
    expect(dayShown('3월 14일', names)).toBe('2027년 3월 14일 (선택 가능)')
    expect(dayShown('2026년 3월 14일', names)).toBeUndefined()
    expect(dayShown('3월 14일', [...names, '3월 14일 회의'])).toBeUndefined()
  })
  it('knows the hour after the last one asked for', () => {
    const asked = '1월 19일 오후 2시부터 4시까지 열 명 들어가는 방 잡아줘'
    expect(hourTooMany(asked, '다온실 16시', ['1월 19일', '다온실 14시', '다온실 15시'])).toContain('2시부터 4시')
    expect(hourTooMany(asked, '다온실 15시', ['다온실 14시'])).toBeUndefined()
    // The end of a range, picked right after its beginning; the other room; half hours that are not all there yet.
    expect(hourTooMany(asked, '다온실 16시', ['다온실 14시'])).toBeUndefined()
    expect(hourTooMany(asked, '다온실 16시', ['해솔실 14시', '해솔실 15시'])).toBeUndefined()
    expect(hourTooMany('book from 2 to 4 pm', 'Alder 16:00', ['Alder 14:00', 'Alder 14:30', 'Alder 15:00'])).toBeUndefined()
    expect(hourTooMany('book from 2 to 4 pm', 'Alder 16:00', ['Alder 14:00', 'Alder 14:30', 'Alder 15:00', 'Alder 15:30'])).toBeDefined()
  })
})
