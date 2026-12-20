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
    const form = new FormData()
    form.append('file', new Blob([wavFile(pcm16k)], { type: 'audio/wav' }), 'speech.wav')
    form.append('model', this.config.model)
    form.append('response_format', 'json')
    form.append('temperature', '0')
    const code = transcriptionLanguage(language)
    if (code) form.append('language', code)
    try {
      const response = await (this.config.fetchImpl ?? fetch)(`${this.base}/audio/transcriptions`, {
        method: 'POST',
        headers: this.headers(),
        body: form,
        redirect: 'error',
        signal: AbortSignal.timeout(this.config.timeoutMs ?? ANSWER_MS)
      })
      if (!response.ok) {
        // Refused or unknown: this Mac answers from now on. Busy or down: only this time.
        if (response.status === 401 || response.status === 403 || response.status === 404) this.refused = true
        return null
      }
      const body = (await response.json()) as { text?: unknown }
      return typeof body.text === 'string' ? body.text.trim() : null
    } catch {
      return null
    }
  }
}
