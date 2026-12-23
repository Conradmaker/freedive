// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { ApprovalRequest } from '@shared/events'
import { SessionDot } from '../../src/renderer/src/components/SessionDot'
import { I18nProvider } from '../../src/renderer/src/i18n'
import { useSidebarFold } from '../../src/renderer/src/lib/sidebar'
import { useAppStore } from '../../src/renderer/src/store/app-store'

afterEach(() => {
  cleanup()
  localStorage.clear()
  useAppStore.setState({ phase: 'idle', pendingApproval: undefined })
})

describe('the folding sidebar', () => {
  it('folds with the button or ⌘\\ and is still folded at the next start', () => {
    const first = renderHook(() => useSidebarFold())
    expect(first.result.current[0]).toBe(false)
    act(() => first.result.current[1]())
    expect(first.result.current[0]).toBe(true)
    first.unmount()
    const next = renderHook(() => useSidebarFold())
    expect(next.result.current[0]).toBe(true)
    act(() => void fireEvent.keyDown(window, { code: 'Backslash', key: '\\', metaKey: true }))
    expect(next.result.current[0]).toBe(false)
    // A plain backslash is text.
    act(() => void fireEvent.keyDown(window, { code: 'Backslash', key: '\\' }))
    expect(next.result.current[0]).toBe(false)
  })
})

describe('the session dot', () => {
  it('is blue while it runs and says in words when it waits for an answer', () => {
    const { container } = render(
      <I18nProvider initialLocale="en">
        <SessionDot />
      </I18nProvider>
    )
    expect(container).toBeEmptyDOMElement()
    act(() => useAppStore.setState({ phase: 'acting' }))
    expect(container.querySelector('.nav-live')).not.toHaveClass('is-waiting')
    act(() => useAppStore.setState({ phase: 'awaiting_approval', pendingApproval: { id: 'a' } as ApprovalRequest }))
    expect(container.querySelector('.nav-live')).toHaveClass('is-waiting')
    expect(screen.getByText('Approval needed')).toBeInTheDocument()
  })
})
