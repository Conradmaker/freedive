// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { appsVisited, foldRepeats, ThinkingSteps } from '../../src/renderer/src/components/session/ThinkingSteps'
import { I18nProvider } from '../../src/renderer/src/i18n'
import '../../src/renderer/src/i18n/locales'
import { useAppStore } from '../../src/renderer/src/store/app-store'

const steps = (count: number, lastStatus: string) =>
  Array.from({ length: count }, (_, i) => ({
    kind: 'action',
    id: `a${i}`,
    actionId: `a${i}`,
    action: { type: 'key', keys: [`F${i + 1}`] },
    status: i === count - 1 ? lastStatus : 'done',
    at: i
  })) as never

const group = (items: never, locale = 'en') =>
  render(
    <I18nProvider initialLocale={locale as never}>
      <ThinkingSteps items={items} />
    </I18nProvider>
  )

afterEach(() => {
  cleanup()
  useAppStore.setState({ phase: 'idle' })
})

describe('the folded line of a finished run', () => {
  const open = (app: string, status = 'done') => ({ kind: 'action', id: app + status, actionId: app, action: { type: 'open-app', app }, status, at: 0 })

  it('says which apps it went to, each once, in order', () => {
    expect(appsVisited([open('Ledger'), open('Mail'), open('Ledger')] as never)).toBe('Ledger, Mail')
    expect(appsVisited([open('A'), open('B'), open('C'), open('D'), open('E')] as never)).toBe('A, B, C +2')
    expect(appsVisited([open('Ledger', 'error')] as never)).toBeUndefined()
  })

  it('shows them only once the run is over', () => {
    group([open('Ledger'), open('Mail', 'executing')] as never)
    expect(screen.queryByTestId('steps-apps')).toBeNull()
    cleanup()
    group([open('Ledger'), open('Mail')] as never)
    expect(screen.getByTestId('steps-apps')).toHaveTextContent('Ledger, Mail')
  })
})

describe('one key pressed again and again (TASK-92)', () => {
  const pressed = (id: number, keys: string[], more: object = {}) => ({ kind: 'action', id: `k${id}`, actionId: `k${id}`, action: { type: 'key', keys }, status: 'done', at: id, ...more })
  it('is one step with its count, and names what belongs to the computer', () => {
    group([...Array.from({ length: 6 }, (_, i) => pressed(i, ['shift', '.'])), pressed(7, ['volume-down:2']), pressed(8, ['mute'])] as never, 'ko')
    const cards = screen.getAllByTestId('action-card').map((card) => card.textContent)
    expect(cards).toHaveLength(3)
    expect(cards[0]).toMatch(/×6$/)
    expect(cards.slice(1)).toEqual(['소리 줄이기', '음소거'])
  })
  it('stays apart where something went wrong, was asked about, or another key came between', () => {
    expect(foldRepeats([pressed(1, ['j']), pressed(2, ['j'], { status: 'error' }), pressed(3, ['j'])] as never)).toHaveLength(3)
    expect(foldRepeats([pressed(1, ['j']), pressed(2, ['j'], { approval: { allow: true } })] as never)).toHaveLength(2)
    expect(foldRepeats([pressed(1, ['j']), pressed(2, ['k']), pressed(3, ['j'])] as never)).toHaveLength(3)
    expect(foldRepeats([{ ...pressed(1, []), action: { type: 'click', x: 1, y: 1 } }, { ...pressed(2, []), action: { type: 'click', x: 1, y: 1 } }] as never)).toHaveLength(2)
  })
})

describe('thinking steps while running', () => {
  it('keeps the latest three steps in view and folds the rest', () => {
    group(steps(7, 'executing'))
    expect(screen.getAllByTestId('action-card')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: '4 earlier steps' }))
    expect(screen.getAllByTestId('action-card')).toHaveLength(7)
  })

  it('says paused and stops the motion while you have the controls', () => {
    useAppStore.setState({ phase: 'paused' })
    group(steps(2, 'executing'))
    const title = screen.getByText('Paused')
    expect(title).not.toHaveClass('shimmer')
    expect(screen.getByTestId('action-group')).toHaveAttribute('data-running', 'true')
  })

  it('says it is waiting for you, without the working motion, while a step needs your OK', () => {
    group(steps(2, 'awaiting-approval'))
    const title = screen.getByText('Waiting at step 2', { selector: '.think-title span' })
    expect(title).not.toHaveClass('shimmer')
    expect(document.querySelector('.work-mark')).not.toHaveAttribute('data-working')
    expect(document.querySelector('.work-mark')).toHaveAttribute('data-held')
  })

  it('shows every step once the turn is over', () => {
    group(steps(7, 'done'))
    expect(screen.queryByText(/earlier steps/)).toBeNull()
    expect(screen.getAllByTestId('action-card')).toHaveLength(7)
  })
})

