import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { stillWhenHidden } from '../../src/main/app/still-when-hidden'

function fakeWindow() {
  const sheets = new Set<string>()
  let made = 0
  const page = Object.assign(new EventEmitter(), {
    insertCSS: vi.fn(async () => {
      const key = `sheet-${++made}`
      sheets.add(key)
      return key
    }),
    removeInsertedCSS: vi.fn(async (key: string) => void sheets.delete(key))
  })
  const state = { visible: false, minimized: false, destroyed: false }
  const win = Object.assign(new EventEmitter(), { webContents: page, isVisible: () => state.visible, isMinimized: () => state.minimized, isDestroyed: () => state.destroyed })
  stillWhenHidden(win as unknown as Parameters<typeof stillWhenHidden>[0])
  const tell = async (event: string, change: Partial<typeof state> = {}): Promise<number> => {
    Object.assign(state, change)
    win.emit(event)
    await new Promise((resolve) => setTimeout(resolve, 0))
    return sheets.size
  }
  const load = async (): Promise<number> => {
    sheets.clear()
    page.emit('did-finish-load')
    await new Promise((resolve) => setTimeout(resolve, 0))
    return sheets.size
  }
  return { page, state, win, tell, load, sheets }
}

describe('a window nobody sees', () => {
  it('stands still until it is shown, and again once it is hidden or minimized', async () => {
    const { tell, load } = fakeWindow()
    expect(await load()).toBe(1)
    expect(await tell('show', { visible: true })).toBe(0)
    expect(await tell('hide', { visible: false })).toBe(1)
    expect(await tell('show', { visible: true })).toBe(0)
    expect(await tell('minimize', { minimized: true })).toBe(1)
    expect(await tell('restore', { minimized: false })).toBe(0)
  })

  it('ends as it is seen last when shown and hidden at once', async () => {
    const { win, state, tell, load, sheets } = fakeWindow()
    await load()
    state.visible = true
    win.emit('show')
    state.visible = false
    win.emit('hide')
    state.visible = true
    win.emit('show')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(sheets.size).toBe(0)
    expect(await tell('hide', { visible: false })).toBe(1)
    expect(await tell('hide')).toBe(1)
  })

  it('holds a page that was loaded again', async () => {
    const { load, tell } = fakeWindow()
    await load()
    expect(await load()).toBe(1)
    expect(await tell('show', { visible: true })).toBe(0)
  })
})
