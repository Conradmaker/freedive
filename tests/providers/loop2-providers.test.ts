import { describe, expect, it, vi } from 'vitest'
import type { RealtimeEvent, RealtimeProvider, RealtimeSession } from '@shared/provider'
import { postJson } from '../../src/main/providers/http'
import { detectLocalServers, visionFirst } from '../../src/main/providers/local-detect'
import {
  buildSessionUpdate,
  parseRealtimeServerEvent
} from '../../src/main/providers/realtime/openai-realtime'
import { RealtimeResidentSession } from '../../src/main/providers/realtime/resident-session'
import { checkProviderStatusV2 } from '../../src/main/providers/registry'
import { OPENAI_REALTIME_DESCRIPTOR } from '@shared/provider-descriptors'

describe('Loop 2 provider & realtime upgrades', () => {
  it('retries HTTP 429 and 503 with backoff and succeeds', async () => {
    let attempts = 0
    const fetchImpl = vi.fn(async () => {
      attempts += 1
      if (attempts < 3) {
        return new Response(JSON.stringify({ error: { message: 'rate limit' } }), {
          status: attempts === 1 ? 429 : 503,
          headers: { 'content-type': 'application/json' }
        })
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as unknown as typeof fetch

    const res = await postJson('https://example.com/v1', {}, { hello: 1 }, {
      fetchImpl,
      maxRetries: 2,
      retryBaseDelayMs: 10
    })
    expect(res.ok).toBe(true)
    expect(attempts).toBe(3)
  })

  it('does not retry HTTP 400 client errors', async () => {
    let attempts = 0
    const fetchImpl = vi.fn(async () => {
      attempts += 1
      return new Response(JSON.stringify({ error: { message: 'bad request' } }), { status: 400 })
    }) as unknown as typeof fetch

    await expect(
      postJson('https://example.com/v1', {}, {}, { fetchImpl, maxRetries: 2, retryBaseDelayMs: 10 })
    ).rejects.toThrow(/HTTP 400/)
    expect(attempts).toBe(1)
  })

  it('parses GA output_audio and output_audio_transcript events and uses strict act schema', () => {
    expect(
      parseRealtimeServerEvent(JSON.stringify({ type: 'response.output_audio.delta', delta: 'AQID' }))
    ).toEqual([{ type: 'speech', audioBase64: 'AQID', sampleRate: 24000 }])
    expect(
      parseRealtimeServerEvent(JSON.stringify({ type: 'response.output_audio.done' }))
    ).toEqual([{ type: 'speech.done' }])
    expect(
      parseRealtimeServerEvent(
        JSON.stringify({ type: 'response.output_audio_transcript.done', transcript: 'Done' })
      )
    ).toEqual([{ type: 'transcript', role: 'assistant', text: 'Done', final: true }])

    const update = buildSessionUpdate('test')
    expect(JSON.stringify(update)).not.toContain('"oneOf"')
  })

  it('settles resident requestActions immediately on text-only response.done and keeps socket alive after turn abort', async () => {
    let emitServer!: (event: RealtimeEvent) => void
    let connectSignal!: AbortSignal
    let closed = false

    const provider: RealtimeProvider = {
      descriptor: OPENAI_REALTIME_DESCRIPTOR,
      async connect(options): Promise<RealtimeSession> {
        emitServer = options.onEvent
        connectSignal = options.signal
        return {
          sendAudio: () => undefined,
          sendFrame: () => undefined,
          interrupt: () => undefined,
          sendText: () => {
            queueMicrotask(() => {
              emitServer({ type: 'status', status: 'response_started' })
              emitServer({ type: 'transcript', role: 'assistant', text: 'Here is your answer.', final: true })
              emitServer({ type: 'status', status: 'idle' })
            })
          },
          close: async () => {
            closed = true
          }
        }
      }
    }

    const turn1Abort = new AbortController()
    const resident = new RealtimeResidentSession(provider, {
      sessionId: 's1',
      onEvent: () => undefined
    })
    await resident.connect(turn1Abort.signal)
    // Aborting turn 1 after handshake must NOT abort the session-scoped socket signal.
    turn1Abort.abort()
    expect(connectSignal.aborted).toBe(false)
    expect(closed).toBe(false)

    const result = await resident.requestActions('what is on screen?', { timeoutMs: 2000 })
    expect(result).toEqual({ actions: [], say: 'Here is your answer.' })
  })

  it('filters out text-only models from OpenRouter /models responses', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: [
            { id: 'meta/text-only', architecture: { input_modalities: ['text'] } },
            { id: 'google/gemini-4-neon', architecture: { input_modalities: ['text', 'image'] } }
          ]
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    ) as unknown as typeof fetch

    const status = await checkProviderStatusV2('openai-compatible', {
      config: { providerId: 'openai-compatible', baseUrl: 'https://openrouter.ai/api/v1' },
      apiKey: 'sk-or-test',
      fetchImpl
    })
    expect(status.health).toBe('ready')
    expect(status.models?.map((m) => m.id)).toEqual(['google/gemini-4-neon'])
    expect(status.models?.[0]?.vision).toBe(true)
  })

  it('knows the vision models localdive tested by RAM, and leaves text models after them', () => {
    const seen = ['qwen3.5:0.8b', 'lfm3-vl:2b', 'ministral-3:8b', 'mistral-small3.2:24b', 'qwen3.6:27b', 'molmoweb2:4b', 'ahmadwaqar/holo-3.1:0.8b-q4', 'bonsai-2:4b', 'mimo-v2.6:9b', 'muse-glimmer:30b', 'mertkayacs/deixis-0.8b:q4_k_m']
    expect(visionFirst(['qwen3:8b', 'gpt-oss:20b', ...seen])).toEqual([...seen, 'qwen3:8b', 'gpt-oss:20b'])
  })

  it('lists local vision models first so the default pick can see the screen', () => {
    expect(visionFirst(['llama3.1:8b', 'qwen3-vl:2b-instruct', 'mistral', 'llava:7b', 'gemma3:4b'])).toEqual([
      'qwen3-vl:2b-instruct',
      'llava:7b',
      'gemma3:4b',
      'llama3.1:8b',
      'mistral'
    ])
  })

  it('auto-detects running loopback local servers (Ollama/LM Studio)', async () => {
    const fetchImpl = vi.fn(async (url: string | URL) => {
      if (String(url).includes('11434')) {
        return new Response(JSON.stringify({ data: [{ id: 'qwen3.5:4b' }] }), { status: 200 })
      }
      throw new Error('ECONNREFUSED')
    }) as unknown as typeof fetch

    const servers = await detectLocalServers({ fetchImpl, timeoutMs: 200 })
    expect(servers).toEqual([
      {
        id: 'ollama',
        label: 'Ollama',
        baseUrl: 'http://127.0.0.1:11434/v1',
        models: ['qwen3.5:4b']
      }
    ])
  })
})
