import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { describe, expect, it, vi } from 'vitest'
import type { EngineEvent } from '../../src/shared/events'
import type { Provider, ProviderRequest } from '../../src/shared/provider'
import { PanelVisibilityGuard } from '../../src/main/app/window-guard'
import { Orchestrator, type ObservedFrame } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { withBorrowedCursor } from '../../src/main/platform/cursor-borrow'
import { MacOsAxClient, sanitizeFocusedField } from '../../src/main/platform/macos-ax'
import { createClipboardDeps, pastePreservingClipboard, shouldUseClipboardPaste } from '../../src/main/platform/paste'
import { FREEDIVE_WIN_EXTRA_INFO, encodeWheelDelta } from '../../src/main/platform/windows'

function makeFakeAxChild(replies: Record<string, unknown>[]): ChildProcessWithoutNullStreams {
  const proc = new EventEmitter() as unknown as ChildProcessWithoutNullStreams
  const stdin = new PassThrough()
  const stdout = new PassThrough()
  const stderr = new PassThrough()
  let idx = 0
  stdin.on('data', (chunk: Buffer) => {
    const lines = chunk.toString('utf8').split('\n').filter(Boolean)
    for (const line of lines) {
      const req = JSON.parse(line) as { id: number }
      const reply = replies[idx++] ?? { ok: true }
      stdout.write(`${JSON.stringify({ id: req.id, ...reply })}\n`)
    }
  })
  Object.assign(proc, {
    stdin,
    stdout,
    stderr,
    kill: vi.fn()
  })
  queueMicrotask(() => {
    stdout.write(`${JSON.stringify({ ready: true, trusted: true })}\n`)
  })
  return proc
}

