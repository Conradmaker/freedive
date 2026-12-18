// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useElapsedMs } from '../../src/renderer/src/hooks/useElapsedMs'
import { formatElapsed } from '../../src/renderer/src/lib/format'
import { useAppStore } from '../../src/renderer/src/store/app-store'

function Clock({ id }: { id: string }): React.JSX.Element {
  const elapsed = useElapsedMs()
  return <span data-testid={id}>{elapsed === undefined ? '—' : formatElapsed(elapsed)}</span>
}

describe('useElapsedMs', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    useAppStore.setState({ phase: 'idle', timeline: [], egress: undefined })
  })

  it('keeps every clock on the same second while the run goes on, then stops at the last event', () => {
    vi.useFakeTimers()
    const start = Date.now()
    useAppStore.setState({
      phase: 'acting',
      egress: undefined,
      timeline: [{ kind: 'user', id: 'u1', text: 'Send the email', at: start - 400 }] as never
    })
    render(
      <>
        <Clock id="header" />
        <Clock id="inspector" />
      </>
    )
    act(() => vi.advanceTimersByTime(700))
    expect(screen.getByTestId('header')).toHaveTextContent('0:01')
    expect(screen.getByTestId('inspector')).toHaveTextContent('0:01')

    act(() => vi.advanceTimersByTime(1000))
    expect(screen.getByTestId('header')).toHaveTextContent('0:02')
    expect(screen.getByTestId('inspector')).toHaveTextContent('0:02')

    act(() => useAppStore.setState({ phase: 'done' }))
    act(() => vi.advanceTimersByTime(5000))
    expect(screen.getByTestId('header')).toHaveTextContent(formatElapsed(400))
  })
})
