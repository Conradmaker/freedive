import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { callControl, startControlServer } from '../../src/main/app/control-server'
import { handleMcpMessage, type McpToolHandlers } from '../../src/cli/mcp-server'

describe('control server (Freefall Bridge): other apps start tasks in the running Freedive', () => {
  it('runs a request as typed, reports status and stops, only with the token', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'fd-control-')), 'control.json')
    const ran: string[] = []
    let stops = 0
    const server = await startControlServer(file, {
      run: (text) => void ran.push(text),
      status: () => ({ phase: 'idle', last: null }),
      stop: () => void (stops += 1)
    })
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o077).toBe(0)

    await expect(callControl(file, 'run', 'open Calendar')).resolves.toEqual({ started: true })
    await expect(callControl(file, 'status')).resolves.toEqual({ phase: 'idle', last: null })
    await expect(callControl(file, 'stop')).resolves.toEqual({ stopped: true })
    expect(ran).toEqual(['open Calendar'])
    expect(stops).toBe(1)

    // A wrong token is refused and runs nothing.
    const endpoint = JSON.parse(readFileSync(file, 'utf8')) as { port: number }
    writeFileSync(file, JSON.stringify({ port: endpoint.port, token: 'guess' }))
    await expect(callControl(file, 'run', 'delete everything')).rejects.toThrow('unauthorized')
    expect(ran).toEqual(['open Calendar'])

    server.close()
    expect(existsSync(file)).toBe(false)
    await expect(callControl(file, 'status')).rejects.toThrow('not running')
  })

  it('exposes run, status and stop as MCP tools, and says when the app cannot be reached', async () => {
    const calls: unknown[] = []
    const base: McpToolHandlers = {
      version: 'test',
      getStatus: async () => ({}),
      listProviders: async () => [],
      runDoctor: async () => ({}),
      getPolicyContext: () => ({ approvalMode: 'ask', executionMode: 'drive', approved: new Set(), sessionApps: new Set(), sessionDomains: new Set() }) as never
    }
    const call = (handlers: McpToolHandlers, name: string, args: Record<string, unknown> = {}) =>
      handleMcpMessage(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }), handlers)

    const list = await handleMcpMessage(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }), base)
    const names = (list!.result as { tools: Array<{ name: string }> }).tools.map((tool) => tool.name)
    expect(names).toEqual(expect.arrayContaining(['freedive_run', 'freedive_task_status', 'freedive_stop']))

    const connected = { ...base, control: async (op: string, text?: string) => (calls.push([op, text]), { ok: true }) }
    await call(connected, 'freedive_run', { text: 'scroll down' })
    await call(connected, 'freedive_stop')
    expect(calls).toEqual([['run', 'scroll down'], ['stop', undefined]])

    const offline = await call({ ...base, control: async () => Promise.reject(new Error('Freedive is not running.')) }, 'freedive_run', { text: 'x' })
    expect((offline!.result as { isError?: boolean }).isError).toBe(true)
  })
})
