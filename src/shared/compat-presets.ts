/**
 * Services that answer the OpenAI chat-completions API, one click away under "OpenAI-compatible".
 * Opensky, Freefall and divemakeup ship the same set (OpenRouter, Vercel AI Gateway, DeepSeek,
 * Groq, local servers); a preset only fills the address, and its key may come from the service's
 * own environment variable.
 */
export interface CompatPreset {
  id: string
  label: string
  baseUrl: string
  /** Environment variables that hold this service's key. */
  keyEnv: string[]
  /** Runs on this computer (no key, nothing leaves the machine). */
  local?: boolean
}

export const COMPAT_PRESETS: readonly CompatPreset[] = [
  { id: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', keyEnv: ['OPENROUTER_API_KEY'] },
  {
    id: 'vercel',
    label: 'Vercel AI Gateway',
    baseUrl: 'https://ai-gateway.vercel.sh/v1',
    keyEnv: ['AI_GATEWAY_API_KEY', 'VERCEL_AI_GATEWAY_API_KEY']
  },
  { id: 'groq', label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', keyEnv: ['GROQ_API_KEY'] },
  { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', keyEnv: ['DEEPSEEK_API_KEY'] },
  { id: 'xai', label: 'xAI', baseUrl: 'https://api.x.ai/v1', keyEnv: ['XAI_API_KEY'] },
  { id: 'mistral', label: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', keyEnv: ['MISTRAL_API_KEY'] },
  { id: 'together', label: 'Together', baseUrl: 'https://api.together.xyz/v1', keyEnv: ['TOGETHER_API_KEY'] },
  { id: 'fireworks', label: 'Fireworks', baseUrl: 'https://api.fireworks.ai/inference/v1', keyEnv: ['FIREWORKS_API_KEY'] },
  { id: 'cerebras', label: 'Cerebras', baseUrl: 'https://api.cerebras.ai/v1', keyEnv: ['CEREBRAS_API_KEY'] },
  { id: 'ollama', label: 'Ollama', baseUrl: 'http://localhost:11434/v1', keyEnv: [], local: true },
  { id: 'lmstudio', label: 'LM Studio', baseUrl: 'http://localhost:1234/v1', keyEnv: [], local: true },
  { id: 'llamacpp', label: 'llama.cpp', baseUrl: 'http://127.0.0.1:8080/v1', keyEnv: [], local: true },
  { id: 'vllm', label: 'vLLM', baseUrl: 'http://localhost:8000/v1', keyEnv: [], local: true }
]

/** The preset whose host (and port) this address points at, if any. */
export function compatPresetFor(baseUrl: string | undefined): CompatPreset | undefined {
  if (!baseUrl) return undefined
  let target: URL
  try {
    target = new URL(baseUrl.trim())
  } catch {
    return undefined
  }
  return COMPAT_PRESETS.find((preset) => {
    const known = new URL(preset.baseUrl)
    const sameHost =
      known.hostname === target.hostname ||
      (preset.local === true && ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) && ['localhost', '127.0.0.1'].includes(known.hostname))
    return sameHost && (preset.local ? known.port === target.port : true)
  })
}
