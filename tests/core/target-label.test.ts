import { describe, expect, it } from 'vitest'
import { withTargetLabel } from '../../src/main/core/orchestrator'
import { assessAction } from '../../src/main/core/risk'

const elements = [
  { label: 'Send', x: 900, y: 950 },
  { label: 'Inbox', x: 100, y: 200 }
]

describe('clicks are checked by the control under them (Freefall gate.py)', () => {
  it('names an unlabelled click after the nearest control, so Send asks', () => {
    const action = withTargetLabel({ type: 'click', x: 905, y: 960 }, elements)
    expect(action).toEqual({ type: 'click', x: 905, y: 960, label: 'Send' })
    expect(assessAction(action).risk).toBe('risky')
  })

  it('keeps the model’s own label and ignores far controls', () => {
    expect(withTargetLabel({ type: 'click', x: 905, y: 960, label: 'Reply all' }, elements)).toMatchObject({ label: 'Reply all' })
    expect(withTargetLabel({ type: 'click', x: 500, y: 500 }, elements)).not.toHaveProperty('label')
  })

  it('a double-click on Delete is as destructive as a click', () => {
    expect(assessAction({ type: 'double-click', x: 1, y: 1, label: 'Delete' }).risk).toBe('destructive')
  })
})
