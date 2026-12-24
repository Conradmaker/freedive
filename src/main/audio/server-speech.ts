// Speech to text by a service the person has a key or a plan for (shared/stt-services.ts), or by a server of their own
// that speaks OpenAI's `POST /audio/transcriptions` (whisper.cpp `whisper-server --inference-path
// /v1/audio/transcriptions`, the Opensky route; speaches / faster-whisper-server; LocalAI). Only when the person picks
// it: with a cloud service, what they say leaves the Mac. Any failure answers null, and Apple's recognizer or Whisper
// on this Mac takes the utterance instead.
import type { SttService } from '@shared/stt-services'
import type { SpeechService } from './stt'

export interface ServerSpeechConfig {
  baseUrl: string
  model: string
  apiKey?: string
  /** How this service is asked; OpenAI's way unless given. */
  service?: Pick<SttService, 'wire' | 'path' | 'languageField' | 'whisper'>
  fetchImpl?: typeof fetch
  /** Longest wait for one answer before this Mac answers instead. */
  timeoutMs?: number
}

const ANSWER_MS = 4000
const WARM_EVERY_MS = 30_000

/** A 16-bit mono WAV file around the samples. */
export function wavFile(pcm16k: Int16Array, sampleRate = 16000): Buffer {
  const data = Buffer.from(pcm16k.buffer, pcm16k.byteOffset, pcm16k.byteLength)
  const header = Buffer.alloc(44)
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + data.byteLength, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(data.byteLength, 40)
  return Buffer.concat([header, data])
}

/** "ko-KR" / "ko" → "ko" (ISO-639-1, what the transcription API takes); auto → none. */
export function transcriptionLanguage(language: string | undefined): string | undefined {
  if (!language || language === 'auto') return undefined
  const code = language.split(/[-_]/)[0]?.toLowerCase()
  return code && /^[a-z]{2,3}$/.test(code) ? code : undefined
}

/** What the closing event of Step's answer carries; nothing when it broke off or said an error. */
function lastEvent(stream: string): { text?: unknown } {
  for (const line of stream.split('\n')) {
    if (!line.startsWith('data:')) continue
    try {
      const event = JSON.parse(line.slice(5)) as { type?: string; text?: unknown }
      if (event.type === 'transcript.text.done') return event
    } catch {
      // Not an event of ours ("[DONE]").
    }
  }
  return {}
}

export class ServerSpeech implements SpeechService {
  private warmedAt = -Infinity
  /** The last answer was a refusal (bad key, unknown model): not asked again until settings change. */
  private refused = false

  constructor(private readonly config: ServerSpeechConfig) {}

  get available(): boolean {
    return !this.refused && Boolean(this.config.baseUrl && this.config.model)
  }

  private get base(): string {
    return this.config.baseUrl.replace(/\/+$/, '')
  }

  private headers(): Record<string, string> {
    return this.config.apiKey ? { authorization: `Bearer ${this.config.apiKey}` } : {}
  }

  /** Open the connection while the person starts talking, so the answer does not pay for it. */
  warm(): void {
    const now = Date.now()
    if (!this.available || now - this.warmedAt < WARM_EVERY_MS) return
    this.warmedAt = now
    void (this.config.fetchImpl ?? fetch)(`${this.base}/models`, {
      headers: this.headers(),
      redirect: 'error',
      signal: AbortSignal.timeout(5000)
    })
      .then((response) => response.arrayBuffer())
      .catch(() => undefined)
  }

  /** The clip as this service takes it: a form as OpenAI's, or Step's JSON. */
  private body(pcm16k: Int16Array, code: string | undefined): FormData | string {
    const { service, model } = this.config
    if (service?.wire === 'step') {
      return JSON.stringify({
        audio: {
          data: wavFile(pcm16k).toString('base64'),
          input: { transcription: { model, ...(code ? { language: code } : {}), enable_itn: true }, format: { type: 'wav' } }
        }
      })
    }
    const form = new FormData()
    form.append('model', model)
    const field = service ? service.languageField : 'language'
    if (code && field) form.append(field, code)
    // Whisper's own; the others do not document them.
    if (!service || service.whisper) {
      form.append('response_format', 'json')
      form.append('temperature', '0')
    }
    // xAI reads the file only as the last field.
    form.append('file', new Blob([wavFile(pcm16k)], { type: 'audio/wav' }), 'speech.wav')
    return form
  }

  /** `waitMs`: longest wait for the answer, where one from this Mac is already in hand. */
  async transcribe(pcm16k: Int16Array, language: string | undefined, waitMs?: number): Promise<string | null> {
    if (!this.available || pcm16k.length === 0) return null
    const code = transcriptionLanguage(language)
    const step = this.config.service?.wire === 'step'
    const signal = AbortSignal.timeout(waitMs ?? this.config.timeoutMs ?? ANSWER_MS)
    const fetchImpl = this.config.fetchImpl ?? fetch
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await fetchImpl(`${this.base}${this.config.service?.path ?? '/audio/transcriptions'}`, {
          method: 'POST',
          headers: { ...this.headers(), ...(step ? { 'content-type': 'application/json', accept: 'text/event-stream' } : {}) },
          body: this.body(pcm16k, code),
          redirect: 'error',
          signal
        })
        if (!response.ok) {
          // Refused or unknown: this Mac answers from now on.
          if (response.status === 401 || response.status === 403 || response.status === 404) {
            this.refused = true
            return null
          }
          // Transient gateway error: one fast retry before falling back locally.
          if (attempt === 0 && (response.status === 502 || response.status === 503 || response.status === 504)) {
            await new Promise((resolve) => setTimeout(resolve, 150))
            continue
          }
          return null
        }
        const body = (step ? lastEvent(await response.text()) : await response.json()) as { text?: unknown }
        return typeof body.text === 'string' ? body.text.trim() : null
      } catch {
        return null
      }
    }
    return null
  }
}

