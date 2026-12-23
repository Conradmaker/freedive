import { describe, expect, it, vi } from 'vitest'
import type { DisplaySnapshot } from '@shared/bridge'
import type { FramePayload, Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import { Orchestrator, type InputDriver, type ObservedFrame } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import type { AcpChild } from '../../src/main/providers/cli/antigravity-acp'
import { ClaudeResidentClient } from '../../src/main/providers/cli/claude-resident'
import { CodexAppServerClient } from '../../src/main/providers/cli/codex-app-server'
import { createProvider } from '../../src/main/providers/registry'
import { AnthropicProvider } from '../../src/main/providers/turn/anthropic'
import { GeminiProvider } from '../../src/main/providers/turn/gemini'
import { OpenAiProvider } from '../../src/main/providers/turn/openai'
import { OpenAICompatibleProvider } from '../../src/main/providers/turn/openai-compatible'

const DISPLAY: DisplaySnapshot = {
  id: 1,
  name: 'Main',
  bounds: { x: 0, y: 0, width: 1280, height: 800 },
  workArea: { x: 0, y: 0, width: 1280, height: 800 },
  scaleFactor: 1,
  primary: true
}

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

function sseRes(events: unknown[]): Response {
  const payload = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')
  return new Response(payload, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' }
  })
}

