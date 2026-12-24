// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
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
  let result: { status: string; version?: string; url?: string; installable?: boolean }
  const invoke = vi.fn(async (_command: string) => result)

  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    invoke.mockClear()
    __setBridgeForTests({ kind: 'studio', invoke, subscribe: () => () => undefined } as never)
    useAppStore.setState({ toasts: [], update: undefined, screen: 'session' })
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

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

  it('fetches the new version too where that is on and this copy can, and speaks once it is ready', async () => {
    result = { status: 'available', version: '0.4.0', url: 'https://github.com/Conradmaker/freedive/releases/tag/v0.4.0', installable: true }
    renderHook(() => useDailyUpdateCheck(true, true), { wrapper })
    await act(async () => vi.advanceTimersByTime(10_000))
    expect(invoke.mock.calls).toEqual([['updates.check'], ['updates.download']])
    expect(useAppStore.getState().toasts).toEqual([])
    act(() => useAppStore.setState({ update: { status: 'ready', version: '0.4.0', url: '' } }))
    expect(useAppStore.getState().toasts.map((toast) => toast.message)).toEqual(['Freedive 0.4.0 is ready. It installs when you quit.'])
  })

  it('leaves the restart button free: no notice over the Settings row that says the same', async () => {
    renderHook(() => useDailyUpdateCheck(false), { wrapper })
    act(() => useAppStore.setState({ screen: 'settings', update: { status: 'ready', version: '0.4.0', url: '' } }))
    act(() => useAppStore.setState({ screen: 'session' }))
    expect(useAppStore.getState().toasts).toEqual([])
  })
})
