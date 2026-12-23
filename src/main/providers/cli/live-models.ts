import type { ChildProcess } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CliModelEntry, CliProviderId } from '@shared/cli-providers'
import { ACP_AGENT_SPECS, isAcpAgentId } from './acp-agents'
import { buildCodexAppServerArgs } from './codex-app-server'
import { spawnCliChild } from './cli-runner'
import { dropTempDir } from './common'

/**
 * The models a signed-in CLI offers this account right now, asked of the CLI itself. No model request, nothing
 * counted: Codex `model/list` 1.5 s, Claude Code's answer to `initialize` 0.6 s (12-22), and for the ACP agents
 * the choices a new session comes with. Only ids and names are read; Claude's answer also holds the account.
 */
const MAX_LINE = 4 * 1024 * 1024

type Message = Record<string, unknown>
interface Exchange {
  args: string[]
  first: Message
  /** The models once a message has them, or what to send next. */
  next: (message: Message, send: (message: Message) => void) => CliModelEntry[] | undefined
  env?: Record<string, string>
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const entry = (id: unknown, label: unknown): CliModelEntry[] => {
  const model = text(id)
  return model && model.length <= 128 && /^[\w][\w.:/@[\]-]*$/.test(model) ? [{ id: model, label: text(label).slice(0, 160) || model }] : []
}
const list = (value: unknown): Message[] => (Array.isArray(value) ? value.filter((item): item is Message => typeof item === 'object' && item !== null) : [])

/** Codex: those its own picker shows that take a screenshot. */
export function readCodexModels(result: unknown): CliModelEntry[] {
  return list((result as Message | undefined)?.['data'])
    .filter((model) => model['hidden'] !== true && (!Array.isArray(model['inputModalities']) || model['inputModalities'].includes('image')))
    .flatMap((model) => entry(model['model'] ?? model['id'], model['displayName']))
}

/** Claude Code: its `/model` choices without "Default", which Freedive already offers as the CLI's own default. */
export function readClaudeModels(response: unknown): CliModelEntry[] {
  return list((response as Message | undefined)?.['models'])
    .filter((model) => model['value'] !== 'default')
    .flatMap((model) => entry(model['value'], model['displayName']))
}

/** An ACP session's models: the protocol's `models`, or a setting of the category `model` (OpenCode). */
export function readAcpModels(session: unknown): CliModelEntry[] {
  const record = session as { models?: { availableModels?: unknown }; configOptions?: unknown } | undefined
  const listed = list(record?.models?.availableModels).flatMap((model) => entry(model['modelId'], model['name']))
  if (listed.length > 0) return listed
  const option = list(record?.configOptions).find((candidate) => candidate['category'] === 'model')
  return list(option?.['options'])
    .flatMap((choice) => (Array.isArray(choice['options']) ? list(choice['options']) : [choice]))
    .flatMap((choice) => entry(choice['value'], choice['name']))
}

function exchangeFor(providerId: CliProviderId, cwd: string): Exchange | undefined {
  if (providerId === 'cli-codex') {
    return {
      args: buildCodexAppServerArgs(),
      first: { id: 1, method: 'initialize', params: { clientInfo: { name: 'freedive', version: '1' } } },
      next: (message, send) => {
        if (message['id'] === 1) {
          send({ method: 'initialized', params: {} })
          send({ id: 2, method: 'model/list', params: {} })
        }
        return message['id'] === 2 ? readCodexModels(message['result']) : undefined
      }
    }
  }
  if (providerId === 'cli-claude') {
    return {
      args: ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--strict-mcp-config', '--setting-sources', '', '--tools', ''],
      first: { type: 'control_request', request_id: 'models', request: { subtype: 'initialize' } },
      next: (message) => (message['type'] === 'control_response' ? readClaudeModels((message['response'] as Message | undefined)?.['response']) : undefined)
    }
  }
  if (!isAcpAgentId(providerId)) return undefined
  const spec = ACP_AGENT_SPECS[providerId]
  return {
    args: spec.args(),
    ...(spec.env ? { env: spec.env() } : {}),
    first: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } } },
    next: (message, send) => {
      if (message['id'] === 1) send({ jsonrpc: '2.0', id: 2, method: 'session/new', params: { cwd, mcpServers: [] } })
      return message['id'] === 2 ? readAcpModels(message['result']) : undefined
    }
  }
}

/** Ask once and stop the process; an empty list when the CLI does not answer in time or has no list. */
export async function listCliModels(providerId: CliProviderId, binary: string, timeoutMs = 8000): Promise<CliModelEntry[]> {
  const cwd = mkdtempSync(join(tmpdir(), 'freedive-models-'))
  let child: ChildProcess | undefined
  try {
    const exchange = exchangeFor(providerId, cwd)
    if (!exchange) return []
    const started = spawnCliChild({ binary, args: exchange.args, cwd, ...(exchange.env ? { extraEnv: exchange.env } : {}) })
    child = started
    return await new Promise<CliModelEntry[]>((resolve) => {
      const timer = setTimeout(() => resolve([]), timeoutMs)
      const finish = (models: CliModelEntry[]): void => {
        clearTimeout(timer)
        // Copilot names `auto` twice.
        resolve(models.filter((model, at) => models.findIndex((other) => other.id === model.id) === at))
      }
      const send = (message: Message): void => {
        started.stdin?.write(`${JSON.stringify(message)}\n`)
      }
      let buffer = ''
      started.on('error', () => finish([]))
      started.on('close', () => finish([]))
      started.stdin?.on('error', () => undefined)
      started.stderr?.resume()
      started.stdout?.setEncoding('utf8')
      started.stdout?.on('data', (chunk: string) => {
        buffer += chunk
        if (buffer.length > MAX_LINE) return finish([])
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          let message: Message
          try {
            message = JSON.parse(line) as Message
          } catch {
            continue
          }
          const models = message && typeof message === 'object' ? exchange.next(message, send) : undefined
          if (models) return finish(models)
        }
      })
      send(exchange.first)
    })
  } catch {
    return []
  } finally {
    child?.kill()
    dropTempDir(cwd)
  }
}
