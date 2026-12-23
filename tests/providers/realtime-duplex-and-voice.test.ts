import { describe, expect, it, vi } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import type { RealtimeEvent, RealtimeProvider, RealtimeSession, ToolResultInput } from '@shared/provider'
import { Orchestrator, type InputDriver } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import {
  buildGeminiDuplexCreate,
  createDuplexParserState,
  GeminiDuplexProvider,
  geminiDuplexUrl,
  parseGeminiDuplexMessage
} from '../../src/main/providers/realtime/gemini-duplex'
import { buildGeminiSetup, parseGeminiLiveMessage } from '../../src/main/providers/realtime/gemini-live'
import { RealtimeResidentSession } from '../../src/main/providers/realtime/resident-session'
import { createRealtimeProvider } from '../../src/main/providers/registry'

class FakeDuplexSocket {
  static instances: FakeDuplexSocket[] = []
  sent: Array<Record<string, unknown>> = []
  closed = false
  binaryType = 'arraybuffer'
  private listeners = new Map<string, Array<(event: { data?: unknown }) => void>>()

  constructor(readonly url: string) {
    FakeDuplexSocket.instances.push(this)
    setTimeout(() => this.emit('open', {}), 0)
  }

  send(data: string): void {
    const msg = JSON.parse(data) as Record<string, unknown>
    this.sent.push(msg)
    if (msg['event_type'] === 'interaction.create') {
      setTimeout(() => this.server({ event_type: 'interaction.created', interaction_id: 'int_123' }), 0)
    } else if (msg['event_type'] === 'interaction.connect') {
      setTimeout(() => this.server({ event_type: 'interaction.connected', interaction_id: msg['id'] }), 0)
    }
  }

  close(): void {
    this.closed = true
  }

  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }

  emit(type: string, event: { data?: unknown }): void {
    for (const fn of this.listeners.get(type) ?? []) fn(event)
  }

  server(payload: unknown): void {
    this.emit('message', { data: JSON.stringify(payload) })
  }
}

describe('Gemini Live native audio & medium resolution (Iter 35)', () => {
  it('configures MEDIA_RESOLUTION_MEDIUM and extracts 24kHz inline PCM speech chunks', () => {
    const setup = buildGeminiSetup('gemini-4-live', 'be concise')['setup'] as {
      generationConfig: Record<string, unknown>
    }
    expect(setup.generationConfig['mediaResolution']).toBe('MEDIA_RESOLUTION_MEDIUM')

    const events = parseGeminiLiveMessage(
      JSON.stringify({
        serverContent: {
          modelTurn: {
            parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AQID' } }]
          },
          outputTranscription: { text: 'Done' },
          turnComplete: true
        }
      })
    )
    expect(events).toEqual([
      { type: 'speech', audioBase64: 'AQID', sampleRate: 24000 },
      { type: 'transcript', role: 'assistant', text: 'Done', final: false },
      { type: 'status', status: 'idle' }
    ])
  })

  it('resamples 48kHz audio directly to provider native inputRate (16kHz for Gemini) in one pass', async () => {
    const receivedRates: number[] = []
    const receivedBytes: number[] = []
    const mockSession: RealtimeSession = {
      inputRate: 16000,
      sendAudio(pcm, rate) {
        receivedRates.push(rate)
        receivedBytes.push(pcm.byteLength)
      },
      sendFrame() {},
      sendText() {},
      interrupt() {},
      async close() {}
    }
    const provider: RealtimeProvider = {
      descriptor: {
        id: 'gemini-live',
        label: 'Gemini Live',
        kind: 'realtime',
        transport: 'websocket',
        description: 'test',
        capabilities: {
          vision: true,
          streaming: true,
          voiceInput: true,
          voiceOutput: true,
          structuredOutput: true,
          tools: true,
          requiresApiKey: true,
          requiresCli: false
        }
      },
      connect: async () => mockSession
    }
    const resident = new RealtimeResidentSession(provider, {
      sessionId: 's1',
      onEvent: () => undefined
    })
    await resident.connect()
    // 100ms at 48kHz = 4800 samples (9600 bytes) -> 1600 samples (3200 bytes) at 16kHz directly.
    const pcm48k = new Int16Array(4800).buffer
    resident.sendAudio(pcm48k, 48000)
    expect(receivedRates).toEqual([16000])
    expect(receivedBytes).toEqual([3200])
    await resident.close()
  })
})

