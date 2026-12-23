// Gemini Live Interactions full-duplex backend (`gemini-live-duplex-1`), adapted from
// Freefall `src/freefall/live/interactions.py` (MIT) — see THIRD_PARTY_NOTICES.md.
import { GEMINI_LIVE_ACT_SCHEMA } from '../gemini-plan-schema'
import type {
  FramePayload,
  RealtimeConnectOptions,
  RealtimeEvent,
  RealtimeProvider,
  RealtimeSession
} from '@shared/provider'
import { GEMINI_LIVE_DESCRIPTOR } from '@shared/provider-descriptors'
import { stripNullValues, typedActions } from '@shared/action-schema'
import { validateActionPlan } from '../../core/action-validation'
import { extractJsonPayload } from '../../core/plan-json'
import { resamplePcmBuffer } from '../../audio/vad'
import type { RealtimeWebSocketLike } from './openai-realtime'

export const GEMINI_DUPLEX_MODEL = 'gemini-live-duplex-1'
const IN_RATE = 16000
const OUT_RATE = 24000
const KEEPALIVE_MS = 100

export interface GeminiDuplexConfig {
  apiKey: string
  model?: string
  baseUrl?: string
  thinkingLevel?: 'low' | 'minimal' | 'medium'
  voice?: string
  keepaliveMs?: number
  webSocketImpl?: new (url: string, protocols?: string | string[]) => RealtimeWebSocketLike
}

/** REST base (`.../v1beta`) → Live Interactions WebSocket URL (`wss://.../v1beta/interactions/live?key=...`). */
export function geminiDuplexUrl(
  apiKey: string,
  baseUrl = 'https://generativelanguage.googleapis.com/v1beta'
): string {
  const url = new URL(baseUrl)
  const version = url.pathname.split('/').find((part) => /^v\d/.test(part)) ?? 'v1beta'
  const scheme = url.protocol === 'http:' ? 'ws' : 'wss'
  return `${scheme}://${url.host}/${version}/interactions/live?key=${encodeURIComponent(apiKey)}`
}

