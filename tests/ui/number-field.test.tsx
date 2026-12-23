// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NumberField } from '../../src/renderer/src/components/NumberField'
import { I18nProvider } from '../../src/renderer/src/i18n'
import '../../src/renderer/src/i18n/locales'

afterEach(() => {
  vi.useRealTimers()
  cleanup()
})

function field(props: Partial<React.ComponentProps<typeof NumberField>> = {}): { onCommit: ReturnType<typeof vi.fn>; input: HTMLInputElement } {
  const onCommit = vi.fn()
  render(
    <I18nProvider initialLocale="en">
      <NumberField label="Answer time" value={20} min={2} max={120} unit="s" onCommit={onCommit} {...props} />
    </I18nProvider>
  )
  return { onCommit, input: screen.getByRole('spinbutton', { name: 'Answer time' }) as HTMLInputElement }
}

describe('NumberField (affectUI Number Input)', () => {
  it('counts what is typed on Enter or on leaving, inside its limits', () => {
    const { onCommit, input } = field()
    fireEvent.change(input, { target: { value: '500' } })
    expect(onCommit).not.toHaveBeenCalled()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onCommit).toHaveBeenLastCalledWith(120)
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.blur(input)
    expect(onCommit).toHaveBeenCalledTimes(1)
    expect(input).toHaveValue(20)
  })

  it('a held button keeps counting and is saved once, when let go', () => {
    vi.useFakeTimers()
    const { onCommit, input } = field()
    const more = screen.getByRole('button', { name: 'More: Answer time' })
    fireEvent.pointerDown(more, { button: 0 })
    expect(input).toHaveValue(21)
    act(() => void vi.advanceTimersByTime(400 + 70 * 3))
    expect(input).toHaveValue(25)
    expect(onCommit).not.toHaveBeenCalled()
    fireEvent.pointerUp(more)
    act(() => void vi.advanceTimersByTime(1000))
    expect(onCommit.mock.calls).toEqual([[25]])
  })

  it('steps in clean decimals and stops at the end', () => {
    const { onCommit, input } = field({ value: 1.8, min: 0.5, max: 2, step: 0.1, unit: '×' })
    const more = screen.getByRole('button', { name: 'More: Answer time' })
    fireEvent.click(more)
    expect(onCommit).toHaveBeenLastCalledWith(1.9)
    fireEvent.click(more)
    expect(input).toHaveValue(2)
    expect(more).toBeDisabled()
    fireEvent.keyDown(input, { key: 'PageDown' })
    expect(input).toHaveValue(1)
  })
})