describe('GeminiDuplexProvider (gemini-live-duplex-1, Iter 36)', () => {
  it('routes gemini-live-duplex-* models to GeminiDuplexProvider in createRealtimeProvider', () => {
    const provider = createRealtimeProvider(
      { providerId: 'gemini-live', model: 'gemini-live-duplex-1' },
      'AIza-test'
    )
    expect(provider).toBeInstanceOf(GeminiDuplexProvider)
    expect(geminiDuplexUrl('k')).toBe('wss://generativelanguage.googleapis.com/v1beta/interactions/live?key=k')
    const create = buildGeminiDuplexCreate('gemini-live-duplex-1', 'rules')
    expect(create['event_type']).toBe('interaction.create')
    expect(create['store']).toBe(false)
  })

  it('parses duplex audio, transcripts, function_call, and reconnection events', () => {
    const state = createDuplexParserState()
    expect(parseGeminiDuplexMessage(JSON.stringify({ event_type: 'output.audio.append', data: 'AAAA' }), state)).toEqual([
      { type: 'speech', audioBase64: 'AAAA', sampleRate: 24000 }
    ])
    expect(
      parseGeminiDuplexMessage(
        JSON.stringify({
          events: [
            { event_type: 'output.transcript.start', transcript_id: 't1', source: 'user' },
            { event_type: 'output.transcript.delta', transcript_id: 't1', text: 'scroll ' },
            { event_type: 'output.transcript.delta', transcript_id: 't1', text: 'down' },
            { event_type: 'output.transcript.stop', transcript_id: 't1' }
          ]
        }),
        state
      )
    ).toEqual([
      { type: 'status', status: 'speech_started' },
      { type: 'transcript', role: 'user', text: 'scroll ', final: false },
      { type: 'transcript', role: 'user', text: 'down', final: false },
      { type: 'transcript', role: 'user', text: 'scroll down', final: true },
      { type: 'status', status: 'audio_committed' }
    ])
    expect(
      parseGeminiDuplexMessage(
        JSON.stringify({
          event_type: 'function_call',
          call_id: 'fc_1',
          name: 'act',
          arguments: { say: 'Scrolling', actions: [{ type: 'scroll', direction: 'down', amount: 3 }] }
        }),
        state
      )
    ).toEqual([
      {
        type: 'actions',
        say: 'Scrolling',
        callId: 'fc_1',
        actions: [{ type: 'scroll', direction: 'down', amount: 3 }]
      }
    ])
  })

  it('sends zero-PCM keepalive, streams 16kHz audio, and reconnects on interaction.requires_reconnection', async () => {
    FakeDuplexSocket.instances = []
    const events: RealtimeEvent[] = []
    const provider = new GeminiDuplexProvider({
      apiKey: 'AIza-duplex',
      keepaliveMs: 25,
      webSocketImpl: FakeDuplexSocket
    })
    const session = await provider.connect({
      sessionId: 's',
      turnId: 't',
      instructions: 'help',
      onEvent: (ev) => events.push(ev),
      signal: new AbortController().signal
    })
    expect(session.inputRate).toBe(16000)
    const ws1 = FakeDuplexSocket.instances[0]!
    await new Promise((r) => setTimeout(r, 60))
    expect(ws1.sent.some((m) => m['event_type'] === 'input.audio.append')).toBe(true)

    session.sendToolResult?.('fc_1', 'done', { mimeType: 'image/jpeg', dataBase64: 'JPG', width: 100, height: 100 })
    expect(ws1.sent.some((m) => m['event_type'] === 'input.video.append')).toBe(true)
    expect(ws1.sent.some((m) => m['event_type'] === 'function_result' && m['call_id'] === 'fc_1')).toBe(true)

    // Server asks for seamless reconnection using the saved interaction_id.
    ws1.server({ event_type: 'interaction.requires_reconnection' })
    await vi.waitFor(() => expect(FakeDuplexSocket.instances.length).toBe(2))
    const ws2 = FakeDuplexSocket.instances[1]!
    await vi.waitFor(() =>
      expect(ws2.sent.some((m) => m['event_type'] === 'interaction.connect' && m['id'] === 'int_123')).toBe(true)
    )
    await session.close()
  })
})

describe('Orchestrator.executeExternalPlan for direct Realtime voice tool calls (Iter 34)', () => {
  it('runs voice-triggered actions through SafetyPolicy and submits tool result back on the socket', async () => {
    const display: DisplaySnapshot = {
      id: 1,
      name: 'Main',
      bounds: { x: 0, y: 0, width: 1000, height: 1000 },
      workArea: { x: 0, y: 0, width: 1000, height: 1000 },
      scaleFactor: 1,
      primary: true
    }
    const executed: Action[] = []
    const events: EngineEvent[] = []
    const toolResults: Array<{ callId: string; result: ToolResultInput }> = []
    const driver: InputDriver = {
      id: 'fake',
      execute: async (action) => {
        executed.push(action)
        return { ok: true, detail: 'ok' }
      },
      releaseKeys: async () => undefined
    }
    const orchestrator = new Orchestrator({
      platform: {
        driver,
        activeApp: () => ({ name: 'Safari' }),
        isSecureFieldFocused: () => true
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
      getProvider: () => {
        throw new Error('should not call turn provider for preplanned voice actions')
      },
      settings: () => ({
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        providerId: 'gemini-live',
        approvalMode: 'full-access',
        localCommands: false
      }),
      emit: (e) => events.push(e)
    })

    await orchestrator.executeExternalPlan({
      providerId: 'gemini-live',
      callId: 'voice_call_1',
      say: 'Scrolling and typing',
      actions: [
        { type: 'scroll', direction: 'down', amount: 3 },
        // Must still be BLOCKED by SafetyPolicy because secure field is focused!
        { type: 'type', text: 'secret' }
      ],
      submitToolResult: (callId, result) => {
        toolResults.push({ callId, result })
      }
    })

    expect(executed.map((a) => a.type)).toEqual(['scroll'])
    expect(events.some((e) => e.type === 'action' && e.action.type === 'type' && e.status === 'blocked')).toBe(true)
    expect(toolResults).toHaveLength(1)
    expect(toolResults[0]?.callId).toBe('voice_call_1')
  })
})
