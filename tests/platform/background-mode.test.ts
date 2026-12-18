import { describe, expect, it, vi } from 'vitest'

let reply = ''
vi.mock('node:child_process', () => ({
  spawn: vi.fn(),
  execFile: vi.fn((_cmd: string, _args: string[], _opts: unknown, cb: (e: Error | null, out: string) => void) => cb(null, reply))
}))

const { MacOsDriver, pickFrontWindow } = await import('../../src/main/platform/macos')

const window = (owner: string, id: number, layer = 0, width = 800) => ({
  kCGWindowOwnerName: owner,
  kCGWindowOwnerPID: id * 10,
  kCGWindowNumber: id,
  kCGWindowLayer: layer,
  kCGWindowBounds: { X: 10, Y: 20, Width: width, Height: 600 }
})

describe('background mode (macOS)', () => {
  it('locks the first normal window in front that is not Freedive', () => {
    expect(pickFrontWindow([window('Dock', 1, 20), window('Freedive', 2), window('Tiny', 3, 0, 20), window('Mail', 4), window('Notes', 5)])).toEqual({
      pid: 40,
      windowId: 4,
      name: 'Mail',
      bounds: { x: 10, y: 20, width: 800, height: 600 }
    })
    expect(pickFrontWindow([window('Freedive', 2)])).toBeNull()
  })

  it('answers for the locked app until it is let go', async () => {
    const driver = new MacOsDriver()
    reply = JSON.stringify([window('Mail', 4)])
    await driver.lockTarget(true)
    expect(driver.backgroundTarget()?.windowId).toBe(4)
    expect(driver.activeApp()).toEqual({ name: 'Mail' })
    expect(driver.appBehindFreedive()).toBe('Mail')
    expect(driver.frontWindowBounds()).toEqual({ x: 10, y: 20, width: 800, height: 600 })
    expect(driver.visibleElements({ x: 0, y: 0, width: 1440, height: 900 })).toBeNull()
    await driver.lockTarget(false)
    expect(driver.backgroundTarget()).toBeNull()
  })
})
