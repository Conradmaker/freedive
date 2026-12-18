// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetRequests, recallKey, recentRequests, rememberRequest } from '../../src/renderer/src/lib/recall'

const press = (key: string, draft: string) => {
  const set = vi.fn()
  const event = { key, preventDefault: vi.fn() }
  recallKey(event as never, draft, set)
  return set.mock.calls[0]?.[0] as string | undefined
}

beforeEach(() => localStorage.clear())

describe('request recall', () => {
  it('keeps the newest first, without duplicates, at most 20', () => {
    rememberRequest('a')
    rememberRequest('b')
    rememberRequest('a')
    expect(recentRequests()).toEqual(['a', 'b'])
    for (let i = 0; i < 30; i += 1) rememberRequest(`r${i}`)
    expect(recentRequests()).toHaveLength(20)
  })

  it('forgets them all when history is cleared', () => {
    rememberRequest('open Mail')
    forgetRequests()
    expect(recentRequests()).toEqual([])
  })

  it('steps back with up and forward with down, but leaves typed text alone', () => {
    rememberRequest('open Mail')
    rememberRequest('scroll down')
    expect(press('ArrowUp', '')).toBe('scroll down')
    expect(press('ArrowUp', 'scroll down')).toBe('open Mail')
    expect(press('ArrowUp', 'open Mail')).toBeUndefined()
    expect(press('ArrowDown', 'open Mail')).toBe('scroll down')
    expect(press('ArrowDown', 'scroll down')).toBe('')
    expect(press('ArrowUp', 'something I typed')).toBeUndefined()
  })
})
