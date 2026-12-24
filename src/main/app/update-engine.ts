import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { App } from 'electron'
import type { UpdateEngine } from './updates'

/** A copy signed with a Developer ID names its team; macOS replaces an app only with one of the same team. */
function signedByTeam(bundle: string): Promise<boolean> {
  return new Promise((done) => {
    execFile('/usr/bin/codesign', ['-dv', '--verbose=2', bundle], (error, _out, info) => {
      done(!error && /^TeamIdentifier=(?!not set)/m.test(info))
    })
  })
}

/** Whether this copy came from an installer that can put a newer one in its place. */
export async function canReplaceItself(
  copy: { packaged: boolean; platform: NodeJS.Platform; exe: string; env: NodeJS.ProcessEnv },
  signed: (bundle: string) => Promise<boolean> = signedByTeam,
  exists: (path: string) => boolean = existsSync
): Promise<boolean> {
  if (!copy.packaged) return false
  if (copy.platform === 'darwin') return signed(resolve(dirname(copy.exe), '..', '..'))
  // The setup leaves its uninstaller next to the app; a copied folder has none.
  if (copy.platform === 'win32') return exists(join(dirname(copy.exe), 'Uninstall Freedive.exe'))
  return copy.platform === 'linux' && Boolean(copy.env['APPIMAGE'])
}

/** electron-updater over the files of the GitHub release (latest*.yml, checked by SHA-512). Loaded only when asked for. */
export async function updateEngine(app: App, beforeRestart: () => void): Promise<UpdateEngine | undefined> {
  if (!(await canReplaceItself({ packaged: app.isPackaged, platform: process.platform, exe: app.getPath('exe'), env: process.env }))) return undefined
  const { autoUpdater } = (await import('electron-updater')).default
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.logger = null
  // It would send a number made for this copy with every request.
  autoUpdater.requestHeaders = { 'x-user-staging-id': '0' }
  // Without a listener an 'error' event is thrown; the promises below carry it too.
  autoUpdater.on('error', () => undefined)
  return {
    offers: async (version) => {
      const found = await autoUpdater.checkForUpdates()
      return found?.isUpdateAvailable === true && found.updateInfo.version === version
    },
    download: async (onPercent) => {
      const progress = (event: { percent: number }): void => onPercent(event.percent)
      autoUpdater.on('download-progress', progress)
      try {
        await autoUpdater.downloadUpdate()
      } finally {
        autoUpdater.off('download-progress', progress)
      }
    },
    restart: () => {
      beforeRestart()
      autoUpdater.quitAndInstall(false, true)
    }
  }
}
