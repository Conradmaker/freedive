import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import { ActionStream, LivePlan } from '../../src/main/core/action-stream'

function feed(chunks: string[]): Action[][] {
  const seen: Action[] = []
  const stream = new ActionStream((action) => seen.push(action))
  return chunks.map((chunk) => {
    stream.push(chunk)
    return [...seen]
  })
}

describe('ActionStream', () => {
  it('emits each action as soon as its object closes', () => {
    const steps = feed([
      '{"say":"On it {braces} in say",',
      '"actions":[{"type":"click","x":10,',
      '"y":20,"label":"Send }"},{"type":"type","text":"hi \\"there\\""}',
      ',{"type":"done"}]}'
    ])
    expect(steps[0]).toEqual([])
    expect(steps[1]).toEqual([])
    expect(steps[2]).toEqual([
      { type: 'click', x: 10, y: 20, label: 'Send }' },
      { type: 'type', text: 'hi "there"' }
    ])
    expect(steps[3]?.at(-1)).toEqual({ type: 'done' })
  })

  it('drops the nulls strict structured output writes for unused fields', () => {
    const [seen] = feed(['{"actions":[{"type":"click","x":1,"y":2,"label":null}]}'])
    expect(seen).toEqual([{ type: 'click', x: 1, y: 2 }])
  })

  it('reads say once its string is complete', () => {
    const stream = new ActionStream(() => undefined)
    stream.push('{"say":"Opening \\"Mail')
    expect(stream.say).toBeUndefined()
    stream.push('\\" now","actions":[')
    expect(stream.say).toBe('Opening "Mail" now')
  })

  it('stops at the end of the array, and at an action that cannot run', () => {
    const [seen] = feed(['{"actions":[{"type":"wait","ms":10}],"extra":[{"type":"click","x":1,"y":1}]}'])
    expect(seen).toEqual([{ type: 'wait', ms: 10 }])
    // "Done" was pressed although none of the drags before it could run (gpt-6-luna, TASK-65).
    const [cut] = feed(['{"actions":[{"type":"wait","ms":10},{"type":"drag","from":1,"to":2},{"type":"click","element":1}]}'])
    expect(cut).toEqual([{ type: 'wait', ms: 10 }])
    // A mark that cannot be drawn changes nothing on the screen.
    const [mark] = feed(['{"actions":[{"type":"annotate","annotation":{"kind":"blob"}},{"type":"click","element":1}]}'])
    expect(mark).toEqual([{ type: 'click', x: 0, y: 0, element: 1 }])
  })

  it('ignores "actions":[ embedded inside a say string before the real actions key', () => {
    const seen: Action[] = []
    const stream = new ActionStream((action) => seen.push(action))
    stream.push('{"say":"checking \\"actions\\":[1,2] now","actions":[{"type":"click","x":42,"y":84}]}')
    expect(stream.say).toBe('checking "actions":[1,2] now')
    expect(seen).toEqual([{ type: 'click', x: 42, y: 84 }])
  })
})

describe('LivePlan', () => {
  const click = (x: number): Action => ({ type: 'click', x, y: 1 })

  it('tracks isEnded from false to true on end()', () => {
    const live = new LivePlan()
    expect(live.isEnded).toBe(false)
    live.push(`{"actions":[${JSON.stringify(click(1))}`)
    expect(live.isEnded).toBe(false)
    live.end([click(1)])
    expect(live.isEnded).toBe(true)
  })

  it('appends what the stream missed at the end of the full plan', () => {
    const live = new LivePlan()
    live.push(`{"actions":[${JSON.stringify(click(1))}`)
    live.end([click(1), click(2)])
    expect(live.actions).toEqual([click(1), click(2)])
  })

  it('never runs a streamed click twice when the full plan disagrees with the stream', () => {
    const live = new LivePlan()
    live.push(`{"actions":[${JSON.stringify(click(1))},${JSON.stringify(click(3))}`)
    // The full plan has an action the stream skipped: positions no longer line up.
    live.end([click(1), click(2), click(3)])
    expect(live.actions).toEqual([click(1), click(3)])
  })

  it('runs an action named by its only key while the rest is still being written', () => {
    const got: unknown[] = []
    const stream = new ActionStream((action) => got.push(action))
    stream.push('{"actions": [{"click": {"element": 65}}, {"click": 32}')
    expect(got).toMatchObject([{ type: 'click', element: 65 }, { type: 'click', element: 32 }])
  })
})
