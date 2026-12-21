import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BridgeEvent, DisplaySnapshot, DoctorReport, PlatformInfo } from '@shared/bridge'
import type {
  FramePayload,
  RealtimeConnectOptions,
  RealtimeEvent,
  RealtimeProvider,
  RealtimeSession
} from '@shared/provider'
import { OPENAI_REALTIME_DESCRIPTOR } from '@shared/provider-descriptors'
import type { LocalStt } from '../../src/main/audio/stt'
import { AppController } from '../../src/main/app/controller'
import type { FrameSource, ObservedFrame } from '../../src/main/core/orchestrator'
import type { PlatformDriver } from '../../src/main/platform/types'
import { GeminiDuplexProvider } from '../../src/main/providers/realtime/gemini-duplex'
import { buildGeminiSetup, GeminiLiveProvider } from '../../src/main/providers/realtime/gemini-live'
import {
  buildSessionUpdate,
  OpenAIRealtimeProvider,
  type RealtimeWebSocketLike
} from '../../src/main/providers/realtime/openai-realtime'
import { RealtimeResidentSession } from '../../src/main/providers/realtime/resident-session'
import { SettingsStore } from '../../src/main/settings/store'

class FakeWs implements RealtimeWebSocketLike {
  static last: FakeWs | undefined
  binaryType = 'arraybuffer'
  sent: Array<Record<string, unknown>> = []
  closed = false
  private listeners = new Map<string, Array<(ev: { data?: unknown }) => void>>()

  constructor(public readonly url: string) {
    FakeWs.last = this
    queueMicrotask(() => this.emit('open', {}))
  }

  send(data: string): void {
    const parsed = JSON.parse(data) as Record<string, unknown>
    this.sent.push(parsed)
    if (parsed['setup']) {
      queueMicrotask(() => this.emit('message', { data: JSON.stringify({ setupComplete: {} }) }))
    } else if (parsed['event_type'] === 'interaction.create') {
      queueMicrotask(() =>
        this.emit('message', { data: JSON.stringify({ event_type: 'interaction.created', interaction_id: 'int_1' }) })
      )
    }
  }

  close(): void {
    this.closed = true
  }

  addEventListener(type: string, listener: (ev: { data?: unknown }) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }

  emit(type: string, ev: { data?: unknown }): void {
    for (const fn of this.listeners.get(type) ?? []) fn(ev)
  }
}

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

const cleanups: Array<() => void> = []
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()!()
})

