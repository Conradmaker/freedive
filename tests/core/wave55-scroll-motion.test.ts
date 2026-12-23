import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import { Orchestrator, type FrameSource } from '../../src/main/core/orchestrator'
import { scrollMotion, type MotionBitmap } from '../../src/main/core/scroll-motion'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

// A textured page; `shift` scrolls it (content at row y now shows row y + shift), on the whole frame or only the
// right-hand pane (Opensky test/action-outcomes.test.js).
const frame = (shift = 0, side: 'all' | 'right' = 'all', noise = 0): MotionBitmap => {
  const width = 240
  const height = 170
  const bytes = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const row = y + (side === 'all' || x > 165 ? shift : 0)
      const c = 30 + (Math.abs(Math.floor(Math.sin(row * 45 + x * 113) * 100000)) % 180) + noise
      const offset = (y * width + x) * 4
      bytes.fill(c, offset, offset + 3)
      bytes[offset + 3] = 255
    }
  }
  return { width, height, bytes }
}

describe('Wave 20: a scroll counts only when the content under the wheel moved that way (Opensky 16)', () => {
  const a = frame()
  const at = { x: 200, y: 550, dy: 1 }

  it('reads the direction and the pane under the wheel', () => {
    expect(scrollMotion(a, frame(37, 'all', 4), at)).toBe('moved')
    expect(scrollMotion(a, frame(-13), { ...at, dy: -1 })).toBe('moved')
    // Moved the other way.
    expect(scrollMotion(a, frame(-13), at)).toBe('still')
    // Only the right-hand pane scrolled: not the one under a wheel on the left, the one under a wheel on the right.
    expect(scrollMotion(a, frame(31, 'right'), at)).toBe('still')
    expect(scrollMotion(a, frame(31, 'right'), { ...at, x: 875 })).toBe('moved')
    // The end of the page: nothing under the wheel changed.
    expect(scrollMotion(a, frame(0), at)).toBe('still')
  })

  it('sees a pale page move, also with the wheel in the margin beside its text (TASK-65)', () => {
    // Letters `ink` darker than the page, in the left part only.
    const inked = (line: number, column: number, part: number): boolean => Math.abs(Math.sin(line * 127.1 + column * 311.7 + part * 74.7) * 43758.5453) % 1 > 0.55
    const text = (shift: number, ink: number, clock = 0): MotionBitmap => {
      const [width, height] = [600, 400]
      const bytes = new Uint8Array(width * height * 4).fill(250)
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const row = y + shift
          const letter = x < 200 && row % 16 < 9 && inked(Math.floor(row / 16), Math.floor(x / 5), row % 16)
          if (letter || (clock && x > 560 && y < 16 && (x + y + clock) % 3 === 0)) bytes.fill(250 - ink, (y * width + x) * 4, (y * width + x) * 4 + 3)
        }
      }
      return { width, height, bytes }
    }
    for (const ink of [220, 60, 24]) {
      for (const x of [150, 900]) {
        expect(scrollMotion(text(0, ink), text(70, ink), { x, y: 500, dy: 1 }), `${ink} at ${x}`).toBe('moved')
        // The end of the page, with a clock that goes on.
        expect(scrollMotion(text(0, ink, 1), text(0, ink, 2), { x, y: 500, dy: 1 }), `${ink} at ${x}, still`).not.toBe('moved')
      }
    }
  })

  it('leaves the call open when there is nothing to compare', () => {
    expect(scrollMotion(a, { ...a, width: 180 }, at)).toBe('unknown')
    expect(scrollMotion(a, frame(18), { ...at, x: -100 })).toBe('unknown')
    expect(scrollMotion(a, frame(18), { ...at, dy: 0 })).toBe('unknown')
    expect(scrollMotion(null, frame(18), at)).toBe('unknown')
    // A blank area under the wheel where only a few pixels changed (a caret): too little to tell.
    const blank = { width: 240, height: 170, bytes: new Uint8Array(240 * 170 * 4).fill(240) }
    const caret = { ...blank, bytes: Uint8Array.from(blank.bytes) }
    for (let y = 80; y < 86; y++) caret.bytes.fill(0, (y * 240 + 120) * 4, (y * 240 + 120) * 4 + 3)
    expect(scrollMotion(blank, caret, { x: 500, y: 500, dy: 1 })).toBe('unknown')
  })

  it('does not count a scroll at the end of a page as done when a clock elsewhere changed', async () => {
    const display: DisplaySnapshot = {
      id: 1,
      name: 'Test',
      bounds: { x: 0, y: 0, width: 1000, height: 1000 },
      workArea: { x: 0, y: 0, width: 1000, height: 1000 },
      scaleFactor: 1,
      primary: true
    }
    const run = async (motion: 'moved' | 'still' | undefined) => {
      const replies: ProviderResponse[] = [
        { providerId: 'scripted', actions: [{ type: 'scroll', direction: 'down', amount: 3, x: 500, y: 500 } as Action] },
        { providerId: 'scripted', actions: [{ type: 'scroll', direction: 'down', amount: 10, x: 500, y: 500 } as Action] },
        { providerId: 'scripted', actions: [{ type: 'done', summary: 'Reached the end.' }] }
      ]
      const requests: ProviderRequest[] = []
      const provider: Provider = {
        descriptor: {
          id: 'scripted',
          label: 'Scripted',
          kind: 'turn',
          transport: 'offline',
          description: 'test',
          capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false }
        },
        plan: async (request) => {
          requests.push(request)
          return replies.shift() ?? { providerId: 'scripted', actions: [{ type: 'done' }] }
        }
      }
      const executed: Action[] = []
      const events: EngineEvent[] = []
      const settings: FreediveSettings = { ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', localCommands: false, ttsEnabled: false }
      let shot = 0
      const frames: FrameSource = {
        // A new picture every time: the menu-bar clock ticks.
        snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `AAA${shot++}`, width: 640, height: 400, display, capturedAt: Date.now() }),
        // The whole frame changed (the clock), nothing at the wheel.
        diffFrames: async (_before, _after, point) =>
          point ? { score: 0, changedRatio: 0, frameScore: 3, frameChangedRatio: 0.01 } : { score: 3, changedRatio: 0.01 },
        ...(motion ? { scrollMotion: async () => motion } : {})
      }
      const orchestrator = new Orchestrator({
        platform: {
          driver: {
            id: 'fake',
            execute: async (action) => {
              executed.push(action)
              return { ok: true }
            },
            releaseKeys: async () => undefined
          },
          activeApp: () => ({ name: 'Safari', title: 'Long page' }),
          isSecureFieldFocused: () => false
        },
        frames,
        getProvider: () => provider,
        settings: () => settings,
        emit: (event) => events.push(event),
        sleep: async () => undefined,
        maxSteps: 4
      })
      await orchestrator.sendText('find the comments at the bottom')
      return { scrolls: executed.filter((a) => a.type === 'scroll').length, requests, events }
    }
    // Without the check (and before it): the clock made the first scroll "done", so the second ran too.
    expect((await run(undefined)).scrolls).toBe(2)
    const still = await run('still')
    expect(still.scrolls).toBe(1)
    expect(still.events.some((e) => e.type === 'action' && e.status === 'skipped' && e.detail === 'stalled')).toBe(true)
    expect(JSON.stringify(still.requests[1])).toMatch(/Nothing scrolled there/)
    // A page that did scroll: both run.
    expect((await run('moved')).scrolls).toBe(2)
  })
})
