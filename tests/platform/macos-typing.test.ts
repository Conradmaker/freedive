import { describe, expect, it, vi } from 'vitest'

const { MacOsDriver } = await import('../../src/main/platform/macos')

describe('macOS input', () => {
  it('types without the modifier keys held at the moment, so ⌘ still down never turns text into ⌘A, Return into ⌘Return or a click into ⌘-click', async () => {
    const flags: Array<[unknown, number]> = []
    const posted: unknown[] = []
    let next = 0
    const native = {
      source: 'hid',
      CGEventCreateMouseEvent: vi.fn(() => ({ id: next++ })),
      CGEventSetIntegerValueField: vi.fn(),
      CGEventCreateKeyboardEvent: vi.fn(() => ({ id: next++ })),
      CGEventKeyboardSetUnicodeString: vi.fn(),
      CGEventSetFlags: vi.fn((event: unknown, value: number) => flags.push([event, value])),
      CGEventPost: vi.fn((_tap: number, event: unknown) => posted.push(event)),
      CFRelease: vi.fn()
    }
    const driver = new MacOsDriver()
    ;(driver as unknown as { native: typeof native }).native = native
    const signal = new AbortController().signal
    const run = driver as unknown as {
      typeUnicode: (t: string, s: AbortSignal) => Promise<void>
      pressCombo: (k: string[], s: AbortSignal) => Promise<void>
      postMouse: (type: number, point: { x: number; y: number }) => Promise<void>
    }
    // Line breaks and a plain Return are key presses (⌘Return sends); a click would be a ⌘-click.
    await run.typeUnicode('hi\nthere', signal)
    await run.pressCombo(['Return'], signal)
    await run.postMouse(1, { x: 5, y: 5 })
    expect(posted.length).toBeGreaterThan(0)
    for (const event of posted) expect(flags).toContainEqual([event, 0])
  })

  it('lets go of each modifier without its own flag, or macOS keeps it held after the shortcut', async () => {
    const sent: Array<{ keycode: number; down: boolean; flags: number }> = []
    const native = {
      source: 'hid',
      CGEventCreateKeyboardEvent: vi.fn((_source: unknown, keycode: number, down: boolean) => ({ keycode, down, flags: -1 })),
      CGEventSetFlags: vi.fn((event: { flags: number }, value: number) => (event.flags = value)),
      CGEventPost: vi.fn((_tap: number, event: { keycode: number; down: boolean; flags: number }) => sent.push(event)),
      CFRelease: vi.fn()
    }
    const driver = new MacOsDriver()
    ;(driver as unknown as { native: typeof native }).native = native
    const run = driver as unknown as { pressCombo: (k: string[], s: AbortSignal) => Promise<void> }
    await run.pressCombo(['cmd', 'shift', 't'], new AbortController().signal)
    const [cmd, shift] = [0x100000, 0x20000]
    const modifiers = sent.filter((event) => event.keycode === 55 || event.keycode === 56)
    expect(modifiers.filter((event) => event.down).every((event) => event.flags === (cmd | shift))).toBe(true)
    expect(modifiers.filter((event) => !event.down)).toEqual([
      { keycode: 55, down: false, flags: shift },
      { keycode: 56, down: false, flags: 0 }
    ])
  })

  it('holds ⌘ round a ⌘-click and lets go of it after, or the next step takes it for the user holding it (TASK-72)', async () => {
    const sent: Array<{ type?: number; keycode?: number; down?: boolean; flags: number }> = []
    const native = {
      source: 'hid',
      CGEventCreateMouseEvent: vi.fn((_source: unknown, type: number) => ({ type, flags: -1 })),
      CGEventCreateKeyboardEvent: vi.fn((_source: unknown, keycode: number, down: boolean) => ({ keycode, down, flags: -1 })),
      CGEventSetIntegerValueField: vi.fn(),
      CGEventSetFlags: vi.fn((event: { flags: number }, value: number) => (event.flags = value)),
      CGEventPost: vi.fn((_tap: number, event: { flags: number }) => sent.push(event)),
      CFRelease: vi.fn()
    }
    const driver = new MacOsDriver()
    ;(driver as unknown as { native: typeof native }).native = native
    const run = driver as unknown as { holding: (m: string[] | undefined, r: () => Promise<boolean>) => Promise<boolean>; postMouse: (type: number, p: { x: number; y: number }, b: number, f: number) => Promise<void> }
    const cmd = 0x100000
    await run.holding(['command'], async () => (await run.postMouse(1, { x: 1, y: 1 }, 0, cmd), true))
    expect(sent).toEqual([{ keycode: 55, down: true, flags: cmd }, { type: 1, flags: cmd }, { keycode: 55, down: false, flags: 0 }])
    sent.length = 0
    await expect(run.holding(['cmd', 'shift'], async () => Promise.reject(new Error('gone')))).rejects.toThrow('gone')
    expect(sent.at(-1)).toMatchObject({ down: false, flags: 0 })
    sent.length = 0
    await run.holding(undefined, async () => true)
    expect(sent).toEqual([])
  })
})