describe('TASK-53 Wave 2: Realtime voice, playback drain, pruning, prewarm, and routing surgery', () => {
  it('strips element from OpenAI Realtime act schema, passes audio.output voice, and prunes old images (keep_images=2)', async () => {
    const update = buildSessionUpdate('rules', { modalities: ['audio'], voice: 'coral' })
    const session = update['session'] as Record<string, unknown>
    const audio = session['audio'] as Record<string, unknown>
    expect(audio['output']).toEqual({ voice: 'coral', format: { type: 'audio/pcm', rate: 24000 } })
    expect(JSON.stringify(session['tools'])).not.toContain('"element"')

    const provider = new OpenAIRealtimeProvider({ apiKey: 'sk-test', webSocketImpl: FakeWs })
    const live = await provider.connect({
      sessionId: 's',
      turnId: 't',
      outputModalities: ['audio'],
      voice: 'coral',
      onEvent: () => undefined,
      signal: new AbortController().signal
    })
    const ws = FakeWs.last!
    ws.sent.length = 0
    const mkFrame = (tag: string): FramePayload => ({
      mimeType: 'image/jpeg',
      dataBase64: Buffer.from(tag).toString('base64'),
      width: 100,
      height: 100
    })
    live.sendFrame(mkFrame('f1'))
    live.sendFrame(mkFrame('f2'))
    live.sendFrame(mkFrame('f3'))
    const deletes = ws.sent.filter((m) => m['type'] === 'conversation.item.delete')
    expect(deletes).toEqual([{ type: 'conversation.item.delete', item_id: 'fd_img_1' }])
    await live.close()
  })

  it('configures Gemini Live NON_BLOCKING + 260ms silence and sends SILENT toolResponse when finished', async () => {
    const setup = buildGeminiSetup('gemini-4-live', 'rules')['setup'] as {
      realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: number } }
      tools: Array<{ functionDeclarations: Array<{ behavior?: string }> }>
    }
    expect(setup.realtimeInputConfig.automaticActivityDetection.silenceDurationMs).toBe(260)
    expect(setup.tools[0]?.functionDeclarations[0]?.behavior).toBe('NON_BLOCKING')

    const provider = new GeminiLiveProvider({ apiKey: 'AIza-test', webSocketImpl: FakeWs })
    const live = await provider.connect({
      sessionId: 's',
      turnId: 't',
      instructions: 'rules',
      onEvent: () => undefined,
      signal: new AbortController().signal
    })
    const ws = FakeWs.last!
    ws.sent.length = 0
    live.sendToolResult?.('c_done', 'ok: done', { mimeType: 'image/jpeg', dataBase64: 'XX', width: 10, height: 10 }, { silent: true })
    expect(ws.sent).toEqual([
      {
        toolResponse: {
          functionResponses: [{ id: 'c_done', name: 'act', response: { result: 'ok: done' }, scheduling: 'SILENT' }]
        }
      }
    ])
    await live.close()
  })

  it('Gemini Duplex fails fast on typed turns instead of hanging 30 seconds', async () => {
    const provider = new GeminiDuplexProvider({ apiKey: 'AIza-test', keepaliveMs: 10_000, webSocketImpl: FakeWs })
    const live = await provider.connect({
      sessionId: 's',
      turnId: 't',
      onEvent: () => undefined,
      signal: new AbortController().signal
    })
    expect(() => live.sendText('open mail')).toThrow(/live voice input only/i)
    await live.close()
  })

  it('preserves round/callId guards across voice chains and arms voice turn on Gemini inputTranscription', async () => {
    let emitServer!: (ev: RealtimeEvent) => void
    const liveSession: RealtimeSession = {
      inputRate: 16000,
      sendAudio: vi.fn(),
      sendFrame: vi.fn(),
      sendText: vi.fn(),
      sendToolResult: vi.fn(),
      interrupt: vi.fn(),
      close: vi.fn().mockResolvedValue(undefined)
    }
    const provider: RealtimeProvider = {
      descriptor: { ...OPENAI_REALTIME_DESCRIPTOR, id: 'gemini-live' },
      async connect(opts) {
        emitServer = opts.onEvent
        return liveSession
      }
    }
    const errors: string[] = []
    const resident = new RealtimeResidentSession(provider, {
      sessionId: 's',
      onEvent: (ev) => {
        if (ev.type === 'error') errors.push(ev.message)
      }
    })
    await resident.connect()
    resident.sendAudio(new ArrayBuffer(3200), 16000)

    // Gemini emits inputTranscription WITHOUT voiceActivity -> must still arm voiceTurnPending!
    emitServer({ type: 'transcript', role: 'user', text: 'click Save', final: false })
    expect(resident.consumeVoiceTurn()).toBe(true)

    // Step 1 action with callId 'c1'
    emitServer({ type: 'actions', actions: [{ type: 'scroll', direction: 'down', amount: 2 }], callId: 'c1' })
    resident.submitToolResult('c1', { summary: 'ok', continueResponse: true })
    // Step 2 response_started during active voice chain MUST NOT wipe seenCallIds/rounds!
    emitServer({ type: 'status', status: 'response_started' })
    expect(resident.stats.rounds).toBe(1)
    emitServer({ type: 'actions', actions: [{ type: 'scroll', direction: 'down', amount: 2 }], callId: 'c1' })
    expect(errors.some((m) => m.includes('Duplicate'))).toBe(true)
    await resident.close()
  })

  it('prewarms Realtime on Ctrl+Space session.start({voice:true}), drains speech.done without hard-cut, blocks audio leak during approval, and closes socket on stop', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'freedive-w2-'))
    const store = new SettingsStore(dir)
    const events: BridgeEvent[] = []
    let connectCalls = 0
    let audioForwarded = 0
    let closedSockets = 0
    let emitServer!: (ev: RealtimeEvent) => void
    const liveSession: RealtimeSession = {
      inputRate: 24000,
      sendAudio: () => {
        audioForwarded += 1
      },
      sendFrame: () => undefined,
      sendText: () => undefined,
      sendToolResult: () => undefined,
      interrupt: () => undefined,
      async close() {
        closedSockets += 1
      }
    }
    const fakeRealtime: RealtimeProvider = {
      descriptor: { ...OPENAI_REALTIME_DESCRIPTOR },
      async connect(opts: RealtimeConnectOptions) {
        connectCalls += 1
        emitServer = opts.onEvent
        opts.onEvent({ type: 'status', status: 'connected' })
        return liveSession
      }
    }
    const frame: ObservedFrame = {
      mimeType: 'image/jpeg',
      dataBase64: 'AAAA',
      width: 640,
      height: 400,
      display: DISPLAY,
      capturedAt: 1000
    }
    const driver: PlatformDriver = {
      id: 'fake',
      label: 'Fake',
      available: true,
      execute: async () => ({ ok: true }),
      releaseKeys: async () => undefined,
      activeApp: () => ({ name: 'Mail' }),
      isSecureFieldFocused: () => false
    }
    const frames: FrameSource = { snapshot: async () => frame }
    const controller = new AppController({
      version: '1.0',
      store,
      driver,
      frames,
      stt: { transcribe: async () => '' } as unknown as LocalStt,
      broadcast: (ev) => events.push(ev),
      platformInfo: () => PLATFORM_INFO,
      permissions: async () => [],
      requestPermission: async (kind) => ({ kind, status: 'granted', canRequest: true }),
      doctor: async (): Promise<DoctorReport> => ({ ok: true, checks: [], platform: PLATFORM_INFO }),
      realtimeFactory: () => fakeRealtime,
      speakHook: async () => undefined
    })
    cleanups.push(() => {
      controller.dispose()
      rmSync(dir, { recursive: true, force: true })
    })

    await controller.invoke('settings.update', [{ providerId: 'openai-realtime', mode: 'drive', approvalMode: 'risky-only' }])
    // Ctrl+Space starts a voice session -> MUST prewarm Realtime immediately!
    await controller.invoke('session.start', [{ voice: true }])
    await vi.waitFor(() => expect(connectCalls).toBe(1))

    // Natural speech.done emits drain: true (does NOT hard-cut queued PCM playback!).
    emitServer({ type: 'speech.done' })
    const drainStop = events.find((e) => e.type === 'tts' && e.action === 'stop' && e.drain === true)
    expect(drainStop).toBeDefined()

    // Put orchestrator into awaiting_approval via a risky action, then send an audio chunk:
    // MUST NOT leak into Realtime socket!
    const chunk = Buffer.from(new Int16Array(320).fill(5000).buffer).toString('base64')
    await controller.invoke('audio.chunk', [{ pcm16Base64: chunk, sampleRate: 16000 }])
    const forwardedBeforeApproval = audioForwarded
    expect(forwardedBeforeApproval).toBeGreaterThan(0)

    emitServer({ type: 'status', status: 'audio_committed' })
    emitServer({
      type: 'actions',
      actions: [{ type: 'key', keys: ['cmd', 'q'] }],
      callId: 'risky_1'
    })
    await vi.waitFor(() => expect(controller.orchestrator.currentPhase).toBe('awaiting_approval'))

    await controller.invoke('audio.chunk', [{ pcm16Base64: chunk, sampleRate: 16000 }])
    expect(audioForwarded).toBe(forwardedBeforeApproval)

    // session.stop MUST close the resident socket cleanly (no socket leak!).
    await controller.invoke('session.stop', [{ reason: 'user' }])
    expect(closedSockets).toBe(1)
  })
})
