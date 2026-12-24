import { describe, expect, it } from 'vitest'
import { typedActions } from '@shared/action-schema'

describe('a plan that has no list of actions', () => {
  it('is a done, or words, when it says so', () => {
    expect(typedActions({ note: 'n', say: '모두 초대했습니다', done: { summary: '끝' } })).toMatchObject({ actions: [{ type: 'done', summary: '끝' }], say: '모두 초대했습니다' })
    expect(typedActions({ done: '세 건을 승인했습니다' })).toMatchObject({ actions: [{ type: 'done', summary: '세 건을 승인했습니다' }] })
    expect(typedActions({ say: '어느 쪽인가요?' })).toMatchObject({ actions: [] })
  })
  it('stays unusable when it says nothing', () => {
    expect(typedActions({ note: 'n', done: false })).toEqual({ note: 'n', done: false })
    expect(typedActions({ type: 'click', element: 3 })).toEqual({ type: 'click', element: 3 })
  })
})
