import { describe, expect, it } from 'vitest'
import { describeAction } from '../../src/renderer/src/lib/format'

describe('annotate labels', () => {
  it('names what is pointed at, never the raw shape', () => {
    expect(describeAction({ type: 'annotate', annotation: { kind: 'label', x: 1, y: 1, text: 'Save' } })).toBe(
      'Point out “Save”'
    )
    expect(describeAction({ type: 'annotate', annotation: { kind: 'circle', x: 1, y: 1, radius: 20 } })).toBe(
      'Point out on screen'
    )
  })
})
