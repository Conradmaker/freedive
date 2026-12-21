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

export function buildGeminiSetup(model: string, instructions: string, resumeHandle?: string): Record<string, unknown> {
  return {
    setup: {
      model: model.startsWith('models/') ? model : `models/${model}`,
      // Native audio output + medium media resolution so small UI text/buttons stay readable.
      generationConfig: { responseModalities: ['AUDIO'], mediaResolution: 'MEDIA_RESOLUTION_MEDIUM' },
      systemInstruction: { parts: [{ text: instructions }] },
      tools: [
        {
          functionDeclarations: [
            {
              name: 'act',
              description: 'Run 1-8 screen actions, in order, in normalized 0-1000 coordinates. Every action has a "type".',
              parameters: GEMINI_LIVE_ACT_SCHEMA,
              behavior: 'NON_BLOCKING'
            }
          ]
        }
      ],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      realtimeInputConfig: {
        activityHandling: 'START_OF_ACTIVITY_INTERRUPTS',
        automaticActivityDetection: { silenceDurationMs: 260 }
      },
      contextWindowCompression: { slidingWindow: {} },
      // Ask for resume handles; with one, the new socket continues the same conversation.
      sessionResumption: resumeHandle ? { handle: resumeHandle } : {}
    }
  }
}

/**
 * Session upkeep messages (Live API "session management"): the latest handle to resume from, and the
 * server's notice that this socket closes soon. A socket lasts about 10 minutes; without resuming, the
 * conversation would start over each time.
 */
