// Gemini Live (BidiGenerateContent) wire shape after Freefall
// `providers/gemini_live.py` and `live/gemini.py` (MIT) — see THIRD_PARTY_NOTICES.md.
import { GEMINI_LIVE_ACT_SCHEMA } from '../gemini-plan-schema'
import type { FramePayload, RealtimeConnectOptions, RealtimeEvent, RealtimeProvider, RealtimeSession } from '@shared/provider'
import { GEMINI_LIVE_DESCRIPTOR } from '@shared/provider-descriptors'
import { stripNullValues, typedActions } from '@shared/action-schema'
import { validateActionPlan } from '../../core/action-validation'
import { extractJsonPayload } from '../../core/plan-json'
import { resamplePcmBuffer } from '../../audio/vad'
import type { RealtimeWebSocketLike } from './openai-realtime'

export interface GeminiLiveConfig {
  apiKey: string
  model?: string
  baseUrl?: string
  webSocketImpl?: new (url: string) => RealtimeWebSocketLike
}

/** REST base (…/v1beta) → the BidiGenerateContent socket, key in the query. */
export function geminiLiveUrl(apiKey: string, baseUrl = 'https://generativelanguage.googleapis.com/v1beta'): string {
  const url = new URL(baseUrl)
  const version = url.pathname.split('/').find((part) => /^v\d/.test(part)) ?? 'v1beta'
  const scheme = url.protocol === 'http:' ? 'ws' : 'wss'
  return `${scheme}://${url.host}/ws/google.ai.generativelanguage.${version}.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(apiKey)}`
}

export function buildGeminiSetup(model: string, instructions: string): Record<string, unknown> {
  return {
    setup: {
      model: model.startsWith('models/') ? model : `models/${model}`,
      // Live models answer in audio; Freedive shows the transcript and drops the sound.
      generationConfig: { responseModalities: ['AUDIO'], mediaResolution: 'MEDIA_RESOLUTION_LOW' },
      systemInstruction: { parts: [{ text: instructions }] },
      tools: [
        {
          functionDeclarations: [
            {
              name: 'act',
              description: 'Run 1-8 screen actions, in order, in normalized 0-1000 coordinates. Every action has a "type".',
              parameters: GEMINI_LIVE_ACT_SCHEMA
            }
          ]
        }
      ],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      realtimeInputConfig: {
        activityHandling: 'START_OF_ACTIVITY_INTERRUPTS',
        automaticActivityDetection: { silenceDurationMs: 300 }
      },
      contextWindowCompression: { slidingWindow: {} }
    }
  }
}

function actEvent(call: Record<string, unknown>): RealtimeEvent {
  const args = (call['args'] ?? {}) as Record<string, unknown>
  const payload = typedActions(stripNullValues(typeof args['plan'] === 'string' ? extractJsonPayload(args['plan']) : args))
  const validation = validateActionPlan(payload)
  if (!validation.ok) {
    return { type: 'error', message: `Realtime plan invalid: ${validation.errors.join('; ')}`, recoverable: true }
  }
  const say = (payload as Record<string, unknown>)['say']
  const callId = typeof call['id'] === 'string' ? call['id'] : undefined
  return { type: 'actions', actions: validation.actions, ...(typeof say === 'string' ? { say } : {}), ...(callId ? { callId } : {}) }
}

/** Map one Gemini Live server message into Freedive realtime events. */
export function parseGeminiLiveMessage(raw: string): RealtimeEvent[] {
  let msg: Record<string, unknown>
  try {
    msg = JSON.parse(raw) as Record<string, unknown>
  } catch {
    return [{ type: 'error', message: 'Received malformed realtime event', recoverable: true }]
  }
  if (typeof msg !== 'object' || msg === null) return []
  const events: RealtimeEvent[] = []
  const error = msg['error'] as Record<string, unknown> | undefined
  if (error) events.push({ type: 'error', message: String(error['message'] ?? error['status'] ?? 'Gemini Live error'), recoverable: true })
  if (msg['setupComplete']) events.push({ type: 'status', status: 'session.created' })
  const activity = msg['voiceActivity'] as Record<string, unknown> | undefined
  if (activity?.['type'] === 'ACTIVITY_START') events.push({ type: 'status', status: 'speech_started' })
  if (activity?.['type'] === 'ACTIVITY_END') events.push({ type: 'status', status: 'audio_committed' })
  const toolCall = msg['toolCall'] as Record<string, unknown> | undefined
  for (const call of (toolCall?.['functionCalls'] ?? []) as Array<Record<string, unknown>>) {
    if (call['name'] === 'act') events.push(actEvent(call))
  }
  const content = msg['serverContent'] as Record<string, unknown> | undefined
  if (!content) return events
  const heard = content['inputTranscription'] as Record<string, unknown> | undefined
  if (typeof heard?.['text'] === 'string' && heard['text']) {
    events.push({ type: 'transcript', role: 'user', text: heard['text'], final: false })
  }
  const said = content['outputTranscription'] as Record<string, unknown> | undefined
  if (typeof said?.['text'] === 'string' && said['text'] && !content['interrupted']) {
    events.push({ type: 'transcript', role: 'assistant', text: said['text'], final: false })
  }
  if (content['interrupted'] || (content['turnComplete'] && content['interactionStatus'] !== 'IN_PROGRESS')) {
    events.push({ type: 'status', status: 'idle' })
  }
  return events
}

