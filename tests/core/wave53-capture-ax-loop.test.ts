import { describe, expect, it, vi } from 'vitest'
import type { DisplaySnapshot } from '@shared/bridge'
import type { Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import { CaptureController, type CaptureImage } from '../../src/main/capture/capture-controller'
import type { ScreenElement } from '../../src/main/core/element-table'
import {
  Orchestrator,
  type FrameSource,
  type InputDriver,
  type ObservedFrame
} from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

const DISPLAY: DisplaySnapshot = {
  id: 1,
  name: 'Main',
  bounds: { x: 0, y: 0, width: 1280, height: 800 },
  workArea: { x: 0, y: 0, width: 1280, height: 800 },
  scaleFactor: 2,
  primary: true
}

function makeFakeImage(
  width: number,
  height: number,
  fillByte: number,
  jpegSpy?: (w: number, h: number, q: number) => void
): CaptureImage {
  const makeBuf = (w: number, h: number): Buffer => Buffer.alloc(w * h * 4, fillByte)
  const build = (w: number, h: number): CaptureImage & { toDataURL(): string } => ({
    isEmpty: () => false,
    getSize: () => ({ width: w, height: h }),
    toBitmap: () => makeBuf(w, h),
    resize: ({ width: rw, height: rh }) => build(rw, rh),
    crop: ({ width: cw, height: ch }) => build(cw, ch),
    toDataURL: () => `data:image/png;base64,${w}x${h}`,
    toJPEG: (q: number) => {
      jpegSpy?.(w, h, q)
      return Buffer.from(`JPEG-${w}x${h}-${fillByte}`)
    }
  })
  return build(width, height)
}

function makeTurnProvider(planFn: (req: ProviderRequest) => Promise<ProviderResponse>): Provider {
  return {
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
    plan: planFn
  }
}

describe('TASK-53 Wave 4: Capture diffOnly, Retina cropRegion, negative control-name cache, post-settle AX & toggle verify', () => {
  it('skips toJPEG on diffOnly snapshots, supports in-memory diffFrames + lazy encodeFrame, fixes age>=0 reuse, and crops from Retina original', async () => {
    let clock = 5000
    const jpegSpy = vi.fn()
    let fill = 40
    const controller = new CaptureController({
      maxEdge: 1280,
      now: () => clock,
      backend: {
        getDisplays: () => [
          {
            id: 1,
            bounds: { x: 0, y: 0, width: 1280, height: 800 },
            workArea: { x: 0, y: 0, width: 1280, height: 800 },
            scaleFactor: 2
          }
        ],
        getPrimaryDisplay: () => ({
          id: 1,
          bounds: { x: 0, y: 0, width: 1280, height: 800 },
          workArea: { x: 0, y: 0, width: 1280, height: 800 },
          scaleFactor: 2
        }),
        getCursorPoint: () => ({ x: 100, y: 100 }),
        getSources: async () => [
          {
            id: 'screen:1:0',
            name: 'Screen 1',
            display_id: '1',
            // Retina 2560×1600 native image (downscaled to 1280×800 for frame, kept original for cropRegion)
            thumbnail: makeFakeImage(2560, 1600, fill, jpegSpy)
          }
        ]
      }
    })

    // diffOnly snapshot skips JPEG encoding completely.
    const a = await controller.snapshot({ fresh: true, diffOnly: true })
    expect(a).not.toBeNull()
    expect(a?.dataBase64).toBe('')
    expect(jpegSpy).toHaveBeenCalledTimes(0)

    // Second diffOnly frame with different pixels compares cleanly via cached bitmaps (still 0 JPEG calls!).
    fill = 200
    const b = await controller.snapshot({ fresh: true, diffOnly: true })
    expect(b?.dataBase64).toBe('')
    const diff = await controller.diffFrames(a!, b!, { x: 500, y: 500 })
    expect(diff).not.toBeNull()
    expect(diff!.score).toBeGreaterThan(50)
    expect(jpegSpy).toHaveBeenCalledTimes(0)

    // Lazy encodeFrame encodes once and updates pendingFrame so age === 0 reuse succeeds!
    const encoded = controller.encodeFrame(b!)
    expect(encoded.dataBase64.length).toBeGreaterThan(0)
    expect(jpegSpy).toHaveBeenCalledTimes(1)
    const sameMs = await controller.snapshot({ reuseWithinMs: 200 })
    expect(sameMs).toBe(encoded)
    expect(jpegSpy).toHaveBeenCalledTimes(1)

    // cropRegion crops from native Retina original (2560×1600) and upscales small crops cleanly up to 960px.
    const cropped = await controller.cropRegion(encoded, { x: 100, y: 100, width: 100, height: 100 })
    expect(cropped).not.toBeNull()
    // 10% of 2560×1600 is 256×160, enlarged to 960 (four times at most), instead of 128×80 from the downscaled 1280×800.
    expect(cropped!.width).toBe(960)
    expect(cropped!.height).toBe(600)

    // The approval card's strip comes from the same original, twice as fine as the frame, with the place it will press.
    expect(await controller.cropPreview({ type: 'click', x: 500, y: 500 })).toEqual({ dataUrl: 'data:image/png;base64,960x264', width: 960, height: 264, at: { x: 0.5, y: 0.5 } })
    const corner = await controller.cropPreview({ type: 'click', x: 10, y: 990 })
    expect(corner!.at!.x).toBeCloseTo(25.6 / 960)
    expect(corner!.at!.y).toBeCloseTo(1 - 16 / 264)
    expect(await controller.cropPreview({ type: 'key', keys: ['enter'] })).toBeNull()
  })

  it('caches negative controlNames lookups, reuses Step 0 wordPick AX, refreshes AX after settle on Step N+1, and reuses fast post-check frames', async () => {
    let clock = 10_000
    const order: string[] = []
    let axStep = 0
    const controlNames = vi.fn().mockResolvedValue([])
    const refreshElements = vi.fn(async (): Promise<ScreenElement[]> => {
      order.push(`ax-${axStep}`)
      return axStep === 0
        ? [{ role: 'Button', label: 'Next', x: 500, y: 500 }]
        : [{ role: 'Button', label: 'Confirm', x: 600, y: 600 }]
    })

    let snapSeq = 0
    const snapshotSpy = vi.fn(async (opts?: { fresh?: boolean; diffOnly?: boolean }): Promise<ObservedFrame> => {
      snapSeq += 1
      order.push(`snap-${snapSeq}${opts?.diffOnly ? ':diff' : ''}`)
      return {
        mimeType: 'image/jpeg',
        dataBase64: opts?.diffOnly ? '' : `FRAME-${snapSeq}`,
        width: 1280,
        height: 800,
        display: DISPLAY,
        capturedAt: clock
      }
    })
    const encodeFrame = vi.fn((frame: ObservedFrame): ObservedFrame => ({
      ...frame,
      dataBase64: frame.dataBase64 || `ENCODED-${snapSeq}`
    }))

    let step = 0
    const provider = makeTurnProvider(async (req) => {
      step += 1
      if (step === 1) {
        expect(req.frame?.dataBase64).toBeTruthy()
        return { providerId: 'scripted', actions: [{ type: 'click', x: 500, y: 500 }] }
      }
      if (step === 2) {
        // Step 2 must see post-settle AX ("Confirm"), not Step 1 ("Next").
        expect(req.prompt).toContain('Confirm')
        expect(req.frame?.dataBase64).toBeTruthy()
        return { providerId: 'scripted', actions: [{ type: 'key', keys: ['enter'] }] }
      }
      // Step 3 reuses verified fast post-check frame from Step 2!
      expect(req.frame?.dataBase64).toBeTruthy()
      return { providerId: 'scripted', actions: [{ type: 'done', summary: 'Finished' }] }
    })

    const driver: InputDriver = {
      id: 'fake',
      execute: async () => {
        axStep += 1
        clock += 20
        return { ok: true }
      },
      releaseKeys: async () => undefined
    }

    const frames: FrameSource = {
      snapshot: snapshotSpy,
      encodeFrame,
      invalidate: () => undefined,
      diffFrames: async (a, b) =>
        a === b || a.capturedAt === b.capturedAt
          ? { score: 0, changedRatio: 0 }
          : { score: 20, changedRatio: 0.3 }
    }

    const settings: FreediveSettings = {
      ...DEFAULT_SETTINGS,
      providerId: 'scripted',
      mode: 'drive',
      approvalMode: 'full-access',
      actionSpeed: 'fast',
      localCommands: true,
      ttsEnabled: false
    }

    const orchestrator = new Orchestrator({
      platform: {
        driver,
        activeApp: () => ({ name: 'Safari' }),
        refreshElements,
        visibleElements: () =>
          axStep === 0
            ? [{ role: 'Button', label: 'Next', x: 500, y: 500 }]
            : [{ role: 'Button', label: 'Confirm', x: 600, y: 600 }]
      },
      frames,
      controlNames,
      getProvider: () => provider,
      settings: () => settings,
      emit: () => undefined,
      now: () => clock,
      sleep: async () => {
        clock += 5
      },
      maxSteps: 5
    })

    // "마이크 눌러줘" triggers clickByLabels -> controlNames (miss, cached negative!) -> wordPick -> cache hit (NOT called twice!) -> Step 0 reuses AX!
    await orchestrator.sendText('마이크 눌러줘')

    // controlNames must only be called ONCE (not twice across clickByLabels + wordPick).
    expect(controlNames).toHaveBeenCalledTimes(1)
    // On Step 2 (after click), settledSnapshot ran BEFORE ax-1 refresh.
    const axAfterClick = order.indexOf('ax-1')
    expect(axAfterClick).toBeGreaterThan(0)
    expect(order[axAfterClick - 1]).toMatch(/^snap-/)
    expect(step).toBe(3)
    // Step 3 reused the verified Step 2 post-check frame via encodeFrame without calling settledSnapshot.
    expect(encodeFrame).toHaveBeenCalled()
  })

  it('verifies toggle clicks semantically via AX on/off state flip even when pixel diff is zero', async () => {
    let toggleOn = false
    let clock = 10_000
    const driver: InputDriver = {
      id: 'fake',
      execute: async () => {
        toggleOn = true
        return { ok: true }
      },
      releaseKeys: async () => undefined
    }

    const makeElements = (): ScreenElement[] => [
      { role: 'Switch', label: 'Dark Mode', x: 500, y: 500, axHandle: '1:0', on: toggleOn }
    ]

    let fullPlanCalls = 0
    const provider = makeTurnProvider(async (req) => {
      if (req.turnId.endsWith('-pick')) {
        return { providerId: 'scripted', actions: [] }
      }
      fullPlanCalls += 1
      return {
        providerId: 'scripted',
        actions: [
          { type: 'click', element: 1, x: 500, y: 500, label: 'Dark Mode' },
          { type: 'done', summary: 'Dark Mode enabled' }
        ]
      }
    })

    const settings: FreediveSettings = {
      ...DEFAULT_SETTINGS,
      providerId: 'scripted',
      mode: 'drive',
      approvalMode: 'full-access',
      actionSpeed: 'fast',
      localCommands: false,
      ttsEnabled: false
    }

    const events: Array<{ type: string; verification?: string }> = []
    const orchestrator = new Orchestrator({
      platform: {
        driver,
        activeApp: () => ({ name: 'System Settings' }),
        refreshElements: async () => makeElements(),
        visibleElements: () => makeElements()
      },
      frames: {
        snapshot: async () => ({
          mimeType: 'image/jpeg',
          dataBase64: 'SAME',
          width: 1280,
          height: 800,
          display: DISPLAY,
          capturedAt: clock
        }),
        // Zero pixel change! Semantic AX toggle flip must still verify the click in 1 step.
        diffFrames: async () => ({ score: 0, changedRatio: 0 })
      },
      getProvider: () => provider,
      settings: () => settings,
      emit: (e) => events.push(e as { type: string; verification?: string }),
      now: () => clock,
      sleep: async () => {
        clock += 5
      },
      maxSteps: 3
    })

    await orchestrator.sendText('turn on dark mode')
    expect(fullPlanCalls).toBe(1)
    const done = events.find((e) => e.type === 'session.done')
    expect(done?.verification).toBe('verified')
  })
})
