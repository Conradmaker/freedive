import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { describe, expect, it, vi } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { Provider, ProviderDescriptor } from '@shared/provider'
import { MacOsAxClient, mapRawAxElements, type SpawnAxHelper } from '../../src/main/platform/macos-ax'
import { Orchestrator, type InputDriver } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

function fakeAxChild(
  handler: (req: Record<string, unknown>, write: (obj: Record<string, unknown>) => void) => void,
  ready = true
): ChildProcessWithoutNullStreams {
  const child = new EventEmitter() as ChildProcessWithoutNullStreams
  const stdin = new PassThrough()
  const stdout = new PassThrough()
  const stderr = new PassThrough()
  Object.assign(child, {
    stdin,
    stdout,
    stderr,
    kill: vi.fn(() => {
      child.emit('exit', 0, null)
      return true
    })
  })
  const write = (obj: Record<string, unknown>): void => {
    stdout.write(`${JSON.stringify(obj)}\n`)
  }
  queueMicrotask(() => write({ ready, trusted: true }))
  let buf = ''
  stdin.setEncoding('utf8')
  stdin.on('data', (chunk: string) => {
    buf += chunk
    for (let nl = buf.indexOf('\n'); nl !== -1; nl = buf.indexOf('\n')) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (!line) continue
      handler(JSON.parse(line) as Record<string, unknown>, write)
    }
  })
  return child
}

describe('MacOsAxClient', () => {
  it('maps global DIP element centers into deduplicated [0, 1000] display coordinates', () => {
    const mapped = mapRawAxElements(
      [
        { role: 'Button', label: 'Search', cx: 640, cy: 400, handle: '1:0', pressable: true },
        { role: 'Button', label: 'Search', cx: 642, cy: 401, handle: '1:1', pressable: true },
        { role: 'Link', label: 'Offscreen', cx: -50, cy: 100 },
        { role: 'TextField', label: 'Query', cx: 320, cy: 200, handle: '1:2', pressable: false }
      ],
      { x: 0, y: 0, width: 1280, height: 800 }
    )
    expect(mapped).toEqual([
      { role: 'Button', label: 'Search', x: 500, y: 500, axHandle: '1:0', pressable: true },
      { role: 'TextField', label: 'Query', x: 250, y: 250, axHandle: '1:2', pressable: false }
    ])
  })

  it('hands on what an app is called on disk, with the names of installed apps and the windows at a point (TASK-97)', async () => {
    const client = new MacOsAxClient('/fake/ax', () =>
      fakeAxChild((req, write) => {
        if (req.cmd === 'names') write({ id: req.id, ok: true, called: ['연락처', ''] })
        else write({ id: req.id, ok: true, stacks: [[{ pid: 7, owner: '메모', bundleId: 'com.apple.Notes', file: 'Notes', layer: 0 }, { pid: 8, owner: 'Dock', bundleId: '', file: '', layer: 20 }]] })
      })
    )
    expect(await client.appNames(['/a/Contacts.app', '/a/Arc.app'])).toEqual(['연락처', ''])
    expect(await client.windowsAt([{ x: 1, y: 1 }])).toEqual([[{ pid: 7, owner: '메모', bundleId: 'com.apple.Notes', file: 'Notes', layer: 0 }, { pid: 8, owner: 'Dock', bundleId: '', layer: 20 }]])
    client.close()
  })

  it('handles active, query, press, focus, and activate over JSONL IPC', async () => {
    const seenCmds: string[] = []
    const spawn: SpawnAxHelper = () =>
      fakeAxChild((req, write) => {
        seenCmds.push(String(req.cmd))
        if (req.cmd === 'active') {
          write({
            id: req.id,
            ok: true,
            secure: false,
            app: { name: 'Safari', pid: 42, title: 'Docs', bounds: { x: 0, y: 0, width: 1280, height: 800 } }
          })
        } else if (req.cmd === 'query') {
          write({
            id: req.id,
            ok: true,
            secure: false,
            app: { name: 'Safari', pid: 42, title: 'Docs' },
            elements: [
              { role: 'Button', label: 'Sign In', cx: 640, cy: 400, handle: '1:0', pressable: true }
            ]
          })
        } else if (req.cmd === 'press' || req.cmd === 'focus' || req.cmd === 'activate') {
          write({ id: req.id, ok: true })
        }
      })

    const client = new MacOsAxClient('/fake/freedive-ax', spawn)
    const active = await client.active()
    expect(active?.app?.name).toBe('Safari')
    expect(active?.secure).toBe(false)

    const queried = await client.query({ x: 0, y: 0, width: 1280, height: 800 })
    expect(queried?.elements).toHaveLength(1)
    expect(queried?.elements[0]?.axHandle).toBe('1:0')
    expect(queried?.elements[0]?.pressable).toBe(true)

    expect(await client.press('1:0')).toBe(true)
    expect(await client.focus('1:0')).toBe(true)
    expect(await client.activate('Safari')).toBe(true)
    expect(seenCmds).toEqual(['active', 'query', 'press', 'focus', 'activate'])
    client.close()
  })

  it('never calls a press that was sent but not answered in time a failed one', async () => {
    const answers: Record<string, unknown> = { slow: { ok: true, late: true }, gone: { ok: false, error: 'stale-handle' }, open: { ok: false, error: 'in-the-open' } }
    let deadline = 0
    const spawn: SpawnAxHelper = () => fakeAxChild((req, write) => { deadline = Number(req.before ?? 0); if (answers[String(req.handle)]) write({ id: req.id, ...(answers[String(req.handle)] as object) }) })
    const client = new MacOsAxClient('/fake/freedive-ax', spawn)
    expect(await client.press('slow')).toBe('sent')
    expect(await client.press('gone')).toBe(false)
    expect(await client.pressIfCovered('open')).toBe(false)
    // The helper is behind with other work: the press is still in its queue.
    expect(await client.press('silent')).toBe('sent')
    // Only asked whether something lies over it: a click follows, and the helper may not press after that.
    const asked = Date.now()
    expect(await client.pressIfCovered('silent')).toBe(false)
    expect(deadline).toBeGreaterThan(asked)
    expect(deadline).toBeLessThan(Date.now() - 100)
    client.close()
  })

  it('returns empty elements when secure field is focused', async () => {
    const spawn: SpawnAxHelper = () =>
      fakeAxChild((req, write) => {
        write({
          id: req.id,
          ok: true,
          secure: true,
          elements: [{ role: 'TextField', label: 'Password', cx: 500, cy: 500 }]
        })
      })
    const client = new MacOsAxClient('/fake/freedive-ax', spawn)
    const res = await client.query({ x: 0, y: 0, width: 1000, height: 1000 })
    expect(res?.secure).toBe(true)
    expect(res?.elements).toEqual([])
    client.close()
  })

  it('marks client unavailable when helper reports ready: false', async () => {
    const client = new MacOsAxClient('/fake/freedive-ax', () => fakeAxChild(() => undefined, false))
    expect(await client.active()).toBeNull()
    expect(client.available).toBe(false)
  })
})

