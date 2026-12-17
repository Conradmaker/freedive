import { beforeEach, describe, expect, it, vi } from 'vitest'

// osascript answers: app name, "x,y,w,h" of its front window (empty when it has none), title.
let reply = ''
vi.mock('node:child_process', () => ({
  spawn: vi.fn(),
  execFile: vi.fn((_cmd: string, _args: string[], _opts: unknown, cb: (e: Error | null, out: string) => void) => cb(null, reply))
}))

const { MacOsDriver } = await import('../../src/main/platform/macos')

describe('macOS front window bounds', () => {
  let driver: InstanceType<typeof MacOsDriver>
  const probe = (out: string): ReturnType<typeof driver.frontWindowBounds> => {
    reply = out
    ;(driver as unknown as { activeAppCache: null }).activeAppCache = null
    return driver.frontWindowBounds()
  }
  beforeEach(() => {
    driver = new MacOsDriver()
  })

  it('tracks the front window of the app in front', () => {
    expect(probe('Notes\n10,20,800,600\nTodo')).toEqual({ x: 10, y: 20, width: 800, height: 600 })
  })

  it('keeps the app behind Freedive while the panel has focus', () => {
    probe('Notes\n10,20,800,600\nTodo')
    expect(probe('Freedive\n0,0,480,76\n')).toEqual({ x: 10, y: 20, width: 800, height: 600 })
  })

  it('forgets the old window when the app in front has none, so masking fails closed', () => {
    probe('Notes\n10,20,800,600\nTodo')
    expect(probe('Finder\n\n')).toBeNull()
  })
})
