import { describe, expect, it, vi } from 'vitest'
import type {
  FramePayload,
  RealtimeConnectOptions,
  RealtimeEvent,
  RealtimeProvider,
  RealtimeSession
} from '@shared/provider'
import {
  OPENAI_REALTIME_DEFAULT_MODEL,
  OPENAI_REALTIME_DESCRIPTOR,
  OPENAI_REALTIME_TRANSCRIPTION_MODEL,
  buildSessionUpdate,
  parseRealtimeServerEvent
} from '../../src/main/providers/realtime/openai-realtime'
import {
  RealtimeResidentSession,
  type RealtimeResidentOptions
} from '../../src/main/providers/realtime/resident-session'

class FakeLiveSession implements RealtimeSession {
  audio: Array<{ bytes: number; rate: number }> = []
  audioSamples: Array<{ samples: number[]; rate: number }> = []
  frames: FramePayload[] = []
  texts: string[] = []
  toolResults: Array<{ callId: string; output: string; frame?: FramePayload }> = []
  responses = 0
  interrupts = 0
  closed = false
  sendAudio(pcm16: ArrayBuffer, sampleRate: number): void {
    this.audio.push({ bytes: pcm16.byteLength, rate: sampleRate })
    this.audioSamples.push({
      samples: Array.from(new Int16Array(pcm16.slice(0))),
      rate: sampleRate
    })
  }
  sendFrame(frame: FramePayload): void {
    this.frames.push(frame)
  }
  sendText(text: string): void {
    this.texts.push(text)
  }
  requestResponse(): void {
    this.responses += 1
  }
  sendToolResult(callId: string, output: string, frame?: FramePayload): void {
    this.toolResults.push({ callId, output, ...(frame ? { frame } : {}) })
  }
  interrupt(): void {
    this.interrupts += 1
  }
  async close(): Promise<void> {
    this.closed = true
  }
}

class FakeRealtimeProvider implements RealtimeProvider {
  readonly descriptor = OPENAI_REALTIME_DESCRIPTOR
  live: FakeLiveSession | null = null
  onEvent: ((event: RealtimeEvent) => void) | null = null
  async connect(options: RealtimeConnectOptions): Promise<RealtimeSession> {
    this.onEvent = options.onEvent
    this.live = new FakeLiveSession()
    options.onEvent({ type: 'status', status: 'connected' })
    return this.live
  }
  emit(event: RealtimeEvent): void {
    this.onEvent?.(event)
  }
}

function makeResident(
  provider?: FakeRealtimeProvider,
  extra: Partial<RealtimeResidentOptions> = {}
) {
  const p = provider ?? new FakeRealtimeProvider()
  const events: RealtimeEvent[] = []
  const egress: Array<[string, number]> = []
  const played: number[] = []
  const resident = new RealtimeResidentSession(p, {
    sessionId: 'sess-1',
    onEvent: (event) => events.push(event),
    audioSink: {
      play: (pcm) => played.push(new Uint8Array(pcm)[0] ?? 0),
      interrupt: () => played.push(999)
    },
    onEgress: (kind, amount) => egress.push([kind, amount]),
    ...extra
  })
  return { provider: p, resident, events, egress, played }
}

function framePayload(dataBase64: string): FramePayload {
  return { mimeType: 'image/jpeg', dataBase64, width: 10, height: 10 }
}

describe('realtime model defaults', () => {
  it('uses gpt-realtime-2.1-mini and gpt-realtime-whisper (EOL models removed)', () => {
    expect(OPENAI_REALTIME_DEFAULT_MODEL).toBe('gpt-realtime-2.1-mini')
    expect(OPENAI_REALTIME_TRANSCRIPTION_MODEL).toBe('gpt-realtime-whisper')
    expect(OPENAI_REALTIME_DESCRIPTOR.defaultModel).toBe('gpt-realtime-2.1-mini')
    expect(OPENAI_REALTIME_DESCRIPTOR.models).toContain('gpt-realtime-2.1')
    expect(OPENAI_REALTIME_DESCRIPTOR.models).not.toContain('gpt-realtime')
    const update = buildSessionUpdate()
    const session = update['session'] as Record<string, unknown>
    const audio = session['audio'] as Record<string, Record<string, unknown>>
    expect(audio['input']?.['transcription']).toEqual({ model: 'gpt-realtime-whisper' })
    expect(audio['input']?.['format']).toEqual({ type: 'audio/pcm', rate: 24000 })
    const turn = audio['input']?.['turn_detection'] as Record<string, unknown>
    expect(turn['type']).toBe('server_vad')
    expect(turn['silence_duration_ms']).toBe(270)
    expect(turn['create_response']).toBe(false)
    expect(turn['interrupt_response']).toBe(false)
    expect(session['output_modalities']).toEqual(['text'])
    expect(session['reasoning']).toEqual({ effort: 'low' })
  })

  it('maps server VAD and transcription deltas', () => {
    expect(parseRealtimeServerEvent(JSON.stringify({ type: 'input_audio_buffer.speech_started' }))).toEqual([
      { type: 'status', status: 'speech_started' }
    ])
    expect(parseRealtimeServerEvent(JSON.stringify({ type: 'input_audio_buffer.speech_stopped' }))).toEqual([
      { type: 'status', status: 'speech_stopped' }
    ])
    expect(
      parseRealtimeServerEvent(
        JSON.stringify({ type: 'conversation.item.input_audio_transcription.delta', delta: 'open' })
      )
    ).toEqual([{ type: 'transcript', role: 'user', text: 'open', final: false }])
  })
})

