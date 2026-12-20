import { describe, expect, it, vi } from 'vitest'
import type { FramePayload, RealtimeEvent, RealtimeProvider, RealtimeSession } from '../../src/shared/provider'
import { buildRealtimeInstructions } from '../../src/main/core/prompt'
import {
  GeminiDuplexProvider,
  parseGeminiDuplexMessage
} from '../../src/main/providers/realtime/gemini-duplex'
import { parseGeminiLiveMessage } from '../../src/main/providers/realtime/gemini-live'
import { parseRealtimeServerEvent, type RealtimeWebSocketLike } from '../../src/main/providers/realtime/openai-realtime'
import { RealtimeResidentSession } from '../../src/main/providers/realtime/resident-session'

function makeFrame(tag: string): FramePayload {
  return { mimeType: 'image/jpeg', dataBase64: Buffer.from(tag).toString('base64'), width: 1280, height: 800 }
}

class FakeWebSocket implements RealtimeWebSocketLike {
  static latest: FakeWebSocket | undefined
  binaryType = 'arraybuffer'
  sent: string[] = []
  closed = false
  private listeners = new Map<string, Array<(ev: { data?: unknown }) => void>>()

  constructor(public readonly url: string) {
    FakeWebSocket.latest = this
    queueMicrotask(() => {
      this.dispatch('open', {})
    })
  }

  addEventListener(type: string, listener: (ev: { data?: unknown }) => void): void {
    const arr = this.listeners.get(type) ?? []
    arr.push(listener)
    this.listeners.set(type, arr)
  }

  send(data: string): void {
    this.sent.push(data)
    const parsed = JSON.parse(data) as { event_type?: string }
    if (parsed.event_type === 'interaction.create') {
      queueMicrotask(() => {
        this.dispatch('message', {
          data: JSON.stringify({ event_type: 'interaction.created', interaction_id: 'int-1' })
        })
      })
    }
  }

  close(): void {
    this.closed = true
    this.dispatch('close', {})
  }

  dispatch(type: string, ev: { data?: unknown }): void {
    for (const fn of this.listeners.get(type) ?? []) fn(ev)
  }
}

