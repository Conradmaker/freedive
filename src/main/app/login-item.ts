import { lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import type { LoginItem } from '@shared/bridge'

/** The login copy starts with this flag (Windows, Linux), so the app knows to wait quietly. */
export const LOGIN_FLAG = '--login'
/** Only an autostart file with this line is ours: anything else there is never changed or removed. */
const MARKER = 'X-Freedive-Managed=true'

/** The part of Electron's `app` that opening at login needs. */
export interface LoginApp {
  isPackaged: boolean
  getLoginItemSettings(options?: { path?: string; args?: string[] }): {
    openAtLogin: boolean
    wasOpenedAtLogin?: boolean
    executableWillLaunchAtLogin?: boolean
  }
  setLoginItemSettings(settings: { openAtLogin: boolean; path?: string; args?: string[] }): void
}

export interface LoginOptions {
  platform?: string
  execPath?: string
  argv?: readonly string[]
  env?: Record<string, string | undefined>
}

/** One Exec argument of a desktop entry: quoted, with the spec's reserved characters escaped and % doubled. */
function quote(value: string): string {
  return `"${value.replace(/[\\"`$]/g, (c) => `\\${c}`).replaceAll('%', '%%')}"`
}

/**
 * Opening at login, as Opensky's `login.js` does it: off unless you turn it on, the system's own record is the only
 * one, and a login launch waits quietly (Opensky HOME-4, VOICE-5). macOS and Windows use the login item; Linux uses
 * an autostart file that is ours only when it carries our marker. A development build can't do it, so the setting
 * isn't shown there.
 */
export function loginItem(app: LoginApp, options: LoginOptions = {}) {
  const { platform = process.platform, execPath = process.execPath, argv = process.argv, env = process.env } = options
  const available = ['darwin', 'win32', 'linux'].includes(platform) && app.isPackaged
  // Windows matches its Run entry by program and arguments: read with the same pair it was written with.
  const entry = platform === 'win32' ? { path: execPath, args: [LOGIN_FLAG] } : {}
  const config = env['XDG_CONFIG_HOME'] && isAbsolute(env['XDG_CONFIG_HOME']) ? env['XDG_CONFIG_HOME'] : join(env['HOME'] || homedir(), '.config')
  const file = join(config, 'autostart', 'freedive.desktop')

  /** Ours and on, someone else's, or none. A file people turned off in their desktop settings counts as off. */
  const autostart = (): 'on' | 'off' | 'foreign' => {
    try {
      if (!lstatSync(file).isFile()) return 'foreign'
    } catch {
      return 'off'
    }
    const text = readFileSync(file, 'utf8')
    if (!text.split('\n').some((line) => line.trim() === MARKER)) return 'foreign'
    return /^\s*(?:Hidden\s*=\s*(?:true|1)|X-GNOME-Autostart-enabled\s*=\s*(?:false|0))\s*$/im.test(text) ? 'off' : 'on'
  }

  const status = (): LoginItem => {
    if (!available) return { available, enabled: false }
    if (platform === 'linux') {
      const now = autostart()
      return now === 'foreign' ? { available, enabled: false, blockedBy: file } : { available, enabled: now === 'on' }
    }
    const settings = app.getLoginItemSettings(entry)
    // Windows still lists an entry the person turned off in Task Manager.
    return { available, enabled: settings.openAtLogin && settings.executableWillLaunchAtLogin !== false }
  }

  const setLinux = (enabled: boolean): void => {
    const now = autostart()
    if (now === 'foreign') return
    if (!enabled) {
      if (now === 'on') rmSync(file)
      return
    }
    // An AppImage runs from a temporary mount: start the file the person keeps.
    const exec = `${quote(env['APPIMAGE'] || execPath)} ${LOGIN_FLAG}`
    mkdirSync(dirname(file), { recursive: true })
    const lines = ['[Desktop Entry]', 'Type=Application', 'Name=Freedive', `Exec=${exec.replaceAll('\\', '\\\\')}`]
    writeFileSync(file, [...lines, 'Terminal=false', 'X-GNOME-Autostart-enabled=true', MARKER, ''].join('\n'), { mode: 0o644 })
  }

  return {
    status,
    set(enabled: boolean): LoginItem {
      if (!available) return status()
      if (platform === 'linux') setLinux(enabled)
      else app.setLoginItemSettings({ openAtLogin: enabled, ...entry })
      return status()
    },
    launchedAtLogin(): boolean {
      if (argv.includes(LOGIN_FLAG)) return true
      return platform === 'darwin' && available && app.getLoginItemSettings().wasOpenedAtLogin === true
    }
  }
}
