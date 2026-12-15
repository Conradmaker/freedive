import { app } from 'electron'
import { launchElectronApp } from './app/electron-app'
import { inheritLoginShellEnv } from './app/login-shell-env'
import { runCliMain } from '../cli/main'

const cliIndex = process.argv.indexOf('--cli')

if (cliIndex !== -1) {
  const args = process.argv.slice(cliIndex + 1)
  app.whenReady().then(async () => {
    inheritLoginShellEnv()
    const exitCode = await runCliMain(args)
    app.exit(exitCode)
  })
} else {
  const gotLock = process.env['FREEDIVE_E2E'] === '1' ? true : app.requestSingleInstanceLock()
  if (!gotLock) {
    app.quit()
  } else {
    app.on('second-instance', () => {
      app.focus({ steal: true })
    })
    app.whenReady().then(() => launchElectronApp())
  }
}
