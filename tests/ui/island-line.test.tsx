// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSteadyLine, type Line } from '../../src/renderer/src/components/island/Line'

const step = (n: number, busy = true): Line => ({ id: `step:${n}`, text: `Step ${n}`, mark: 'click', busy })
const thinking = (after?: Line): Line => ({ id: 'thinking', text: 'Thinking…', busy: true, ...(after ? { after } : {}) })

describe('the folded island’s line', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  const run = (first: Line, seen = true) => {
    const hook = renderHook(({ line, on }: { line: Line; on: boolean }) => useSteadyLine(line, on), { initialProps: { line: first, on: seen } })
    return {
      says: () => hook.result.current.text,
      next: (line: Line, on = true) => hook.rerender({ line, on }),
      wait: (ms: number) => act(() => void vi.advanceTimersByTime(ms))
    }
  }

  it('shows each step long enough to read, then the newest one', () => {
    const island = run(step(1))
    island.wait(1000)
    island.next(step(2))
    expect(island.says()).toBe('Step 2')
    island.wait(100)
    island.next(step(3))
    island.wait(100)
    island.next(step(4))
    expect(island.says()).toBe('Step 2')
    island.wait(300)
    expect(island.says()).toBe('Step 4')
  })

  it('stays on the last step through a short gap, and says it is thinking only after a longer one', () => {
    const island = run(step(1))
    island.wait(1000)
    island.next(step(2))
    island.next(thinking(step(2, false)))
    island.wait(600)
    expect(island.says()).toBe('Step 2')
    island.next(step(3))
    expect(island.says()).toBe('Step 3')
    island.next(thinking(step(3, false)))
    island.wait(950)
    expect(island.says()).toBe('Thinking…')
  })

  it('shows the last of a few very quick steps before it says it is thinking', () => {
    const island = run({ id: 'ask', text: 'Open the report' })
    island.next(step(1))
    island.next(step(2))
    island.next(step(3))
    island.next(thinking(step(3, false)))
    island.wait(430)
    expect(island.says()).toBe('Step 3')
    island.wait(950)
    expect(island.says()).toBe('Thinking…')
  })

  it('starts with what is true when the card folds, not with what was true before', () => {
    const island = run(thinking(), false)
    island.next({ id: 'ask', text: 'Open the report' }, true)
    expect(island.says()).toBe('Open the report')
  })

  it('changes your words in place while you speak', () => {
    const island = run({ id: 'ask', text: 'open' })
    island.next({ id: 'ask', text: 'open the report' })
    expect(island.says()).toBe('open the report')
  })
})
