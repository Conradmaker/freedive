// Who can write down what a person says, besides this computer: the services Freedive already has a key for, and a server
// of the person's own. Only when the person picks one: what they say then leaves the Mac. Checked on 2026-12-25 in each
// company's documentation; ChatGPT, Claude and Ollama plans have no transcription a third party may call.

export type SttServiceId = 'openai' | 'groq' | 'openrouter' | 'mistral' | 'xai' | 'zai' | 'step' | 'custom'

export interface SttService {
  id: SttServiceId
  label: string
  baseUrl: string
  model: string
  /** Where its key is kept, the first one saved wins; the first is also where a key typed for it goes. */
  keyIds: readonly [string, ...string[]]
  /** How it is asked: OpenAI's form upload, or Step's JSON with an answer in events. */
  wire: 'form' | 'step'
  /** After the address: OpenAI's own path unless it says otherwise. */
  path?: string
  /** The field that names the language: one code, OpenAI's list, or none where the service only listens for itself. */
  languageField?: 'language' | 'languages[]'
  /** Whisper answers, which takes a temperature and an answer format. */
  whisper?: true
  /** Languages it is good for, where that is fewer than Freedive's five. */
  goodFor?: readonly string[]
}

export const STT_SERVICES: readonly SttService[] = [
  // gpt-4o-mini-transcribe, whisper-1 and gpt-4o-transcribe shut down on 2027-02-26.
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-transcribe', keyIds: ['openai'], wire: 'form', languageField: 'languages[]' },
  { id: 'groq', label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'whisper-large-v3-turbo', keyIds: ['api-groq', 'groq'], wire: 'form', languageField: 'language', whisper: true },
  { id: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'stepfun/stepaudio-3-asr-max', keyIds: ['api-openrouter'], wire: 'form', languageField: 'language', goodFor: ['en', 'ko', 'ja', 'zh'] },
  { id: 'mistral', label: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', model: 'voxtral-mini-latest', keyIds: ['api-mistral'], wire: 'form', languageField: 'language' },
  { id: 'xai', label: 'xAI', baseUrl: 'https://api.x.ai/v1', path: '/stt', model: 'grok-voice-transcribe-2.0', keyIds: ['api-xai'], wire: 'form', languageField: 'language' },
  { id: 'zai', label: 'Z.ai', baseUrl: 'https://api.z.ai/api/paas/v4', model: 'glm-asr-2512', keyIds: ['api-zai'], wire: 'form' },
  // Part of the Step Plan. Asked with seven sentences on 2026-12-25: English, Japanese and Chinese right, Korean one of
  // three, Hindi written in English. The plan does not open stepaudio-3-asr-max, which knows Korean.
  { id: 'step', label: 'Step Plan', baseUrl: 'https://api.stepfun.ai/step_plan/v1', model: 'stepaudio-2.5-asr', keyIds: ['plan-step'], wire: 'step', path: '/audio/asr/sse', languageField: 'language', goodFor: ['en', 'ja', 'zh'] },
  // whisper.cpp's server and speaches both default to a port on this machine; the model name is the server's
  // (speaches: "Systran/faster-whisper-small"; whisper.cpp ignores it).
  { id: 'custom', label: '', baseUrl: 'http://127.0.0.1:8080/v1', model: 'whisper-1', keyIds: ['stt-server'], wire: 'form', languageField: 'language', whisper: true }
]

export const STT_SERVICE_IDS = STT_SERVICES.map((service) => service.id)

export function sttService(id: string | undefined): SttService {
  return STT_SERVICES.find((service) => service.id === id) ?? STT_SERVICES[0]!
}

/** Models OpenAI ends on 2027-02-26, picked by name before: the one that follows them answers. */
const ENDED: Record<string, string> = { 'whisper-1': 'gpt-transcribe', 'gpt-4o-transcribe': 'gpt-transcribe', 'gpt-4o-mini-transcribe': 'gpt-transcribe' }

export function sttModel(service: SttService, picked: string | undefined): string {
  const model = picked || service.model
  return service.id === 'openai' ? (ENDED[model] ?? model) : model
}

/** Whether it is known to be poor at a language ("ko-KR", "ko"); 'auto' and unknown ones say nothing. */
export function sttWeakAt(service: SttService, language: string | undefined): boolean {
  const code = language?.split(/[-_]/)[0]?.toLowerCase()
  return Boolean(service.goodFor && code && code !== 'auto' && !service.goodFor.includes(code))
}
