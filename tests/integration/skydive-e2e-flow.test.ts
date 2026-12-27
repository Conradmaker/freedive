import { describe, expect, it, vi } from 'vitest'
import type { EngineEvent } from '../../src/shared/events'
import type { Provider, ProviderRequest, ProviderResponse } from '../../src/shared/provider'
import { Orchestrator, type ObservedFrame } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

const DISPLAY = {
  id: 1,
  label: 'Main',
  bounds: { x: 0, y: 0, width: 1280, height: 800 },
  workArea: { x: 0, y: 0, width: 1280, height: 800 },
  scaleFactor: 2,
  primary: true
}

function makeFrame(tag: string, at = 1000): ObservedFrame {
  return {
    mimeType: 'image/jpeg',
    dataBase64: Buffer.from(tag).toString('base64'),
    width: 1280,
    height: 800,
    display: DISPLAY,
    capturedAt: at
  }
}

describe('Wave 10 E2E: Full Skydive-grade multi-turn desktop flow', () => {
  it('runs deictic pointer click -> fast_path typing -> inspect zoom -> screen-free mode check -> parameterized workflow', async () => {
    const events: EngineEvent[] = []
    const requests: ProviderRequest[] = []
    const executed: string[] = []
    let snapCount = 0
    let turnPlanIndex = 0
    let focusedSearch = false
    const now = 2000

    const provider: Provider = {
      descriptor: {
        id: 'openai',
        label: 'Mock E2E',
        kind: 'turn',
        transport: 'offline',
        description: 'e2e',
        capabilities: {
          vision: true,
          voiceInput: false,
          voiceOutput: false,
          structuredOutput: true,
          streaming: false,
          tools: false,
          requiresApiKey: false,
          requiresCli: false
        }
      },
      async plan(req: ProviderRequest): Promise<ProviderResponse> {
        requests.push(req)
        // Skip quick-pick prompts (no frame) in this multi-turn script so main plans advance cleanly.
        if (!req.frame && !req.prompt.includes('지금 무슨 모드야')) {
          return { providerId: 'openai', actions: [] }
        }
        turnPlanIndex += 1
        switch (turnPlanIndex) {
          case 1:
            // Turn 1: click #1 under user's pointer ("이거 눌러줘")
            return {
              providerId: 'openai',
              actions: [{ type: 'click', x: 0, y: 0, element: 1 }, { type: 'done', summary: 'Focused search' }],
              usage: { inputTokens: 1000, outputTokens: 30, cachedInputTokens: 0 }
            }
          case 2:
            // Turn 2: type query directly into focused SearchField (fast_path in risky-only mode!)
            return {
              providerId: 'openai',
              actions: [{ type: 'type', text: 'freedive skydive parity' }, { type: 'done', summary: 'Typed search' }],
              usage: { inputTokens: 1000, outputTokens: 35, cachedInputTokens: 820 }
            }
          case 3:
            // Turn 3 Step 1: inspect tiny result region
            return {
              providerId: 'openai',
              actions: [{ type: 'inspect', x: 300, y: 300, width: 220, height: 140 }],
              usage: { inputTokens: 1100, outputTokens: 25, cachedInputTokens: 850 }
            }
          case 4:
            // Turn 3 Step 2: receives zoomed image -> triple-clicks line
            return {
              providerId: 'openai',
              actions: [{ type: 'triple-click', x: 380, y: 340, label: 'Result line' }, { type: 'done', summary: 'Selected line' }],
              usage: { inputTokens: 1050, outputTokens: 30, cachedInputTokens: 850 }
            }
          case 5:
            // Turn 4: screen-free conversational mode check ("지금 무슨 모드야?")
            return {
              providerId: 'openai',
              say: '현재 Drive 모드입니다.',
              actions: [{ type: 'done', summary: '현재 Drive 모드입니다.' }],
              usage: { inputTokens: 400, outputTokens: 15, cachedInputTokens: 350 }
            }
          default:
            // Turn 5: parameterized workflow execution
            return {
              providerId: 'openai',
              actions: [{ type: 'done', summary: 'Workflow finished' }],
              usage: { inputTokens: 900, outputTokens: 20, cachedInputTokens: 700 }
            }
        }
      }
    }

    const orchestrator = new Orchestrator({
      platform: {
        driver: {
          id: 'mock-e2e',
          execute: vi.fn().mockImplementation(async (action: { type: string }) => {
            executed.push(action.type)
            if (action.type === 'click') focusedSearch = true
            return { ok: true }
          }),
          releaseKeys: vi.fn().mockResolvedValue(undefined),
          // Pointer at (640, 200) on 1280x800 => normalized (500, 250) directly over Search!
          pointerPosition: () => ({ x: 640, y: 200 })
        },
        activeApp: () => ({ name: 'Safari', title: 'Search' }),
        focusedField: () =>
          focusedSearch
            ? { role: 'SearchField', label: 'Search', editable: true, secure: false }
            : null,
        visibleElements: () => [
          { role: 'SearchField', label: 'Search', x: 500, y: 250, width: 320, height: 40 },
          { role: 'Button', label: 'Settings', x: 920, y: 60, width: 80, height: 32 }
        ]
      },
      frames: {
        snapshot: vi.fn().mockImplementation(async () => {
          snapCount += 1
          return makeFrame(`snap-${snapCount}`, now)
        }),
        cropRegion: vi.fn().mockImplementation(async (frame: ObservedFrame) => ({
          ...frame,
          dataBase64: Buffer.from('ZOOMED_CROP').toString('base64')
        })),
        diffFrames: vi.fn().mockResolvedValue({
          score: 18,
          changedRatio: 0.12,
          changedBox: { x: 340, y: 230, width: 320, height: 44 }
        })
      },
      getProvider: () => provider,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        approvalMode: 'risky-only',
        providerId: 'openai',
        ttsEnabled: false,
        localCommands: true
      }),
      emit: (ev) => events.push(ev),
      now: () => now,
      sleep: async () => undefined,
      maxSteps: 4
    })

    // Turn 1: Deictic pointer reference grounded to #1 SearchField!
    await orchestrator.sendText('이거 눌러줘')
    const turn1FrameReq = requests.find((r) => Boolean(r.frame))
    expect(turn1FrameReq?.prompt).toContain('Element directly under user\'s pointer: #1 [SearchField] "Search"')
    expect(executed).toContain('click')

    // Turn 2: Typing into focused SearchField runs with ZERO approval prompts in risky-only mode!
    await orchestrator.sendText('put freedive skydive parity in there')
    expect(events.some((e) => e.type === 'approval.request')).toBe(false)
    expect(executed).toContain('type')

    // Turn 3: inspect zoom -> Step 2 receives zoomed frame -> triple-click verified!
    await orchestrator.sendText('zoom in and select that tiny result line')
    expect(requests.some((r) => r.frame?.dataBase64 === Buffer.from('ZOOMED_CROP').toString('base64'))).toBe(true)
    expect(executed).toContain('triple-click')

    // Turn 4: Screen-free conversational status query takes ZERO additional screen captures!
    const snapsBeforeStatus = snapCount
    await orchestrator.sendText('지금 무슨 모드야?')
    expect(snapCount).toBe(snapsBeforeStatus)

    // Turn 5: Save and run a parameterized workflow end-to-end!
    await orchestrator.sendText('save workflow triage: open Safari then inspect {{section}}')
    await orchestrator.sendText('run workflow triage with section=inbox')
    // TASK-54: "open Safari" runs on its own; the model gets the step it is needed for.
    expect(requests.at(-1)?.prompt).toContain('steps 1-1 are already done. Now do in order: 2. inspect inbox')

    // Egress tracked cached prompt tokens across the whole session!
    const summary = orchestrator.egressSummary
    expect(summary?.totalTokens).toBeGreaterThan(5000)
    expect(summary?.cachedInputTokens).toBeGreaterThan(3000)
  })
})
