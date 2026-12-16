import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js'
import type { DoctorReport } from '../src/shared/bridge'
import type { SelfTestReport } from '../src/cli/offline-self-test'

assert.equal(process.platform, 'win32', 'Run this smoke test on Windows.')
const executable = resolve(process.argv[2] ?? 'dist/win-unpacked/Freedive.exe')
const home = mkdtempSync(join(tmpdir(), 'freedive-smoke-'))
const profile = `--user-data-dir=${join(home, 'electron')}`
const env = { ...getDefaultEnvironment(), FREEDIVE_HOME: join(home, 'settings') }

function cli<T>(command: string, extra: Record<string, string> = {}): T {
  const result = spawnSync(executable, [profile, '--cli', command, '--json'], {
    env: { ...env, ...extra }, encoding: 'utf8', timeout: 60_000, windowsHide: true
  })
  if (result.error) throw result.error
  assert.equal(result.status, 0, `${command} exited with ${result.status}`)
  assert(result.stdout.trim(), `${command} returned no report`)
  return JSON.parse(result.stdout) as T
}

async function checkMcp(total: number): Promise<void> {
  const client = new Client({ name: 'freedive-smoke', version: '1' })
  const entry = join(dirname(executable), 'resources/app.asar/out/main/mcp.js')
  const server = { command: executable, args: [entry, profile], env: { ...env, ELECTRON_RUN_AS_NODE: '1' } }
  const closed = spawnSync(server.command, server.args, {
    env: server.env, input: '', encoding: 'utf8', timeout: 30_000, windowsHide: true
  })
  if (closed.error) throw closed.error
  assert.equal(closed.status, 0, 'MCP server did not exit cleanly at EOF')
  assert.equal(closed.stdout, '', 'Unexpected output before MCP initialization')
  const transport = new StdioClientTransport(server)
  try {
    await client.connect(transport)
    const { tools } = await client.listTools()
    assert.deepEqual(tools.map(tool => tool.name).sort(), [
      'freedive_preview', 'freedive_propose', 'freedive_self_test', 'freedive_status'
    ])
    const status = await client.callTool({ name: 'freedive_status', arguments: {} })
    assert.partialDeepStrictEqual(status.structuredContent, { driver: 'windows-sendinput', inputAvailable: true })
    const test = await client.callTool({ name: 'freedive_self_test', arguments: {} })
    assert.deepEqual(test.structuredContent, { ok: true, passed: total, total })
    const preview = await client.callTool({ name: 'freedive_preview', arguments: { command: 'scroll down' } })
    assert.partialDeepStrictEqual(preview.structuredContent, { executed: false, action: 'scroll' })
    const denied = await client.callTool({ name: 'freedive_propose', arguments: { command: 'open Calculator' } })
    assert.equal(denied.isError, true)
    const offline = await client.callTool({ name: 'freedive_propose', arguments: { command: 'wait 100 ms' } })
    assert.equal(offline.isError, true, 'No desktop should own the isolated test profile')
    console.log('MCP shutdown at EOF, fresh handshake, four tools, preview and rejection checks passed.')
  } finally {
    await client.close()
  }
}

try {
  const doctor = cli<DoctorReport>('doctor')
  assert.equal(doctor.ok, true)
  assert.equal(doctor.platform.os, 'windows')
  assert.equal(doctor.platform.arch, 'x64')
  assert.equal(doctor.platform.inputDriver, 'windows-sendinput')
  assert.equal(doctor.checks.find(check => check.id === 'input-driver')?.status, 'ok')
  const forced = cli<DoctorReport>('doctor', { FREEDIVE_FORCE_DRY_RUN: '1' })
  assert.equal(forced.platform.inputDriver, 'dry-run-forced')
  console.log('Windows x64 native driver and forced dry-run detected.')
  const offline = cli<SelfTestReport>('self-test')
  assert(offline.ok && offline.scenarios.length > 0)
  assert(offline.scenarios.every(check => check.passed && !check.skipped))
  console.log(`${offline.scenarios.length} offline scenarios passed. No live input was requested.`)
  await checkMcp(offline.scenarios.length)
} finally {
  rmSync(home, { recursive: true, force: true, maxRetries: 4 })
}
