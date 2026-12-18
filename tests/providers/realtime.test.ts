import { describe, expect, it, vi } from 'vitest'
import {
  buildSessionUpdate,
  OpenAIRealtimeProvider,
  parseRealtimeServerEvent,
  type RealtimeWebSocketLike
} from '../../src/main/providers/realtime/openai-realtime'

describe('realtime event parsing', () => {
  it('maps transcripts, audio and completion events', () => {
    expect(
      parseRealtimeServerEvent(JSON.stringify({ type: 'conversation.item.input_audio_transcription.completed', transcript: 'open mail' }))
    ).toEqual([{ type: 'transcript', role: 'user', text: 'open mail', final: true }])
    expect(
      parseRealtimeServerEvent(JSON.stringify({ type: 'response.audio_transcript.delta', delta: 'Sure' }))
    ).toEqual([{ type: 'transcript', role: 'assistant', text: 'Sure', final: false }])
    expect(
      parseRealtimeServerEvent(JSON.stringify({ type: 'response.audio.delta', delta: 'AAA=' }))
    ).toEqual([{ type: 'speech', audioBase64: 'AAA=', sampleRate: 24000 }])
    expect(parseRealtimeServerEvent(JSON.stringify({ type: 'response.audio.done' }))).toEqual([
      { type: 'speech.done' }
    ])
    expect(parseRealtimeServerEvent(JSON.stringify({ type: 'response.done' }))).toEqual([
      { type: 'status', status: 'idle' }
    ])
  })

  it('turns act function calls into validated actions', () => {
    const args = JSON.stringify({ say: 'clicking', actions: [{ type: 'click', x: 10, y: 20 }] })
    const events = parseRealtimeServerEvent(
      JSON.stringify({ type: 'response.output_item.done', item: { type: 'function_call', name: 'act', arguments: args } })
    )
    expect(events).toEqual([
      { type: 'actions', actions: [{ type: 'click', x: 10, y: 20 }], say: 'clicking' }
    ])
  })

  it('reports invalid tool arguments and malformed JSON as recoverable errors', () => {
    const events = parseRealtimeServerEvent(
      JSON.stringify({
        type: 'response.output_item.done',
        item: { type: 'function_call', name: 'act', arguments: '{"actions":[{"type":"teleport"}]}' }
      })
    )
    expect(events[0]).toMatchObject({ type: 'error', recoverable: true })
    expect(parseRealtimeServerEvent('not-json')[0]).toMatchObject({ type: 'error', recoverable: true })
  })

  it('maps GA text-output deltas and keeps legacy audio transcript events', () => {
    expect(
      parseRealtimeServerEvent(JSON.stringify({ type: 'response.output_text.delta', delta: 'Opening' }))
    ).toEqual([{ type: 'transcript', role: 'assistant', text: 'Opening', final: false }])
    expect(
      parseRealtimeServerEvent(JSON.stringify({ type: 'response.output_text.done', text: 'Opening mail' }))
    ).toEqual([{ type: 'transcript', role: 'assistant', text: 'Opening mail', final: true }])
    expect(parseRealtimeServerEvent(JSON.stringify({ type: 'response.created' }))).toEqual([
      { type: 'status', status: 'response_started' }
    ])
  })

  it('carries the function call id and surfaces failed responses', () => {
    const args = JSON.stringify({ actions: [{ type: 'key', keys: ['enter'] }] })
    const events = parseRealtimeServerEvent(
      JSON.stringify({
        type: 'response.output_item.done',
        item: { type: 'function_call', name: 'act', arguments: args, call_id: 'call_1' }
      })
    )
    expect(events[0]).toMatchObject({ type: 'actions', callId: 'call_1' })
    const failed = parseRealtimeServerEvent(
      JSON.stringify({
        type: 'response.done',
        response: { status: 'failed', status_details: { error: { message: 'boom' } } }
      })
    )
    expect(failed[0]).toEqual({ type: 'error', message: 'boom', recoverable: true })
  })

  it('ignores unrelated events', () => {
    expect(parseRealtimeServerEvent(JSON.stringify({ type: 'rate_limits.updated' }))).toEqual([])
  })
})

