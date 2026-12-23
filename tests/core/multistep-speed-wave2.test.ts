import { describe, expect, it, vi } from 'vitest'
import type { DisplaySnapshot } from '@shared/bridge'
import { CaptureController, type CaptureBackend } from '../../src/main/capture/capture-controller'
import { cleanAxLabel } from '../../src/main/core/element-table'
import { Orchestrator, type ObservedFrame, type InputDriver } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import type { Provider, ProviderRequest, ProviderResponse } from '@shared/provider'

const DISPLAY: DisplaySnapshot = {
  id: 1,
  name: 'Main',
  bounds: { x: 0, y: 0, width: 1280, height: 800 },
  workArea: { x: 0, y: 0, width: 1280, height: 800 },
  scaleFactor: 1,
  primary: true
}

function makeFrame(tag: string, at: number): ObservedFrame {
  return {
    mimeType: 'image/jpeg',
    dataBase64: tag,
    width: 1280,
    height: 800,
    display: DISPLAY,
    capturedAt: at
  }
}

describe('Wave 2: capture gate JPEG skip, cleanAxLabel precision, and multi-step orchestrator latency', () => {
  it('skips main-thread JPEG encoding on unchanged background polls', async () => {
    let toJpegCalls = 0
    const bitmap = Buffer.alloc(64 * 40 * 4, 90)
    const fakeImg = {
      isEmpty: () => false,
      getSize: () => ({ width: 64, height: 40 }),
      resize: () => fakeImg,
      toBitmap: () => bitmap,
      toJPEG: () => {
        toJpegCalls += 1
        return Buffer.from('jpeg-bytes')
      },
      crop: () => fakeImg
    }
    const backend: CaptureBackend = {
      getDisplays: () => [{ id: 1, bounds: DISPLAY.bounds, workArea: DISPLAY.workArea, scaleFactor: 1 }],
      getPrimaryDisplay: () => ({ id: 1, bounds: DISPLAY.bounds, workArea: DISPLAY.workArea, scaleFactor: 1 }),
      getCursorPoint: () => ({ x: 100, y: 100 }),
      getSources: async () => [{ id: 'screen:1:0', name: 'Main', display_id: '1', thumbnail: fakeImg as never }]
    }
    let now = 1000
    const controller = new CaptureController({ backend, now: () => now, maxEdge: 1280 })
    // First snapshot always encodes.
    await controller.snapshot()
    expect(toJpegCalls).toBe(1)

    // Subsequent background poll on identical pixels must NOT encode JPEG again.
    now = 1500
    const pollFn = (controller as unknown as { captureNow: (o: { fromPoll?: boolean }) => Promise<ObservedFrame | null> }).captureNow
    const polled = await pollFn.call(controller, { fromPoll: true })
    expect(polled).not.toBeNull()
    expect(polled?.capturedAt).toBe(1500)
    expect(toJpegCalls).toBe(1)
  })

  it('preserves System Settings and date labels in cleanAxLabel while scrubbing secrets/OTPs', () => {
    expect(cleanAxLabel('Passwords')).toBe('Passwords')
    expect(cleanAxLabel('Touch ID & Password')).toBe('Touch ID & Password')
    expect(cleanAxLabel('API Keys')).toBe('API Keys')
    expect(cleanAxLabel('2026-12-20')).toBe('2026-12-20')
    expect(cleanAxLabel('Verification code 849201')).toBe('')
    expect(cleanAxLabel('OTP 492810')).toBe('')
    expect(cleanAxLabel('password: hunter2')).toBe('')
    expect(cleanAxLabel('key sk-proj-abc12345678901234567890')).toBe('')
    expect(cleanAxLabel('4111 1111 1111 1111')).toBe('')
  })

  it('does not force an extra LLM round-trip when a batched [click, type, done] verifies on type', async () => {
    let calls = 0
    let frameSeq = 0
    const provider: Provider = {
      descriptor: {
        id: 'scripted',
        label: 'Scripted',
        kind: 'turn',
        transport: 'http',
        description: 'test',
        capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false }
      },
      async plan(_req: ProviderRequest): Promise<ProviderResponse> {
        calls += 1
        return {
          providerId: 'scripted',
          actions: [
            { type: 'click', x: 500, y: 100, label: 'Search' },
            { type: 'type', text: 'lo-fi' },
            { type: 'done', summary: 'Typed lo-fi' }
          ]
        }
      }
    }
    let typed = false
    const driver: InputDriver = {
      id: 'fake',
      execute: async (action) => {
        if (action.type === 'type') typed = true
        return { ok: true }
      },
      releaseKeys: async () => undefined
    }
    const settings: FreediveSettings = {
      ...DEFAULT_SETTINGS,
      mode: 'drive',
      approvalMode: 'full-access',
      actionSpeed: 'fast',
      localCommands: false,
      providerId: 'scripted'
    }
    const events: unknown[] = []
    const orchestrator = new Orchestrator({
      platform: { driver, activeApp: () => ({ name: 'Spotify' }) },
      frames: {
        snapshot: async () => makeFrame(typed ? `after-type-${++frameSeq}` : 'before', 1000 + frameSeq * 10),
        diffFrames: async (before, after) =>
          before.dataBase64 === after.dataBase64
            ? { score: 0, changedRatio: 0 }
            : { score: 25, changedRatio: 0.12 }
      },
      getProvider: () => provider,
      settings: () => settings,
      emit: (e) => events.push(e)
    })

    await orchestrator.sendText('search for lo-fi')
    // Click landed on already-focused box (no diff), type changed the screen -> confirmedDone in 1 LLM call!
    expect(calls).toBe(1)
    expect(events.some((e) => (e as { type?: string; verification?: string }).type === 'session.done' && (e as { verification?: string }).verification === 'verified')).toBe(true)
  })

  it('does not block Step 1 -> Step 2 transition waiting for intermediate TTS narration', async () => {
    let resolveSpeak!: () => void
    let speakCalls = 0
    let stepCalls = 0
    const provider: Provider = {
      descriptor: {
        id: 'scripted',
        label: 'Scripted',
        kind: 'turn',
        transport: 'http',
        description: 'test',
        capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false }
      },
      async plan(): Promise<ProviderResponse> {
        stepCalls += 1
        if (stepCalls === 1) {
          return {
            providerId: 'scripted',
            actions: [
              { type: 'open-app', app: 'Spotify' },
              { type: 'say', text: 'Opening Spotify now' }
            ]
          }
        }
        return {
          providerId: 'scripted',
          actions: [{ type: 'done', summary: 'Finished' }]
        }
      }
    }
    let opened = false
    const settings: FreediveSettings = {
      ...DEFAULT_SETTINGS,
      mode: 'drive',
      approvalMode: 'full-access',
      actionSpeed: 'fast',
      ttsEnabled: true,
      localCommands: false,
      promptInjectionGuard: false,
      providerId: 'scripted'
    }
    const orchestrator = new Orchestrator({
      platform: {
        driver: {
          id: 'fake',
          execute: async (action) => {
            if (action.type === 'open-app') opened = true
            return { ok: true }
          },
          releaseKeys: async () => undefined
        },
        activeApp: () => ({ name: opened ? 'Spotify' : 'Finder' })
      },
      frames: {
        snapshot: async () => makeFrame(opened ? 'spotify' : 'finder', Date.now()),
        diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 30, changedRatio: 0.4 })
      },
      getProvider: () => provider,
      settings: () => settings,
      maxSteps: 5,
      emit: () => undefined,
      speak: async () => {
        speakCalls += 1
        await new Promise<void>((resolve) => {
          resolveSpeak = resolve
        })
      }
    })

    const turn = orchestrator.sendText('open Spotify and play music')
    // Step 2 MUST run even while Step 1's TTS promise is still unresolved!
    await vi.waitFor(() => expect(stepCalls).toBe(2), { timeout: 1500 })
    expect(speakCalls).toBe(1)
    resolveSpeak()
    await turn
  })

  it('uses foreground direct AXPress in fast pacing and caches controlNames lookups', async () => {
    const pressElement = vi.fn(async () => true)
    const driverExecute = vi.fn(async () => ({ ok: true }))
    const controlNames = vi.fn(async () => ['Dictation'])
    const elements = [{ role: 'Button', label: 'Dictation', x: 500, y: 500, axHandle: '1:0', pressable: true }]
    const settings: FreediveSettings = {
      ...DEFAULT_SETTINGS,
      mode: 'drive',
      approvalMode: 'full-access',
      actionSpeed: 'fast',
      localCommands: true,
      providerId: 'scripted'
    }
    const orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'fake', execute: driverExecute, releaseKeys: async () => undefined },
        activeApp: () => ({ name: 'Settings' }),
        visibleElements: () => elements,
        refreshElements: async () => elements,
        pressElement
      },
      frames: {
        snapshot: async () => makeFrame('s', Date.now())
      },
      getProvider: () => ({
        descriptor: {
          id: 'scripted',
          label: 'Scripted',
          kind: 'turn',
          transport: 'http',
          description: 'd',
          capabilities: { vision: false, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false }
        },
        plan: async () => ({ providerId: 'scripted', actions: [{ type: 'done' }] })
      }),
      settings: () => settings,
      maxSteps: 5,
      emit: () => undefined,
      controlNames
    })

    await orchestrator.sendText('받아쓰기 눌러줘')
    await orchestrator.sendText('받아쓰기 눌러줘')
    // Cached after first lookup!
    expect(controlNames).toHaveBeenCalledTimes(1)
    // Direct AXPress fired in fast foreground mode without synthetic pointer click!
    expect(pressElement).toHaveBeenCalledWith('1:0')
    expect(driverExecute).not.toHaveBeenCalled()
  })
})
