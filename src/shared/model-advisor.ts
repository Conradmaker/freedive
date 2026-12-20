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

const PROVIDER_ADVICE: Record<string, ModelAdvice> = {
  gemini: {
    providerId: 'gemini',
    fast: 'gemini-3.5-flash-lite',
    balanced: 'gemini-3.8-flash',
    accurate: 'gemini-4.0-pro',
    realtime: 'gemini-live-duplex-1',
    note: 'Flash-Lite with thinkingLevel=minimal gives the fastest turn-based computer use.'
  },
  'gemini-live': {
    providerId: 'gemini-live',
    fast: 'gemini-live-duplex-1',
    balanced: 'gemini-live-duplex-1',
    accurate: 'gemini-live-2.5-flash-preview',
    realtime: 'gemini-live-duplex-1',
    note: 'Full-duplex native audio + screen streaming with zero STT/TTS hop.'
  },
  openai: {
    providerId: 'openai',
    fast: 'gpt-6-luna',
    balanced: 'gpt-6.1-terra',
    accurate: 'gpt-6.1-terra',
    realtime: 'gpt-realtime-2',
    note: 'Responses API with store=false, prompt_cache_key, and low/minimal reasoning effort.'
  },
  'openai-realtime': {
    providerId: 'openai-realtime',
    fast: 'gpt-realtime-2',
    balanced: 'gpt-realtime-2',
    accurate: 'gpt-realtime-2',
    realtime: 'gpt-realtime-2',
    note: 'Native bidirectional audio WebSocket with single-path tool execution.'
  },
  anthropic: {
    providerId: 'anthropic',
    fast: 'claude-haiku-4-5',
    balanced: 'claude-sonnet-5-5',
    accurate: 'claude-opus-4-6',
    note: 'Ephemeral prompt caching cuts repeated-step latency and input cost dramatically.'
  },
  'openai-compatible': {
    providerId: 'openai-compatible',
    fast: 'google/gemini-2.5-flash-lite',
    balanced: 'qwen2.5vl:7b',
    accurate: 'anthropic/claude-sonnet-4.5',
    note: 'Supports OpenRouter (reasoning disabled), Ollama (think=false, keep_alive=10m), Groq, vLLM.'
  },
  'codex-cli': {
    providerId: 'codex-cli',
    fast: 'gpt-5.3-codex-spark',
    balanced: 'gpt-5.4-codex',
    accurate: 'gpt-5.4-codex',
    note: 'Resident app-server keeps static system rules warm across turns.'
  },
  'claude-cli': {
    providerId: 'claude-cli',
    fast: 'haiku',
    balanced: 'sonnet',
    accurate: 'opus',
    note: 'Persistent stream-json session avoids cold CLI spawn overhead.'
  }
}

export function recommendModelsFor(providerId: string): ModelAdvice | undefined {
  return PROVIDER_ADVICE[providerId.trim().toLowerCase()]
}

export function classifyModelSpeedTier(modelId: string | undefined): ModelSpeedTier {
  const m = (modelId ?? '').trim().toLowerCase()
  if (!m) return 'balanced'
  if (/(?:^|[-_./:])(?:realtime|live|duplex)(?:$|[-_./:])/.test(m)) return 'realtime'
  if (/(?:^|[-_./:])(?:flash-lite|nano|luna|spark|haiku|8b|7b|3b|4b|mini)(?:$|[-_./:])/.test(m)) {
    return 'ultra-fast'
  }
  if (/(?:^|[-_./:])(?:flash|sonnet|terra|fast|turbo|4o)(?:$|[-_./:])/.test(m)) return 'fast'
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