describe('TASK-53 Wave 5: Provider 400 fallback caching, serviceTier, incomplete SSE, resident frame dedup & turn-granularity history', () => {
  it('wires serviceTier to OpenAiProvider, caches 400 fallbacks across turns, and surfaces response.incomplete clearly', async () => {
    const sentBodies: Array<Record<string, unknown>> = []
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
      sentBodies.push(body)
      if (body['service_tier']) {
        return jsonRes({ error: { message: 'Unknown parameter: service_tier' } }, 400)
      }
      return jsonRes({
        output_text: JSON.stringify({ actions: [{ type: 'done', summary: 'ok' }] })
      })
    })

    const provider = createProvider({
      config: { providerId: 'openai', model: 'gpt-5-mini', serviceTier: 'priority' },
      apiKey: 'sk-test',
      fetchImpl: fetchMock as unknown as typeof fetch
    })
    expect(provider).toBeInstanceOf(OpenAiProvider)

    // Turn 1 downgrades service_tier after 1 HTTP 400 and succeeds.
    await provider.plan({ sessionId: 's1', turnId: 't1', prompt: 'hi', signal: new AbortController().signal })
    expect(sentBodies).toHaveLength(2)
    expect(sentBodies[0]?.['service_tier']).toBe('priority')
    expect(sentBodies[1]?.['service_tier']).toBeUndefined()

    // Turn 2 skips service_tier from the start — zero extra 400 round-trips!
    await provider.plan({ sessionId: 's1', turnId: 't2', prompt: 'hi 2', signal: new AbortController().signal })
    expect(sentBodies).toHaveLength(3)
    expect(sentBodies[2]?.['service_tier']).toBeUndefined()

    // Streaming `response.incomplete` with truncated JSON throws a clear truncation error instead of "Empty OpenAI response".
    const truncatedProvider = new OpenAiProvider({
      apiKey: 'sk-test',
      model: 'gpt-5-mini',
      fetchImpl: (async () =>
        sseRes([
          { type: 'response.output_text.delta', delta: '{"actions":[{"type":"click"' },
          {
            type: 'response.incomplete',
            response: { status: 'incomplete', output_text: '{"actions":[{"type":"click"' }
          }
        ])) as unknown as typeof fetch
    })
    await expect(
      truncatedProvider.plan({
        sessionId: 's1',
        turnId: 't3',
        prompt: 'hi',
        signal: new AbortController().signal,
        onText: () => undefined
      })
    ).rejects.toThrow(/truncated \(incomplete\)/i)
  })

  it('caches 400 fallbacks in AnthropicProvider, GeminiProvider, and OpenAICompatibleProvider (including simultaneous stream_options + response_format rejection)', async () => {
    // 1. Anthropic caches output_config rejection across turns.
    const anthBodies: Array<Record<string, unknown>> = []
    const anth = new AnthropicProvider({
      apiKey: 'sk-ant-test',
      model: 'claude-sonnet-4-6',
      fetchImpl: (async (_u: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
        anthBodies.push(body)
        if (body['output_config']) {
          return jsonRes({ error: { message: 'output_config: Extra inputs are not permitted' } }, 400)
        }
        return jsonRes({ content: [{ type: 'text', text: '{"actions":[{"type":"done"}]}' }] })
      }) as unknown as typeof fetch
    })
    await anth.plan({ sessionId: 's1', turnId: 't1', prompt: 'a', signal: new AbortController().signal })
    await anth.plan({ sessionId: 's1', turnId: 't2', prompt: 'b', signal: new AbortController().signal })
    expect(anthBodies).toHaveLength(3)
    expect(anthBodies[0]?.['output_config']).toBeDefined()
    expect(anthBodies[2]?.['output_config']).toBeUndefined()

    // 2. Gemini caches thinkingConfig downgrade across turns.
    const gemBodies: Array<Record<string, unknown>> = []
    const gem = new GeminiProvider({
      apiKey: 'AIza-test',
      model: 'gemini-3.5-flash-lite',
      fetchImpl: (async (_u: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
        gemBodies.push(body)
        const tc = (body['generationConfig'] as Record<string, unknown> | undefined)?.['thinkingConfig'] as
          | Record<string, unknown>
          | undefined
        if (tc?.['thinkingLevel']) {
          return jsonRes({ error: { message: 'thinkingLevel is unsupported' } }, 400)
        }
        return jsonRes({
          candidates: [{ content: { parts: [{ text: '{"actions":[{"type":"done"}]}' }] } }]
        })
      }) as unknown as typeof fetch
    })
    await gem.plan({ sessionId: 's1', turnId: 't1', prompt: 'a', signal: new AbortController().signal })
    await gem.plan({ sessionId: 's1', turnId: 't2', prompt: 'b', signal: new AbortController().signal })
    expect(gemBodies).toHaveLength(3)
    const gemGen = gemBodies[2]!['generationConfig'] as Record<string, unknown>
    const gemThinking = gemGen['thinkingConfig'] as Record<string, unknown>
    expect(gemThinking['thinkingBudget']).toBe(0)

    // 3. OpenAICompatible strips BOTH stream_options and response_format and caches both downgrades!
    const compatBodies: Array<Record<string, unknown>> = []
    const compat = new OpenAICompatibleProvider({
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'test-key',
      model: 'custom-vlm',
      fetchImpl: (async (_u: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
        compatBodies.push(body)
        if (body['stream_options']) {
          return jsonRes({ error: { message: 'Unsupported parameter: stream_options' } }, 400)
        }
        if (body['response_format']) {
          return jsonRes({ error: { message: 'Unsupported parameter: response_format json_object' } }, 400)
        }
        return jsonRes({
          choices: [{ message: { content: '{"actions":[{"type":"done"}]}' } }]
        })
      }) as unknown as typeof fetch
    })
    await compat.plan({
      sessionId: 's1',
      turnId: 't1',
      prompt: 'a',
      signal: new AbortController().signal,
      onText: () => undefined
    })
    await compat.plan({
      sessionId: 's1',
      turnId: 't2',
      prompt: 'b',
      signal: new AbortController().signal,
      onText: () => undefined
    })
    // Turn 1: 3 requests (initial -> strip stream_options -> strip response_format). Turn 2: 1 request!
    expect(compatBodies).toHaveLength(4)
    expect(compatBodies[3]?.['stream_options']).toBeUndefined()
    expect(compatBodies[3]?.['response_format']).toBeUndefined()
  })

  it('skips duplicate unchanged screenshots on turns 2..N of resident Codex and Claude CLI threads', async () => {
    // 1. CodexAppServerClient
    const codexWrites: Array<Record<string, unknown>> = []
    let lineHandler: ((line: string) => void) | undefined
    let threads = 0
    const fakeCodexChild: AcpChild = {
      write(line: string) {
        const msg = JSON.parse(line) as { id?: number; method?: string; params?: Record<string, unknown> }
        codexWrites.push(msg as Record<string, unknown>)
        if (msg.method === 'initialize') {
          queueMicrotask(() => lineHandler?.(JSON.stringify({ id: msg.id, result: {} })))
        } else if (msg.method === 'thread/start') {
          // Each thread its own id, as Codex gives (primed spares open beside the steps).
          const id = `th-${++threads}`
          queueMicrotask(() => lineHandler?.(JSON.stringify({ id: msg.id, result: { thread: { id } } })))
        } else if (msg.method === 'turn/start') {
          const threadId = String(msg.params?.['threadId'] ?? 'th-1')
          queueMicrotask(() => {
            lineHandler?.(JSON.stringify({ id: msg.id, result: { turn: { id: 'tu-1' } } }))
            lineHandler?.(
              JSON.stringify({
                method: 'item/agentMessage/delta',
                params: { threadId, delta: '{"actions":[{"type":"done"}]}' }
              })
            )
            lineHandler?.(
              JSON.stringify({
                method: 'turn/completed',
                params: { threadId, turn: { id: 'tu-1', status: 'completed' } }
              })
            )
          })
        }
      },
      onLine(cb) {
        lineHandler = cb
      },
      onExit() {
        return
      },
      kill() {
        return
      }
    }
    const codex = new CodexAppServerClient({
      spawn: () => fakeCodexChild,
      cwd: '/tmp'
    })
    const frameA: FramePayload = { mimeType: 'image/jpeg', dataBase64: 'AAAABBBBCCCC', width: 100, height: 100 }
    const frameB: FramePayload = { mimeType: 'image/jpeg', dataBase64: 'DDDDYYYYZZZZ', width: 100, height: 100 }

    await codex.turn({
      text: 'SYS\n\nUSER 1',
      systemPrompt: 'SYS',
      userPrompt: 'USER 1',
      frame: frameA,
      outputSchema: {},
      signal: new AbortController().signal,
      timeoutMs: 5000
    })
    await codex.turn({
      text: 'SYS\n\nUSER 2',
      systemPrompt: 'SYS',
      userPrompt: 'USER 2',
      frame: frameA,
      outputSchema: {},
      signal: new AbortController().signal,
      timeoutMs: 5000
    })
    await codex.turn({
      text: 'SYS\n\nUSER 3',
      systemPrompt: 'SYS',
      userPrompt: 'USER 3',
      frame: frameB,
      outputSchema: {},
      signal: new AbortController().signal,
      timeoutMs: 5000
    })
    codex.close()

    const turnStarts = codexWrites.filter((m) => {
      if (m['method'] !== 'turn/start') return false
      const input = (m['params'] as { input: Array<{ text?: string }> }).input
      return !input.some((item) => item.text?.startsWith('Reply'))
    })
    expect(turnStarts).toHaveLength(3)
    expect(turnStarts.map((m) => (m['params'] as { threadId: string }).threadId)).toEqual(['th-1', 'th-1', 'th-1'])
    const items0 = (turnStarts[0]!['params'] as { input: Array<{ type: string; text?: string }> }).input
    const items1 = (turnStarts[1]!['params'] as { input: Array<{ type: string; text?: string }> }).input
    const items2 = (turnStarts[2]!['params'] as { input: Array<{ type: string; text?: string }> }).input
    expect(items0.some((i) => i.type === 'image')).toBe(true)
    expect(items1.some((i) => i.type === 'image')).toBe(false)
    expect(items1.find((i) => i.type === 'text')?.text).toContain('unchanged')
    expect(items2.some((i) => i.type === 'image')).toBe(true)

    // 2. ClaudeResidentClient
    const claudeLines: string[] = []
    let claudeOnLine: ((line: string) => void) | undefined
    const fakeClaudeChild: AcpChild = {
      write(line: string) {
        claudeLines.push(line.trim())
        queueMicrotask(() => {
          claudeOnLine?.(JSON.stringify({ type: 'result', structured_output: { actions: [{ type: 'done' }] } }))
        })
      },
      onLine(cb) {
        claudeOnLine = cb
      },
      onExit() {
        return
      },
      kill() {
        return
      }
    }
    const claude = new ClaudeResidentClient({
      spawn: () => fakeClaudeChild,
      primerLine: (t) => t
    })
    await claude.step({
      line: 'FULL_WITH_IMAGE',
      compactLine: 'COMPACT_WITH_IMAGE',
      compactNoImageLine: 'COMPACT_NO_IMAGE',
      frameHash: 'hash-1',
      systemPrompt: 'SYS',
      signal: new AbortController().signal,
      timeoutMs: 5000
    })
    await claude.step({
      line: 'FULL_WITH_IMAGE_2',
      compactLine: 'COMPACT_WITH_IMAGE_2',
      compactNoImageLine: 'COMPACT_NO_IMAGE_2',
      frameHash: 'hash-1',
      systemPrompt: 'SYS',
      signal: new AbortController().signal,
      timeoutMs: 5000
    })
    await claude.step({
      line: 'FULL_WITH_IMAGE_3',
      compactLine: 'COMPACT_WITH_IMAGE_3',
      compactNoImageLine: 'COMPACT_NO_IMAGE_3',
      frameHash: 'hash-2',
      systemPrompt: 'SYS',
      signal: new AbortController().signal,
      timeoutMs: 5000
    })
    claude.close()
    expect(claudeLines).toEqual(['FULL_WITH_IMAGE', 'COMPACT_NO_IMAGE_2', 'COMPACT_WITH_IMAGE_3'])
  })

  it('keeps orchestrator history at turn granularity so multi-step runs do not duplicate stepLedger or evict prior user turns', async () => {
    let clock = 10_000
    let step = 0
    const seenHistoryCounts: number[] = []
    const seenPrompts: string[] = []
    const provider: Provider = {
      descriptor: {
        id: 'scripted',
        label: 'Scripted',
        kind: 'turn',
        transport: 'http',
        description: 'test',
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
      },
      async plan(req: ProviderRequest): Promise<ProviderResponse> {
        step += 1
        seenHistoryCounts.push(req.history?.length ?? 0)
        seenPrompts.push(req.prompt)
        if (step === 1) return { providerId: 'scripted', actions: [{ type: 'done', summary: 'Opened Safari' }] }
        if (step === 2) return { providerId: 'scripted', actions: [{ type: 'key', keys: ['tab'] }] }
        if (step === 3) return { providerId: 'scripted', actions: [{ type: 'key', keys: ['tab'] }] }
        return { providerId: 'scripted', actions: [{ type: 'done', summary: 'Reached field' }] }
      }
    }

    const driver: InputDriver = {
      id: 'fake',
      execute: async () => {
        clock += 20
        return { ok: true }
      },
      releaseKeys: async () => undefined
    }
    const settings: FreediveSettings = {
      ...DEFAULT_SETTINGS,
      providerId: 'scripted',
      mode: 'drive',
      approvalMode: 'full-access',
      actionSpeed: 'fast',
      localCommands: false,
      ttsEnabled: false
    }
    const orchestrator = new Orchestrator({
      platform: { driver, activeApp: () => ({ name: 'Safari' }) },
      frames: {
        snapshot: async (): Promise<ObservedFrame> => ({
          mimeType: 'image/jpeg',
          dataBase64: `F-${clock}`,
          width: 1280,
          height: 800,
          display: DISPLAY,
          capturedAt: clock
        }),
        diffFrames: async (a, b) =>
          a.capturedAt === b.capturedAt ? { score: 0, changedRatio: 0 } : { score: 20, changedRatio: 0.2 }
      },
      getProvider: () => provider,
      settings: () => settings,
      emit: () => undefined,
      now: () => clock,
      sleep: async () => {
        clock += 5
      },
      maxSteps: 5
    })

    // Turn 1: single step -> adds 2 history entries (user + assistant).
    await orchestrator.sendText('check safari')
    // Turn 2: 3 internal steps -> history stays at 2 entries during Steps 2 & 3 (no "Continue:" duplication!)
    // and ends at 4 entries (Turn 1 preserved!).
    await orchestrator.sendText('tab twice to reach field')

    expect(seenHistoryCounts).toEqual([0, 2, 2, 2])
    expect(seenPrompts[2]).not.toContain('Continue: tab twice')
    expect(seenPrompts[3]).toContain('check safari')
  })
})
