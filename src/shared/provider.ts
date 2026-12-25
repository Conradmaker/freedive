import type { Action } from './actions'
import type { LatencyClocks } from './events'

export type ProviderKind = 'demo' | 'turn' | 'realtime' | 'cli'

export type ProviderTransport = 'offline' | 'http' | 'websocket' | 'cli'

export interface ProviderCapabilities {
  vision: boolean
  streaming: boolean
  voiceInput: boolean
  voiceOutput: boolean
  structuredOutput: boolean
  tools: boolean
  requiresApiKey: boolean
  requiresCli: boolean
  /** Takes a second, magnified picture beside the screen. */
  closeUp?: boolean
}

export interface ProviderDescriptor {
  id: string
  label: string
  kind: ProviderKind
  transport: ProviderTransport
  description: string
  defaultModel?: string
  models?: string[]
  capabilities: ProviderCapabilities
  docsUrl?: string
  /**
   * The screenshot costs this brain noticeable time, so a turn's first step goes without it when the
   * screen's controls are listed (see `core/blind-step.ts`, where it was measured).
   */
  textFirst?: boolean
  /**
   * True when aborting an in-flight request tears down a resident process with expensive cold start (a CLI
   * with no way to stop a turn): skip speculative abortable LLM prefetch. Claude Code interrupts instead.
   */
  abortDestructive?: boolean
}

export interface FramePayload {
  mimeType: 'image/jpeg' | 'image/png'
  dataBase64: string
  width: number
  height: number
  /** A part of the same screen, magnified: sent right after it by the providers that say they take one. */
  closeUp?: Omit<FramePayload, 'closeUp'>
}

/** The pictures of a request, in the order they are sent. */
export function picturesOf(frame: FramePayload | undefined): FramePayload[] {
  return frame ? [frame, ...(frame.closeUp ? [frame.closeUp] : [])] : []
}

export interface TurnHistoryEntry {
  role: 'user' | 'assistant'
  text: string
  actions?: Action[]
  results?: string[]
}

export interface ProviderRequest {
  sessionId: string
  turnId: string
  /** Full combined prompt (backward-compatible default for CLI and simple providers). */
  prompt: string
  /** Optional static cacheable system instructions (for Anthropic cache_control, OpenAI instructions, Gemini systemInstruction). */
  systemPrompt?: string
  /** Optional compact dynamic per-turn user message paired with `systemPrompt`. */
  userPrompt?: string
  frame?: FramePayload
  /** Normalized display info the frame was captured from. */
  display?: { width: number; height: number; scaleFactor: number }
  history?: TurnHistoryEntry[]
  signal: AbortSignal
  /** Streaming providers pass the plan text as it arrives, so actions can start early. */
  onText?: (delta: string) => void
  /** The last reply to this could not be read: a service that can hold its model to JSON does it now. */
  strict?: boolean
  /** Its answer is JSON of a shape of its own, not a plan: a service that is held to the plan's shape is not held to it here. */
  aside?: boolean
}

export interface ProviderUsage {
  inputTokens?: number
  outputTokens?: number
  /** Prompt/context tokens served from provider-side cache (Anthropic/OpenAI/Gemini). */
  cachedInputTokens?: number
}

export interface ProviderResponse {
  providerId: string
  model?: string
  say?: string
  /** Facts the model read off this screen for the next steps of the same request (NOCA's step `facts`). */
  note?: string
  /** What of a request in several parts is still to do once these actions have run; '' when nothing is. */
  left?: string
  actions: Action[]
  /** Realtime tool call id when the plan came from an `act` tool call. */
  callId?: string
  usage?: ProviderUsage
  latency?: LatencyClocks
  /** Raw model text for debugging; must never contain credentials. */
  rawText?: string
}

export interface ToolResultInput {
  /** Redacted action outcome summary (never raw typed text). */
  summary: string
  /** Fresh post-action frame when a new capture was taken. */
  frame?: FramePayload
  /**
   * When true on a voice-initiated multi-step Realtime chain, ask the server to
   * continue generating the next step immediately after ingesting the tool output.
   */
  continueResponse?: boolean
}