describe('session update', () => {
  it('configures GA audio, VAD and the act tool', () => {
    const update = buildSessionUpdate('custom instructions')
    const session = update['session'] as Record<string, unknown>
    expect(update['type']).toBe('session.update')
    expect(session['type']).toBe('realtime')
    expect(session['instructions']).toBe('custom instructions')
    expect(session['output_modalities']).toEqual(['text'])
    expect(session['reasoning']).toEqual({ effort: 'low' })
    expect(session['modalities']).toBeUndefined()
    expect(session['input_audio_format']).toBeUndefined()
    const audio = session['audio'] as Record<string, Record<string, unknown>>
    expect(audio['input']?.['format']).toEqual({ type: 'audio/pcm', rate: 24000 })
    expect(audio['input']?.['transcription']).toEqual({ model: 'gpt-realtime-whisper' })
    expect(audio['input']?.['turn_detection']).toEqual({
      type: 'server_vad',
      silence_duration_ms: 270,
      prefix_padding_ms: 300,
      create_response: false,
      interrupt_response: false
    })
    const tools = session['tools'] as Array<Record<string, unknown>>
    expect(tools[0]?.['name']).toBe('act')
    const parameters = tools[0]?.['parameters'] as { properties?: Record<string, unknown> } | undefined
    expect(parameters?.properties?.['actions']).toBeDefined()
  })

  it('omits low reasoning for non-2.1 models and carries the model through', () => {
    const update = buildSessionUpdate(undefined, { model: 'gpt-realtime-mini' })
    const session = update['session'] as Record<string, unknown>
    expect(session['reasoning']).toBeUndefined()
    const defaultSession = buildSessionUpdate(undefined, { model: 'gpt-realtime-2.1' })['session'] as Record<
      string,
      unknown
    >
    expect(defaultSession['reasoning']).toEqual({ effort: 'low' })
  })
})

class FakeWebSocket implements RealtimeWebSocketLike {
  static instances: FakeWebSocket[] = []
  static opens = true
  sent: string[] = []
  url: string
  protocols: string | string[] | undefined
  closed = false
  private listeners = new Map<string, Array<(event: { data?: unknown }) => void>>()

  constructor(url: string, protocols?: string | string[]) {
    this.url = url
    this.protocols = protocols
    FakeWebSocket.instances.push(this)
    if (FakeWebSocket.opens) setTimeout(() => this.emit('open', {}), 0)
  }

  send(data: string): void {
    this.sent.push(data)
  }

  close(): void {
    this.closed = true
  }

  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void {
    const list = this.listeners.get(type) ?? []
    list.push(listener)
    this.listeners.set(type, list)
  }

  emit(type: string, event: { data?: unknown }): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event)
  }
}