export function buildGeminiDuplexCreate(
  model: string,
  instructions: string,
  options: { thinkingLevel?: string; voice?: string } = {}
): Record<string, unknown> {
  const genConfig: Record<string, unknown> = {
    audio_config: { input_stream: `audio/pcm;rate=${IN_RATE}` }
  }
  if (options.thinkingLevel) genConfig['thinking_level'] = options.thinkingLevel
  if (options.voice) genConfig['speech_config'] = [{ voice: options.voice }]
  return {
    event_type: 'interaction.create',
    model: model.replace(/^models\//, ''),
    store: false,
    system_instruction: instructions,
    generation_config: genConfig,
    tools: [
      {
        type: 'function',
        name: 'act',
        description:
          'Run 1-8 screen actions, in order, in normalized 0-1000 coordinates. Every action has a "type".',
        parameters: GEMINI_LIVE_ACT_SCHEMA
      }
    ]
  }
}

function parseDuplexAct(callId: string | undefined, argsRaw: unknown): RealtimeEvent {
  let args: unknown = argsRaw
  if (typeof args === 'string') {
    args = extractJsonPayload(args)
  }
  const obj = (args && typeof args === 'object' ? args : {}) as Record<string, unknown>
  const payload = typedActions(
    stripNullValues(typeof obj['plan'] === 'string' ? extractJsonPayload(obj['plan']) : obj)
  )
  const validation = validateActionPlan(payload)
  if (!validation.ok) {
    return {
      type: 'error',
      message: `Realtime duplex plan invalid: ${validation.errors.join('; ')}`,
      recoverable: true
    }
  }
  const say = (payload as Record<string, unknown>)['say']
  return {
    type: 'actions',
    actions: validation.actions,
    ...(typeof say === 'string' ? { say } : {}),
    ...(callId ? { callId } : {})
  }
}

export interface DuplexParserState {
  sources: Map<string, string>
  said: Map<string, string>
  interactionId?: string
  needsReconnect?: boolean
}

export function createDuplexParserState(): DuplexParserState {
  return { sources: new Map(), said: new Map() }
}

/** Map one Gemini Live Interactions server payload into Freedive realtime events. */
export function parseGeminiDuplexMessage(
  raw: string,
  state: DuplexParserState = createDuplexParserState()
): RealtimeEvent[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return [{ type: 'error', message: 'Received malformed duplex realtime event', recoverable: true }]
  }
  if (!parsed || typeof parsed !== 'object') return []
  const record = parsed as Record<string, unknown>
  const batch = Array.isArray(record['events'])
    ? (record['events'] as Array<Record<string, unknown>>)
    : [record]

  const out: RealtimeEvent[] = []
  for (const ev of batch) {
    if (!ev || typeof ev !== 'object') continue
    const kind = String(ev['event_type'] ?? '')
    switch (kind) {
      case 'interaction.created':
      case 'interaction.connected':
        if (typeof ev['interaction_id'] === 'string' && ev['interaction_id']) {
          state.interactionId = ev['interaction_id']
        }
        out.push({ type: 'status', status: 'session.created' })
        break
      case 'interaction.requires_reconnection':
        state.needsReconnect = true
        break
      case 'output.audio.append':
        if (typeof ev['data'] === 'string' && ev['data']) {
          out.push({ type: 'speech', audioBase64: ev['data'], sampleRate: OUT_RATE })
        }
        break
      case 'function_call': {
        if (ev['name'] === 'act') {
          const id = typeof ev['call_id'] === 'string' ? ev['call_id'] : typeof ev['id'] === 'string' ? ev['id'] : undefined
          out.push(parseDuplexAct(id, ev['arguments']))
        }
        break
      }
      case 'step.start': {
        const step = ev['step'] as Record<string, unknown> | undefined
        if (step?.['type'] === 'function_call' && step['name'] === 'act') {
          const id = typeof step['id'] === 'string' ? step['id'] : undefined
          out.push(parseDuplexAct(id, step['arguments']))
        }
        break
      }
      case 'output.transcript.start': {
        const tid = String(ev['transcript_id'] ?? '')
        const src = String(ev['source'] ?? '')
        if (tid) state.sources.set(tid, src)
        if (src === 'user') out.push({ type: 'status', status: 'speech_started' })
        break
      }
      case 'output.transcript.delta': {
        if (ev['transcription_type'] === 'interim') break
        const tid = String(ev['transcript_id'] ?? '')
        const src = String(ev['source'] ?? state.sources.get(tid) ?? '')
        const text = typeof ev['text'] === 'string' ? ev['text'] : ''
        if (!text) break
        if (src === 'user') {
          state.said.set(tid, (state.said.get(tid) ?? '') + text)
          out.push({ type: 'transcript', role: 'user', text, final: false })
        } else {
          out.push({ type: 'transcript', role: 'assistant', text, final: false })
        }
        break
      }
      case 'output.transcript.stop': {
        const tid = String(ev['transcript_id'] ?? '')
        const src = state.sources.get(tid) ?? String(ev['source'] ?? '')
        state.sources.delete(tid)
        if (src === 'user') {
          const whole = state.said.get(tid) ?? ''
          state.said.delete(tid)
          if (whole) out.push({ type: 'transcript', role: 'user', text: whole, final: true })
          out.push({ type: 'status', status: 'audio_committed' })
        } else {
          out.push({ type: 'speech.done' })
          out.push({ type: 'status', status: 'idle' })
        }
        break
      }
      case 'output.interrupted':
        out.push({ type: 'speech.done' })
        out.push({ type: 'status', status: 'speech_started' })
        break
      case 'interaction.completed':
      case 'interaction.cancelled':
      case 'interaction.canceled': {
        const usageRaw = (ev['usage'] ?? ev['usage_metadata']) as Record<string, unknown> | undefined
        if (usageRaw) {
          const inputTokens =
            typeof usageRaw['input_tokens'] === 'number'
              ? usageRaw['input_tokens']
              : typeof usageRaw['prompt_token_count'] === 'number'
                ? usageRaw['prompt_token_count']
                : undefined
          const outputTokens =
            typeof usageRaw['output_tokens'] === 'number'
              ? usageRaw['output_tokens']
              : typeof usageRaw['response_token_count'] === 'number'
                ? usageRaw['response_token_count']
                : undefined
          const cachedInputTokens =
            typeof usageRaw['cached_input_tokens'] === 'number'
              ? usageRaw['cached_input_tokens']
              : typeof usageRaw['cached_content_token_count'] === 'number'
                ? usageRaw['cached_content_token_count']
                : undefined
          if (inputTokens !== undefined || outputTokens !== undefined || cachedInputTokens !== undefined) {
            out.push({
              type: 'usage',
              usage: {
                ...(inputTokens !== undefined ? { inputTokens } : {}),
                ...(outputTokens !== undefined ? { outputTokens } : {}),
                ...(cachedInputTokens !== undefined ? { cachedInputTokens } : {})
              }
            })
          }
        }
        out.push({ type: 'status', status: 'closed' })
        break
      }
      case 'interaction.status_update':
      case 'step.stop': {
        const usageRaw = (ev['usage'] ?? ev['usage_metadata']) as Record<string, unknown> | undefined
        if (usageRaw) {
          const inputTokens =
            typeof usageRaw['input_tokens'] === 'number'
              ? usageRaw['input_tokens']
              : typeof usageRaw['prompt_token_count'] === 'number'
                ? usageRaw['prompt_token_count']
                : undefined
          const outputTokens =
            typeof usageRaw['output_tokens'] === 'number'
              ? usageRaw['output_tokens']
              : typeof usageRaw['response_token_count'] === 'number'
                ? usageRaw['response_token_count']
                : undefined
          const cachedInputTokens =
            typeof usageRaw['cached_input_tokens'] === 'number'
              ? usageRaw['cached_input_tokens']
              : typeof usageRaw['cached_content_token_count'] === 'number'
                ? usageRaw['cached_content_token_count']
                : undefined
          if (inputTokens !== undefined || outputTokens !== undefined || cachedInputTokens !== undefined) {
            out.push({
              type: 'usage',
              usage: {
                ...(inputTokens !== undefined ? { inputTokens } : {}),
                ...(outputTokens !== undefined ? { outputTokens } : {}),
                ...(cachedInputTokens !== undefined ? { cachedInputTokens } : {})
              }
            })
          }
        }
        break
      }
      case 'error': {
        const err = ev['error'] as Record<string, unknown> | undefined
        const msg = String(err?.['message'] ?? err?.['code'] ?? 'Gemini Duplex error')
        out.push({ type: 'error', message: msg, recoverable: true })
        break
      }
      default:
        break
    }
  }
  return out
}

