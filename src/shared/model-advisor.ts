/**
 * Deterministic model-tier recommender and speed classifier across providers.
 * Shared between main process, CLI diagnostics, and Studio UI ModelPicker so
 * users immediately see which models deliver Skydive-grade sub-second response.
 */

export type ModelSpeedTier = 'realtime' | 'ultra-fast' | 'fast' | 'balanced' | 'deep'

export interface ModelAdvice {
  providerId: string
  fast: string
  balanced: string
  accurate: string
  realtime?: string
  note: string
}

const CODEX_CLI_ADVICE: ModelAdvice = {
  providerId: 'cli-codex',
  fast: 'gpt-6-luna',
  balanced: 'gpt-6.3-astra',
  accurate: 'gpt-6.2-sol',
  note: 'Resident codex app-server with text-first Step 1 and optional priority Fast tier.'
}

const CLAUDE_CLI_ADVICE: ModelAdvice = {
  providerId: 'cli-claude',
  fast: 'haiku',
  balanced: 'sonnet',
  accurate: 'opus',
  note: 'Persistent stream-json session with primed spare avoids cold CLI spawn overhead.'
}

const PROVIDER_ADVICE: Record<string, ModelAdvice> = {
  gemini: {
    providerId: 'gemini',
    fast: 'gemini-3.5-flash-lite',
    balanced: 'gemini-3.8-flash',
    accurate: 'gemini-4-neon',
    realtime: 'gemini-4-live',
    note: 'Flash-Lite with thinkingLevel=minimal gives the fastest turn-based computer use.'
  },
  'gemini-live': {
    providerId: 'gemini-live',
    fast: 'gemini-4-live',
    balanced: 'gemini-4-live',
    accurate: 'gemini-live-duplex-1',
    realtime: 'gemini-live-duplex-1',
    note: 'Native audio + live screen WebSocket with session resumption and zero STT/TTS hop.'
  },
  openai: {
    providerId: 'openai',
    fast: 'gpt-6-luna',
    balanced: 'gpt-6.1-terra',
    accurate: 'gpt-6.2-sol',
    realtime: 'gpt-realtime-2',
    note: 'Responses API with store=false, prompt_cache_key, and low reasoning effort.'
  },
  'openai-realtime': {
    providerId: 'openai-realtime',
    fast: 'gpt-realtime-2.1-mini',
    balanced: 'gpt-realtime-2.1-mini',
    accurate: 'gpt-realtime-2.1',
    realtime: 'gpt-realtime-2.1-mini',
    note: 'Native bidirectional audio WebSocket with single-path tool execution.'
  },
  anthropic: {
    providerId: 'anthropic',
    fast: 'claude-haiku-5-5',
    balanced: 'claude-sonnet-5-5',
    accurate: 'claude-opus-5-5',
    note: 'claude-haiku-5-5 with ephemeral prompt caching leads Freefall accuracy/safety/speed.'
  },
  'openai-compatible': {
    providerId: 'openai-compatible',
    fast: 'anthropic/claude-haiku-5.5',
    balanced: 'qwen3.5:4b',
    accurate: 'openai/gpt-6.1-terra',
    note: 'Supports OpenRouter (reasoning off), Ollama (qwen3.5:4b, think=false), Groq, DeepSeek, vLLM.'
  },
  'cli-codex': CODEX_CLI_ADVICE,
  'codex-cli': CODEX_CLI_ADVICE,
  'cli-claude': CLAUDE_CLI_ADVICE,
  'claude-cli': CLAUDE_CLI_ADVICE,
  'cli-antigravity': {
    providerId: 'cli-antigravity',
    fast: 'gemini-4-hydrogen-low',
    balanced: 'gemini-helium-low',
    accurate: 'gemini-4-neon-low',
    note: 'Resident agy acp with text-first Step 1 and pre-opened next session.'
  }
}

export function recommendModelsFor(providerId: string): ModelAdvice | undefined {
  return PROVIDER_ADVICE[providerId.trim().toLowerCase()]
}

export function classifyModelSpeedTier(modelId: string | undefined): ModelSpeedTier {
  const m = (modelId ?? '').trim().toLowerCase()
  if (!m) return 'balanced'
  if (/(?:^|[-_./:])(?:realtime|live|duplex)(?:$|[-_./:])/.test(m)) return 'realtime'
  if (/(?:^|[-_./:])(?:flash-lite|nano|luna|spark|haiku|hydrogen|helium|8b|7b|3b|4b|mini)(?:$|[-_./:])/.test(m)) {
    return 'ultra-fast'
  }
  if (/(?:^|[-_./:])(?:flash|sonnet|terra|sol|astra|fast|turbo|4o)(?:$|[-_./:])/.test(m)) return 'fast'
  if (/(?:^|[-_./:])(?:opus|pro|o1|o3|reasoner|70b|72b|mythos)(?:$|[-_./:])/.test(m)) return 'deep'
  return 'balanced'
}

export function speedTierLabel(tier: ModelSpeedTier): string {
  switch (tier) {
    case 'realtime':
      return 'Realtime'
    case 'ultra-fast':
      return 'Ultra-fast'
    case 'fast':
      return 'Fast'
    case 'balanced':
      return 'Balanced'
    case 'deep':
      return 'Deep'
  }
}
