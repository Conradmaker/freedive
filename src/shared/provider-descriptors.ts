import { PLAN_DESCRIPTORS } from './plan-providers'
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

/**
 * Shut-down API models and the replacement each vendor names
 * (OpenAI and Gemini deprecation pages, Anthropic model list; checked 2026-12-18).
 * Saved settings move to the replacement so an old file keeps working.
 */
export const RETIRED_MODELS: Readonly<Record<string, string>> = {
  'gpt-5-mini': 'gpt-6.1-terra', // shut down 2026-12-11
  'gpt-5': 'gpt-6.2-sol', // shut down 2026-12-11
  'gpt-4.1-mini': 'gpt-6-luna', // shuts down 2027-01-14
  'claude-sonnet-4-5': 'claude-sonnet-5-5', // retired 2026-11-30
  'gemini-2.5-flash': 'gemini-3.5-flash-lite', // shut down 2026-12-01
  'gemini-2.5-pro': 'gemini-3.8-flash' // shut down 2026-12-01
}

export const OPENAI_DESCRIPTOR: ProviderDescriptor = {
  id: 'openai',
  label: 'OpenAI (API key)',
  kind: 'turn',
  transport: 'http',
  description: 'OpenAI Responses API with structured JSON action plans. Bring your own API key.',
  // gpt-6.1-terra is what ChatGPT's computer use ran before Skydive, and OpenAI's replacement for gpt-5-mini.
  defaultModel: 'gpt-6.1-terra',
  models: ['gpt-6.1-terra', 'gpt-6-luna', 'gpt-6.2-sol'],
  capabilities: {
    vision: true,
    streaming: true,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: true,
    requiresCli: false,
    closeUp: true
  },
  docsUrl: 'https://platform.openai.com/docs/api-reference/responses'
}

export const ANTHROPIC_DESCRIPTOR: ProviderDescriptor = {
  id: 'anthropic',
  label: 'Anthropic (API key)',
  kind: 'turn',
  transport: 'http',
  description: 'Anthropic Messages API with a JSON action plan response.',
  // The fastest Claude ("Fastest" in Anthropic's model table), as the Claude subscription path (`--model haiku`,
  // TASK-51: 3.4 s -> 1.9-2.3 s, 5/5) and Freefall's Anthropic default (`first_model.py`). Takes effort low and images.
  defaultModel: 'claude-haiku-5-5',
  // claude-sonnet-4-5 retired 2026-11-30.
  models: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-4-5'],
  capabilities: {
    vision: true,
    streaming: true,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: true,
    requiresCli: false,
    closeUp: true
  },
  docsUrl: 'https://docs.anthropic.com/en/api/messages'
}

