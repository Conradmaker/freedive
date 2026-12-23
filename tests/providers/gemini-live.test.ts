import { describe, expect, it, vi } from 'vitest'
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

// Node's own WebSocket (Electron's main process): binary frames arrive as Blobs unless binaryType says otherwise.
class NodeLikeSocket extends FakeSocket {
  binaryType = 'blob'
  constructor(url: string, readonly honoursBinaryType = true) {
    super(url)
  }
  override send(data: string): void {
    const message = JSON.parse(data) as Record<string, unknown>
    this.sent.push(message)
    const bytes = new TextEncoder().encode('{"setupComplete":{}}')
    const frame = this.honoursBinaryType && this.binaryType === 'arraybuffer' ? bytes.buffer : new Blob([bytes])
    if (message['setup']) setTimeout(() => this.emit('message', { data: frame }), 0)
  }
}
class BlobOnlySocket extends NodeLikeSocket {
  constructor(url: string) {
    super(url, false)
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

  it('reads the setup confirmation that Node delivers as a binary frame (Blob), so Live connects at all', async () => {
    for (const Socket of [NodeLikeSocket, BlobOnlySocket]) {
      const events: RealtimeEvent[] = []
      const session = await new GeminiLiveProvider({ apiKey: 'AIza-test', webSocketImpl: Socket }).connect({
        sessionId: 's',
        turnId: 't',
        instructions: 'hi',
        onEvent: (event) => events.push(event),
        signal: AbortSignal.timeout(2000)
      })
      expect(events.map((event) => (event as { status?: string }).status)).toContain('connected')
      await session.close()
    }
  })

  it('declares the actions as real arguments and reads every shape Live answers with', () => {
    const setup = buildGeminiSetup('gemini-4-live', 'x')['setup'] as { tools: Array<{ functionDeclarations: Array<{ parameters: { properties: Record<string, { items?: { required?: string[] } }> } }> }> }
    expect(setup.tools[0]!.functionDeclarations[0]!.parameters.properties['actions']?.items?.required).toEqual(['type'])
    // Live never sees the numbered list: no number to make up.
    expect(JSON.stringify(setup.tools)).not.toContain('"element"')
    const act = (args: unknown) => parseGeminiLiveMessage(JSON.stringify({ toolCall: { functionCalls: [{ id: 'c', name: 'act', args }] } }))[0]
    const light = { type: 'actions', actions: [expect.objectContaining({ type: 'click', x: 676, y: 181, label: 'Light' })] }
    // Real arguments (the schema above).
    expect(act({ say: '바꿀게요', actions: [{ type: 'click', x: 676, y: 181, label: 'Light' }] })).toMatchObject({ ...light, say: '바꿀게요' })
    // Measured from gemini-live-1: a plan string with a bare key.
    expect(act({ plan: '{"say":"라이트 모드로 변경할게요.","actions":[{"type":"click","x":676,y:181,"label":"Light"}]}' })).toMatchObject(light)
    // Measured before the example was in the description: the type as the key.
    expect(act({ plan: '{"actions":[{"scroll":{"direction":"down","amount":5}}]}' })).toMatchObject({
      type: 'actions',
      actions: [expect.objectContaining({ type: 'scroll', direction: 'down', amount: 5 })]
    })
  })

  it('is picked for the gemini-live brain', () => {
    expect(createRealtimeProvider({ providerId: 'gemini-live' }, 'AIza-test').descriptor.id).toBe('gemini-live')
    expect(() => createRealtimeProvider({ providerId: 'gemini-live' })).toThrow(/GEMINI_API_KEY/)
  })

  it('keeps the conversation when Live closes the socket (~10 min, goAway): resumes in a new one with the last handle', async () => {
    const sockets: FakeSocket[] = []
    class Tracked extends FakeSocket {
      constructor(url: string) {
        super(url)
        sockets.push(this)
      }
    }
    const events: RealtimeEvent[] = []
    const provider = new GeminiLiveProvider({ apiKey: 'AIza-test', webSocketImpl: Tracked })
    const session = await provider.connect({ sessionId: 's', turnId: 't', instructions: 'hi', onEvent: (e) => events.push(e), signal: new AbortController().signal })
    const first = sockets[0]!
    expect((first.sent[0]!['setup'] as Record<string, unknown>)['sessionResumption']).toEqual({})
    first.server({ sessionResumptionUpdate: { newHandle: 'h-1', resumable: true } })
    first.server({ sessionResumptionUpdate: { newHandle: 'h-2', resumable: true } })
    first.server({ goAway: { timeLeft: '10s' } })
    await vi.waitFor(() => expect(first.closed).toBe(true))
    const second = sockets[1]!
    expect((second.sent[0]!['setup'] as Record<string, unknown>)['sessionResumption']).toEqual({ handle: 'h-2' })
    expect(first.closed).toBe(true)
    // What is said next goes on the new socket, and its replies reach the session.
    session.sendText('scroll down')
    expect(second.sent.at(-1)).toEqual({ realtimeInput: { text: 'scroll down' } })
    second.server({ serverContent: { outputTranscription: { text: 'Done' } } })
    expect(events.some((e) => e.type === 'transcript' && e.text === 'Done')).toBe(true)
    expect(events.filter((e) => e.type === 'status' && e.status === 'closed')).toHaveLength(0)

    // Cut off without notice: resumed too.
    second.server({ sessionResumptionUpdate: { newHandle: 'h-3', resumable: true } })
    second.emit('close', {})
    await vi.waitFor(() => expect(sockets[2]?.sent[0]).toBeDefined())
    expect((sockets[2]!.sent[0]!['setup'] as Record<string, unknown>)['sessionResumption']).toEqual({ handle: 'h-3' })

    // Closed by Freedive: no resuming.
    await session.close()
    sockets[2]!.emit('close', {})
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(sockets).toHaveLength(3)
  })
})
