// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BridgeEvent } from '@shared/bridge'
import type { RunRecord } from '@shared/runs'
import { __setBridgeForTests } from '../../src/renderer/src/bridge'
import { I18nProvider } from '../../src/renderer/src/i18n'
import '../../src/renderer/src/i18n/locales'
import { recentRequests } from '../../src/renderer/src/lib/recall'
import { ActivityScreen } from '../../src/renderer/src/screens/ActivityScreen'
import { useAppStore } from '../../src/renderer/src/store/app-store'

const HOUR = 3_600_000
const run = (id: string, rest: Partial<RunRecord>): RunRecord => ({
  id, at: Date.now() - 1000, ms: 4000, request: id, end: 'verified', allowed: 0, refused: 0, apps: [], steps: [], ...rest
})
let runs: RunRecord[] = []
const invoke = vi.fn(async (channel: string, ...args: unknown[]) => (channel === 'runs.list' ? runs : channel === 'apps.icon' ? (args[0] === 'Mail' ? 'data:image/png;base64,AA==' : null) : undefined))
let send: (event: BridgeEvent) => void = () => undefined

beforeEach(() => {
  invoke.mockClear()
  __setBridgeForTests({ kind: 'electron', invoke, onEvent: (listener: typeof send) => ((send = listener), () => undefined) } as never)
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  __setBridgeForTests(undefined)
})

const show = async (locale: 'en' | 'ko' = 'en') => {
  render(<I18nProvider initialLocale={locale}><ActivityScreen /></I18nProvider>)
  await act(async () => undefined)
}

describe('Activity', () => {
  it('says that there is nothing yet, without filters to nothing', async () => {
    runs = []
    await show()
    expect(screen.getByText('Nothing here yet')).toBeInTheDocument()
    expect(screen.queryByTestId('runs-all')).toBeNull()
  })

  it('shows an app by its own icon or its first letter, and older days by date', async () => {
    runs = [run('a', { apps: ['Mail', 'Ledger'] }), run('b', { apps: ['Ledger'], at: Date.now() - 9 * 24 * HOUR })]
    await show()
    const [first, second] = screen.getAllByTestId('run-row')
    expect(first!.querySelector('.run-app img')).toHaveAttribute('src', 'data:image/png;base64,AA==')
    expect(second!.querySelector('.run-app')).toHaveTextContent('L')
    expect(screen.getAllByRole('heading', { level: 2 })[1]!.textContent).toMatch(/day, \w+ \d/)
  })

  it('tells why it failed in your language, who said no, and leads to When to ask', async () => {
    runs = [run('메일 보내 줘', { end: 'failed', error: 'provider-timeout', allowed: 2, refused: 1, steps: [{ action: { type: 'type', text: '' }, chars: 7 }, { action: { type: 'click', x: 0, y: 0, label: '삭제' }, missed: true }] })]
    await show('ko')
    fireEvent.click(screen.getByTestId('runs-missed'))
    fireEvent.click(within(screen.getByTestId('run-row')).getAllByRole('button')[0]!)
    const details = screen.getByTestId('run-details')
    expect(details).toHaveTextContent('문자 7개 입력')
    expect(details).toHaveTextContent('2단계 허용 · 1단계 거부')
    expect(details.querySelector('.run-result')!.textContent).not.toMatch(/provider|^$/)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByTestId('run-details')).toBeNull()
    fireEvent.click(within(screen.getByTestId('run-row')).getAllByRole('button')[0]!)
    fireEvent.click(screen.getByText('언제 물을지'))
    expect(useAppStore.getState().screen).toBe('settings')
  })

  it('leaves dictated sentences out of the recent requests', async () => {
    invoke.mockImplementation(async (channel: string) => (channel === 'runs.list' ? runs : undefined))
    useAppStore.setState({ initialized: false })
    await act(async () => void (await useAppStore.getState().init().catch(() => undefined)))
    const say = (text: string): void => send({ type: 'transcript', sessionId: 's', role: 'user', text, final: true, at: 1 })
    act(() => {
      say('open notes')
      send({ type: 'dictation', sessionId: 's', on: true, at: 2 })
      say('dear diary, this is private')
      send({ type: 'dictation', sessionId: 's', on: false, at: 3 })
      say('save the note')
    })
    expect(recentRequests()).toEqual(['save the note', 'open notes'])
  })
})