// ---------------------------------------------------------------------------
// Speaking through the person's own speech server (Kokoro-FastAPI, speaches, LocalAI) over the
// OpenAI-style /v1/audio/speech. Freefall and open-skydive stream gpt-4o-mini-tts PCM the same way
// and play from the first chunk; divemakeup adds Kokoro/Piper over the same endpoint. OpenAI's own
// /audio/speech models (gpt-4o-mini-tts, tts-1) shut down 2027-01-06, so OpenAI stays the cloud
// voice in tts.ts (a Realtime model) and is not offered here.
// ---------------------------------------------------------------------------

/** Kokoro-FastAPI's defaults (port 8880); speaches and LocalAI take the same request. */
export const TTS_SERVER_DEFAULTS = { baseUrl: 'http://127.0.0.1:8880/v1', model: 'kokoro', voice: 'af_heart', keyId: 'tts-server' } as const

export interface ServerTtsOptions {
  baseUrl: string
  model: string
  voice: string
  apiKey?: string
  /** 0.25–4.0, OpenAI's speed. */
  speed?: number
  fetchImpl?: typeof fetch
  /** Each piece of 24 kHz mono s16le PCM, as it arrives. */
  onAudioChunk?: (pcm16: ArrayBuffer) => void
  /** Longest a sentence may take to start speaking before the Mac's own voice reads it. */
  firstAudioMs?: number
}

/**
 * Reads text aloud through POST {base}/audio/speech with response_format "pcm", playing each
 * chunk as it streams in. stop() (barge-in) aborts the request at once. Answers false when no
 * audio came, so the Mac's own voice reads the sentence instead.
 */
export class ServerTts {
  readonly available = true
  readonly backend = 'server-speech'
  private generation = 0
  private request: AbortController | null = null
  private warmedAt = -Infinity

  constructor(private readonly options: ServerTtsOptions) {}

  /** Pre-warm TCP/TLS connection to the local or cloud speech server while planning. */
  warm(): void {
    const now = Date.now()
    if (now - this.warmedAt < WARM_EVERY_MS) return
    this.warmedAt = now
    const fetchImpl = this.options.fetchImpl ?? fetch
    void fetchImpl(`${this.options.baseUrl.trim().replace(/\/+$/, '')}/models`, {
      headers: this.options.apiKey ? { authorization: `Bearer ${this.options.apiKey}` } : {},
      redirect: 'error',
      signal: AbortSignal.timeout(4000)
    })
      .then((res) => res.arrayBuffer())
      .catch(() => undefined)
  }

  async speak(text: string, signal?: AbortSignal): Promise<boolean> {
    const trimmed = text.trim()
    if (!trimmed) return false
    const generation = ++this.generation
    this.request?.abort()
    const controller = new AbortController()
    this.request = controller
    const abort = (): void => controller.abort()
    signal?.addEventListener('abort', abort, { once: true })
    const firstAudio = setTimeout(abort, this.options.firstAudioMs ?? 4000)
    let streamed = false
    try {
      const fetchImpl = this.options.fetchImpl ?? fetch
      const response = await fetchImpl(`${this.options.baseUrl.trim().replace(/\/+$/, '')}/audio/speech`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(this.options.apiKey ? { authorization: `Bearer ${this.options.apiKey}` } : {})
        },
        body: JSON.stringify({
          model: this.options.model,
          voice: this.options.voice,
          input: trimmed,
          response_format: 'pcm',
          ...(this.options.speed ? { speed: Math.min(4, Math.max(0.25, this.options.speed)) } : {})
        }),
        redirect: 'error',
        signal: controller.signal
      })
      if (!response.ok || !response.body) return false
      const reader = response.body.getReader()
      // Barge-in ends the read itself too: a stalled stream must not keep this sentence alive.
      const cancel = (): void => void reader.cancel().catch(() => undefined)
      if (controller.signal.aborted) cancel()
      else controller.signal.addEventListener('abort', cancel, { once: true })
      let carry: Uint8Array | null = null
      for (;;) {
        const { done, value } = await reader.read()
        if (done || generation !== this.generation) break
        if (!value || value.byteLength === 0) continue
        let bytes = value
        if (carry) {
          const joined = new Uint8Array(carry.byteLength + bytes.byteLength)
          joined.set(carry)
          joined.set(bytes, carry.byteLength)
          bytes = joined
          carry = null
        }
        // 16-bit samples: an odd byte waits for the next chunk.
        const even = bytes.byteLength - (bytes.byteLength % 2)
        if (even < bytes.byteLength) carry = bytes.slice(even)
        if (even === 0) continue
        if (!streamed) clearTimeout(firstAudio)
        streamed = true
        const piece = bytes.slice(0, even)
        this.options.onAudioChunk?.(piece.buffer.slice(piece.byteOffset, piece.byteOffset + piece.byteLength))
      }
      return streamed
    } catch {
      return streamed
    } finally {
      clearTimeout(firstAudio)
      signal?.removeEventListener('abort', abort)
      if (this.request === controller) this.request = null
    }
  }

  async stop(): Promise<void> {
    this.generation += 1
    this.request?.abort()
    this.request = null
  }
}
