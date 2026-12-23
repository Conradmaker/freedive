import { describe, expect, it } from 'vitest'
import { toProviderResponse } from '../../src/main/providers/plan'

// TASK-73: replies of subscriptions without a schema that were thrown away and asked for again, though they say plainly what to do.
const actions = (rawText: string) => toProviderResponse({ providerId: 'x', rawText }).actions
const reads = (rawText: string): boolean => { try { return actions(rawText).length > 0 } catch { return false } }

describe('a reply without a schema', () => {
  it('may write an action the way the prompt lists them', () => {
    expect(actions('{"actions": [wait{1000}], "say": "불러오는 중입니다.", "left": "길찾기"}')).toMatchObject([{ type: 'wait', ms: 1000 }])
    expect(actions('{"actions":[click{"element":6},key{keys:["cmd","s"]},done{}]}')).toMatchObject([{ type: 'click', element: 6 }, { type: 'key', keys: ['cmd', 's'] }, { type: 'done' }])
    // What stands in quotes is text, whatever it looks like.
    expect(actions('{"actions":[{"type":"type","text":"[wait{1000}}, {x"},]}')).toMatchObject([{ type: 'type', text: '[wait{1000}}, {x' }])
  })

  it('may name keys by "key", and a place by two numbers', () => {
    expect(actions('{"actions":[{"key":["cmd","s"]},{"key":"enter"}]}')).toMatchObject([{ type: 'key', keys: ['cmd', 's'] }, { type: 'key', keys: ['enter'] }])
    expect(actions('{"actions":[{"type":"drag","from":[300,310],"to":[500,520]}]}')).toMatchObject([{ type: 'drag', from: { x: 300, y: 310 }, to: { x: 500, y: 520 } }])
  })

  it('may close one brace too many', () => {
    const text = '{"actions": [{"click":{"element":8}}, {"type":"type","element":2,"text":"a}}","clear":true}}], "say": "고칩니다.", "left": "저장"}'
    expect(actions(text)).toMatchObject([{ type: 'click', element: 8 }, { type: 'type', element: 2, text: 'a}}' }])
    expect(toProviderResponse({ providerId: 'x', rawText: text })).toMatchObject({ say: '고칩니다.', left: '저장' })
  })

  it('is not run when it was cut short, or says two things', () => {
    for (const text of [
      '{"actions":[{"type":"click","label":"Later"},{"type":"click","element":3}',
      '{"actions":[{"type":"type","element":2,"text":"Archived"},{"type":"cli',
      '{"actions": [{"click": {"element": 8}, "label": "상태"}, "click": {"label": "보류"}}, {"click": {"element": 10}}}]}',
      '{"rows":[[{"label":"1월 11일"}]]}'
    ]) expect(reads(text), text).toBe(false)
  })
})
