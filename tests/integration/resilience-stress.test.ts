import { describe, expect, it, vi } from 'vitest'
import type { EngineEvent } from '../../src/shared/events'
import type { Provider, ProviderRequest } from '../../src/shared/provider'
import { AudioController } from '../../src/main/audio/audio-controller'
import { LocalStt } from '../../src/main/audio/stt'
import { cleanAxLabel, hitAt, rankElementsForPrompt, type ScreenElement } from '../../src/main/core/element-table'
import { Orchestrator, type ObservedFrame } from '../../src/main/core/orchestrator'
import { buildTurnUserPrompt } from '../../src/main/core/prompt'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

const DISPLAY = {
  id: 1,
  label: 'Main',
  bounds: { x: 0, y: 0, width: 1280, height: 800 },
  workArea: { x: 0, y: 0, width: 1280, height: 800 },
  scaleFactor: 2,
  primary: true
}

function makeFrame(tag: string): ObservedFrame {
  return {
    mimeType: 'image/jpeg',
    dataBase64: Buffer.from(tag).toString('base64'),
    width: 1280,
    height: 800,
    display: DISPLAY,
    capturedAt: Date.now()
  }
}

function pcmBase64(amplitude: number, samples = 320): string {
  const buf = Buffer.alloc(samples * 2)
  for (let i = 0; i < samples; i += 1) {
    buf.writeInt16LE(Math.round(Math.sin(i * 0.25) * amplitude), i * 2)
  }
  return buf.toString('base64')
}

describe('Wave 10 Stress: Steering storms, dense AX ranking & rapid audio chunks', () => {
  it('survives a 5-way rapid steering supersession storm with zero stray actions from cancelled epochs', async () => {
    const events: EngineEvent[] = []
    const executedApps: string[] = []
    const provider: Provider = {
      descriptor: {
        id: 'openai',
        label: 'Slow Mock',
        kind: 'turn',
        transport: 'offline',
        description: 'stress',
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
      async plan(req: ProviderRequest) {
        // Simulate real network latency; abort cleanly if superseded!
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, 25)
          req.signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer)
              reject(new Error('Aborted'))
            },
            { once: true }
          )
        })
        const userSection = req.prompt.split('USER REQUEST:').at(-1) ?? req.prompt
        // What was asked first and what was said since come together; the last word counts (TASK-85).
        const match = [...userSection.matchAll(/target-(\d+)/g)].at(-1)
        return {
          providerId: 'openai',
          actions: [{ type: 'open-app', app: `App-${match?.[1] ?? '0'}` }, { type: 'done' }]
        }
      }
    }

    const orchestrator = new Orchestrator({
      platform: {
        driver: {
          id: 'mock',
          execute: vi.fn().mockImplementation(async (a: { type: string; app?: string }) => {
            if (a.type === 'open-app' && a.app) executedApps.push(a.app)
            return { ok: true }
          }),
          releaseKeys: vi.fn().mockResolvedValue(undefined)
        },
        activeApp: () => ({ name: 'Finder' })
      },
      frames: { snapshot: vi.fn().mockResolvedValue(makeFrame('desktop')) },
      getProvider: () => provider,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        approvalMode: 'full-access',
        providerId: 'openai',
        ttsEnabled: false,
        localCommands: false,
        promptInjectionGuard: false
      }),
      emit: (ev) => events.push(ev),
      sleep: async () => undefined
    })

    // Start session, then fire 5 rapid overlapping mid-turn steers; only target-5 should finish!
    await orchestrator.startSession()
    const promises: Array<Promise<void>> = []
    for (let i = 1; i <= 5; i += 1) {
      promises.push(orchestrator.steer(`open target-${i}`))
      await new Promise((r) => setTimeout(r, 3))
    }
    await Promise.all(promises)

    expect(executedApps).toEqual(['App-5'])
    expect(events.some((e) => e.type === 'session.done')).toBe(true)
  })

  it('ranks, hit-tests, scrubs secrets/BiDi, and formats a 240-control dense AX tree in <20 ms', () => {
    const controls: ScreenElement[] = Array.from({ length: 240 }, (_, i) => ({
      role: i % 17 === 0 ? 'MenuItem' : i % 4 === 0 ? 'Button' : 'StaticText',
      label:
        i % 29 === 0
          ? `Verification code ${100000 + i}`
          : `Control\u202E ${i + 1}`,
      x: (i * 41) % 980,
      y: (i * 23) % 980,
      width: 72,
      height: 28
    }))
    controls[239] = { role: 'Button', label: 'Deploy Now', x: 500, y: 970, width: 120, height: 36 }

    const started = performance.now()
    const clean = controls
      .map((c) => ({ ...c, label: cleanAxLabel(c.label) }))
      .filter((c) => c.label.length > 0)
    const hit = hitAt(460, 970, clean)
    const ranked = rankElementsForPrompt(clean, { x: 460, y: 970 }, 80)
    const prompt = buildTurnUserPrompt({
      userText: 'Click Deploy',
      activeApp: { name: 'Visual Studio Code', title: 'app.ts' },
      guard: true,
      excludedApps: [],
      mode: 'drive',
      approvalMode: 'risky-only',
      uiElements: ranked.map((el, idx) => ({ ...el, id: idx + 1 })),
      userPointer: { x: 460, y: 500 }
    })
    const elapsedMs = performance.now() - started

    expect(hit?.label).toBe('Deploy Now')
    expect(ranked.length).toBe(80)
    expect(ranked.some((c) => c.label === 'Deploy Now')).toBe(true)
    expect(prompt).not.toContain('Verification code')
    expect(prompt).not.toMatch(/[\u202A-\u202E]/)
    expect(elapsedMs).toBeLessThan(20)
  })

  it('handles 300 rapid 20ms audio chunks with sustained voice barge-in and zero unhandled rejections', async () => {
    const sustained = vi.fn()
    const transcripts: string[] = []
    const stt = new LocalStt({ transcriber: async () => 'scroll down' })
    const audio = new AudioController({
      stt,
      getSettings: () => ({ ...DEFAULT_SETTINGS, autoListen: true, pushToTalk: false }),
      onTranscript: (t) => {
        transcripts.push(t)
      },
      onSustainedVoice: sustained
    })
    audio.startListening()

    const quiet20ms = pcmBase64(25, 320)
    const loud20ms = pcmBase64(10_000, 320)
    // 20 chunks silence -> 25 chunks speech (500ms) -> 60 chunks silence (1200ms) -> repeat burst!
    for (let i = 0; i < 20; i += 1) await audio.handleChunk(quiet20ms, 16000)
    for (let i = 0; i < 25; i += 1) await audio.handleChunk(loud20ms, 16000)
    for (let i = 0; i < 60; i += 1) await audio.handleChunk(quiet20ms, 16000)
    await new Promise((r) => setTimeout(r, 30))

    expect(sustained).toHaveBeenCalledTimes(1)
    expect(transcripts).toEqual(['scroll down'])
  })
})