describe('OpenAIRealtimeProvider', () => {
  it('connects with browser-safe subprotocol auth, sends session config and bridges audio', async () => {
    FakeWebSocket.instances = []
    const provider = new OpenAIRealtimeProvider({
      apiKey: 'sk-realtime-test',
      model: 'gpt-realtime-mini',
      webSocketImpl: FakeWebSocket
    })
    const events: unknown[] = []
    const controller = new AbortController()
    const session = await provider.connect({
      sessionId: 's',
      turnId: 't',
      instructions: 'hi',
      onEvent: (event) => events.push(event),
      signal: controller.signal
    })
    const ws = FakeWebSocket.instances[0]!
    expect(ws.url).toBe('wss://api.openai.com/v1/realtime?model=gpt-realtime-mini')
    expect(ws.protocols).toEqual(['realtime', 'openai-insecure-api-key.sk-realtime-test'])
    expect(ws.url).not.toContain('sk-realtime-test')

    session.sendAudio(new Int16Array([1, 2, 3, 4]).buffer, 24000)
    session.sendFrame({ mimeType: 'image/jpeg', dataBase64: 'AAAA', width: 10, height: 10 })
    session.sendText('open mail')
    session.requestResponse?.()
    session.interrupt()

    const sent = ws.sent.map((raw) => JSON.parse(raw) as Record<string, unknown>)
    expect(sent[0]?.['type']).toBe('session.update')
    expect(sent[1]).toEqual({ type: 'input_audio_buffer.append', audio: Buffer.from(new Int16Array([1, 2, 3, 4]).buffer).toString('base64') })
    expect(sent[2]?.['type']).toBe('conversation.item.create')
    expect(sent[3]?.['type']).toBe('conversation.item.create')
    expect(sent[4]).toEqual({ type: 'response.create' })
    expect(sent[5]).toEqual({ type: 'response.create' })
    expect(sent[6]).toEqual({ type: 'response.cancel' })
    expect(sent[7]).toEqual({ type: 'input_audio_buffer.clear' })

    ws.emit('message', {
      data: JSON.stringify({ type: 'response.audio_transcript.done', transcript: 'Opening mail' })
    })
    expect(events).toContainEqual({ type: 'transcript', role: 'assistant', text: 'Opening mail', final: true })

    await session.close()
    expect(ws.closed).toBe(true)
  })

  it('resamples non-24k audio before appending to the 24 kHz session', async () => {
    FakeWebSocket.instances = []
    const provider = new OpenAIRealtimeProvider({
      apiKey: 'sk-realtime-test',
      webSocketImpl: FakeWebSocket
    })
    const controller = new AbortController()
    const session = await provider.connect({
      sessionId: 's',
      turnId: 't',
      onEvent: () => undefined,
      signal: controller.signal
    })
    const ws = FakeWebSocket.instances[0]!
    ws.sent.length = 0

    // 8 samples @ 48 kHz -> 4 samples @ 24 kHz, values preserved for a constant signal.
    session.sendAudio(new Int16Array(8).fill(1200).buffer, 48000)
    // Odd trailing byte is dropped instead of corrupting PCM16 alignment.
    session.sendAudio(new Int16Array([7]).buffer.slice(0, 3), 24000)

    const sent = ws.sent.map((raw) => JSON.parse(raw) as Record<string, unknown>)
    expect(sent[0]).toEqual({
      type: 'input_audio_buffer.append',
      audio: Buffer.from(new Int16Array([1200, 1200, 1200, 1200]).buffer).toString('base64')
    })
    expect(sent[1]).toEqual({
      type: 'input_audio_buffer.append',
      audio: Buffer.from(new Int16Array([7]).buffer).toString('base64')
    })
    await session.close()
  })

  it('sends a fresh frame then function_call_output for tool results on the same socket', async () => {
    FakeWebSocket.instances = []
    const provider = new OpenAIRealtimeProvider({
      apiKey: 'sk-realtime-test',
      webSocketImpl: FakeWebSocket
    })
    const controller = new AbortController()
    const session = await provider.connect({
      sessionId: 's',
      turnId: 't',
      onEvent: () => undefined,
      signal: controller.signal
    })
    const ws = FakeWebSocket.instances[0]!
    ws.sent.length = 0

    session.sendToolResult?.('call_1', 'ok: click', {
      mimeType: 'image/jpeg',
      dataBase64: 'FRAME',
      width: 10,
      height: 10
    })
    const sent = ws.sent.map((raw) => JSON.parse(raw) as Record<string, unknown>)
    const frameItem = sent[0]?.['item'] as Record<string, unknown>
    expect(frameItem['type']).toBe('message')
    expect((frameItem['content'] as Array<Record<string, unknown>>)[0]).toEqual({
      type: 'input_image',
      image_url: 'data:image/jpeg;base64,FRAME'
    })
    expect(sent[1]).toEqual({
      type: 'conversation.item.create',
      item: { type: 'function_call_output', call_id: 'call_1', output: 'ok: click' }
    })
    // No automatic response.create: the next turn's sendText triggers it.
    expect(sent).toHaveLength(2)
    await session.close()
  })

  it('closes a socket that never opens, on timeout or when you stop', async () => {
    FakeWebSocket.instances = []
    FakeWebSocket.opens = false
    vi.useFakeTimers()
    try {
      const provider = new OpenAIRealtimeProvider({ apiKey: 'sk-realtime-test', webSocketImpl: FakeWebSocket })
      const connect = (signal: AbortSignal) =>
        provider.connect({ sessionId: 's', turnId: 't', onEvent: () => undefined, signal })

      const timedOut = expect(connect(new AbortController().signal)).rejects.toThrow('timed out')
      await vi.advanceTimersByTimeAsync(15_000)
      await timedOut
      expect(FakeWebSocket.instances[0]!.closed).toBe(true)

      const controller = new AbortController()
      const stopped = expect(connect(controller.signal)).rejects.toThrow('cancelled')
      controller.abort()
      await stopped
      expect(FakeWebSocket.instances[1]!.closed).toBe(true)
    } finally {
      vi.useRealTimers()
      FakeWebSocket.opens = true
    }
  })

  it('requires an API key', () => {
    expect(() => new OpenAIRealtimeProvider({ apiKey: '' })).toThrow('API key')
  })
})
