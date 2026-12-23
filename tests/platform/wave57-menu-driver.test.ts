import { describe, expect, it, vi } from 'vitest'
import { MacOsDriver } from '../../src/main/platform/macos'
import type { MacOsAxClient } from '../../src/main/platform/macos-ax'
import { wrapDriverWithEscapeGuard } from '../../src/main/platform/guarded-driver'

const FILE = { ok: true, app: { pid: 41, name: 'Notes' }, items: [{ path: ['File', 'New Note'] }, { path: ['File', 'Open Recent', 'plan.txt'] }] }

function setup(press: { ok: boolean; error?: string } = { ok: true }) {
  let read: unknown = FILE
  const menu = vi.fn(async (_target: { pid?: number; excludePid?: number }) => read)
  const pressMenu = vi.fn(async (_path: readonly string[], _target: { pid?: number; excludePid?: number }) => press)
  const close = vi.fn()
  const driver = new MacOsDriver(null, { menuClient: { available: true, menu, pressMenu, close } as unknown as MacOsAxClient })
  const front = (name: string): void => {
    ;(driver as unknown as { activeAppCache: unknown }).activeAppCache = { at: Date.now(), value: { name, title: '' } }
  }
  return { driver, menu, pressMenu, close, front, reads: (next: unknown) => { read = next } }
}

describe('menu bar commands in the macOS driver (TASK-57 wave 6)', () => {
  it('reads the app in front (never Freedive itself), keeps out the recent files, and shares a read in flight', async () => {
    const { driver, menu, front } = setup()
    expect(driver.menuCommands()).toBeNull()
    front('Notes')
    const [a, b] = await Promise.all([driver.refreshMenu(), driver.refreshMenu()])
    expect(a).toEqual([{ path: ['File', 'New Note'] }])
    expect(b).toBe(a)
    expect(menu.mock.calls).toEqual([[{ excludePid: process.pid }]])
  })

  it("another app in front: the old app's commands are not offered", async () => {
    const { driver, front } = setup()
    front('Notes')
    await driver.refreshMenu()
    front('Finder')
    expect(driver.menuCommands()).toBeNull()
    front('Notes')
    expect(driver.menuCommands()).toHaveLength(1)
  })

  it('runs the command in the app it was read from, whatever is in front by then', async () => {
    const { driver, pressMenu, front } = setup()
    front('Notes')
    await driver.refreshMenu()
    front('Finder')
    await expect(driver.pressMenu(['File', 'New Note'])).resolves.toEqual({ ok: true })
    expect(pressMenu).toHaveBeenCalledWith(['File', 'New Note'], { pid: 41 })
  })

  it('says why it could not, and forgets a list that can no longer be read', async () => {
    const off = setup({ ok: false, error: 'disabled' })
    await expect(off.driver.pressMenu(['File', 'New Note'])).resolves.toEqual({ ok: false, detail: 'greyed out now' })
    const gone = setup({ ok: false, error: 'not-found' })
    await expect(gone.driver.pressMenu(['File', 'x'])).resolves.toEqual({ ok: false, detail: 'not in the menu now' })
    gone.front('Notes')
    await gone.driver.refreshMenu()
    gone.reads(null)
    await gone.driver.refreshMenu()
    expect(gone.driver.menuCommands()).toBeNull()
  })

  it('passes through the Escape guard, and closes its helper', async () => {
    const { driver, close, pressMenu, front } = setup()
    front('Notes')
    const guarded = wrapDriverWithEscapeGuard(driver, { suppress: () => undefined, restore: () => undefined })
    expect(await guarded.refreshMenu?.()).toHaveLength(1)
    expect(guarded.menuCommands?.()).toHaveLength(1)
    await guarded.pressMenu?.(['File', 'New Note'])
    expect(pressMenu).toHaveBeenCalledTimes(1)
    driver.dispose()
    expect(close).toHaveBeenCalledTimes(1)
  })
})
