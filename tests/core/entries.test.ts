import { describe, expect, it } from 'vitest'
import { detailsIn, isEntry, namedAlike } from '../../src/main/core/entries'
import { expectedControl, type ScreenElement } from '../../src/main/core/element-table'

const item = (label: string, y: number, more: Partial<ScreenElement> = {}): ScreenElement => ({ role: 'AXButton', label, x: 168, y, width: 335, height: 70, axHandle: label, ...more })
const LIST = [item('Taxi to the trade fair $58.75 Ben Achterberg Waiting', 300), item('Hotel, Austin $398.00 Iris Cole Waiting', 380), item('Client dinner $276.00 Omar Fakhri Waiting', 460)]

describe('items that show what is in them beside the list', () => {
  it('knows them from buttons that do something', () => {
    expect(LIST.every((one) => isEntry(one, LIST))).toBe(true)
    const deeds = [300, 380, 460].map((y) => item(`Delete the draft of ${y}`, y))
    expect(isEntry(deeds[0]!, deeds)).toBe(false)
    const small = LIST.map((one) => ({ ...one, width: 60 }))
    expect(isEntry(small[0]!, small)).toBe(false)
    expect(isEntry(LIST[0]!, LIST.slice(0, 2))).toBe(false)
  })
  it('tells what a page shows now and did not before', () => {
    expect(detailsIn('Claims\nHotel | Waiting', 'Claims\nHotel | Waiting\nReceipt | None attached\n')).toBe('Receipt | None attached')
  })
  it('finds one by the words its name begins with', () => {
    expect(expectedControl('Taxi to the trade fair', LIST)?.label).toMatch(/^Taxi/)
    expect(expectedControl('Taxi to the', [...LIST, item('Taxi to the airport $12.00 Lena Ortiz Waiting', 540)])).toBeUndefined()
    expect(expectedControl('Save the draft', [{ ...item('Save the draft and close the window', 300), width: 60 }])).toBeUndefined()
  })
  it('counts buttons named after what they stand by', () => {
    expect(namedAlike(['3월 2일 대체식 신청', '3월 3일 대체식 신청', '3월 5일 대체식 신청', '저장'])).toBe(3)
    expect(namedAlike(['Remove Dana', 'Remove Lee', 'Close'])).toBe(2)
    expect(namedAlike(['저장', '취소'])).toBe(0)
  })
})
