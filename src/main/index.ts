import { app } from 'electron'
import { launchElectronApp } from './app/electron-app'
import { inheritLoginShellEnv } from './app/login-shell-env'
import { runCliMain } from '../cli/main'
import { parseProposal } from './mcp/proposal'

const cliIndex = process.argv.indexOf('--cli')

if (cliIndex !== -1) {
  const args = process.argv.slice(cliIndex + 1)
  app.whenReady().then(async () => {
    inheritLoginShellEnv()
    const exitCode = await runCliMain(args)
    app.exit(exitCode)
  })
} else if (process.argv.includes('--mcp-proposal')) {
  const encoded = process.env['FREEDIVE_MCP_PROPOSAL']
  delete process.env['FREEDIVE_MCP_PROPOSAL']
  let command: unknown
  try {
    command = JSON.parse(encoded ?? '')
  } catch {
    command = null
  }
  // A free lock means no desktop was listening. Never take its place.
  const requested = parseProposal(command) && !app.requestSingleInstanceLock({ freediveProposal: command })
  app.exit(requested ? 0 : 1)
} else {
  const gotLock = app.requestSingleInstanceLock()
  if (!gotLock) {
    app.quit()
  } else {
    app.whenReady().then(() => launchElectronApp())
  }
}
