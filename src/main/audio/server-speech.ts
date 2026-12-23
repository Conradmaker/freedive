// Speech to text on a server that speaks OpenAI's `POST /audio/transcriptions`: OpenAI itself
// (gpt-4o-mini-transcribe, Freefall's default engine), Groq (whisper-large-v3-turbo), or one on this
// machine or network (whisper.cpp `whisper-server --inference-path /v1/audio/transcriptions`, the
// Opensky route; speaches / faster-whisper-server; LocalAI). Only when the person picks it: with a cloud
// server, what they say leaves the Mac. Any failure answers null, and Apple's recognizer or Whisper
// on this Mac takes the utterance instead.
import type { OnDeviceSpeech } from './stt'

export type SttServerPreset = 'openai' | 'groq' | 'custom'

export interface SttServerPresetInfo {
  baseUrl: string
  model: string
  /** Where its key is kept (SettingsStore.getApiKey id); none for a server on this machine. */
  keyId?: string
}

export const STT_SERVER_PRESETS: Record<SttServerPreset, SttServerPresetInfo> = {
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini-transcribe', keyId: 'openai' },
  groq: { baseUrl: 'https://api.groq.com/openai/v1', model: 'whisper-large-v3-turbo', keyId: 'groq' },
  // whisper.cpp's server and speaches both default to a port on this machine; the model name is the
  // server's (speaches: "Systran/faster-whisper-small"; whisper.cpp ignores it).
  custom: { baseUrl: 'http://127.0.0.1:8080/v1', model: 'whisper-1', keyId: 'stt-server' }
}

export interface ServerSpeechConfig {
  baseUrl: string
  model: string
  apiKey?: string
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

export class ServerSpeech implements OnDeviceSpeech {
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

  async transcribe(pcm16k: Int16Array, language: string | undefined): Promise<string | null> {
    if (!this.available || pcm16k.length === 0) return null
    const code = transcriptionLanguage(language)
    const buildForm = (): FormData => {
      const form = new FormData()
      form.append('file', new Blob([wavFile(pcm16k)], { type: 'audio/wav' }), 'speech.wav')
      form.append('model', this.config.model)
      form.append('response_format', 'json')
      form.append('temperature', '0')
      if (code) form.append('language', code)
      return form
    }
    const fetchImpl = this.config.fetchImpl ?? fetch
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await fetchImpl(`${this.base}/audio/transcriptions`, {
          method: 'POST',
          headers: this.headers(),
          body: buildForm(),
          redirect: 'error',
          signal: AbortSignal.timeout(this.config.timeoutMs ?? ANSWER_MS)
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
        const body = (await response.json()) as { text?: unknown }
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
