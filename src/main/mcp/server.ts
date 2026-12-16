import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { MAX_ACTIONS_PER_TURN } from '@shared/action-schema'
import type { ProposalCommand } from '@shared/bridge'
import { z } from 'zod'
import { runOfflineSelfTest } from '../../cli/offline-self-test'
import { assessAction } from '../core/risk'
import { parseProposal } from './proposal'

interface ServerOptions {
  version: string
  platform: string
  driver: { id: string; available: boolean }
  offer(command: ProposalCommand): boolean | Promise<boolean>
}

const commandSchema = z.strictObject({
  command: z.union([
    z.string().min(1).max(4005),
    z.array(z.string().min(1).max(64)).min(2).max(MAX_ACTIONS_PER_TURN)
  ]).describe(
    'One command (scroll down 2, click 500 500 on a 0–1000 grid, wait 100 ms, type hello) or a list of 2–8 scroll/wait steps with an optional final click. Total wait up to 15 seconds per list. No secrets.'
  )
})

function reply(data: Record<string, unknown>) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data) }], structuredContent: data }
}

function fail(message: string) {
  return { isError: true, content: [{ type: 'text' as const, text: message }] }
}

export function createFreediveServer({ version, platform, driver, offer }: ServerOptions): McpServer {
  const server = new McpServer({ name: 'freedive', version })
  const readOnly = { readOnlyHint: true, openWorldHint: false }
  server.registerTool('freedive_status', {
    description: 'Report the local server version and driver availability. Does not inspect the desktop.',
    inputSchema: z.strictObject({}),
    annotations: readOnly
  }, () => reply({
    version, platform, driver: driver.id,
    inputAvailable: driver.available && !driver.id.startsWith('dry-run')
  }))

  server.registerTool('freedive_self_test', {
    description: 'Run offline scenarios with simulated input. No screen capture, model calls or desktop actions.',
    inputSchema: z.strictObject({}),
    annotations: readOnly
  }, async () => {
    const { scenarios } = await runOfflineSelfTest()
    const passed = scenarios.filter(scenario => scenario.passed && !scenario.skipped).length
    return reply({ ok: passed > 0 && passed === scenarios.length, passed, total: scenarios.length })
  })

  server.registerTool('freedive_preview', {
    description: 'Classify a local command or ordered navigation steps without sending or executing them.',
    inputSchema: commandSchema,
    annotations: readOnly
  }, ({ command }) => {
    const plan = parseProposal(command)
    if (!plan) return fail('Unsupported local command or sequence.')
    const steps = plan.actions.map(action => ({ action: action.type, risk: assessAction(action).risk }))
    return reply({ ...(Array.isArray(command) ? { steps } : steps[0]), executed: false })
  })

  server.registerTool('freedive_propose', {
    description: 'Ask the open Freedive window to show a command or a navigation sequence for local review. The window may ignore the request. Never approves or executes input.',
    inputSchema: commandSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
  }, async ({ command }) => {
    if (!parseProposal(command)) return fail('Unsupported local command or sequence.')
    if (!await offer(command)) return fail('Open the Freedive desktop app first, then try again.')
    return reply({ status: 'requested', executed: false, ...(Array.isArray(command) && { count: command.length }) })
  })
  return server
}

export async function serveStdio(options: ServerOptions): Promise<void> {
  const server = createFreediveServer(options)
  await server.connect(new StdioServerTransport())
  if (!process.stdin.readableEnded) {
    await new Promise<void>(resolve => process.stdin.once('end', resolve))
  }
  await server.close()
}
