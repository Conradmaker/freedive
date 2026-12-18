import { app } from 'electron'
import { launchElectronApp } from './app/electron-app'
import { inheritLoginShellEnv } from './app/login-shell-env'
import { runCliMain } from '../cli/main'

const cliIndex = process.argv.indexOf('--cli')

if (cliIndex !== -1) {
  const args = process.argv.slice(cliIndex + 1)
  // `freedive --cli doctor | head` closes the pipe early: stop quietly instead of hanging on the write error.
  for (const stream of [process.stdout, process.stderr]) {
    stream.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EPIPE') app.exit(0)
    })
  }
  app.whenReady().then(async () => {
    // A terminal user wants the command's output: report the shell environment only when asked or when it failed.
    const verbose = args.includes('--verbose')
    inheritLoginShellEnv({
      logger: {
        info: (message, meta) => {
          if (verbose) console.error(message, meta)
        },
        warn: (message, meta) => console.warn(message, meta)
      }
    })
    const exitCode = await runCliMain(args)
    app.exit(exitCode)
  })
} else {
  const gotLock = process.env['FREEDIVE_E2E'] === '1' ? true : app.requestSingleInstanceLock()
  // `freedive --stop` with nothing running has nothing to stop: do not open the app for it.
  if (!gotLock || process.argv.includes('--stop')) {
    app.quit()
  } else {
    app.whenReady().then(() => launchElectronApp())
  }
}
