// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __setBridgeForTests } from '../../src/renderer/src/bridge'
import { I18nProvider } from '../../src/renderer/src/i18n'
import '../../src/renderer/src/i18n/locales'
import { useDailyUpdateCheck } from '../../src/renderer/src/lib/update-check'
import { useAppStore } from '../../src/renderer/src/store/app-store'

const HOUR = 60 * 60 * 1000
const wrapper = ({ children }: { children: ReactNode }): React.JSX.Element => (
  <I18nProvider initialLocale="en">{children}</I18nProvider>
)

describe('daily update check', () => {
  let result: { status: string; version?: string; url?: string }
  const invoke = vi.fn(async () => result)

  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    invoke.mockClear()
    __setBridgeForTests({ kind: 'studio', invoke, subscribe: () => () => undefined } as never)
    useAppStore.setState({ toasts: [], update: undefined })
  })
  afterEach(() => vi.useRealTimers())

  it('never asks while off', async () => {
    renderHook(() => useDailyUpdateCheck(false), { wrapper })
    await act(async () => vi.advanceTimersByTime(48 * HOUR))
    expect(invoke).not.toHaveBeenCalled()
  })

  it('asks once a day, tells only about a new version, and retries a failed check the next hour', async () => {
    result = { status: 'failed' }
    renderHook(() => useDailyUpdateCheck(true), { wrapper })
    await act(async () => vi.advanceTimersByTime(10_000))
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(useAppStore.getState().toasts).toEqual([])

    result = { status: 'available', version: '0.4.0', url: 'https://github.com/Conradmaker/freedive/releases/tag/v0.4.0' }
    await act(async () => vi.advanceTimersByTime(HOUR))
    expect(invoke).toHaveBeenCalledTimes(2)
    expect(useAppStore.getState().toasts[0]?.message).toBe('Freedive 0.4.0 is out. Get it in Settings › Advanced.')
    expect(useAppStore.getState().update).toEqual(result)

    await act(async () => vi.advanceTimersByTime(23 * HOUR))
    expect(invoke).toHaveBeenCalledTimes(2)
    await act(async () => vi.advanceTimersByTime(2 * HOUR))
    expect(invoke).toHaveBeenCalledTimes(3)
  })
})