export class GeminiDuplexProvider implements RealtimeProvider {
  readonly descriptor = GEMINI_LIVE_DESCRIPTOR

  constructor(private readonly config: GeminiDuplexConfig) {
    if (!config.apiKey) throw new Error('Gemini Duplex requires an API key')
  }

  async connect(options: RealtimeConnectOptions): Promise<RealtimeSession> {
    const WebSocketImpl =
      this.config.webSocketImpl ??
      (globalThis as unknown as { WebSocket: new (url: string) => RealtimeWebSocketLike }).WebSocket
    if (!WebSocketImpl) throw new Error('WebSocket is not available in this runtime')

    const model = this.config.model ?? GEMINI_DUPLEX_MODEL
    const instructions = options.instructions ?? 'You are Freedive, a computer-use copilot.'
    const state = createDuplexParserState()
    const keepaliveMs = this.config.keepaliveMs ?? KEEPALIVE_MS
    const silenceBase64 = Buffer.alloc(Math.max(2, Math.round((IN_RATE * keepaliveMs) / 1000) * 2)).toString('base64')

    let ws: RealtimeWebSocketLike | undefined
    let closedByUs = false
    let lastAudioAt = 0
    let replying = false
    let reconnecting: Promise<void> | undefined

    const sendRaw = (socket: RealtimeWebSocketLike | undefined, payload: Record<string, unknown>): void => {
      try {
        socket?.send(JSON.stringify(payload))
      } catch {
        // socket closing
      }
    }

    const openSocket = async (reconnectId: string | undefined, signal?: AbortSignal): Promise<RealtimeWebSocketLike> => {
      const socket = new WebSocketImpl(geminiDuplexUrl(this.config.apiKey, this.config.baseUrl))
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
        const timer = setTimeout(() => fail('Realtime duplex connection timed out'), 15_000)
        socket.addEventListener('open', () => {
          clearTimeout(timer)
          resolve()
        })
        socket.addEventListener('error', () => fail('Realtime duplex WebSocket connection failed'))
        if (signal?.aborted) fail('Realtime duplex connection cancelled')
        signal?.addEventListener('abort', () => fail('Realtime duplex connection cancelled'))
      })

