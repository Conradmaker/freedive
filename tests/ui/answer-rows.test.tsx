// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AnswerRows } from '../../src/renderer/src/components/session/AnswerRows'
import { useAppStore } from '../../src/renderer/src/store/app-store'

const before = useAppStore.getState().sendText
afterEach(() => {
  cleanup()
  useAppStore.setState({ sendText: before })
})

describe('answers to pick from', () => {
  it('sends the one clicked, or the one whose number is pressed outside a field', () => {
    const sendText = vi.fn(async () => {})
    useAppStore.setState({ sendText } as never)
    render(<><input aria-label="box" /><AnswerRows options={['Work account', 'Personal account']} /></>)
    fireEvent.click(screen.getByRole('button', { name: 'Personal account' }))
    fireEvent.keyDown(window, { key: '1' })
    for (const key of ['3', '0', 'a']) fireEvent.keyDown(window, { key })
    fireEvent.keyDown(window, { key: '2', metaKey: true })
    fireEvent.keyDown(screen.getByRole('textbox'), { key: '2' })
    expect(sendText.mock.calls).toEqual([['Personal account'], ['Work account']])
  })
})
