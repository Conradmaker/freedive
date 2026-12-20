/** Environment variables consulted as API-key fallbacks per provider. */
export const ENV_KEY_NAMES: Record<string, string[]> = {
  openai: ['OPENAI_API_KEY'],
  'openai-realtime': ['OPENAI_API_KEY'],
  anthropic: ['ANTHROPIC_API_KEY'],
  gemini: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
  'gemini-live': ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
  openrouter: ['OPENROUTER_API_KEY'],
  vercel: ['AI_GATEWAY_API_KEY', 'VERCEL_AI_GATEWAY_API_KEY'],
  'openai-compatible': ['FREEDIVE_COMPAT_API_KEY', 'OPENAI_API_KEY'],
  // Voice services (server-speech.ts).
  groq: ['GROQ_API_KEY'],
  'stt-server': ['FREEDIVE_STT_API_KEY'],
  'tts-server': ['FREEDIVE_TTS_API_KEY']
}

export function envKeyNamesFor(providerId: string): string[] {
  return ENV_KEY_NAMES[providerId] ?? []
}