      let markReady: () => void = () => undefined
      const created = new Promise<void>((resolve) => {
        markReady = resolve
      })
      const handleText = (raw: string): void => {
        if (!raw) return
        const events = parseGeminiDuplexMessage(raw, state)
        if (state.needsReconnect) {
          state.needsReconnect = false
          void reconnect()
        }
        for (const ev of events) {
          if (ev.type === 'status' && ev.status === 'session.created') markReady()
          const opensReply =
            ev.type === 'actions' ||
            ev.type === 'speech' ||
            (ev.type === 'transcript' && ev.role === 'assistant')
          if (opensReply && !replying) options.onEvent({ type: 'status', status: 'response_started' })
          if (opensReply) replying = true
          if (ev.type === 'status' && ev.status === 'idle') replying = false
          options.onEvent(ev)
        }
      }
      let blobs: Promise<void> = Promise.resolve()
      socket.addEventListener('message', (event) => {
        const data = event.data
        if (typeof Blob !== 'undefined' && data instanceof Blob) {
          blobs = blobs.then(async () => handleText(await data.text())).catch(() => undefined)
          return
        }
        const str =
          typeof data === 'string'
            ? data
            : data instanceof ArrayBuffer || Buffer.isBuffer(data)
              ? Buffer.from(data as ArrayBuffer).toString('utf8')
              : ''
        handleText(str)
      })
      socket.addEventListener('close', () => {
        if (socket !== ws) return
        if (!closedByUs && state.interactionId) {
          void reconnect()
          return
        }
        if (!reconnecting) options.onEvent({ type: 'status', status: 'closed' })
      })

