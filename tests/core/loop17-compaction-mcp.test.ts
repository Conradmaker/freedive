import { PassThrough } from 'node:stream'
import { describe, expect, it } from 'vitest'
import { parseCliArgs } from '../../src/cli/args'
import { defaultProviderSummaryList, handleMcpMessage, runMcpStdioServer, type McpToolHandlers } from '../../src/cli/mcp-server'
import { compactStepLedger } from '../../src/main/core/orchestrator'

function makeHandlers(): McpToolHandlers {
  return {
    version: '0.3.0',
    getStatus: async () => ({ providerId: 'demo', mode: 'dry-run', approvalMode: 'risky-only' }),
    listProviders: async () => defaultProviderSummaryList(),
    runDoctor: async () => ({ ok: true, checks: [] }),
    getPolicyContext: () => ({
      approvalMode: 'risky-only',
      executionMode: 'dry-run',
      approved: new Set<string>(),
      sessionApps: new Set<string>(),
      sessionDomains: new Set<string>(),
      secureFieldFocused: false,
      promptInjectionGuard: true
    })
  }
}

describe('Loop 17: multi-step ledger compaction & safe CLI MCP server', () => {
  it('compacts long step ledgers while keeping the latest window verbatim', () => {
    expect(compactStepLedger([])).toBe('')
    expect(compactStepLedger(['Step 1: ok: click', 'Step 2: ok: scroll'], 8)).toBe(
      'Step 1: ok: click\nStep 2: ok: scroll'
    )
    const steps = Array.from({ length: 12 }, (_, i) =>
      i === 1 ? `Step ${i + 1}: skipped: repeat-no-change (click)` : `Step ${i + 1}: ok: click`
    )
    const compacted = compactStepLedger(steps, 8)
    const lines = compacted.split('\n')
    expect(lines[0]).toBe('[Earlier 4 steps compacted: 3 ok, 1 skipped/error]')
    expect(lines).toHaveLength(9)
    expect(lines[1]).toBe('Step 5: ok: click')
    expect(lines[8]).toBe('Step 12: ok: click')
  })

  it('parses the mcp CLI subcommand', () => {
    const parsed = parseCliArgs(['mcp'])
    expect(parsed.command).toBe('mcp')
    expect(parsed.unknown).toEqual([])
  })

  it('handles MCP initialize, tools/list, status, policy evaluation, and errors over stdio', async () => {
    const handlers = makeHandlers()

    const initRes = await handleMcpMessage(
      JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
      handlers
    )
    expect(initRes?.result).toMatchObject({
      protocolVersion: '2024-11-05',
      serverInfo: { name: 'freedive', version: '0.3.0' }
    })

    // Notifications produce no output.
    const notif = await handleMcpMessage(
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      handlers
    )
    expect(notif).toBeNull()

    const listRes = await handleMcpMessage(
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
      handlers
    )
    expect(listRes?.result).toBeDefined()
    const tools = (listRes!.result as { tools: Array<{ name: string }> }).tools.map((t) => t.name)
    expect(tools).toEqual([
      'freedive_status',
      'freedive_list_providers',
      'freedive_doctor',
      'freedive_evaluate_action',
      'freedive_run',
      'freedive_task_status',
      'freedive_stop'
    ])

    const evalSafe = await handleMcpMessage(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'freedive_evaluate_action', arguments: { action: { type: 'click', x: 500, y: 500 } } }
      }),
      handlers
    )
    expect(evalSafe?.result).toBeDefined()
    const safePayload = JSON.parse((evalSafe!.result as { content: Array<{ text: string }> }).content[0]!.text)
    expect(safePayload.decision.risk).toBe('safe')
    expect(safePayload.decision.effect).toBe('allow')

    const evalRisky = await handleMcpMessage(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'freedive_evaluate_action', arguments: { action: { type: 'type', text: 'hello' } } }
      }),
      handlers
    )
    expect(evalRisky?.result).toBeDefined()
    const riskyPayload = JSON.parse((evalRisky!.result as { content: Array<{ text: string }> }).content[0]!.text)
    expect(riskyPayload.decision.effect).toBe('ask')

    const parseErr = await handleMcpMessage('{not-json', handlers)
    expect(parseErr?.error?.code).toBe(-32700)

    // End-to-end stdio stream round-trip.
    const input = new PassThrough()
    const output = new PassThrough()
    let written = ''
    output.on('data', (chunk) => {
      written += chunk.toString('utf8')
    })
    const done = runMcpStdioServer(handlers, input, output)
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 's1', method: 'tools/call', params: { name: 'freedive_status', arguments: {} } })}\n`)
    input.end()
    expect(await done).toBe(0)
    const reply = JSON.parse(written.trim())
    expect(reply.id).toBe('s1')
    expect(JSON.parse(reply.result.content[0].text)).toMatchObject({ providerId: 'demo', mode: 'dry-run' })
  })
})