const DISPLAY = {
  id: 1,
  label: 'Main',
  bounds: { x: 0, y: 0, width: 1000, height: 1000 },
  workArea: { x: 0, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: true
}

function makeFrame(tag: string, at = 1000): ObservedFrame {
  return {
    mimeType: 'image/jpeg',
    dataBase64: Buffer.from(tag).toString('base64'),
    width: 1000,
    height: 1000,
    display: DISPLAY,
    capturedAt: at
  }
}

describe('Wave 3: Cross-platform native control, AX focused field & panel guard', () => {
  it('sanitizes AX focused field info and scrubs secure/secret labels', () => {
    expect(
      sanitizeFocusedField({ role: 'SearchField', label: 'Search Google', editable: true, secure: false })
    ).toEqual({
      role: 'SearchField',
      label: 'Search Google',
      editable: true,
      secure: false
    })

    // Secure fields must ALWAYS force editable=false and strip label.
    expect(
      sanitizeFocusedField({ role: 'SecureTextField', label: 'MyPassword123', editable: true, secure: true })
    ).toEqual({
      role: 'SecureTextField',
      editable: false,
      secure: true
    })

    // Secret-like labels on normal fields are scrubbed.
    const scrubbed = sanitizeFocusedField({
      role: 'TextField',
      label: 'Token sk-proj-abc123456789012345678',
      editable: true,
      secure: false
    })
    expect(scrubbed?.label).toBeUndefined()
    expect(scrubbed?.editable).toBe(true)
  })

  it('propagates focused field info from freedive-ax active and query responses', async () => {
    const client = new MacOsAxClient('/fake/freedive-ax', () =>
      makeFakeAxChild([
        {
          ok: true,
          app: { name: 'Safari', pid: 101 },
          secure: false,
          focused: { role: 'SearchField', label: 'Address', editable: true, secure: false }
        },
        {
          ok: true,
          app: { name: 'Safari', pid: 101 },
          secure: false,
          focused: { role: 'TextField', label: 'Verification code 123456', editable: true, secure: false },
          elements: [{ role: 'Button', label: 'Go', cx: 500, cy: 200, width: 60, height: 30 }]
        }
      ])
    )

    const active = await client.active()
    expect(active?.focused).toEqual({
      role: 'SearchField',
      label: 'Address',
      editable: true,
      secure: false
    })

    const query = await client.query(DISPLAY.bounds)
    expect(query?.focused).toEqual({
      role: 'TextField',
      editable: true,
      secure: false
    })
    expect(query?.elements).toHaveLength(1)
    client.close()
  })

  it('enables Freefall fast_path typing without confirmation when AX reports an already-focused SearchField in Safari', async () => {
    const events: EngineEvent[] = []
    const execute = vi.fn().mockResolvedValue({ ok: true })
    const provider: Provider = {
      descriptor: {
        id: 'openai',
        label: 'Mock',
        kind: 'turn',
        transport: 'offline',
        description: 'mock',
        capabilities: {
          vision: true,
          voiceInput: false,
          voiceOutput: false,
          structuredOutput: true,
          streaming: false,
          tools: false,
          requiresApiKey: false,
          requiresCli: false
        }
      },
      async plan(_req: ProviderRequest) {
        return {
          providerId: 'openai',
          actions: [{ type: 'type', text: 'weather in Seoul' }, { type: 'done', summary: 'Typed query' }]
        }
      }
    }

    const orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'mock', execute, releaseKeys: vi.fn().mockResolvedValue(undefined) },
        activeApp: () => ({ name: 'Safari', title: 'Google' }),
        focusedField: () => ({ role: 'SearchField', label: 'Search', editable: true, secure: false })
      },
      frames: { snapshot: vi.fn().mockResolvedValue(makeFrame('google', 1000)) },
      getProvider: () => provider,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        // risky-only normally prompts before arbitrary typing, EXCEPT safe SearchField/TextField fast_path!
        approvalMode: 'risky-only',
        providerId: 'openai',
        ttsEnabled: false,
        localCommands: false
      }),
      emit: (ev) => events.push(ev),
      now: () => 1100,
      sleep: async () => undefined
    })

    await orchestrator.sendText('search weather in Seoul')
    expect(events.some((e) => e.type === 'approval.request')).toBe(false)
    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'type', text: 'weather in Seoul' }),
      expect.anything()
    )
  })

  it('restores borrowed cursor with hand-delta compensation and exports Windows self-event tag', async () => {
    let pos = { x: 100, y: 200 }
    const moved: Array<{ x: number; y: number }> = []
    await withBorrowedCursor(
      { x: 600, y: 400 },
      DISPLAY.bounds,
      {
        readPosition: () => pos,
        moveTo: async (pt) => {
          moved.push(pt)
          pos = pt
        }
      },
      async () => {
        // Simulate clicking at (600, 400) while user nudged hand +15px right.
        pos = { x: 615, y: 400 }
      }
    )
    expect(moved).toEqual([{ x: 115, y: 200 }])
    expect(FREEDIVE_WIN_EXTRA_INFO).toBe(0x46524456)
    expect(encodeWheelDelta('up', 2)).toBe(240)
    expect(encodeWheelDelta('down', 1)).toBe((-120) >>> 0)
  })

  it('provides cross-platform clipboard paste helpers and preserves user clipboard safely', async () => {
    expect(shouldUseClipboardPaste('short')).toBe(false)
    expect(shouldUseClipboardPaste('a'.repeat(50))).toBe(true)
    expect(shouldUseClipboardPaste(`${'a'.repeat(50)}\nsecond line`)).toBe(false)

    // Verify cross-platform factory constructs deps cleanly for darwin/win32/linux.
    const winDeps = createClipboardDeps('win32', async () => undefined, async () => undefined)
    const linuxDeps = createClipboardDeps('linux', async () => undefined, async () => undefined)
    expect(typeof winDeps.readClipboard).toBe('function')
    expect(typeof linuxDeps.writeClipboard).toBe('function')

    let clipboard = 'original-secret-note'
    const ok = await pastePreservingClipboard('pasted-text-over-40-chars-long-string-here', {
      readClipboard: async () => clipboard,
      writeClipboard: async (t) => {
        clipboard = t
        return true
      },
      pressPaste: async () => undefined,
      delay: async () => undefined
    })
    expect(ok).toBe(true)
    expect(clipboard).toBe('original-secret-note')
  })

  it('enforces PanelVisibilityGuard state machine so manual hides are never overridden', () => {
    const guard = new PanelVisibilityGuard('shown')
    expect(guard.park({ x: 300, y: 400 })).toBe(true)
    expect(guard.state).toBe('parked')
    expect(guard.parkedPoint).toEqual({ x: 300, y: 400 })

    // OS observing the panel hidden while self-parked must NOT downgrade to hidden-by-user.
    expect(guard.review(false)).toBe('parked')
    expect(guard.restore()).toBe(true)
    expect(guard.state).toBe('shown')
    expect(guard.restore()).toBe(false)

    // If user manually hides the panel, neither park() nor restore() may pop it back up.
    guard.userHide()
    expect(guard.state).toBe('hidden-by-user')
    expect(guard.park({ x: 100, y: 100 })).toBe(false)
    expect(guard.restore()).toBe(false)

    guard.userShow()
    expect(guard.state).toBe('shown')
  })
})