      if (reconnectId) {
        sendRaw(socket, { event_type: 'interaction.connect', id: reconnectId })
      } else {
        sendRaw(
          socket,
          buildGeminiDuplexCreate(model, instructions, {
            thinkingLevel: this.config.thinkingLevel ?? 'low',
            voice: this.config.voice
          })
        )
      }

      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([
        created,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Gemini Duplex setup timed out')), 15_000)
        })
      ])
        .catch((err: unknown) => {
          socket.close()
          throw err
        })
        .finally(() => clearTimeout(timer))

      return socket
    }

    const reconnect = (): Promise<void> => {
      if (reconnecting || closedByUs || !state.interactionId) return reconnecting ?? Promise.resolve()
      const previous = ws
      reconnecting = openSocket(state.interactionId)
        .then((fresh) => {
          if (closedByUs) {
            fresh.close()
            return
          }
          ws = fresh
          try {
            previous?.close()
          } catch {
            // ignore
          }
        })
        .catch(() => {
          if (!closedByUs) options.onEvent({ type: 'status', status: 'closed' })
        })
        .finally(() => {
          reconnecting = undefined
        })
      return reconnecting
    }

    ws = await openSocket(undefined, options.signal)
    options.onEvent({ type: 'status', status: 'connected' })

    // Duplex requires a continuous audio stream: send 100ms zero-PCM keepalive while silent.
    const keepaliveTimer = setInterval(() => {
      if (closedByUs || !ws) return
      if (Date.now() - lastAudioAt >= keepaliveMs) {
        sendRaw(ws, { event_type: 'input.audio.append', data: silenceBase64 })
      }
    }, keepaliveMs)
    keepaliveTimer.unref?.()

    let lastFrameAt = 0
    let pendingFrame: FramePayload | null = null
    let frameFlushTimer: ReturnType<typeof setTimeout> | undefined
    const sendVideo = (frame: FramePayload): void => {
      sendRaw(ws, {
        event_type: 'input.video.append',
        mime_type: frame.mimeType,
        stream_id: 'screen',
        data: frame.dataBase64
      })
    }
    const clearPendingFrame = (): void => {
      pendingFrame = null
      if (frameFlushTimer !== undefined) {
        clearTimeout(frameFlushTimer)
        frameFlushTimer = undefined
      }
    }

    return {
      inputRate: IN_RATE,
      sendAudio(pcm16: ArrayBuffer, sampleRate: number): void {
        lastAudioAt = Date.now()
        const pcm = sampleRate > 0 && sampleRate !== IN_RATE ? resamplePcmBuffer(pcm16, sampleRate, IN_RATE) : pcm16
        sendRaw(ws, { event_type: 'input.audio.append', data: Buffer.from(pcm).toString('base64') })
      },
      sendFrame(frame: FramePayload): void {
        const elapsed = Date.now() - lastFrameAt
        if (elapsed < 1000) {
          // Coalesce burst frames: hold only the latest frame and flush once cooldown elapses.
          pendingFrame = frame
          if (frameFlushTimer === undefined) {
            frameFlushTimer = setTimeout(() => {
              frameFlushTimer = undefined
              if (closedByUs || !pendingFrame) return
              const next = pendingFrame
              pendingFrame = null
              lastFrameAt = Date.now()
              sendVideo(next)
            }, Math.max(10, 1000 - elapsed))
            ;(frameFlushTimer as { unref?: () => void }).unref?.()
          }
          return
        }
        clearPendingFrame()
        lastFrameAt = Date.now()
        sendVideo(frame)
      },
      sendText(text: string): void {
        if (!text) return
        // gemini-live-1 on Interactions supports text turns; duplex is live-voice-only,
        // so fail fast instead of hanging 30 s waiting for a response that cannot arrive.
        if (model.startsWith('gemini-live-1')) {
          sendRaw(ws, { event_type: 'input', content: [{ type: 'text', text }] })
          return
        }
        throw new Error('Gemini Live Duplex accepts live voice input only. Start listening or switch to gemini-4-live for typed turns.')
      },
      sendToolResult(callId: string, output: string, frame?: FramePayload): void {
        if (frame) {
          clearPendingFrame()
          lastFrameAt = Date.now()
          sendVideo(frame)
        }
        sendRaw(ws, {
          event_type: 'function_result',
          call_id: callId,
          name: 'act',
          result: { summary: output }
        })
      },
      interrupt(): void {
        // Full-duplex interrupts naturally on incoming user audio; nothing to cancel on wire.
      },
      async close(): Promise<void> {
        closedByUs = true
        clearInterval(keepaliveTimer)
        clearPendingFrame()
        if (ws) sendRaw(ws, { event_type: 'interaction.complete' })
        try {
          ws?.close()
        } catch {
          // ignore
        }
      }
    }
  }
}
