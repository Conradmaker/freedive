import { execFile } from 'node:child_process'
import { resolve } from 'node:path'
import type { ProposalCommand } from '@shared/bridge'
import { version } from '../../../package.json'
import { createPlatformDriver, currentPlatform } from '../platform/factory'
import { serveStdio } from './server'

// In Node mode the MCP transport owns stdin/stdout. Only a proposal needs
// Electron's single-instance handoff, so that process gets separate pipes.
function offer(command: ProposalCommand): Promise<boolean> {
  const appRoot = resolve(__dirname, '../..')
  const args = appRoot.endsWith('.asar') ? [] : [appRoot]
  const profile = process.argv.find(arg => arg.startsWith('--user-data-dir='))
  if (profile) args.push(profile)
  args.push('--mcp-proposal')
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: undefined, FREEDIVE_MCP_PROPOSAL: JSON.stringify(command) }
  return new Promise(resolve => {
    execFile(process.execPath, args, { env, timeout: 30_000, windowsHide: true }, error => {
      resolve(!error)
    })
  })
}

serveStdio({ version, platform: currentPlatform(), driver: createPlatformDriver(), offer })
  .catch(() => {
    console.error('Freedive MCP connection failed.')
    process.exitCode = 1
  })