describe('Wave 6: Realtime full-duplex excellence, live usage & voice tool chains', () => {
  it('parses OpenAI Realtime response.done token & cached_tokens usage', () => {
    const events = parseRealtimeServerEvent(
      JSON.stringify({
        type: 'response.done',
        response: {
          status: 'completed',
          usage: {
            input_tokens: 1400,
            output_tokens: 90,
            input_token_details: { cached_tokens: 900 }
          }
        }
      })
    )
    expect(events).toEqual([
      { type: 'usage', usage: { inputTokens: 1400, outputTokens: 90, cachedInputTokens: 900 } },
      { type: 'status', status: 'idle' }
    ])
  })

  it('parses Gemini Live toolCallCancellation and usageMetadata', () => {
    const events = parseGeminiLiveMessage(
      JSON.stringify({
        toolCallCancellation: { ids: ['call-1'] },
        usageMetadata: {
          promptTokenCount: 2000,
          responseTokenCount: 120,
          cachedContentTokenCount: 1500
        }
      })
    )
    expect(events).toContainEqual({ type: 'status', status: 'tool_cancelled' })
    expect(events).toContainEqual({
      type: 'usage',
      usage: { inputTokens: 2000, outputTokens: 120, cachedInputTokens: 1500 }
    })
  })

  it('parses Gemini Duplex usage updates and coalesces burst screen frames without dropping the latest', async () => {
    const events = parseGeminiDuplexMessage(
      JSON.stringify({
        event_type: 'interaction.status_update',
        usage: { input_tokens: 800, output_tokens: 45, cached_input_tokens: 500 }
      })
    )
    expect(events).toEqual([
      { type: 'usage', usage: { inputTokens: 800, outputTokens: 45, cachedInputTokens: 500 } }
    ])

    vi.useFakeTimers()
    try {
      FakeWebSocket.latest = undefined
      const provider = new GeminiDuplexProvider({
        apiKey: 'test-key',
        keepaliveMs: 10_000,
        webSocketImpl: FakeWebSocket
      })
      const connectPromise = provider.connect({
        sessionId: 's1',
        turnId: 't1',
        onEvent: () => undefined,
        signal: new AbortController().signal
      })
      await vi.advanceTimersByTimeAsync(10)
      const session = await connectPromise
      const lastWs = FakeWebSocket.latest!

      // Frame 1 goes out immediately.
      session.sendFrame(makeFrame('frame-1'))
      // Burst frames 2 and 3 arrive within 1s -> coalesced so frame 3 flushes after cooldown!
      session.sendFrame(makeFrame('frame-2'))
      session.sendFrame(makeFrame('frame-3'))
      const sentVideoBefore = lastWs!.sent
        .map((s) => JSON.parse(s) as { event_type?: string; data?: string })
        .filter((p) => p.event_type === 'input.video.append')
      expect(sentVideoBefore).toHaveLength(1)
      expect(sentVideoBefore[0]?.data).toBe(makeFrame('frame-1').dataBase64)

      await vi.advanceTimersByTimeAsync(1050)
      const sentVideoAfter = lastWs!.sent
        .map((s) => JSON.parse(s) as { event_type?: string; data?: string })
        .filter((p) => p.event_type === 'input.video.append')
      expect(sentVideoAfter).toHaveLength(2)
      expect(sentVideoAfter[1]?.data).toBe(makeFrame('frame-3').dataBase64)

      await session.close()
    } finally {
      vi.useRealTimers()
    }
  })

  it('supports multi-step voice tool chains, tracks latestUserTranscript and lastServerEventAt, and still blocks unsolicited tool calls', async () => {
    let emitServer!: (ev: RealtimeEvent) => void
    const sendToolResult = vi.fn()
    const fakeSession: RealtimeSession = {
      inputRate: 24000,
      sendAudio: vi.fn(),
      sendFrame: vi.fn(),
      sendText: vi.fn(),
      sendToolResult,
      interrupt: vi.fn(),
      close: vi.fn().mockResolvedValue(undefined)
    }
    const provider: RealtimeProvider = {
      descriptor: {
        id: 'openai-realtime',
        label: 'Mock RT',
        kind: 'realtime',
        transport: 'websocket',
        description: 'mock',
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
      async connect(opts) {
        emitServer = opts.onEvent
        return fakeSession
      }
    }

    let clock = 5000
    const resident = new RealtimeResidentSession(provider, {
      sessionId: 'sess-rt',
      onEvent: () => undefined,
      now: () => clock
    })
    await resident.connect()

    // Unsolicited tool call with NO prior mic audio MUST be refused!
    expect(resident.consumeVoiceTurn()).toBe(false)

    // User speaks -> audio streamed + transcript finalized + audio committed.
    resident.sendAudio(new ArrayBuffer(4800), 24000)
    clock = 5500
    emitServer({ type: 'transcript', role: 'user', text: 'Open Slack and check alerts', final: true })
    emitServer({ type: 'status', status: 'audio_committed' })
    expect(resident.latestUserTranscript).toBe('Open Slack and check alerts')
    expect(resident.stats.lastServerEventAt).toBe(5500)

    // Step 1 tool call claimed cleanly.
    expect(resident.consumeVoiceTurn()).toBe(true)
    // Duplicate immediate consume without tool result returns false.
    expect(resident.consumeVoiceTurn()).toBe(false)

    // Submitting tool result re-arms the voice chain for Step 2!
    expect(resident.submitToolResult('call-1', { summary: 'ok: open-app' })).toBe(true)
    expect(resident.consumeVoiceTurn()).toBe(true)

    // tool_cancelled resets the chain immediately!
    emitServer({ type: 'status', status: 'tool_cancelled' })
    expect(resident.consumeVoiceTurn()).toBe(false)
    await resident.close()
  })

  it('includes concise voice-first rules in buildRealtimeInstructions', () => {
    const instructions = buildRealtimeInstructions({
      activeApp: { name: 'Safari' },
      guard: true,
      excludedApps: [],
      mode: 'drive',
      approvalMode: 'risky-only'
    })
    expect(instructions).toContain('Voice-first style:')
    expect(instructions).toContain('never read JSON, coordinates, or element IDs aloud')
  })
})