describe('RealtimeResidentSession', () => {
  it('streams mic audio and accounts egress seconds', async () => {
    const { resident, provider, egress } = makeResident()
    await resident.connect()
    expect(resident.isConnected).toBe(true)
    const oneSecond = new ArrayBuffer(48000) // 24000 samples @24kHz
    expect(resident.sendAudio(oneSecond, 24000)).toBe(true)
    expect(provider.live!.audio).toEqual([{ bytes: 48000, rate: 24000 }])
    expect(resident.stats.audioSeconds).toBeCloseTo(1, 6)
    expect(egress).toEqual([['audio', 1]])
    await resident.close()
    expect(provider.live!.closed).toBe(true)
  })

  it('resamples 48 kHz mic chunks to the declared 24 kHz input rate', async () => {
    const { resident, provider, egress } = makeResident()
    await resident.connect()
    // 100 ms @ 48 kHz = 4800 samples; 24 kHz halves the sample count.
    const input = new Int16Array(4800).fill(1200)
    expect(resident.sendAudio(input.buffer, 48000)).toBe(true)
    expect(provider.live!.audio).toEqual([{ bytes: 4800, rate: 24000 }])
    expect(provider.live!.audioSamples[0]?.samples).toHaveLength(2400)
    expect(provider.live!.audioSamples[0]?.samples.every((value) => value === 1200)).toBe(true)
    expect(resident.stats.audioSeconds).toBeCloseTo(0.1, 6)
    expect(egress).toEqual([['audio', 0.1]])
    await resident.close()
  })

  it('resamples 16 kHz mic chunks up to 24 kHz and ignores odd trailing bytes', async () => {
    const { resident, provider } = makeResident()
    await resident.connect()
    // 100 ms @ 16 kHz = 1600 samples -> 2400 samples @ 24 kHz.
    const input = new Int16Array(1600).fill(-800)
    expect(resident.sendAudio(input.buffer, 16000)).toBe(true)
    expect(provider.live!.audio).toEqual([{ bytes: 4800, rate: 24000 }])
    expect(provider.live!.audioSamples[0]?.samples).toHaveLength(2400)
    expect(provider.live!.audioSamples[0]?.samples.every((value) => value === -800)).toBe(true)
    // Odd byte length: one trailing byte is dropped, one sample remains.
    expect(resident.sendAudio(new ArrayBuffer(5), 24000)).toBe(true)
    expect(provider.live!.audio.at(-1)).toEqual({ bytes: 4, rate: 24000 })
    expect(resident.stats.audioSeconds).toBeCloseTo(0.1 + 5 / 2 / 24000, 8)
    await resident.close()
  })

  it('deduplicates identical frames', async () => {
    const { resident, provider } = makeResident()
    await resident.connect()
    const frame: FramePayload = { mimeType: 'image/jpeg', dataBase64: 'AAAA', width: 10, height: 10 }
    expect(resident.sendFrame(frame)).toBe(true)
    expect(resident.sendFrame(frame)).toBe(false)
    expect(resident.sendFrame({ ...frame, dataBase64: 'BBBB' })).toBe(true)
    expect(provider.live!.frames).toHaveLength(2)
    expect(resident.stats.framesSent).toBe(2)
    await resident.close()
  })

  it('drops audio/frames when disconnected instead of buffering', async () => {
    const { resident } = makeResident()
    expect(resident.sendAudio(new ArrayBuffer(16), 16000)).toBe(false)
    expect(resident.sendFrame({ mimeType: 'image/jpeg', dataBase64: 'AA', width: 1, height: 1 })).toBe(false)
  })

  it('barge-in on server speech_started discards late response events', async () => {
    const { resident, provider, events, played } = makeResident()
    await resident.connect()
    const gen = resident.beginResponse()
    expect(gen).not.toBeNull()
    provider.emit({
      type: 'speech',
      audioBase64: Buffer.from(new Uint8Array([5])).toString('base64'),
      sampleRate: 24000
    })
    expect(played).toEqual([5])
    // User starts speaking over playback: session barges in and bumps epoch.
    provider.emit({ type: 'status', status: 'speech_started' })
    expect(provider.live!.interrupts).toBeGreaterThanOrEqual(1)
    const eventsAfterBarge = events.length
    // Late chunks from the interrupted response are discarded by the epoch.
    provider.emit({ type: 'transcript', role: 'assistant', text: 'late text', final: true })
    provider.emit({
      type: 'speech',
      audioBase64: Buffer.from(new Uint8Array([6])).toString('base64'),
      sampleRate: 24000
    })
    expect(events.length).toBe(eventsAfterBarge)
    expect(played).not.toContain(6)
    await resident.close()
  })

  it('forwards validated act tool calls for the SafetyPolicy path (never executes itself)', async () => {
    const { resident, provider, events } = makeResident()
    await resident.connect()
    const actionsEvent: RealtimeEvent = {
      type: 'actions',
      actions: [{ type: 'click', x: 100, y: 200 }],
      say: 'clicking'
    }
    provider.emit(actionsEvent)
    expect(events).toContainEqual(actionsEvent)
    expect(provider.live!.frames).toHaveLength(0)
    await resident.close()
  })

  it('sends a turn prompt on the resident socket and resolves with actions/callId', async () => {
    const { resident, provider, events } = makeResident()
    await resident.connect()
    const pending = resident.requestActions('USER REQUEST: open mail')
    expect(provider.live!.texts).toEqual(['USER REQUEST: open mail'])
    provider.emit({
      type: 'actions',
      actions: [{ type: 'click', x: 10, y: 20 }],
      say: 'opening',
      callId: 'call_1'
    })
    await expect(pending).resolves.toEqual({
      actions: [{ type: 'click', x: 10, y: 20 }],
      say: 'opening',
      callId: 'call_1'
    })
    expect(events.some((event) => event.type === 'actions')).toBe(true)
    await resident.close()
  })

  it('resets rounds and call-id memory at turn boundaries without audio_committed', async () => {
    const { resident, provider, events } = makeResident()
    await resident.connect()
    for (let i = 1; i <= 25; i += 1) {
      const pending = resident.requestActions(`turn ${i}`)
      provider.emit({
        type: 'actions',
        actions: [{ type: 'click', x: i, y: i }],
        callId: 'same-call'
      })
      await expect(pending).resolves.toMatchObject({ callId: 'same-call' })
    }
    expect(events.filter((event) => event.type === 'actions')).toHaveLength(25)
    expect(events.some((event) => event.type === 'error')).toBe(false)
    expect(resident.stats.rounds).toBe(1)

    // response_started is also a reset boundary for server-VAD responses.
    provider.emit({ type: 'status', status: 'audio_committed' })
    provider.emit({
      type: 'actions',
      actions: [{ type: 'click', x: 1, y: 1 }],
      callId: 'response-call'
    })
    provider.emit({ type: 'status', status: 'response_started' })
    provider.emit({
      type: 'actions',
      actions: [{ type: 'click', x: 2, y: 2 }],
      callId: 'response-call'
    })
    expect(events.filter((event) => event.type === 'actions')).toHaveLength(27)
    await resident.close()
  })

  it('rejects a pending turn on barge-in, invalidate and close', async () => {
    const barge = makeResident()
    await barge.resident.connect()
    const bargePending = barge.resident.requestActions('do something')
    const bargeRejection = expect(bargePending).rejects.toThrow('cancelled')
    barge.provider.emit({ type: 'status', status: 'speech_started' })
    await bargeRejection
    await barge.resident.close()

    const invalidated = makeResident()
    await invalidated.resident.connect()
    const invalidatePending = invalidated.resident.requestActions('do something')
    const invalidateRejection = expect(invalidatePending).rejects.toThrow('cancelled')
    invalidated.resident.invalidate('stop')
    await invalidateRejection
    await invalidated.resident.close()

    const closing = makeResident()
    await closing.resident.connect()
    const closePending = closing.resident.requestActions('do something')
    const closeRejection = expect(closePending).rejects.toThrow('closed')
    await closing.resident.close()
    await closeRejection
  })

  it('counts a turn with no answer as a dead socket, so the next turn reconnects (half-open after sleep)', async () => {
    const { resident } = makeResident()
    await resident.connect()
    await expect(resident.requestActions('do something', { timeoutMs: 20 })).rejects.toThrow('timed out')
    expect(resident.isConnected).toBe(false)
    await resident.close()
  })

  it('sends tool results with a fresh frame on the same socket', async () => {
    const { resident, provider, egress } = makeResident()
    await resident.connect()
    const frame = framePayload('FRESH')
    expect(resident.submitToolResult('call_1', { summary: 'ok: click', frame })).toBe(true)
    expect(provider.live!.toolResults).toEqual([{ callId: 'call_1', output: 'ok: click', frame }])
    expect(egress).toContainEqual(['frame', 1])
    await resident.close()
    expect(resident.submitToolResult('call_1', { summary: 'late' })).toBe(false)
  })

  it('invalidate() bumps the epoch and interrupts the live session', async () => {
    const { resident, provider, events } = makeResident()
    await resident.connect()
    const epoch = resident.currentEpoch
    resident.invalidate('test')
    expect(resident.currentEpoch).toBe(epoch + 1)
    expect(provider.live!.interrupts).toBeGreaterThanOrEqual(1)
    const seen = events.length
    provider.emit({ type: 'transcript', role: 'user', text: 'stale', final: true })
    expect(events.length).toBe(seen)
    await resident.close()
  })

  it('prefetches the opening frame on speech_started and uploads the latest on commit', async () => {
    const frames = [framePayload('AAAA'), framePayload('BBBB'), framePayload('BBBB')]
    let samples = 0
    const { resident, provider, egress } = makeResident(undefined, {
      sampleFrame: async () => frames[Math.min(samples++, frames.length - 1)] ?? null,
      prefetchIntervalMs: 15
    })
    await resident.connect()
    provider.emit({ type: 'status', status: 'speech_started' })
    await vi.waitFor(() => {
      expect(provider.live!.frames).toHaveLength(1)
      expect(samples).toBeGreaterThanOrEqual(2)
    })
    // Later samples stay local until the utterance commits.
    expect(provider.live!.frames[0]?.dataBase64).toBe('AAAA')
    provider.emit({ type: 'status', status: 'audio_committed' })
    expect(provider.live!.frames.map((frame) => frame.dataBase64)).toEqual(['AAAA', 'BBBB'])
    expect(provider.live!.responses).toBe(1)
    expect(egress.filter(([kind]) => kind === 'frame')).toHaveLength(2)
    // Prefetch stops after commit: no further frames are sent.
    await new Promise((resolve) => setTimeout(resolve, 40))
    expect(provider.live!.frames).toHaveLength(2)
    expect(resident.stats.framesSent).toBe(2)
    await resident.close()
  })

  it('drops cancelled-response actions, enforces call-id dedupe and the 20-round cap', async () => {
    const { resident, provider, events } = makeResident()
    await resident.connect()
    provider.emit({ type: 'status', status: 'speech_started' })
    const dropped: RealtimeEvent = {
      type: 'actions',
      actions: [{ type: 'click', x: 1, y: 1 }],
      callId: 'cancelled'
    }
    provider.emit(dropped)
    expect(events.some((event) => event.type === 'actions')).toBe(false)

    provider.emit({ type: 'status', status: 'audio_committed' })
    const first: RealtimeEvent = {
      type: 'actions',
      actions: [{ type: 'click', x: 2, y: 2 }],
      callId: 'c1'
    }
    provider.emit(first)
    expect(events).toContainEqual(first)

    // Duplicate call id is rejected without forwarding.
    const actionsBefore = events.filter((event) => event.type === 'actions').length
    provider.emit({ ...first, actions: [{ type: 'click', x: 9, y: 9 }] })
    expect(events.filter((event) => event.type === 'actions')).toHaveLength(actionsBefore)
    expect(events.at(-1)).toEqual({
      type: 'error',
      message: 'Paused · Duplicate or missing tool ID.',
      recoverable: false
    })

    // 20 rounds fit (c1 already counted as round 1); the 21st is cut off.
    for (let i = 2; i <= 20; i += 1) {
      provider.emit({
        type: 'actions',
        actions: [{ type: 'click', x: i, y: i }],
        callId: `c${i}`
      })
    }
    expect(events.filter((event) => event.type === 'actions')).toHaveLength(20)
    provider.emit({ type: 'actions', actions: [{ type: 'click', x: 21, y: 21 }], callId: 'c21' })
    expect(events.filter((event) => event.type === 'actions')).toHaveLength(20)
    expect(events.at(-1)).toEqual({
      type: 'error',
      message: 'Paused after 20 steps. Ask to continue.',
      recoverable: false
    })

    // A new committed utterance resets rounds and call-id memory.
    provider.emit({ type: 'status', status: 'audio_committed' })
    provider.emit(first)
    expect(events.at(-1)).toEqual(first)
    expect(resident.stats.rounds).toBe(1)
    await resident.close()
  })

  it('close() is idempotent and stops forwarding', async () => {
    const { resident, provider } = makeResident()
    await resident.connect()
    await resident.close()
    await resident.close()
    expect(resident.isConnected).toBe(false)
    expect(resident.sendAudio(new ArrayBuffer(8), 16000)).toBe(false)
    expect(vi.mocked(provider.live!.closed)).toBe(true)
  })
})
