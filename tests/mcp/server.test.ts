import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { parseProposal } from '../../src/main/mcp/proposal'
import { createFreediveServer } from '../../src/main/mcp/server'

const offer = vi.fn((_command: string | string[]) => true)
let client: Client

beforeEach(async () => {
  offer.mockClear()
  const server = createFreediveServer({
    version: '0.2.0',
    platform: 'windows',
    driver: { id: 'windows-sendinput', available: true },
    offer
  })
  client = new Client({ name: 'freedive-test', version: '1' })
  const [local, remote] = InMemoryTransport.createLinkedPair()
  await server.connect(remote)
  await client.connect(local)
})

afterEach(async () => {
  await client.close()
})

it('offers only local checks, preview and a draft handoff', async () => {
  const { tools } = await client.listTools()
  expect(tools.map(tool => tool.name).sort()).toEqual([
    'freedive_preview', 'freedive_propose', 'freedive_self_test', 'freedive_status'
  ])
  const status = await client.callTool({ name: 'freedive_status', arguments: {} })
  expect(status.structuredContent).toMatchObject({
    platform: 'windows', driver: 'windows-sendinput', inputAvailable: true
  })
  expect(offer).not.toHaveBeenCalled()
})

it('previews a command without handing it off or echoing typed content', async () => {
  const result = await client.callTool({
    name: 'freedive_preview', arguments: { command: 'type private example' }
  })
  expect(result.structuredContent).toMatchObject({ action: 'type', executed: false })
  expect(JSON.stringify(result)).not.toContain('private example')
  expect(offer).not.toHaveBeenCalled()
})

it.each([
  { command: '' },
  { command: 'type line\nenter' },
  { command: 'type \u202ereversed' },
  { command: 'open Calculator' },
  { command: 'click 1234 500' },
  { command: 'click 700 1001' },
  { command: 'scroll down 0' },
  { command: 'scroll up 52' },
  { command: 'wait 61 s' },
  { command: 'ask a model for help' },
  { command: 'scroll down', mode: 'drive' },
  { command: 'type ' + 'x'.repeat(4001) }
])('rejects unsupported commands and extra controls (%#)', async (args) => {
  const result = await client.callTool({ name: 'freedive_propose', arguments: args })
  expect(result.isError).toBe(true)
  expect(offer).not.toHaveBeenCalled()
})

it.each(['please scroll down', 'page down', 'again', 'scroll down by 2', 'press ctrl+s', 'wait 2s.'])(
  'keeps conversational shortcuts out of MCP: %s',
  async command => {
    for (const name of ['freedive_preview', 'freedive_propose']) {
      const result = await client.callTool({ name, arguments: { command } })
      expect(result.isError).toBe(true)
    }
    expect(offer).not.toHaveBeenCalled()
  }
)

it('preserves literal proposal text without applying the voice grammar', () => {
  for (const text of ['"hello!"', 'a reply to Anna', 'a note, please!', '中文。', 'again', 'stop']) {
    expect(parseProposal('type ' + text)?.actions).toEqual([{ type: 'type', text }])
  }
  expect(parseProposal('SCROLL UP 2')?.actions).toEqual([{ type: 'scroll', direction: 'up', amount: 2 }])
})

it('forwards one suggestion and never claims it ran', async () => {
  const result = await client.callTool({
    name: 'freedive_propose', arguments: { command: 'scroll down 2' }
  })
  expect(offer).toHaveBeenCalledExactlyOnceWith('scroll down 2')
  expect(result.structuredContent).toMatchObject({ executed: false, status: 'requested' })
})

it('previews the whole sequence in order and offers it once, without dispatching it', async () => {
  const command = ['scroll down 2', 'wait 100 ms', 'scroll up 1', 'click 500 1000']
  const preview = await client.callTool({ name: 'freedive_preview', arguments: { command } })
  expect(preview.structuredContent).toMatchObject({
    steps: command.map(line => ({ action: line.split(' ')[0], risk: 'safe' })),
    executed: false
  })
  expect(offer).not.toHaveBeenCalled()
  const result = await client.callTool({ name: 'freedive_propose', arguments: { command } })
  expect(result.structuredContent).toMatchObject({ executed: false, status: 'requested', count: 4 })
  expect(offer).toHaveBeenCalledExactlyOnceWith(command)
})

it.each([
  { command: [] },
  { command: ['scroll up'] },
  { command: Array(9).fill('wait 1') },
  { command: ['open App', 'scroll down'] },
  { command: ['scroll up', 'type private example', 'wait 10'] },
  { command: ['scroll up', 'click 400 1001'] },
  { command: ['click 400 600', 'scroll down'] },
  { command: ['scroll down', 'wait 10001', 'wait 5000'] },
  { command: ['scroll down', 'wait 50\nms'] }
])('rejects invalid sequences in full at both MCP boundaries (%#)', async args => {
  for (const name of ['freedive_preview', 'freedive_propose']) {
    const result = await client.callTool({ name, arguments: args })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result)).not.toContain('private example')
  }
  expect(offer).not.toHaveBeenCalled()
})

it('reports an unavailable desktop instead of claiming delivery', async () => {
  offer.mockReturnValueOnce(false)
  const result = await client.callTool({
    name: 'freedive_propose', arguments: { command: 'wait 100 ms' }
  })
  expect(result.isError).toBe(true)
})

it('summarizes offline checks without offering an action', async () => {
  const result = await client.callTool({ name: 'freedive_self_test', arguments: {} })
  expect(result.structuredContent).toMatchObject({ ok: true, passed: 17, total: 17 })
  expect(offer).not.toHaveBeenCalled()
})
