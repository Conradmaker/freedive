import type { ProviderDescriptor } from './provider'

/**
 * Single source of truth for provider descriptors shared by the main-process
 * registry, the renderer and the studio bridge. Keep this module free of Node
 * or Electron imports so it can be bundled into the web renderer.
 */

/** Centralized realtime model ids (TASK-8): EOL `gpt-realtime`/`whisper-1` replaced per research §5.1. */
export const OPENAI_REALTIME_DEFAULT_MODEL = 'gpt-realtime-2.1-mini'
export const OPENAI_REALTIME_PREMIUM_MODEL = 'gpt-realtime-2.1'
export const OPENAI_REALTIME_TRANSCRIPTION_MODEL = 'gpt-realtime-whisper'

export const DEMO_DESCRIPTOR: ProviderDescriptor = {
  id: 'demo',
  label: 'Demo (offline)',
  kind: 'demo',
  transport: 'offline',
  description: 'Deterministic scripted provider for offline demos and tests. No network or keys.',
  defaultModel: 'scripted-v1',
  models: ['scripted-v1'],
  capabilities: {
    vision: false,
    streaming: false,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: false,
    requiresCli: false
  }
}

export const OPENAI_DESCRIPTOR: ProviderDescriptor = {
  id: 'openai',
  label: 'OpenAI (API key)',
  kind: 'turn',
  transport: 'http',
  description: 'OpenAI Responses API with structured JSON action plans. Bring your own API key.',
  defaultModel: 'gpt-5-mini',
  models: ['gpt-5-mini', 'gpt-5', 'gpt-6-luna', 'gpt-4.1-mini'],
  capabilities: {
    vision: true,
    streaming: false,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: true,
    requiresCli: false
  },
  docsUrl: 'https://platform.openai.com/docs/api-reference/responses'
}

export const ANTHROPIC_DESCRIPTOR: ProviderDescriptor = {
  id: 'anthropic',
  label: 'Anthropic (API key)',
  kind: 'turn',
  transport: 'http',
  description: 'Anthropic Messages API with a JSON action plan response.',
  defaultModel: 'claude-sonnet-5-5',
  models: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5', 'claude-sonnet-4-5', 'claude-haiku-4-5'],
  capabilities: {
    vision: true,
    streaming: false,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: true,
    requiresCli: false
  },
  docsUrl: 'https://docs.anthropic.com/en/api/messages'
}

export const GEMINI_DESCRIPTOR: ProviderDescriptor = {
  id: 'gemini',
  label: 'Google Gemini (API key)',
  kind: 'turn',
  transport: 'http',
  description: 'Gemini generateContent with JSON response mode. Uses a Google AI Studio API key; Antigravity subscription sign-in is separate.',
  defaultModel: 'gemini-2.5-flash',
  models: ['gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemini-4-neon', 'gemini-2.5-pro'],
  capabilities: {
    vision: true,
    streaming: false,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: true,
    requiresCli: false
  },
  docsUrl: 'https://ai.google.dev/api/generate-content'
}

export const OPENAI_COMPATIBLE_DESCRIPTOR: ProviderDescriptor = {
  id: 'openai-compatible',
  label: 'OpenAI-compatible (Base URL)',
  kind: 'turn',
  transport: 'http',
  description: 'Any chat-completions compatible endpoint: OpenRouter, Ollama, vLLM, LM Studio and others. Models are probed from /models.',
  capabilities: {
    vision: true,
    streaming: false,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: false,
    requiresCli: false
  }
}

export const OPENAI_REALTIME_DESCRIPTOR: ProviderDescriptor = {
  id: 'openai-realtime',
  label: 'OpenAI Realtime (WebSocket)',
  kind: 'realtime',
  transport: 'websocket',
  description: 'Streams microphone audio and screen frames over the OpenAI Realtime WebSocket API.',
  defaultModel: OPENAI_REALTIME_DEFAULT_MODEL,
  models: [OPENAI_REALTIME_DEFAULT_MODEL, OPENAI_REALTIME_PREMIUM_MODEL],
  capabilities: {
    vision: true,
    streaming: true,
    voiceInput: true,
    voiceOutput: true,
    structuredOutput: true,
    tools: true,
    requiresApiKey: true,
    requiresCli: false
  },
  docsUrl: 'https://platform.openai.com/docs/guides/realtime'
}

export const CODEX_CLI_DESCRIPTOR: ProviderDescriptor = {
  id: 'cli-codex',
  label: 'Codex CLI (ChatGPT subscription)',
  kind: 'cli',
  transport: 'cli',
  description: 'Runs the installed codex CLI unchanged with read-only sandbox, ephemeral session and JSON schema output.',
  capabilities: {
    vision: true,
    streaming: false,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: false,
    requiresCli: true
  }
}

export const CLAUDE_CLI_DESCRIPTOR: ProviderDescriptor = {
  id: 'cli-claude',
  label: 'Claude Code CLI (Claude subscription)',
  kind: 'cli',
  transport: 'cli',
  description: 'Runs the installed claude CLI in print mode with tools disabled and a JSON schema response.',
  capabilities: {
    vision: true,
    streaming: false,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: false,
    requiresCli: true
  }
}

export const ANTIGRAVITY_CLI_DESCRIPTOR: ProviderDescriptor = {
  id: 'cli-antigravity',
  label: 'Antigravity CLI (Google subscription)',
  kind: 'cli',
  transport: 'cli',
  description: 'Runs the installed agy CLI in plan mode with JSON schema output.',
  capabilities: {
    vision: true,
    streaming: false,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: false,
    requiresCli: true
  }
}

export const PROVIDER_DESCRIPTORS: ProviderDescriptor[] = [
  DEMO_DESCRIPTOR,
  OPENAI_DESCRIPTOR,
  ANTHROPIC_DESCRIPTOR,
  GEMINI_DESCRIPTOR,
  OPENAI_COMPATIBLE_DESCRIPTOR,
  OPENAI_REALTIME_DESCRIPTOR,
  CODEX_CLI_DESCRIPTOR,
  CLAUDE_CLI_DESCRIPTOR,
  ANTIGRAVITY_CLI_DESCRIPTOR
]

export function getProviderDescriptor(id: string): ProviderDescriptor | undefined {
  return PROVIDER_DESCRIPTORS.find((descriptor) => descriptor.id === id)
}
