import { describe, expect, it } from 'vitest'
import { candidatesIn } from '../../src/main/core/best-one'
import { validateActionPlan } from '../../src/main/core/action-validation'

// TASK-89: addresses as brains write them, and what a note says is out.
const opened = (app: string): unknown => (validateActionPlan({ actions: [{ type: 'open-app', app }] }) as { actions: Array<{ app?: string }> }).actions[0]?.app
describe('an address', () => {
  it('may hold the words as they are', () => expect(opened('https://map.naver.com/p/search/강남역 국수집')).toBe(`https://map.naver.com/p/search/${encodeURIComponent('강남역')}%20${encodeURIComponent('국수집')}`))
  it('keeps its end', () => {
    const long = `https://www.netflix.com/search?q=${encodeURIComponent('강남역 근처 이탈리안 레스토랑 예약')}`
    expect(long.length).toBeGreaterThan(120)
    expect(opened(long)).toBe(long)
  })
  it.each(['Safari', 'Visual Studio Code', 'https://example.com/a?b=c#d'])('%s stays', (app) => expect(opened(app)).toBe(app))
})
describe('a note', () => {
  it('leaves out what it says is out', () => {
    expect(candidatesIn('새우 볶음밥 7,500원 (알레르기로 제외), 버섯 덮밥 8,200원, 국밥 9,500원').map((one) => one.name)).toEqual(['버섯 덮밥', '국밥'])
    expect(candidatesIn('칼국수 7,900원 (새우 포함)')[0]!.about).toBe('(새우 포함')
  })
})
