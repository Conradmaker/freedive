import { afterEach, describe, expect, it, vi } from 'vitest'
import { pressedKeys } from '../../src/renderer/src/lib/hotkey'
import * as format from '../../src/renderer/src/lib/format'

const press = (code: string, held: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}) =>
  pressedKeys({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...held })

describe('a pressed shortcut', () => {
  afterEach(() => vi.restoreAllMocks())

  it('reads the key by its place, in the order Electron takes', () => {
    vi.spyOn(format, 'isMac').mockReturnValue(true)
    expect(press('Space', { ctrlKey: true }).hotkey).toBe('Control+Space')
    expect(press('KeyK', { metaKey: true, shiftKey: true }).hotkey).toBe('Shift+Command+K')
    expect(press('F5').hotkey).toBe('F5')
    expect(press('ShiftLeft', { shiftKey: true })).toEqual({ held: ['Shift'] })
  })

  it('refuses keys that type text and those every app needs', () => {
    vi.spyOn(format, 'isMac').mockReturnValue(true)
    expect(press('KeyA').refused).toBe('needs-modifier')
    expect(press('KeyA', { shiftKey: true }).refused).toBe('needs-modifier')
    expect(press('KeyC', { metaKey: true }).refused).toBe('reserved')
    expect(press('Space', { metaKey: true }).refused).toBe('reserved')
    expect(press('KeyC', { ctrlKey: true, altKey: true }).hotkey).toBe('Control+Alt+C')
  })
})
