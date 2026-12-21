import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BridgeEvent, DisplaySnapshot, DoctorReport, PlatformInfo } from '@shared/bridge'
import { AppController } from '../../src/main/app/controller'
import type { LocalStt } from '../../src/main/audio/stt'
import { VadDetector } from '../../src/main/audio/vad'
import { localAddressed } from '../../src/main/core/decision'
import type { FrameSource } from '../../src/main/core/orchestrator'
import type { PlatformDriver } from '../../src/main/platform/types'
import { SettingsStore } from '../../src/main/settings/store'

const DISPLAY: DisplaySnapshot = {
  id: 1,
  name: 'Main',
  bounds: { x: 0, y: 0, width: 1000, height: 1000 },
  workArea: { x: 0, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: true
}

const PLATFORM_INFO: PlatformInfo = {
  os: 'macos',
  arch: 'arm64',
  release: 'test',
  inputDriver: 'fake',
  captureDriver: 'fake',
  displays: [DISPLAY],
  activeDisplayId: 1,
  capabilities: { voice: true, localStt: true, tts: true, accessibility: true, passwordFieldDetection: true }
}

function makeTone(ms: number, amplitude: number, sampleRate = 16000): Int16Array {
  const count = Math.round((ms / 1000) * sampleRate)
  const out = new Int16Array(count)
  for (let i = 0; i < count; i += 1) {
    out[i] = Math.round(Math.sin((2 * Math.PI * 240 * i) / sampleRate) * amplitude)
  }
  return out
}

const cleanups: Array<() => void> = []
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()!()
})

describe('TASK-53 Wave 3: Mid-pause noise immunity, polite-prefix decider, throttled audio.level & first-keystroke warm', () => {
  it('ignores brief <60ms transient clicks during mid-pause trailing silence without resetting hangover', () => {
    const vad = new VadDetector(16000, { silenceHangoverMs: 900, speechOnsetMs: 60 })
    // Calibrate noise floor low, then speak 200 ms.
    vad.push(new Int16Array(1600))
    const startEv = vad.push(makeTone(200, 12000))
    expect(startEv.some((e) => e.type === 'speech-start')).toBe(true)

    // 400 ms silence (past 260 ms guard start) + 30 ms click + 500 ms silence = 930 ms total -> MUST end!
    vad.push(new Int16Array(Math.round(0.4 * 16000)))
    vad.push(makeTone(30, 12000))
    const endEv = vad.push(new Int16Array(Math.round(0.5 * 16000)))
    expect(endEv.some((e) => e.type === 'speech-end')).toBe(true)
  })

  it('strips polite prefixes before command verbs so early-start and prefetch fire on "please open settings"', () => {
    expect(localAddressed({ text: 'please open settings', partial: true }, ['freedive'])).toBe(0.85)
    expect(localAddressed({ text: 'just scroll down', partial: true }, ['freedive'])).toBe(0.85)
    expect(localAddressed({ text: 'hey freedive click save', partial: true }, ['freedive'])).toBe(0.95)
    expect(localAddressed({ text: 'please maybe later', partial: true }, ['freedive'])).toBeNull()
  })

  it('throttles audio.level events in local STT, warms on session.warm, and skips speechStarted on TTS echo', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'freedive-w3-'))
    const store = await SettingsStore.open(dir, {
      isAvailable: async () => true,
      encrypt: async (plain) => Buffer.from(plain, 'utf8'),
      decrypt: async (data) => data.toString('utf8')
    })
    const events: BridgeEvent[] = []
    let clock = 10_000
    const captureStart = vi.fn()
    const warmFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [] }), { status: 200 }))
    const driver: PlatformDriver = {
      id: 'fake',
      label: 'Fake',
      available: true,
      execute: async () => ({ ok: true }),
      releaseKeys: async () => undefined,
      activeApp: () => ({ name: 'Safari' })
    }
    const frames: FrameSource = {
      snapshot: async () => ({
        mimeType: 'image/jpeg',
        dataBase64: 'AAAA',
        width: 100,
        height: 100,
        display: DISPLAY,
        capturedAt: clock
      })
    }
    const controller = new AppController({
      version: '1.0',
      store,
      driver,
      frames,
      capture: { configure: () => undefined, start: captureStart, stop: () => undefined },
      stt: { transcribe: async () => '' } as unknown as LocalStt,
      broadcast: (ev) => events.push(ev),
      platformInfo: () => PLATFORM_INFO,
      permissions: async () => [],
      requestPermission: async (kind) => ({ kind, status: 'granted', canRequest: true }),
      doctor: async (): Promise<DoctorReport> => ({ ok: true, checks: [], platform: PLATFORM_INFO }),
      fetchImpl: warmFetch,
      speakHook: async () => undefined,
      now: () => clock
    })
    cleanups.push(() => {
      controller.dispose()
      rmSync(dir, { recursive: true, force: true })
    })

    // First-keystroke session.warm wakes capture & prewarms provider (debounced to 3s).
    await controller.invoke('settings.update', [{ providerId: 'openai', apiKey: 'sk-test-1234567890' }])
    await controller.invoke('session.warm', [])
    await controller.invoke('session.warm', [])
    expect(captureStart).toHaveBeenCalledTimes(1)
    expect(warmFetch).toHaveBeenCalledTimes(1)

    // Local STT audio.chunk emits audio.level, throttled across rapid 20ms chunks!
    controller.audio.startListening()
    const chunk = Buffer.from(makeTone(20, 8000).buffer).toString('base64')
    for (let i = 0; i < 10; i += 1) {
      clock += 20
      await controller.invoke('audio.chunk', [{ pcm16Base64: chunk, sampleRate: 16000 }])
    }
    const levels = events.filter((e) => e.type === 'audio.level')
    expect(levels.length).toBeGreaterThanOrEqual(2)
    expect(levels.length).toBeLessThanOrEqual(5)

    // In default `auto` bargeInMode, VAD speech-start during TTS echo does NOT call orchestrator.speechStarted().
    const speechSpy = vi.spyOn(controller.orchestrator, 'speechStarted')
    controller.audio.stopListening()
    controller.audio.startListening()
    const quiet = Buffer.from(new Int16Array(1600).buffer).toString('base64')
    const loud = Buffer.from(makeTone(120, 12000).buffer).toString('base64')
    ;(controller as unknown as { ttsTailUntil: number }).ttsTailUntil = clock + 2000
    await controller.invoke('audio.chunk', [{ pcm16Base64: quiet, sampleRate: 16000 }])
    await controller.invoke('audio.chunk', [{ pcm16Base64: loud, sampleRate: 16000 }])
    expect(speechSpy).not.toHaveBeenCalled()

    controller.audio.stopListening()
    controller.audio.startListening()
    ;(controller as unknown as { ttsTailUntil: number }).ttsTailUntil = 0
    await controller.invoke('audio.chunk', [{ pcm16Base64: quiet, sampleRate: 16000 }])
    await controller.invoke('audio.chunk', [{ pcm16Base64: loud, sampleRate: 16000 }])
    expect(speechSpy).toHaveBeenCalledTimes(1)
  })
})
