// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DoneCard } from '../../src/renderer/src/components/session/DoneCard'
import { I18nProvider } from '../../src/renderer/src/i18n'
import { useAppStore } from '../../src/renderer/src/store/app-store'

const card = (elapsedMs: number) =>
  render(
    <I18nProvider initialLocale="en">
      <DoneCard text="Scrolled down." elapsedMs={elapsedMs} />
    </I18nProvider>
  )

afterEach(cleanup)

describe('done card run time', () => {
  it('hides a sub-second time and shows a real one', () => {
    card(400)
    expect(screen.queryByText('0:00')).toBeNull()
    cleanup()
    card(65_000)
    expect(screen.getByText('1:05')).toBeInTheDocument()
  })
})

describe('done answer (affectUI AI Chat / Agents)', () => {
  it('answers in the thread with a quiet bar: copy, run again (affectUI Message Actions)', async () => {
    const sendText = vi.fn(async () => true)
    useAppStore.setState({ sendText } as never)
    const writeText = vi.fn(async () => undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    render(
      <I18nProvider initialLocale="en">
        <DoneCard text="Scrolled down." verification="verified" instruction="scroll down" />
      </I18nProvider>
    )
    expect(screen.getByTestId('done-card')).toHaveAttribute('data-verification', 'verified')
    expect(screen.getByTestId('completion-summary')).toHaveTextContent('Scrolled down.')
    fireEvent.click(screen.getByRole('button', { name: 'Run again' }))
    expect(sendText).toHaveBeenCalledWith('scroll down')
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    expect(writeText).toHaveBeenCalledWith('Scrolled down.')
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
  })
})

describe('read aloud (affectUI Message Actions)', () => {
  it('reads the answer, turns into an equalizer while it speaks and stops on a second press', () => {
    const readAloud = vi.fn()
    useAppStore.setState({ readAloud, speaking: undefined } as never)
    const view = render(
      <I18nProvider initialLocale="en">
        <DoneCard text="Scrolled down." verification="verified" />
      </I18nProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Read aloud' }))
    expect(readAloud).toHaveBeenCalledWith('Scrolled down.')

    // Only the answer being spoken lights up.
    act(() => useAppStore.setState({ speaking: 'Something else.' } as never))
    expect(screen.getByRole('button', { name: 'Read aloud' })).toHaveAttribute('aria-pressed', 'false')
    act(() => useAppStore.setState({ speaking: 'Scrolled down.' } as never))
    const stop = screen.getByRole('button', { name: 'Stop reading' })
    expect(stop).toHaveAttribute('aria-pressed', 'true')
    expect(view.container.querySelector('.mac-eq')).toHaveAttribute('data-on')
    useAppStore.setState({ speaking: undefined } as never)
  })
})

describe('an instant command (no words of its own)', () => {
  it('shows only the verdict, not a "Completed" that a rehearsal would contradict, and reads that verdict', () => {
    const readAloud = vi.fn()
    useAppStore.setState({ readAloud, speaking: undefined } as never)
    render(
      <I18nProvider initialLocale="en">
        <DoneCard text="" verification="rehearsed" />
      </I18nProvider>
    )
    expect(screen.queryByTestId('completion-summary')).toBeNull()
    expect(screen.queryByText('Completed')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Read aloud' }))
    expect(readAloud).toHaveBeenCalledWith('Rehearsed. Nothing was done on screen.')
  })
})

describe('a rehearsal', () => {
  it("doesn't repeat the model's claim of what it did, which never happened on screen", () => {
    render(
      <I18nProvider initialLocale="en">
        <DoneCard text="Reply drafted and sent." verification="rehearsed" />
      </I18nProvider>
    )
    expect(screen.getByText('Rehearsed. Nothing was done on screen.')).toBeInTheDocument()
    expect(screen.queryByText('Reply drafted and sent.')).toBeNull()
  })
})

describe('a run that ends on a question', () => {
  it('offers no Run again: the question wants an answer, not the same request', () => {
    render(
      <I18nProvider initialLocale="en">
        <DoneCard text="Which account should I send it from?" verification="asked" instruction="send the email" />
      </I18nProvider>
    )
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Run again' })).toBeNull()
  })
})
