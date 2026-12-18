// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Toasts } from '../../src/renderer/src/App'
import { I18nProvider } from '../../src/renderer/src/i18n'
import '../../src/renderer/src/i18n/locales'
import { useAppStore } from '../../src/renderer/src/store/app-store'

describe('toasts', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    useAppStore.setState({ toasts: [] })
  })

  it('fade out before they go, whether dismissed or timed out', () => {
    vi.useFakeTimers()
    useAppStore.getState().pushToast('Copied', 'success')
    const [toast] = useAppStore.getState().toasts
    useAppStore.getState().dismissToast(toast!.id)
    // Still there, on its way out, so the fade can play.
    expect(useAppStore.getState().toasts).toEqual([{ ...toast, leaving: true }])
    vi.advanceTimersByTime(180)
    expect(useAppStore.getState().toasts).toEqual([])

    useAppStore.getState().pushToast('Saved')
    vi.advanceTimersByTime(4200)
    expect(useAppStore.getState().toasts[0]?.leaving).toBe(true)
    vi.advanceTimersByTime(180)
    expect(useAppStore.getState().toasts).toEqual([])
  })

  it('an error interrupts, the rest wait their turn, and each close button says which one it closes', () => {
    render(
      <I18nProvider initialLocale="en">
        <Toasts />
      </I18nProvider>
    )
    act(() => {
      useAppStore.getState().pushToast('Model saved', 'success')
      useAppStore.getState().pushToast('Microphone unavailable', 'error')
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Microphone unavailable')
    expect(screen.getByRole('status')).toHaveTextContent('Model saved')
    expect(screen.getByRole('button', { name: 'Dismiss: Model saved' })).toHaveAttribute('title', 'Dismiss notification')
    expect(screen.getByRole('button', { name: 'Dismiss: Microphone unavailable' })).toBeInTheDocument()
  })
})