describe('thinking steps once the turn is over (affectUI Thinking State)', () => {
  const at = (times: number[], status: string) =>
    times.map((time, i) => ({ kind: 'action', id: `t${i}`, actionId: `t${i}`, action: { type: 'key', keys: [`F${i + 1}`] }, status, at: time })) as never

  it('folds to one line with the count and the time, and opens on click', () => {
    group(at([0, 1500, 65_000], 'done'))
    const head = screen.getByRole('button', { name: /3 steps/ })
    expect(head).toHaveAttribute('aria-expanded', 'false')
    expect(head).toHaveTextContent('1:05')
    fireEvent.click(head)
    expect(head).toHaveAttribute('aria-expanded', 'true')
  })

  it('stays open and names a step that failed', () => {
    group(at([0, 10], 'error'))
    expect(screen.getByRole('button', { name: /2 not done/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByTestId('action-card')[0]).toHaveTextContent('Failed')
  })

  it('folds steps you cut off: they did not fail, they never ran', () => {
    const cut = [
      { kind: 'action', id: 'a', actionId: 'a', action: { type: 'key', keys: ['F1'] }, status: 'done', at: 0 },
      { kind: 'action', id: 'b', actionId: 'b', action: { type: 'key', keys: ['F2'] }, status: 'skipped', detail: 'cut-short', at: 10 }
    ] as never
    group(cut)
    const head = screen.getByRole('button', { name: /2 steps/ })
    expect(head).toHaveAttribute('aria-expanded', 'false')
    expect(head).not.toHaveTextContent('not done')
    fireEvent.click(head)
    const step = screen.getAllByTestId('action-card')[1]!
    expect(step).toHaveAttribute('data-cut', 'true')
    expect(step).toHaveTextContent('Not run')
    expect(step).not.toHaveTextContent('cut-short')
  })

  it('times the steps from when you asked, the way the header does, not from the first step', () => {
    const items = (steps(2, 'done') as unknown as { at: number }[]).map((item, i) => ({ ...item, at: 10_000 + i * 2_000 }))
    render(
      <I18nProvider initialLocale="en">
        <ThinkingSteps items={items as never} since={5_000} />
      </I18nProvider>
    )
    // Asked at 5 s, last step at 12 s: 7 s, thinking included.
    expect(screen.getByTestId('action-group')).toHaveTextContent('0:07')
  })

  it('says engine notes in your language and keeps untranslated ones to failures', () => {
    const items = [
      { kind: 'action', id: 'a', actionId: 'a', action: { type: 'click', x: 1, y: 1 }, status: 'planned', detail: 'Safe action', at: 0 },
      { kind: 'action', id: 'b', actionId: 'b', action: { type: 'type', text: 'hi' }, status: 'skipped', detail: 'Denied by user', at: 10 },
      { kind: 'action', id: 'c', actionId: 'c', action: { type: 'scroll', direction: 'down', amount: 3 }, status: 'error', detail: 'xdotool exited with 1', at: 20 }
    ] as never
    group(items, 'ko') // a run with a failure opens on its own
    const [planned, denied, failed] = screen.getAllByTestId('action-card')
    expect(planned).not.toHaveTextContent('Safe action')
    expect(denied).toHaveTextContent('거부됨')
    expect(denied).not.toHaveTextContent('Denied by user')
    expect(failed).toHaveTextContent('xdotool exited with 1')
  })

  it('says why a step was skipped in plain words, not the engine’s code', () => {
    const items = [
      { kind: 'action', id: 'a', actionId: 'a', action: { type: 'click', x: 1, y: 1 }, status: 'skipped', detail: 'own-ui', at: 0 },
      { kind: 'action', id: 'b', actionId: 'b', action: { type: 'open-app', app: 'Figma' }, status: 'skipped', detail: 'app-not-found', at: 10 },
      { kind: 'action', id: 'c', actionId: 'c', action: { type: 'key', keys: ['enter'] }, status: 'error', detail: 'Action failed', at: 20 }
    ] as never
    group(items, 'ko')
    const [own, app, failed] = screen.getAllByTestId('action-card')
    expect(own).toHaveTextContent('Freedive는 자기 창을 누르지 않습니다.')
    expect(own).not.toHaveTextContent('own-ui')
    expect(app).toHaveTextContent('설치되지 않은 앱입니다.')
    expect(failed).toHaveTextContent('이 단계가 실패했습니다.')
  })

  it('says a step you stopped mid-way was stopped, and keeps driver notes off finished steps', () => {
    const items = [
      { kind: 'action', id: 'a', actionId: 'a', action: { type: 'open-app', app: 'Safari' }, status: 'done', detail: 'Opened: Safari', at: 0 },
      { kind: 'action', id: 'b', actionId: 'b', action: { type: 'type', text: 'hello' }, status: 'skipped', detail: 'interrupted', at: 10 }
    ] as never
    group(items)
    fireEvent.click(screen.getByRole('button', { name: /2 steps/ }))
    const [opened, typed] = screen.getAllByTestId('action-card')
    expect(opened).not.toHaveTextContent('Opened: Safari')
    expect(typed).toHaveTextContent('Stopped')
    expect(screen.getByRole('button', { name: /2 steps/ })).not.toHaveTextContent('not done')
  })
})