export function readGeminiSessionUpkeep(raw: string): { handle?: string; goingAway?: boolean } {
  let msg: Record<string, unknown>
  try {
    msg = JSON.parse(raw) as Record<string, unknown>
  } catch {
    return {}
  }
  const update = msg['sessionResumptionUpdate'] as { newHandle?: unknown; resumable?: unknown } | undefined
  return {
    ...(update && update.resumable !== false && typeof update.newHandle === 'string' && update.newHandle ? { handle: update.newHandle } : {}),
    ...(msg['goAway'] ? { goingAway: true } : {})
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
  const cancellation = msg['toolCallCancellation'] as { ids?: unknown } | undefined
  if (cancellation && Array.isArray(cancellation.ids) && cancellation.ids.length > 0) {
    events.push({ type: 'status', status: 'tool_cancelled' })
  }
  const usageRaw = msg['usageMetadata'] as Record<string, unknown> | undefined
  if (usageRaw) {
    const inputTokens =
      typeof usageRaw['promptTokenCount'] === 'number' ? usageRaw['promptTokenCount'] : undefined
    const outputTokens =
      typeof usageRaw['responseTokenCount'] === 'number'
        ? usageRaw['responseTokenCount']
        : typeof usageRaw['candidatesTokenCount'] === 'number'
          ? usageRaw['candidatesTokenCount']
          : undefined
    const cachedInputTokens =
      typeof usageRaw['cachedContentTokenCount'] === 'number'
        ? usageRaw['cachedContentTokenCount']
        : undefined
    if (inputTokens !== undefined || outputTokens !== undefined || cachedInputTokens !== undefined) {
      events.push({
        type: 'usage',
        usage: {
          ...(inputTokens !== undefined ? { inputTokens } : {}),
          ...(outputTokens !== undefined ? { outputTokens } : {}),
          ...(cachedInputTokens !== undefined ? { cachedInputTokens } : {})
        }
      })
    }
  }
  const content = msg['serverContent'] as Record<string, unknown> | undefined
  if (!content) return events
  const heard = content['inputTranscription'] as Record<string, unknown> | undefined
  if (typeof heard?.['text'] === 'string' && heard['text']) {
    events.push({ type: 'transcript', role: 'user', text: heard['text'], final: false })
  }
  // Native Gemini Live PCM audio output (24 kHz PCM16 in serverContent.modelTurn.parts[].inlineData).
  const modelTurn = content['modelTurn'] as { parts?: Array<Record<string, unknown>> } | undefined
  if (!content['interrupted'] && Array.isArray(modelTurn?.parts)) {
    for (const part of modelTurn.parts) {
      const inline = (part['inlineData'] ?? part['inline_data']) as { mimeType?: unknown; mime_type?: unknown; data?: unknown } | undefined
      const mime = String(inline?.mimeType ?? inline?.mime_type ?? '')
      if (mime.toLowerCase().startsWith('audio/pcm') && typeof inline?.data === 'string' && inline.data) {
        const rateMatch = /rate=(\d+)/i.exec(mime)
        const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000
        events.push({ type: 'speech', audioBase64: inline.data, sampleRate: Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 24000 })
      }
    }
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
    const model = this.config.model ?? GEMINI_LIVE_DESCRIPTOR.defaultModel ?? 'gemini-4-live'
    const instructions = options.instructions ?? 'You are Freedive, a computer-use copilot.'

    // A reply has no start marker: its first word or tool call opens it.
    let replying = false
    let spokeInReply = false
    let resumeHandle: string | undefined
    let ws: RealtimeWebSocketLike | undefined
    let closedByUs = false
    let resuming: Promise<void> | undefined

    const handle = (socket: RealtimeWebSocketLike, raw: string, ready: () => void): void => {
      if (!raw) return
      const upkeep = readGeminiSessionUpkeep(raw)
      if (upkeep.handle) resumeHandle = upkeep.handle
      // Only the socket in use speaks for the session; a replaced one only finishes closing.
      if (socket !== ws && ws !== undefined) {
        if (raw.includes('setupComplete')) ready()
        return
      }
      if (upkeep.goingAway) void resume()
      for (const realtimeEvent of parseGeminiLiveMessage(raw)) {
        if (realtimeEvent.type === 'status' && realtimeEvent.status === 'session.created') ready()
        const opensReply =
          realtimeEvent.type === 'actions' ||
          realtimeEvent.type === 'speech' ||
          (realtimeEvent.type === 'transcript' && realtimeEvent.role === 'assistant')
        if (opensReply && !replying) options.onEvent({ type: 'status', status: 'response_started' })
        if (opensReply) replying = true
        if (realtimeEvent.type === 'speech') spokeInReply = true
        if (realtimeEvent.type === 'status' && realtimeEvent.status === 'idle') {
          if (spokeInReply) {
            spokeInReply = false
            options.onEvent({ type: 'speech.done' })
          }
          replying = false
        }
        options.onEvent(realtimeEvent)
      }
    }

    /** Open a socket and finish its setup (resuming the conversation when there is a handle). */
    const open = async (handleToResume: string | undefined, signal?: AbortSignal): Promise<RealtimeWebSocketLike> => {
      const socket = new WebSocketImpl(geminiLiveUrl(this.config.apiKey, this.config.baseUrl))
      // Gemini sends its JSON in binary frames, which Node (Electron's main process) delivers as Blobs by default.
      socket.binaryType = 'arraybuffer'
      await new Promise<void>((resolve, reject) => {
        const fail = (reason: string): void => {
          clearTimeout(timer)
          try {
            socket.close()
          } catch {
            // ignore
          }
          reject(new Error(reason))
        }
        const timer = setTimeout(() => fail('Realtime connection timed out'), 15_000)
        socket.addEventListener('open', () => {
          clearTimeout(timer)
          resolve()
        })
        socket.addEventListener('error', () => fail('Realtime WebSocket connection failed'))
        if (signal?.aborted) fail('Realtime connection cancelled')
        signal?.addEventListener('abort', () => fail('Realtime connection cancelled'))
      })
      let ready: () => void = () => undefined
      const setupDone = new Promise<void>((resolve) => (ready = resolve))
      let blobs: Promise<void> = Promise.resolve()
      socket.addEventListener('message', (event) => {
        // The server may send JSON in binary frames.
        const data = event.data
        // A Blob still (a WebSocket that ignores binaryType): read it, in order.
        if (typeof Blob !== 'undefined' && data instanceof Blob) {
          blobs = blobs.then(async () => handle(socket, await data.text(), ready)).catch(() => undefined)
          return
        }
        handle(
          socket,
          typeof data === 'string' ? data : data instanceof ArrayBuffer || Buffer.isBuffer(data) ? Buffer.from(data as ArrayBuffer).toString('utf8') : '',
          ready
        )
      })
      socket.addEventListener('close', () => {
        if (socket !== ws) return
        // Cut off with a handle in hand (the ~10 minute limit, a network blip): carry on in a new socket.
        if (!closedByUs && resumeHandle) {
          void resume()
          return
        }
        if (!resuming) options.onEvent({ type: 'status', status: 'closed' })
      })
      // Nothing else may go before the server confirms the setup.
      try {
        socket.send(JSON.stringify(buildGeminiSetup(model, instructions, handleToResume)))
      } catch {
        // closing
      }
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([
        setupDone,
        new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error('Gemini Live setup timed out')), 15_000)))
      ])
        .catch((error: unknown) => {
          socket.close()
          throw error
        })
        .finally(() => clearTimeout(timer))
      return socket
    }

    /** Move the conversation to a fresh socket; the old one is closed once the new one is ready. */
    const resume = (): Promise<void> => {
      if (resuming || closedByUs || !resumeHandle) return resuming ?? Promise.resolve()
      const previous = ws
      resuming = open(resumeHandle)
        .then((socket) => {
          if (closedByUs) {
            socket.close()
            return
          }
          ws = socket
          try {
            previous?.close()
          } catch {
            // ignore
          }
        })
        .catch(() => {
          // Could not resume: the session ends as before, and the next turn opens a new one.
          if (!closedByUs) options.onEvent({ type: 'status', status: 'closed' })
        })
        .finally(() => {
          resuming = undefined
        })
      return resuming
    }

    ws = await open(undefined, options.signal)
    options.onEvent({ type: 'status', status: 'connected' })

    const send = (payload: Record<string, unknown>): void => {
      try {
        ws?.send(JSON.stringify(payload))
      } catch {
        // socket closing
      }
    }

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
      inputRate: 16000,
      sendAudio(pcm16: ArrayBuffer, sampleRate: number): void {
        // Live listens at 16 kHz.
        const pcm = sampleRate > 0 && sampleRate !== 16000 ? resamplePcmBuffer(pcm16, sampleRate, 16000) : pcm16
        send({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: Buffer.from(pcm).toString('base64') } } })
      },
      sendFrame,
      sendText(text: string): void {
        send({ realtimeInput: { text } })
      },
      sendToolResult(callId: string, output: string, frame?: FramePayload, opts?: { silent?: boolean }): void {
        if (opts?.silent) {
          send({
            toolResponse: {
              functionResponses: [{ id: callId, name: 'act', response: { result: output }, scheduling: 'SILENT' }]
            }
          })
          return
        }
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
        closedByUs = true
        try {
          ws?.close()
        } catch {
          // ignore
        }
      }
    }
  }
}
