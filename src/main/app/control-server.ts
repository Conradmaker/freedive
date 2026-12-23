import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { connect, createServer } from 'node:net'
import { maskSecrets } from '../core/event-log'

/**
 * Freefall `mcp/__init__.py` Bridge: other apps reach the running Freedive through a
 * loopback port and a random token in a file only this user can read. One JSON line
 * in, one out. A request runs exactly as if typed, so approvals and takeover still apply.
 */
export type ControlOp = 'run' | 'status' | 'stop'

export interface ControlHandlers {
  run(text: string): void
  status(): unknown
  stop(): Promise<void> | void
}

export interface ControlServer {
  close(): void
}

export async function startControlServer(file: string, handlers: ControlHandlers): Promise<ControlServer> {
  const token = randomBytes(32).toString('hex')
  const expected = Buffer.from(token)
  const server = createServer((socket) => {
    let buffer = ''
    socket.setEncoding('utf8')
    socket.setTimeout(5000, () => socket.destroy())
    socket.on('error', () => undefined)
    socket.on('data', async (chunk: string) => {
      buffer += chunk
      if (buffer.length > 16_384) return socket.destroy()
      const end = buffer.indexOf('\n')
      if (end < 0) return
      const reply = (value: unknown): void => {
        const serialized = JSON.stringify(value)
        void socket.end(`${serialized.length > 65_536 ? JSON.stringify({ error: 'response too large' }) : serialized}\n`)
      }
      try {
        const request = JSON.parse(buffer.slice(0, end)) as { token?: unknown; op?: unknown; text?: unknown }
        const given = Buffer.from(String(request.token ?? ''))
        if (given.length !== expected.length || !timingSafeEqual(given, expected)) return reply({ error: 'unauthorized' })
        if (request.op === 'run') {
          const text = typeof request.text === 'string' ? request.text.trim().slice(0, 2000) : ''
          if (!text) return reply({ error: 'text is required' })
          handlers.run(text)
          return reply({ value: { started: true } })
        }
        if (request.op === 'status') return reply({ value: handlers.status() })
        if (request.op === 'stop') {
          await handlers.stop()
          return reply({ value: { stopped: true } })
        }
        reply({ error: 'unknown op' })
      } catch (error) {
        const msg = error instanceof Error ? maskSecrets(error.message).slice(0, 160) : 'bad request'
        reply({ error: msg.startsWith('Unexpected') ? 'bad request' : msg })
      }
    })
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  writeFileSync(file, JSON.stringify({ port, token }), { mode: 0o600 })
  return {
    close() {
      server.close()
      rmSync(file, { force: true })
    }
  }
}

/** Client side, for `freedive mcp`: undefined when Freedive is not running or does not allow it. */
export async function callControl(file: string, op: ControlOp, text?: string): Promise<unknown> {
  let endpoint: { port: number; token: string }
  try {
    endpoint = JSON.parse(readFileSync(file, 'utf8')) as { port: number; token: string }
  } catch {
    throw new Error('Freedive is not running, or Settings › Advanced › Let other apps start tasks is off.')
  }
  const line = await new Promise<string>((resolve, reject) => {
    const socket = connect(endpoint.port, '127.0.0.1')
    let data = ''
    socket.setEncoding('utf8')
    socket.setTimeout(5000, () => socket.destroy(new Error('Freedive did not answer.')))
    socket.on('connect', () => socket.write(`${JSON.stringify({ token: endpoint.token, op, text })}\n`))
    socket.on('data', (chunk: string) => (data += chunk))
    socket.on('end', () => resolve(data))
    socket.on('error', () => reject(new Error('Freedive is not running, or Settings › Advanced › Let other apps start tasks is off.')))
  })
  const response = JSON.parse(line) as { value?: unknown; error?: string }
  if (response.error) throw new Error(response.error)
  return response.value
}