export const GEMINI_DESCRIPTOR: ProviderDescriptor = {
  id: 'gemini',
  label: 'Google Gemini (API key)',
  kind: 'turn',
  transport: 'http',
  description: 'Gemini generateContent with JSON response mode. Uses a Google AI Studio API key; Antigravity subscription sign-in is separate.',
  // gemini-2.5-flash/-pro shut down 2026-12-01 (2.5-flash now routes to 3.5 Flash-Lite).
  defaultModel: 'gemini-3.5-flash-lite',
  models: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-4-neon', 'gemini-3.8-flash'],
  capabilities: {
    vision: true,
    streaming: true,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: true,
    requiresCli: false,
    closeUp: true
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
    streaming: true,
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

export const GEMINI_LIVE_DESCRIPTOR: ProviderDescriptor = {
  id: 'gemini-live',
  label: 'Gemini Live (WebSocket)',
  kind: 'realtime',
  transport: 'websocket',
  description: 'Streams microphone audio and screen frames over the Gemini Live API.',
  // Measured 12-19 (Korean speech + screenshot): gemini-4-live 3/3 right in 0.98–1.33 s; gemini-live-1 2/3.
  defaultModel: 'gemini-4-live',
  models: ['gemini-4-live', 'gemini-live-duplex-1', 'gemini-live-1'],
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
  docsUrl: 'https://ai.google.dev/gemini-api/docs/live'
}

export const CODEX_CLI_DESCRIPTOR: ProviderDescriptor = {
  id: 'cli-codex',
  label: 'Codex CLI (ChatGPT subscription)',
  kind: 'cli',
  transport: 'cli',
  description: 'Runs the installed codex CLI unchanged with read-only sandbox, ephemeral session and JSON schema output.',
  // 12-20, two alternated runs of 5: without the frame the first action came 0.3–1.3 s sooner (click 2.3–3.0 → 1.7–2.0 s).
  textFirst: true,
  capabilities: {
    vision: true,
    streaming: true,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: false,
    requiresCli: true,
    closeUp: true
  }
}

export const CLAUDE_CLI_DESCRIPTOR: ProviderDescriptor = {
  id: 'cli-claude',
  label: 'Claude Code CLI (Claude subscription)',
  kind: 'cli',
  transport: 'cli',
  description: 'Runs the installed claude CLI in print mode with tools disabled and a JSON schema response.',
  textFirst: true,
  // Stopping a step interrupts its turn and keeps the warm process (claude-resident.ts), so Claude plans at the
  // pause too: no longer `abortDestructive`.
  capabilities: {
    vision: true,
    streaming: true,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: false,
    requiresCli: true,
    closeUp: true
  }
}

export const ANTIGRAVITY_CLI_DESCRIPTOR: ProviderDescriptor = {
  id: 'cli-antigravity',
  label: 'Antigravity CLI (Google subscription)',
  kind: 'cli',
  transport: 'cli',
  description: 'Runs the installed agy CLI in plan mode with JSON schema output.',
  // 12-20: the 1280 px frame added 0.35 s to the median first action and 0.8 s to p90.
  textFirst: true,
  capabilities: {
    vision: true,
    streaming: true,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: false,
    requiresCli: true
  }
}

export const GEMINI_CLI_DESCRIPTOR: ProviderDescriptor = {
  id: 'cli-gemini',
  label: 'Gemini CLI (Google account)',
  kind: 'cli',
  transport: 'cli',
  description: 'Runs the signed-in gemini CLI over ACP with every tool declined.',
  textFirst: true,
  capabilities: {
    vision: true,
    streaming: true,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: false,
    tools: false,
    requiresApiKey: false,
    requiresCli: true
  }
}

export const COPILOT_CLI_DESCRIPTOR: ProviderDescriptor = {
  id: 'cli-copilot',
  label: 'Copilot CLI (GitHub Copilot plan)',
  kind: 'cli',
  transport: 'cli',
  description: 'Runs the signed-in copilot CLI over ACP with shell and write tools denied.',
  textFirst: true,
  capabilities: {
    vision: true,
    streaming: true,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: false,
    tools: false,
    requiresApiKey: false,
    requiresCli: true
  }
}

export const OPENCODE_CLI_DESCRIPTOR: ProviderDescriptor = {
  id: 'cli-opencode',
  label: 'OpenCode (OpenCode Go and others)',
  kind: 'cli',
  transport: 'cli',
  description: 'Runs opencode over ACP with every permission denied, using your OpenCode Go subscription or the other providers you signed in to there.',
  textFirst: true,
  capabilities: {
    vision: true,
    streaming: true,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: false,
    tools: false,
    requiresApiKey: false,
    requiresCli: true
  }
}

export const CURSOR_CLI_DESCRIPTOR: ProviderDescriptor = {
  id: 'cli-cursor',
  label: 'Cursor CLI (Cursor plan)',
  kind: 'cli',
  transport: 'cli',
  description: 'Runs the signed-in Cursor agent over ACP with every permission declined.',
  textFirst: true,
  capabilities: {
    vision: true,
    streaming: true,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: false,
    tools: false,
    requiresApiKey: false,
    requiresCli: true
  }
}

export const KIMI_CLI_DESCRIPTOR: ProviderDescriptor = {
  id: 'cli-kimi',
  label: 'Kimi Code (Kimi plan)',
  kind: 'cli',
  transport: 'cli',
  description: 'Runs the signed-in Kimi Code CLI over ACP with every permission declined.',
  textFirst: true,
  capabilities: {
    vision: true,
    streaming: true,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: false,
    tools: false,
    requiresApiKey: false,
    requiresCli: true
  }
}

export const QWEN_CLI_DESCRIPTOR: ProviderDescriptor = {
  id: 'cli-qwen',
  label: 'Qwen Code (Qwen OAuth)',
  kind: 'cli',
  transport: 'cli',
  description: 'Runs the signed-in Qwen Code CLI over ACP with every permission declined.',
  textFirst: true,
  capabilities: {
    vision: true,
    streaming: true,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: false,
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
  ...PLAN_DESCRIPTORS,
  OPENAI_REALTIME_DESCRIPTOR,
  GEMINI_LIVE_DESCRIPTOR,
  CODEX_CLI_DESCRIPTOR,
  CLAUDE_CLI_DESCRIPTOR,
  ANTIGRAVITY_CLI_DESCRIPTOR,
  GEMINI_CLI_DESCRIPTOR,
  COPILOT_CLI_DESCRIPTOR,
  OPENCODE_CLI_DESCRIPTOR,
  CURSOR_CLI_DESCRIPTOR,
  KIMI_CLI_DESCRIPTOR,
  QWEN_CLI_DESCRIPTOR
]

/** Brains that keep one live socket for voice, frames and tool calls. */
export function isRealtimeProvider(id: string): boolean {
  return id === 'openai-realtime' || id === 'gemini-live'
}

export function getProviderDescriptor(id: string): ProviderDescriptor | undefined {
  return PROVIDER_DESCRIPTORS.find((descriptor) => descriptor.id === id)
}