export class GeminiLiveProvider implements RealtimeProvider {
  readonly descriptor = GEMINI_LIVE_DESCRIPTOR

  constructor(private readonly config: GeminiLiveConfig) {
    if (!config.apiKey) throw new Error('Gemini Live requires an API key')
  }

  async connect(options: RealtimeConnectOptions): Promise<RealtimeSession> {
    const WebSocketImpl =
      this.config.webSocketImpl ?? (globalThis as unknown as { WebSocket: new (url: string) => RealtimeWebSocketLike }).WebSocket
    if (!WebSocketImpl) throw new Error('WebSocket is not available in this runtime')
    const ws = new WebSocketImpl(geminiLiveUrl(this.config.apiKey, this.config.baseUrl))
    // Gemini sends its JSON in binary frames, which Node (Electron's main process) delivers as Blobs by default.
    ws.binaryType = 'arraybuffer'
    await new Promise<void>((resolve, reject) => {
      const close = (reason: string): void => {
        clearTimeout(timer)
        try {
          ws.close()
        } catch {
          // ignore
        }
        reject(new Error(reason))
      }
      const timer = setTimeout(() => close('Realtime connection timed out'), 15_000)
      ws.addEventListener('open', () => {
        clearTimeout(timer)
        resolve()
      })
      ws.addEventListener('error', () => close('Realtime WebSocket connection failed'))
      if (options.signal.aborted) close('Realtime connection cancelled')
      options.signal.addEventListener('abort', () => close('Realtime connection cancelled'))
    })

    const send = (payload: Record<string, unknown>): void => {
      try {
        ws.send(JSON.stringify(payload))
      } catch {
        // socket closing
      }
    }
    // A reply has no start marker: its first word or tool call opens it.
    let replying = false
    let ready: () => void = () => undefined
    const setupDone = new Promise<void>((resolve) => (ready = resolve))
    ws.addEventListener('message', (event) => {
      // The server may send JSON in binary frames.
      const data = event.data
      // A Blob still (a WebSocket that ignores binaryType): read it, in order.
      if (typeof Blob !== 'undefined' && data instanceof Blob) {
        blobs = blobs.then(async () => handle(await data.text())).catch(() => undefined)
        return
      }
      handle(typeof data === 'string' ? data : data instanceof ArrayBuffer || Buffer.isBuffer(data) ? Buffer.from(data as ArrayBuffer).toString('utf8') : '')
    })
    let blobs: Promise<void> = Promise.resolve()
    const handle = (raw: string): void => {
      if (!raw) return
      for (const realtimeEvent of parseGeminiLiveMessage(raw)) {
        if (realtimeEvent.type === 'status' && realtimeEvent.status === 'session.created') ready()
        const opensReply = realtimeEvent.type === 'actions' || (realtimeEvent.type === 'transcript' && realtimeEvent.role === 'assistant')
        if (opensReply && !replying) options.onEvent({ type: 'status', status: 'response_started' })
        if (opensReply) replying = true
        if (realtimeEvent.type === 'status' && realtimeEvent.status === 'idle') replying = false
        options.onEvent(realtimeEvent)
      }
    }
    ws.addEventListener('close', () => options.onEvent({ type: 'status', status: 'closed' }))

    // Nothing else may go before the server confirms the setup.
    const model = this.config.model ?? GEMINI_LIVE_DESCRIPTOR.defaultModel ?? 'gemini-4-live'
    send(buildGeminiSetup(model, options.instructions ?? 'You are Freedive, a computer-use copilot.'))
    let timer: ReturnType<typeof setTimeout> | undefined
    await Promise.race([
      setupDone,
      new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error('Gemini Live setup timed out')), 15_000)))
    ])
      .catch((error: unknown) => {
        ws.close()
        throw error
      })
      .finally(() => clearTimeout(timer))
    options.onEvent({ type: 'status', status: 'connected' })

    const video = (frame: FramePayload): void =>
      send({ realtimeInput: { video: { mimeType: frame.mimeType, data: frame.dataBase64 } } })
    // Live takes at most one frame a second; a tool result's frame always goes.
    let lastFrameAt = 0
    const sendFrame = (frame: FramePayload): void => {
      if (Date.now() - lastFrameAt < 1000) return
      lastFrameAt = Date.now()
      video(frame)
    }

    return {
      sendAudio(pcm16: ArrayBuffer, sampleRate: number): void {
        // Live listens at 16 kHz.
        const pcm = sampleRate > 0 && sampleRate !== 16000 ? resamplePcmBuffer(pcm16, sampleRate, 16000) : pcm16
        send({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: Buffer.from(pcm).toString('base64') } } })
      },
      sendFrame,
      sendText(text: string): void {
        send({ realtimeInput: { text } })
      },
      sendToolResult(callId: string, output: string, frame?: FramePayload): void {
        if (frame) {
          lastFrameAt = Date.now()
          video(frame)
        }
        send({ toolResponse: { functionResponses: [{ id: callId, name: 'act', response: { result: output } }] } })
      },
      interrupt(): void {
        // A clientContent message cuts off whatever the model is generating.
        send({ clientContent: { turns: [], turnComplete: false } })
      },
      async close(): Promise<void> {
        try {
          ws.close()
        } catch {
          // ignore
        }
      }
    }
  }
}
