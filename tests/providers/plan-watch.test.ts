import { describe, expect, it } from 'vitest'
import { PlanWatch } from '../../src/main/providers/turn/plan-watch'

const hear = (text: string, size = 1): string => {
  const watch = new PlanWatch()
  let last = 'waiting'
  for (let at = 0; at < text.length; at += size) last = watch.push(text.slice(at, at + size))
  return last
}

describe('listening to a plan', () => {
  it('takes every plan that can be read, however it is cut', () => {
    const plans = [
      '{"actions":[{"type":"click","element":3,"label":"그는 \\"네\\" 라고 {[ 말했다"}],"left":"","done":{"summary":"끝"}}',
      '```json\n{ "actions" : [ ] , "x": [1, -2.5, true, null, [ ], {} ] }\n```',
      '{"actions":[{"type":"key","keys":["ArrowDown","ArrowDown"],}],}',
      '{"actions":[]} and a word after it'
    ]
    for (const plan of plans) for (const size of [1, 7, 500]) expect(hear(plan, size)).toBe('fine')
  })
  it('hears what is none', () => {
    expect(hear('<tool_call_1>\nclick{')).toBe('no plan')
    expect(hear('Sure, here')).toBe('no plan')
    expect(hear('{"actions":[{"type":"click"},{"{"type"')).toBe('broken')
    expect(hear('{"actions":[{"type":"click"]')).toBe('broken')
    expect(hear('{"actions":[] "left"')).toBe('broken')
    expect(hear('  \n')).toBe('waiting')
  })
})
