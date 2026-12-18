import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { LOGIN_FLAG, loginItem, type LoginApp } from '../../src/main/app/login-item'

function fakeApp(options: { packaged?: boolean; wasOpenedAtLogin?: boolean; willLaunch?: boolean } = {}) {
  const calls: unknown[] = []
  let openAtLogin = false
  const app: LoginApp = {
    isPackaged: options.packaged ?? true,
    getLoginItemSettings: (read) => {
      calls.push(['get', read])
      return { openAtLogin, wasOpenedAtLogin: options.wasOpenedAtLogin, executableWillLaunchAtLogin: options.willLaunch }
    },
    setLoginItemSettings: (settings) => {
      calls.push(['set', settings])
      openAtLogin = settings.openAtLogin
    }
  }
  return { app, calls }
}

const homes: string[] = []
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true })
})
function linux(env: Record<string, string> = {}) {
  const home = mkdtempSync(join(tmpdir(), 'freedive-login-'))
  homes.push(home)
  const file = join(home, '.config', 'autostart', 'freedive.desktop')
  return { file, login: loginItem(fakeApp().app, { platform: 'linux', execPath: '/opt/Freedive/freedive', argv: [], env: { HOME: home, ...env } }) }
}

describe('opening at login (Opensky HOME-4)', () => {
  it('is off until you turn it on, and the system login item is the record', () => {
    const login = loginItem(fakeApp().app, { platform: 'darwin', argv: [] })
    expect(login.status()).toEqual({ available: true, enabled: false })
    expect(login.set(true)).toEqual({ available: true, enabled: true })
    expect(login.set(false)).toEqual({ available: true, enabled: false })
  })

  it('is not offered in a development build', () => {
    const login = loginItem(fakeApp({ packaged: false }).app, { platform: 'darwin' })
    expect(login.status()).toEqual({ available: false, enabled: false })
    expect(login.set(true).enabled).toBe(false)
  })

  it('on Windows, writes and reads the same entry with the login flag, and respects Task Manager', () => {
    const { app, calls } = fakeApp({ willLaunch: false })
    const login = loginItem(app, { platform: 'win32', execPath: 'C:\\Freedive.exe', argv: [] })
    login.set(true)
    expect(calls[0]).toEqual(['set', { openAtLogin: true, path: 'C:\\Freedive.exe', args: [LOGIN_FLAG] }])
    expect(calls[1]).toEqual(['get', { path: 'C:\\Freedive.exe', args: [LOGIN_FLAG] }])
    // Turned off in Task Manager: not on, whatever the entry says.
    expect(login.status().enabled).toBe(false)
  })

  it('on Linux, writes its own autostart entry that starts with the login flag, and removes it', () => {
    const { file, login } = linux({ APPIMAGE: '/home/me/Apps/Free dive$.AppImage' })
    expect(login.set(true)).toEqual({ available: true, enabled: true })
    const text = readFileSync(file, 'utf8')
    // The AppImage the person keeps, quoted for the desktop entry spec.
    expect(text).toContain('Exec="/home/me/Apps/Free dive\\\\$.AppImage" --login')
    expect(login.set(false)).toEqual({ available: true, enabled: false })
    expect(existsSync(file)).toBe(false)
  })

  it('on Linux, never touches a startup file it did not make, and says which one is in the way', () => {
    const { file, login } = linux()
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, '[Desktop Entry]\nExec=/usr/bin/something-else\n')
    expect(login.set(true)).toEqual({ available: true, enabled: false, blockedBy: file })
    login.set(false)
    expect(readFileSync(file, 'utf8')).toContain('something-else')
  })

  it('on Linux, an entry turned off in the desktop settings counts as off', () => {
    const { file, login } = linux()
    login.set(true)
    writeFileSync(file, readFileSync(file, 'utf8').replace('X-GNOME-Autostart-enabled=true', 'X-GNOME-Autostart-enabled=false'))
    expect(login.status().enabled).toBe(false)
  })

  it('knows a login launch, so it can wait quietly without a window', () => {
    expect(loginItem(fakeApp().app, { platform: 'win32', argv: ['C:\\Freedive.exe', LOGIN_FLAG] }).launchedAtLogin()).toBe(true)
    expect(loginItem(fakeApp({ wasOpenedAtLogin: true }).app, { platform: 'darwin', argv: [] }).launchedAtLogin()).toBe(true)
    expect(loginItem(fakeApp().app, { platform: 'darwin', argv: [] }).launchedAtLogin()).toBe(false)
  })
})
