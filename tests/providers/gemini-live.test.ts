import { describe, expect, it } from 'vitest'
import type { RealtimeEvent } from '../../src/shared/provider'
import {
  buildGeminiSetup,
  GeminiLiveProvider,
  geminiLiveUrl,
  parseGeminiLiveMessage
} from '../../src/main/providers/realtime/gemini-live'
import { createRealtimeProvider } from '../../src/main/providers/registry'

class FakeSocket {
  static last: FakeSocket
  sent: Array<Record<string, unknown>> = []
  closed = false
  private listeners = new Map<string, Array<(event: { data?: unknown }) => void>>()
  constructor(readonly url: string) {
    FakeSocket.last = this
    setTimeout(() => this.emit('open', {}), 0)
  }
  send(data: string): void {
    const message = JSON.parse(data) as Record<string, unknown>
    this.sent.push(message)
    // The server confirms setup in a binary frame.
    if (message['setup']) setTimeout(() => this.emit('message', { data: new TextEncoder().encode('{"setupComplete":{}}').buffer }), 0)
  }
  close(): void {
    this.closed = true
  }
  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }
  emit(type: string, event: { data?: unknown }): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event)
  }
  server(message: unknown): void {
    this.emit('message', { data: JSON.stringify(message) })
  }
}

const PLAN = JSON.stringify({ say: 'Scrolling', actions: [{ type: 'scroll', direction: 'down', amount: 3 }] })

describe('Gemini Live', () => {
  it('opens the BidiGenerateContent socket for the REST base', () => {
    expect(geminiLiveUrl('k')).toBe(
      'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=k'
    )
    expect(geminiLiveUrl('k', 'http://127.0.0.1:9000/v1alpha')).toBe(
      'ws://127.0.0.1:9000/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent?key=k'
    )
  })

  it('sets up one act tool, both transcripts and barge-in', () => {
    const setup = buildGeminiSetup('gemini-live-1', 'be quick')['setup'] as Record<string, unknown>
    expect(setup['model']).toBe('models/gemini-live-1')
    expect(setup['systemInstruction']).toEqual({ parts: [{ text: 'be quick' }] })
    expect(JSON.stringify(setup['tools'])).toContain('"name":"act"')
    expect(setup['inputAudioTranscription']).toEqual({})
    expect(setup['outputAudioTranscription']).toEqual({})
    expect(setup['realtimeInputConfig']).toMatchObject({ activityHandling: 'START_OF_ACTIVITY_INTERRUPTS' })
  })

  it('turns a tool call into checked actions and transcripts into text', () => {
    expect(
      parseGeminiLiveMessage(JSON.stringify({ toolCall: { functionCalls: [{ id: 'c1', name: 'act', args: { plan: PLAN } }] } }))
    ).toEqual([{ type: 'actions', actions: [expect.objectContaining({ type: 'scroll', direction: 'down' })], say: 'Scrolling', callId: 'c1' }])
    expect(parseGeminiLiveMessage(JSON.stringify({ toolCall: { functionCalls: [{ id: 'c2', name: 'act', args: { plan: '{"actions":[{"type":"fly"}]}' } }] } }))[0]).toMatchObject({ type: 'error' })
    expect(parseGeminiLiveMessage(JSON.stringify({ serverContent: { inputTranscription: { text: 'scroll down', finished: true } } }))).toEqual([
      { type: 'transcript', role: 'user', text: 'scroll down', final: false }
    ])
    expect(parseGeminiLiveMessage(JSON.stringify({ serverContent: { outputTranscription: { text: 'Done' }, turnComplete: true } }))).toEqual([
      { type: 'transcript', role: 'assistant', text: 'Done', final: false },
      { type: 'status', status: 'idle' }
    ])
    expect(parseGeminiLiveMessage(JSON.stringify({ voiceActivity: { type: 'ACTIVITY_START' } }))).toEqual([{ type: 'status', status: 'speech_started' }])
    expect(parseGeminiLiveMessage('not json')[0]).toMatchObject({ type: 'error' })
  })

  it('streams audio, frames and tool results, and opens each reply once', async () => {
    const events: RealtimeEvent[] = []
    const provider = new GeminiLiveProvider({ apiKey: 'AIza-test', webSocketImpl: FakeSocket })
    const session = await provider.connect({
      sessionId: 's',
      turnId: 't',
      instructions: 'hi',
      onEvent: (event) => events.push(event),
      signal: new AbortController().signal
    })
    const ws = FakeSocket.last
    expect(ws.sent[0]?.['setup']).toBeDefined()

    session.sendAudio(new Int16Array([1, 2]).buffer, 16000)
    session.sendFrame({ mimeType: 'image/jpeg', dataBase64: 'BBBB', width: 1, height: 1 })
    session.sendFrame({ mimeType: 'image/jpeg', dataBase64: 'CCCC', width: 1, height: 1 })
    session.sendText('scroll down')
    session.sendToolResult?.('c1', 'scrolled', { mimeType: 'image/jpeg', dataBase64: 'AAAA', width: 1, height: 1 })
    expect(ws.sent.slice(1)).toEqual([
      { realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: Buffer.from(new Int16Array([1, 2]).buffer).toString('base64') } } },
      { realtimeInput: { video: { mimeType: 'image/jpeg', data: 'BBBB' } } },
      { realtimeInput: { text: 'scroll down' } },
      { realtimeInput: { video: { mimeType: 'image/jpeg', data: 'AAAA' } } },
      { toolResponse: { functionResponses: [{ id: 'c1', name: 'act', response: { result: 'scrolled' } }] } }
    ])

    ws.server({ serverContent: { outputTranscription: { text: 'On ' } } })
    ws.server({ serverContent: { outputTranscription: { text: 'it' } } })
    ws.server({ serverContent: { turnComplete: true } })
    expect(events.filter((event) => event.type === 'status').map((event) => (event as { status: string }).status)).toEqual([
      'session.created',
      'connected',
      'response_started',
      'idle'
    ])
    await session.close()
    expect(ws.closed).toBe(true)
  })

  it('is picked for the gemini-live brain', () => {
    expect(createRealtimeProvider({ providerId: 'gemini-live' }, 'AIza-test').descriptor.id).toBe('gemini-live')
    expect(() => createRealtimeProvider({ providerId: 'gemini-live' })).toThrow(/GEMINI_API_KEY/)
  })
})
