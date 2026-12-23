// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { forgetRequests, recentRequests, rememberRequest, rememberSpoken, reuseRequest, takeReused, useRecentRequests } from '../../src/renderer/src/lib/recall'

function List(): React.JSX.Element {
  return <p data-testid="list">{useRecentRequests().join('|')}</p>
}

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('recent requests in the sidebar', () => {
  it('follows what is asked and what is cleared, without a reload', () => {
    render(<List />)
    expect(screen.getByTestId('list')).toBeEmptyDOMElement()
    act(() => rememberRequest('open notes'))
    act(() => rememberRequest('scroll down'))
    act(() => rememberRequest('open notes'))
    expect(screen.getByTestId('list')).toHaveTextContent('open notes|scroll down')
    act(() => forgetRequests())
    expect(screen.getByTestId('list')).toBeEmptyDOMElement()
  })

  it('keeps what was said, but not an answer', () => {
    for (const said of ['네', 'yes', 'Stop.', '메일 보내 줘', ' open the calendar ']) rememberSpoken(said)
    expect(recentRequests()).toEqual(['open the calendar', '메일 보내 줘'])
  })

  it('follows the panel, which is another window', () => {
    render(<List />)
    localStorage.setItem('freedive.recentRequests', JSON.stringify(['from the panel']))
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'freedive.recentRequests' })))
    expect(screen.getByTestId('list')).toHaveTextContent('from the panel')
  })

  it('hands a picked one to the box once, also when the box comes up later', () => {
    const take = vi.fn()
    reuseRequest('open notes')
    const stop = takeReused(take)
    expect(take.mock.calls).toEqual([['open notes']])
    reuseRequest('scroll down')
    expect(take).toHaveBeenLastCalledWith('scroll down')
    stop()
    takeReused(take)()
    expect(take).toHaveBeenCalledTimes(2)
  })
})
