import type { Action } from '@shared/actions'
import { PROVIDER_DESCRIPTORS } from '@shared/provider-descriptors'
import { createInterface } from 'node:readline'
import type { Readable, Writable } from 'node:stream'
import { validateActionPlan } from '../main/core/action-validation'
import { evaluateAction, type PolicyContext } from '../main/core/safety-policy'

export interface McpToolHandlers {
  version: string
  getStatus: () => Promise<Record<string, unknown>>
  listProviders: () => Promise<unknown>
  runDoctor: () => Promise<unknown>
  getPolicyContext: () => PolicyContext
  /** Reach the running app (Freefall Bridge); absent when there is none to reach. */
  control?: (op: 'run' | 'status' | 'stop', text?: string) => Promise<unknown>
}

interface JsonRpcRequest {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
}

interface JsonRpcResponse {
  jsonrpc: '2.0'
  id: string | number | null
  result?: unknown
  error?: { code: number; message: string }
}

const MCP_TOOLS = [
  {
    name: 'freedive_status',
    description: 'Return Freedive active provider, execution mode, approval policy, excluded apps, and OS permission summary.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'freedive_list_providers',
    description: 'List registered Freedive model providers, capabilities, and non-billable readiness status.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'freedive_doctor',
    description: 'Run Freedive environment diagnostics (input driver, capture, permissions, storage, providers).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'freedive_evaluate_action',
    description: 'Evaluate a proposed desktop Action against Freedive SafetyPolicy without injecting OS input.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'object', description: 'Freedive Action payload (e.g. click, type, key, open-app).' }
      },
      required: ['action'],
      additionalProperties: false
    }
  },
  {
    name: 'freedive_run',
    description:
      'Ask the running Freedive app to do something on screen, in plain words, as if the user typed it. Returns at once; poll freedive_task_status. Risky steps still wait for the user to approve, and the user can take over or stop at any time. Needs Settings › Advanced › Let other apps start tasks.',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string', description: 'The request, e.g. "open Calendar and go to next week".' } },
      required: ['text'],
      additionalProperties: false
    }
  },
  {
    name: 'freedive_task_status',
    description:
      "The running app's phase (idle, thinking, acting, awaiting_approval, paused, done, …) and the last finished task: summary, verification (verified, unverified, asked, stopped, rehearsed) and time.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'freedive_stop',
    description: 'Stop the task Freedive is running now.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  }
] as const

const CONTROL_TOOLS: Record<string, 'run' | 'status' | 'stop'> = {
  freedive_run: 'run',
  freedive_task_status: 'status',
  freedive_stop: 'stop'
}

function okText(payload: unknown): { content: Array<{ type: 'text'; text: string }> } {
  return { content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] }
}

/**
 * Pure JSON-RPC 2.0 handler for a single MCP stdio request.
 * Returns null for notifications (no `id`) so stdio stays silent when no reply is expected.
 */
export async function handleMcpMessage(
  raw: string,
  handlers: McpToolHandlers
): Promise<JsonRpcResponse | null> {
  let req: JsonRpcRequest
  try {
    req = JSON.parse(raw) as JsonRpcRequest
  } catch {
    return { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }
  }
  const hasId = req.id !== undefined
  const id = req.id ?? null
  if (!req.method || typeof req.method !== 'string') {
    return hasId ? { jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid Request' } } : null
  }
  if (!hasId) return null

  try {
    switch (req.method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: { name: 'freedive', version: handlers.version }
          }
        }
      case 'ping':
        return { jsonrpc: '2.0', id, result: {} }
      case 'tools/list':
        return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } }
      case 'tools/call': {
        const name = typeof req.params?.['name'] === 'string' ? req.params['name'] : ''
        const args = (req.params?.['arguments'] as Record<string, unknown> | undefined) ?? {}
        if (name === 'freedive_status') {
          return { jsonrpc: '2.0', id, result: okText(await handlers.getStatus()) }
        }
        if (name === 'freedive_list_providers') {
          return { jsonrpc: '2.0', id, result: okText(await handlers.listProviders()) }
        }
        if (name === 'freedive_doctor') {
          return { jsonrpc: '2.0', id, result: okText(await handlers.runDoctor()) }
        }
        const op = CONTROL_TOOLS[name]
        if (op) {
          const text = typeof args['text'] === 'string' ? args['text'] : undefined
          try {
            if (!handlers.control) throw new Error('Freedive is not running.')
            return { jsonrpc: '2.0', id, result: okText(await handlers.control(op, text)) }
          } catch (error) {
            return {
              jsonrpc: '2.0',
              id,
              result: { isError: true, ...okText({ error: error instanceof Error ? error.message : String(error) }) }
            }
          }
        }
        if (name === 'freedive_evaluate_action') {
          const candidate = args['action']
          if (!candidate || typeof candidate !== 'object') {
            return {
              jsonrpc: '2.0',
              id,
              result: { isError: true, ...okText({ error: 'Missing required object argument: action' }) }
            }
          }
          let validated: Action
          try {
            const plan = validateActionPlan({ actions: [candidate] })
            validated = plan.actions[0]!
          } catch (error) {
            return {
              jsonrpc: '2.0',
              id,
              result: {
                isError: true,
                ...okText({ error: error instanceof Error ? error.message : String(error) })
              }
            }
          }
          const decision = evaluateAction(validated, handlers.getPolicyContext())
          return { jsonrpc: '2.0', id, result: okText({ action: validated, decision }) }
        }
        return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${name}` } }
      }
      default:
        return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${req.method}` } }
    }
  } catch (error) {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: error instanceof Error ? error.message : String(error) }
    }
  }
}

export function defaultProviderSummaryList(): Array<{ id: string; label: string; kind: string; defaultModel?: string }> {
  return PROVIDER_DESCRIPTORS.map((d) => ({
    id: d.id,
    label: d.label,
    kind: d.kind,
    ...(d.defaultModel ? { defaultModel: d.defaultModel } : {})
  }))
}

/** Runs the line-delimited JSON-RPC 2.0 MCP server over stdio until input closes. */
export async function runMcpStdioServer(
  handlers: McpToolHandlers,
  input: Readable = process.stdin,
  output: Writable = process.stdout
): Promise<number> {
  const rl = createInterface({ input, crlfDelay: Infinity })
  for await (const line of rl) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const response = await handleMcpMessage(trimmed, handlers)
    if (response) output.write(`${JSON.stringify(response)}\n`)
  }
  return 0
}
