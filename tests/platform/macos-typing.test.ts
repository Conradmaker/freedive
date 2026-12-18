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
})