export interface Provider {
  readonly descriptor: ProviderDescriptor
  plan(request: ProviderRequest): Promise<ProviderResponse>
  /**
   * Return a tool call result on the same session that issued `callId`.
   * Turn-based providers omit this (no persistent tool handshake).
   */
  submitToolResult?(callId: string, result: ToolResultInput): Promise<void>
  /**
   * Plain text for something nobody is waiting for, beside the requests and never in their way (its own process, no
   * screenshot). Only brains that can do that have it. `model`: another one than the requests use ('' is the CLI's own choice).
   */
  write?(prompt: string, signal: AbortSignal, model?: string): Promise<{ text: string; usage?: ProviderUsage }>
  /** False where a question beside the requests would slow the next one: a server on this computer has read the rules into its one memory. */
  readonly asides?: boolean
  /** The same for a short question now and then: beside the threads of a process that runs anyway, or (ACP agents) in one of its own. */
  jot?(prompt: string, signal: AbortSignal, model?: string): Promise<{ text: string; usage?: ProviderUsage }>
  /** Get ready for a request that is coming (start a resident process, open a session). Cheap; never throws. */
  warm?(): void
  dispose?(): Promise<void>
}

export interface ProviderConfig {
  providerId: string
  model?: string
  apiKey?: string
  baseUrl?: string
  cliPath?: string
  maxOutputTokens?: number
  /** Codex on a ChatGPT plan: per-turn service tier ("priority" = Fast) when the plan offers it. */
  serviceTier?: string
  /** Reasoning effort of a subscription brain (Codex per turn, Claude Code `--effort`); absent: the brain's own default here. */
  effort?: string
}

/** Realtime (audio + frame streaming) provider contract. */
export interface RealtimeConnectOptions {
  sessionId: string
  turnId: string
  instructions?: string
  /** Requested output modalities for Realtime sessions (e.g. ['audio'] when voice reply is enabled). */
  outputModalities?: Array<'text' | 'audio'>
  /** Optional cloud voice name when outputModalities includes 'audio' (e.g. 'alloy', 'coral'). */
  voice?: string
  onEvent: (event: RealtimeEvent) => void
  signal: AbortSignal
}

export type RealtimeEvent =
  | { type: 'status'; status: string }
  | { type: 'transcript'; role: 'user' | 'assistant'; text: string; final: boolean }
  | { type: 'speech'; audioBase64: string; sampleRate: number }
  | { type: 'speech.done' }
  | { type: 'usage'; usage: ProviderUsage }
  | { type: 'actions'; actions: Action[]; say?: string; callId?: string }
  | { type: 'error'; message: string; recoverable: boolean }

export interface RealtimeSession {
  /** Native PCM16 input sample rate expected by this provider (16000 for Gemini, 24000 for OpenAI). */
  readonly inputRate?: number
  sendAudio(pcm16: ArrayBuffer, sampleRate: number): void
  sendFrame(frame: FramePayload): void
  sendText(text: string): void
  /** Ask the server for a response after server-VAD commits an utterance. */
  requestResponse?(): void
  /** Send a function-tool result (plus optional fresh frame) on the same socket. */
  sendToolResult?(
    callId: string,
    output: string,
    frame?: FramePayload,
    options?: { silent?: boolean }
  ): void
  interrupt(): void
  close(): Promise<void>
}

export interface RealtimeProvider {
  readonly descriptor: ProviderDescriptor
  connect(options: RealtimeConnectOptions): Promise<RealtimeSession>
}

/**
 * @deprecated v0.1 single-flag status. v0.2 uses `ProviderStatusV2`
 * (provider-status.ts) with the three evidence layers. Kept so the v0.1
 * main process keeps compiling until the providers rewrite (TASK-12).
 */
export interface ProviderStatusInfo {
  providerId: string
  status:
    | 'unknown'
    | 'ready'
    | 'not-configured'
    | 'unauthenticated'
    | 'missing-cli'
    | 'error'
  detail?: string
  version?: string
}