describe('Orchestrator parallel AX refresh and background AXPress', () => {
  const display: DisplaySnapshot = {
    id: 1,
    name: 'Main',
    bounds: { x: 0, y: 0, width: 1000, height: 1000 },
    workArea: { x: 0, y: 0, width: 1000, height: 1000 },
    scaleFactor: 1,
    primary: true
  }

  const descriptor: ProviderDescriptor = {
    id: 'test-ax',
    label: 'Test AX',
    kind: 'turn',
    transport: 'offline',
    description: 'test',
    capabilities: {
      vision: true,
      streaming: false,
      voiceInput: false,
      voiceOutput: false,
      structuredOutput: true,
      tools: false,
      requiresApiKey: false,
      requiresCli: false
    }
  }

  it('refreshes live AX elements before building Step 0 prompt and uses AXPress in background mode', async () => {
    let elements: Array<{ role: string; label: string; x: number; y: number; axHandle?: string; pressable?: boolean }> = []
    const pressed: string[] = []
    const executed: Action[] = []
    const driver: InputDriver = {
      id: 'fake',
      execute: async (action) => {
        executed.push(action)
        return { ok: true }
      },
      releaseKeys: async () => undefined
    }
    let capturedPrompt = ''
    const provider: Provider = {
      descriptor,
      plan: async (req) => {
        capturedPrompt = req.prompt
        return {
          providerId: 'test-ax',
          actions: [{ type: 'click', x: 0, y: 0, element: 1 }, { type: 'done', summary: 'Pressed' }]
        }
      }
    }
    const orchestrator = new Orchestrator({
      platform: {
        driver,
        activeApp: () => ({ name: 'Safari', title: 'Home' }),
        isSecureFieldFocused: () => false,
        inBackground: () => true,
        visibleElements: () => elements,
        refreshElements: async () => {
          elements = [{ role: 'Button', label: 'Continue', x: 500, y: 400, axHandle: '2:0', pressable: true }]
          return elements
        },
        pressElement: async (handle) => {
          pressed.push(handle)
          return true
        }
      },
      frames: {
        snapshot: async () => ({
          mimeType: 'image/jpeg',
          dataBase64: 'AAA',
          width: 1000,
          height: 1000,
          display,
          capturedAt: Date.now()
        })
      },
      getProvider: () => provider,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        providerId: 'test-ax',
        approvalMode: 'full-access',
        localCommands: false
      }),
      emit: () => undefined
    })

    await orchestrator.sendText('continue to next step')
    expect(capturedPrompt).toContain('#1')
    expect(capturedPrompt).toContain('Continue')
    expect(pressed).toEqual(['2:0'])
    // Click was fulfilled directly via native AXPress — CGEvent click was not needed!
    expect(executed.filter((a) => a.type === 'click')).toHaveLength(0)
  })
})
