import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import { extractJsonPayload } from '../../src/main/core/plan-json'
import {
  Orchestrator,
  type FrameSource,
  type InputDriver,
  type ObservedFrame
} from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import {
  buildGeminiRequest,
  GEMINI_DESCRIPTOR,
  parseGeminiResponse
} from '../../src/main/providers/turn/gemini'
import {
  buildOpenAIResponsesRequest,
  parseOpenAIResponsesResponse
} from '../../src/main/providers/turn/openai'
import { buildChatCompletionsRequest } from '../../src/main/providers/turn/openai-compatible'

const DISPLAY = {
  id: 1,
  name: 'Display 1',
  bounds: { x: 0, y: 0, width: 1280, height: 800 },
  workArea: { x: 0, y: 0, width: 1280, height: 800 },
  scaleFactor: 2,
  primary: true
}

function makeFrame(tag: string, at: number): ObservedFrame {
  return {
    mimeType: 'image/jpeg',
    dataBase64: Buffer.from(tag).toString('base64'),
    width: 1280,
    height: 800,
    display: DISPLAY,
    capturedAt: at
  }
}

describe('Loop 1 runtime & provider fixes', () => {
  it('runs a multi-step autonomous observe -> act -> re-observe loop until done', async () => {
    const events: EngineEvent[] = []
    const executed: Action[] = []
    let frameTag = 'STEP-0'
    let invalidateCount = 0
    let step = 0

    const driver: InputDriver = {
      id: 'fake-drive',
      async execute(action) {
        executed.push(action)
        frameTag = `STEP-${executed.length}`
        return { ok: true }
      },
      async releaseKeys() {
        return
      }
    }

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
      async plan(_req: ProviderRequest): Promise<ProviderResponse> {
        step += 1
        if (step === 1) {
          return {
            providerId: 'scripted',
            actions: [
              { type: 'annotate', annotation: { kind: 'circle', x: 100, y: 200, radius: 30 } },
              { type: 'click', x: 100, y: 200 }
            ]
          }
        }
        if (step === 2) {
          return {
            providerId: 'scripted',
            actions: [
              { type: 'say', text: 'Typing now' },
              { type: 'type', text: 'hello' }
            ]
          }
        }
        return {
          providerId: 'scripted',
          actions: [{ type: 'done', summary: 'All steps finished' }]
        }
      }
    }

    const frames: FrameSource = {
      async snapshot() {
        return makeFrame(frameTag, Date.now())
      },
      invalidate() {
        invalidateCount += 1
      },
      async diffFrames(before, after) {
        return before.dataBase64 === after.dataBase64
          ? { score: 0, changedRatio: 0 }
          : { score: 12, changedRatio: 0.25 }
      }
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
      platform: { driver },
      frames,
      getProvider: () => provider,
      settings: () => settings,
      emit: (e) => events.push(e),
      sleep: async () => undefined,
      maxSteps: 5
    })

    await orchestrator.sendText('click and type hello')

    expect(step).toBe(3)
    expect(invalidateCount).toBe(2)
    expect(events.some((e) => e.type === 'annotation' && e.annotation.kind === 'circle')).toBe(true)
    expect(events.some((e) => e.type === 'transcript' && e.role === 'assistant' && e.text === 'Typing now')).toBe(true)
    const done = events.find((e) => e.type === 'session.done')
    expect(done && done.type === 'session.done' && done.summary).toBe('All steps finished')
    expect(orchestrator.currentPhase).toBe('done')

    // Voice must re-enter listening cleanly from 'done'.
    orchestrator.setListening(true)
    expect(orchestrator.currentPhase).toBe('listening')
  })

  it('builds OpenAI strict JSON Schema without oneOf and strips nulls', () => {
    const body = buildOpenAIResponsesRequest({ model: 'gpt-5-mini', prompt: 'test' })
    const serialized = JSON.stringify(body)
    expect(serialized).not.toContain('"oneOf"')
    expect(body['reasoning']).toEqual({ effort: 'low' })
    const parsed = parseOpenAIResponsesResponse({
      output_text: JSON.stringify({ say: null, actions: [{ type: 'done', summary: null }] })
    })
    expect(JSON.parse(parsed.text)).toEqual({ actions: [{ type: 'done' }] })
  })

  it('filters Gemini thought parts and attaches thinkingConfig', () => {
    const req4 = buildGeminiRequest({ model: 'gemini-4-neon', prompt: 'hi' })
    expect((req4['generationConfig'] as Record<string, unknown>)['thinkingConfig']).toEqual({
      thinkingLevel: 'low'
    })
    // Gemini 3.0–3.7 Flash (default gemini-3.5-flash-lite) uses thinkingLevel 'minimal' for lowest latency (Freefall).
    const reqDefault = buildGeminiRequest({ model: GEMINI_DESCRIPTOR.defaultModel, prompt: 'hi' })
    expect((reqDefault['generationConfig'] as Record<string, unknown>)['thinkingConfig']).toEqual({
      thinkingLevel: 'minimal'
    })
    const parsed = parseGeminiResponse({
      candidates: [
        {
          content: {
            parts: [
              { text: 'internal reasoning { not json', thought: true },
              { text: '{"actions":[{"type":"done"}]}' }
            ]
          }
        }
      ]
    })
    expect(parsed.text).toBe('{"actions":[{"type":"done"}]}')
  })

  it('omits response_format on local endpoints and sets think:false for Ollama', () => {
    const ollama = buildChatCompletionsRequest({
      model: 'qwen3.5:4b',
      prompt: 'hi',
      baseUrl: 'http://127.0.0.1:11434/v1'
    })
    expect(ollama['response_format']).toBeUndefined()
    expect(ollama['think']).toBe(false)
  })

  it('extracts action plan JSON even when earlier prose contains braces', () => {
    const raw = 'Thinking about {target} first. Here is the plan: {"actions":[{"type":"done","summary":"ok"}]}'
    expect(extractJsonPayload(raw)).toEqual({ actions: [{ type: 'done', summary: 'ok' }] })
  })
})
