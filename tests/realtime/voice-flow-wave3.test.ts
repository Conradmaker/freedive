import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DisplaySnapshot, PlatformInfo } from '@shared/bridge'
import type {
  FramePayload,
  RealtimeConnectOptions,
  RealtimeEvent,
  RealtimeProvider,
  RealtimeSession,
  ToolResultInput
} from '@shared/provider'
import { RealtimeResidentSession } from '../../src/main/providers/realtime/resident-session'
import { OPENAI_REALTIME_DESCRIPTOR } from '../../src/shared/provider-descriptors'
import { soundsFinished } from '../../src/main/audio/sentence-end'
import { AudioController } from '../../src/main/audio/audio-controller'
import type { LocalStt } from '../../src/main/audio/stt'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { AppController } from '../../src/main/app/controller'
import { SettingsStore } from '../../src/main/settings/store'
import { buildRealtimeInstructions } from '../../src/main/core/prompt'

const DISPLAY: DisplaySnapshot = {
  id: 1,
  name: 'Main',
  bounds: { x: 0, y: 0, width: 1280, height: 800 },
  workArea: { x: 0, y: 0, width: 1280, height: 800 },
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

function speechChunk(ms = 500, sampleRate = 16000): string {
  const count = Math.round((ms / 1000) * sampleRate)
  const samples = new Int16Array(count)
  for (let i = 0; i < count; i += 1) {
    samples[i] = Math.round(Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 12000)
  }
  return Buffer.from(samples.buffer).toString('base64')
}

function makeFakeRealtime() {
  let emitEvent: ((e: RealtimeEvent) => void) | undefined
  const requestResponse = vi.fn()
  const sendToolResult = vi.fn()
  const sendAudio = vi.fn()
  const session: RealtimeSession = {
    inputRate: 24000,
    sendAudio,
    sendFrame: vi.fn(),
    sendText: vi.fn(),
    requestResponse,
    sendToolResult,
    interrupt: vi.fn(),
    close: vi.fn(async () => undefined)
  }
  const provider: RealtimeProvider = {
    descriptor: OPENAI_REALTIME_DESCRIPTOR,
    async connect(opts: RealtimeConnectOptions): Promise<RealtimeSession> {
      emitEvent = opts.onEvent
      return session
    }
  }
  return { provider, session, requestResponse, sendToolResult, emit: (e: RealtimeEvent) => emitEvent?.(e) }
}

describe('Wave 3: Realtime multi-step voice, Gemini transcript scope, continuous listening & smart barge-in', () => {
  it('accumulates Gemini Live non-final inputTranscription deltas and continues OpenAI Realtime multi-step voice chains', async () => {
    const fake = makeFakeRealtime()
    const resident = new RealtimeResidentSession(fake.provider, {
      sessionId: 's1',
      onEvent: () => undefined
    })
    await resident.connect()

    // Stream mic audio + speech_started + non-final Gemini Live deltas.
    resident.sendAudio(new Int16Array(480).buffer, 24000)
    fake.emit({ type: 'status', status: 'speech_started' })
    fake.emit({ type: 'transcript', role: 'user', text: 'open ', final: false })
    fake.emit({ type: 'transcript', role: 'user', text: 'Spotify', final: false })
    expect(resident.latestUserTranscript).toBe('open Spotify')

    expect(resident.consumeVoiceTurn()).toBe(true)
    expect(resident.isVoiceChainActive).toBe(true)

    // Step 1 with continueResponse: true must trigger requestResponse() on OpenAI Realtime!
    resident.submitToolResult('call-1', { summary: 'ok: open-app', continueResponse: true })
    expect(fake.sendToolResult).toHaveBeenCalledWith('call-1', 'ok: open-app', undefined)
    expect(fake.requestResponse).toHaveBeenCalledTimes(1)
    expect(resident.isVoiceChainActive).toBe(true)

    // Final step with continueResponse: false closes the voice chain without extra response.create.
    resident.submitToolResult('call-2', { summary: 'ok: click, done', continueResponse: false })
    expect(fake.requestResponse).toHaveBeenCalledTimes(1)
    expect(resident.isVoiceChainActive).toBe(false)
  })

  it('suppresses duplicate local TTS on nativeAudio Realtime plans and attaches visible AX controls to tool results', async () => {
    const speak = vi.fn(async () => undefined)
    const submitted: Array<{ callId: string; result: ToolResultInput }> = []
    const frame: FramePayload = { mimeType: 'image/jpeg', dataBase64: 'AAA', width: 1280, height: 800 }
    const settings: FreediveSettings = {
      ...DEFAULT_SETTINGS,
      mode: 'drive',
      approvalMode: 'full-access',
      actionSpeed: 'fast',
      ttsEnabled: true,
      promptInjectionGuard: false,
      providerId: 'openai-realtime'
    }
    const orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'fake', execute: async () => ({ ok: true }), releaseKeys: async () => undefined },
        activeApp: () => ({ name: 'Spotify' }),
        refreshElements: async () => [{ role: 'Button', label: 'Play', x: 500, y: 700, axHandle: '1:0', pressable: true }],
        visibleElements: () => [{ role: 'Button', label: 'Play', x: 500, y: 700, axHandle: '1:0', pressable: true }]
      },
      frames: {
        snapshot: async () => ({ ...frame, display: DISPLAY, capturedAt: Date.now() }),
        diffFrames: async () => ({ score: 10, changedRatio: 0.2 })
      },
      getProvider: () => ({
        descriptor: OPENAI_REALTIME_DESCRIPTOR,
        plan: async () => ({ providerId: 'openai-realtime', actions: [] })
      }),
      settings: () => settings,
      emit: () => undefined,
      speak
    })

    // Multi-step Step 1 (no `done` action): nativeAudio suppresses local say, tool result gets AX controls & continueResponse: true.
    await orchestrator.executeExternalPlan({
      providerId: 'openai-realtime',
      callId: 'call-step1',
      say: 'Opening Spotify',
      nativeAudio: true,
      userText: 'open Spotify and play lo-fi',
      actions: [{ type: 'open-app', app: 'Spotify' }],
      submitToolResult: (callId, result) => {
        submitted.push({ callId, result })
      }
    })

    expect(speak).not.toHaveBeenCalled()
    expect(submitted).toHaveLength(1)
    expect(submitted[0]?.result.continueResponse).toBe(true)
    expect(submitted[0]?.result.summary).toContain('Visible controls: [Button] "Play"')
  })

  it('keeps the mic open after session.done when autoListen is on or Freedive asked a question', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'freedive-w3-'))
    try {
      const store = new SettingsStore(dir)
      const controller = new AppController({
        version: '0.3.0',
        store,
        driver: { id: 'fake', label: 'Fake', available: true, execute: async () => ({ ok: true }), releaseKeys: async () => undefined },
        frames: {
          snapshot: async () => ({
            mimeType: 'image/jpeg',
            dataBase64: '',
            width: 1280,
            height: 800,
            display: DISPLAY,
            capturedAt: Date.now()
          })
        },
        broadcast: () => undefined,
        platformInfo: () => PLATFORM_INFO,
        permissions: async () => [],
        requestPermission: async (kind) => ({ kind, status: 'granted', canRequest: false }),
        doctor: async () => ({ platform: PLATFORM_INFO, checks: [], ok: true })
      })
      await controller.invoke('settings.update', [{ pushToTalk: false, autoListen: true }])
      await controller.invoke('audio.startListening', [])
      expect(controller.audio.isListening).toBe(true)

      await controller.orchestrator.sendText('scroll down')
      // Continuous conversation: mic stays open when autoListen is enabled.
      expect(controller.audio.isListening).toBe(true)
      controller.dispose()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('ends closed polite English phrases early while keeping Opensky #376 prefixes open', () => {
    expect(soundsFinished('open Safari please')).toBe(true)
    expect(soundsFinished('scroll down right now')).toBe(true)
    expect(soundsFinished('turn on dark mode for me')).toBe(true)
    expect(soundsFinished('what is on my screen?')).toBe(true)
    // Opensky #376 protection preserved:
    expect(soundsFinished('open the mail app')).toBe(false)
    expect(soundsFinished('click Save')).toBe(false)
  })

  it('skips paid 1 Hz cloud server partial STT uploads when streamingIntentEnabled is off', async () => {
    const transcribe = vi.fn(async () => 'partial text')
    const settings: FreediveSettings = {
      ...DEFAULT_SETTINGS,
      pushToTalk: false,
      autoListen: true,
      sttEngine: 'server',
      streamingIntentEnabled: false
    }
    const audio = new AudioController({
      stt: { transcribe } as unknown as LocalStt,
      getSettings: () => settings,
      onTranscript: () => undefined,
      onPartialTranscript: () => undefined
    })
    audio.startListening()
    await audio.handleChunk(speechChunk(600), 16000)
    await audio.handleChunk(speechChunk(600), 16000)
    await new Promise((r) => setTimeout(r, 20))
    expect(transcribe).not.toHaveBeenCalled()
  })

  it('guides Realtime instructions to ground clicks by visible label rather than invented #N IDs', () => {
    const prompt = buildRealtimeInstructions({
      activeApp: { name: 'Safari' },
      guard: true,
      excludedApps: [],
      mode: 'drive',
      approvalMode: 'risky-only'
    })
    expect(prompt).toContain('do not invent #N element numbers')
    expect(prompt).toContain('snaps clicks by label to live Accessibility controls')
  })
})
