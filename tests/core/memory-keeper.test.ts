import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MemoryFact } from '@shared/facts'
import { MemoryKeeper } from '../../src/main/core/memory-keeper'

// TASK-89: what a person tells of themselves is kept beside the work, never in its way.
const reply = (...items: object[]): string => JSON.stringify({ items: items.map((one) => ({ lasts: true, op: 'add', for: ['저녁', '음식'], ...one })), actions: [] })
const SHRIMP = { tells: '나 새우 알레르기 있어', text: '새우 알레르기가 있다' }

function keeper(options: { answer?: string | undefined | (() => Promise<string | undefined>); facts?: MemoryFact[]; requests?: Array<{ text: string; at: number }>; dropped?: string[] } = {}) {
  const state = { facts: options.facts ?? [], on: true, saves: 0, asked: [] as string[], signals: [] as AbortSignal[] }
  const one = new MemoryKeeper({
    enabled: () => state.on,
    facts: () => state.facts,
    save: (facts) => { state.facts = facts; state.saves += 1 },
    ask: async ({ user }, signal) => {
      state.asked.push(user)
      state.signals.push(signal)
      return typeof options.answer === 'function' ? options.answer() : options.answer
    },
    requests: () => options.requests ?? [],
    droppedHabits: () => options.dropped ?? [],
    now: () => Date.now()
  })
  return { one, state }
}

beforeEach(() => { vi.useFakeTimers({ now: new Date('2026-12-25T10:00:00') }) })
afterEach(() => { vi.useRealTimers() })

describe('beside the work', () => {
  it('asks nothing while work goes on, and once when it has been quiet', async () => {
    const { one, state } = keeper({ answer: reply(SHRIMP) })
    one.hold()
    one.heard('나 새우 알레르기 있어')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(state.asked).toEqual([])
    one.rest()
    await vi.advanceTimersByTimeAsync(2400)
    expect(state.asked).toEqual([])
    await vi.advanceTimersByTimeAsync(200)
    expect(state.asked.length).toBe(1)
    expect(state.facts.map((fact) => fact.text)).toEqual(['새우 알레르기가 있다'])
    expect(one.pending).toBe(0)
  })

  it('stops the question the moment the person speaks, and asks it again later', async () => {
    let answer: ((text: string) => void) | undefined
    const { one, state } = keeper({ answer: () => new Promise((resolve) => { answer = resolve }) })
    one.heard('나 새우 알레르기 있어')
    one.rest()
    await vi.advanceTimersByTimeAsync(3000)
    one.hold()
    expect(state.signals[0]!.aborted).toBe(true)
    answer!(reply(SHRIMP))
    await vi.advanceTimersByTimeAsync(10)
    expect(state.facts).toEqual([])
    expect(one.pending).toBe(1)
    one.rest()
    await vi.advanceTimersByTimeAsync(3000)
    answer!(reply(SHRIMP))
    await vi.advanceTimersByTimeAsync(10)
    expect(state.facts.length).toBe(1)
  })

  it('gives up after a few failed tries', async () => {
    const { one, state } = keeper({ answer: () => Promise.reject(new Error('no network')) })
    one.heard('나 새우 알레르기 있어')
    for (let time = 0; time < 5; time += 1) {
      one.rest()
      await vi.advanceTimersByTimeAsync(3000)
    }
    expect(state.asked.length).toBe(3)
    expect(one.pending).toBe(0)
  })

  it('knows a service at once, and writes it to disk only in the quiet', async () => {
    const { one, state } = keeper({ answer: reply() })
    expect(one.heard('나 넷플릭스 구독하고 있어')).toBe(true)
    expect(one.facts().map((fact) => fact.does?.where)).toEqual(['netflix'])
    expect(state.saves).toBe(0)
    one.rest()
    await vi.advanceTimersByTimeAsync(3000)
    expect(state.facts.map((fact) => fact.does?.where)).toEqual(['netflix'])
  })

  it('asks for no plain request', async () => {
    const { one, state } = keeper({ answer: reply(SHRIMP) })
    for (const said of ['크롬 열어줘', '이 창 닫아', 'open the second result', '아까 본 거 다시 틀어줘']) expect(one.heard(said)).toBe(false)
    one.rest()
    await vi.advanceTimersByTimeAsync(3000)
    expect(state.asked).toEqual([])
  })

  it('takes next to nothing of a request', () => {
    vi.useRealTimers()
    const { one } = keeper()
    const said = ['크롬 열어줘', '네이버 들어가서 진관사 블로그 후기 찾아줘', '나 새우 알레르기 있는데 맛집 찾아줘', '나 넷플릭스 구독하고 있어', 'open the second result and add it to my cart']
    // The quickest of ten rounds: a shared machine that is busy with other tests says nothing about this (CI: 0.8 ms on macOS, 1.6 on Windows, 0.4 here).
    const rounds = Array.from({ length: 10 }, () => {
      const start = performance.now()
      for (let time = 0; time < 20; time += 1) for (const each of said) { one.hold(); one.heard(each) }
      return (performance.now() - start) / 100
    })
    expect(Math.min(...rounds)).toBeLessThan(3)
  })
})

describe('the person decides', () => {
  it('keeps nothing when it is off', async () => {
    const { one, state } = keeper({ answer: reply(SHRIMP) })
    state.on = false
    expect(one.heard('나 넷플릭스 구독하고 있어')).toBe(false)
    one.rest()
    await vi.advanceTimersByTimeAsync(3000)
    expect([state.asked.length, state.saves]).toEqual([0, 0])
  })

  it('finds a habit in what was asked for, and not again once it was taken out', async () => {
    const requests = [1, 2, 3, 4].map((day) => ({ text: `네이버 지도에서 맛집${day} 찾아줘`, at: Date.now() - day * 86_400_000 }))
    const first = keeper({ requests })
    first.one.rest()
    await vi.advanceTimersByTimeAsync(3000)
    expect(first.state.facts.map((fact) => [fact.from, fact.does?.where])).toEqual([['habit', 'navermap']])
    const second = keeper({ requests, dropped: ['maps:navermap'] })
    second.one.rest()
    await vi.advanceTimersByTimeAsync(3000)
    expect(second.state.facts).toEqual([])
  })

  it('goes by the list as it was changed in Settings', async () => {
    const { one, state } = keeper({ answer: reply() })
    one.heard('나 넷플릭스 구독하고 있어')
    one.edited()
    state.facts = []
    one.rest()
    await vi.advanceTimersByTimeAsync(3000)
    expect(state.facts).toEqual([])
  })
})
