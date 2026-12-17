import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import { ActionStream } from '../../src/main/core/action-stream'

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

  it('skips invalid actions and stops at the end of the array', () => {
    const [seen] = feed(['{"actions":[{"type":"warp"},{"type":"wait","ms":10}],"extra":[{"type":"click","x":1,"y":1}]}'])
    expect(seen).toEqual([{ type: 'wait', ms: 10 }])
  })
})
