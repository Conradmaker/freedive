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

  it('knows itself by its process: another app called "Electron" is worked in, not the one behind it', async () => {
    const own = { ...window('Electron', 2), kCGWindowOwnerPID: process.pid }
    expect(pickFrontWindow([own, window('Electron', 3), window('Mail', 4)])?.windowId).toBe(3)
    const inFront = async (name: string, pid: number) => {
      const active = vi.fn(async () => ({ app: { name, pid, title: 'Orders', bounds: { x: 1, y: 2, width: 300, height: 200 } }, secure: false, focused: null }))
      const driver = new MacOsDriver({ available: true, active } as never)
      return { app: await driver.refreshActiveApp(), behind: driver.appBehindFreedive(), at: driver.frontWindowBounds() }
    }
    expect(await inFront('Electron', 77)).toEqual({ app: { name: 'Electron', title: 'Orders' }, behind: 'Electron', at: { x: 1, y: 2, width: 300, height: 200 } })
    const self = await inFront('Electron', process.pid)
    expect([self.app?.name, self.behind]).toEqual(['Freedive', null])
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

  it('offers and runs the menu commands of the locked app only', async () => {
    let from = { pid: 70, name: 'Notes' }
    const pressMenu = vi.fn(async () => ({ ok: true }))
    const driver = new MacOsDriver(null, { menuClient: { available: true, menu: async () => ({ ok: true, app: from, items: [{ path: ['File', 'Close'] }] }), pressMenu, close: vi.fn() } as never })
    await driver.refreshMenu()
    reply = JSON.stringify([window('Pages', 4)])
    await driver.lockTarget(true)
    expect(driver.menuCommands()).toBeNull()
    // A read that was under way when the app was locked.
    await driver.refreshMenu()
    expect(driver.menuCommands()).toBeNull()
    expect(await driver.pressMenu(['File', 'Close'])).toMatchObject({ ok: false })
    expect(pressMenu).not.toHaveBeenCalled()
    from = { pid: 40, name: 'Pages' }
    await driver.refreshMenu()
    expect(driver.menuCommands()).toHaveLength(1)
    expect(await driver.pressMenu(['File', 'Close'])).toEqual({ ok: true })
  })
})
