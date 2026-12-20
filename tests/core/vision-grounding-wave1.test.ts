import { describe, expect, it, vi } from 'vitest'
import { ACTION_PLAN_JSON_SCHEMA } from '../../src/shared/action-schema'
import { ACTION_TYPES } from '../../src/shared/actions'
import type { ApprovalRequest, EngineEvent } from '../../src/shared/events'
import type { Provider, ProviderRequest } from '../../src/shared/provider'
import { needsHandApproval } from '../../src/main/audio/voice-approval'
import { validateActionPlan } from '../../src/main/core/action-validation'
import { partitionEarlyActions } from '../../src/main/core/early-start'
import { cleanAxLabel, findBySpatialHint, hitAt, type ScreenElement } from '../../src/main/core/element-table'
import { changedBoundingBox, diffGrayThumbs, type GrayThumb } from '../../src/main/core/frame-compare'
import { parseLocalCommand } from '../../src/main/core/local-commands'
import { Orchestrator, withTargetLabel, type ObservedFrame } from '../../src/main/core/orchestrator'
import { assessAction } from '../../src/main/core/risk'
import { evaluateAction, type PolicyContext } from '../../src/main/core/safety-policy'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { mapRawAxElements } from '../../src/main/platform/macos-ax'
import { GEMINI_PLAN_SCHEMA } from '../../src/main/providers/gemini-plan-schema'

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

function makePolicyCtx(overrides: Partial<PolicyContext> = {}): PolicyContext {
  return {
    approvalMode: 'risky-only',
    executionMode: 'drive',
    approved: new Set(),
    sessionApps: new Set(),
    sessionDomains: new Set(),
    secureFieldFocused: false,
    sensitiveTitle: false,
    promptInjectionGuard: true,
    ...overrides
  }
}

function makeApproval(action: ApprovalRequest['action'], risk: ApprovalRequest['risk']): ApprovalRequest {
  return {
    id: 'apr-1',
    sessionId: 'sess-1',
    turnId: 'turn-1',
    action,
    risk,
    reason: 'Confirm action',
    preview: ['Triple-click target'],
    scopes: ['once'],
    createdAt: 1000,
    expiresAt: 61000,
    countdownMs: 60000
  }
}

describe('Wave 1: Vision grounding, inspect zoom, triple-click & diff bbox', () => {
  it('registers inspect and triple-click in ACTION_TYPES, JSON schema, and Gemini schema', () => {
    expect(ACTION_TYPES).toContain('inspect')
    expect(ACTION_TYPES).toContain('triple-click')
    const schemaTypes = ACTION_PLAN_JSON_SCHEMA.properties.actions.items.oneOf.map(
      (v) => v.properties.type.const
    )
    expect(schemaTypes).toContain('inspect')
    expect(schemaTypes).toContain('triple-click')
    const geminiItemProps = GEMINI_PLAN_SCHEMA.properties.actions.items.properties
    expect(geminiItemProps.type.enum).toContain('inspect')
    expect(geminiItemProps.type.enum).toContain('triple-click')
    expect(geminiItemProps.width).toBeDefined()
    expect(geminiItemProps.height).toBeDefined()
  })

  it('validates inspect and triple-click plans cleanly and rejects invalid bounds', () => {
    const valid = validateActionPlan({
      actions: [
        { type: 'inspect', x: 120, y: 200, width: 260, height: 180 },
        { type: 'triple-click', x: 300, y: 400, label: 'Address line' }
      ]
    })
    expect(valid.ok).toBe(true)
    expect(valid.actions[0]).toEqual({ type: 'inspect', x: 120, y: 200, width: 260, height: 180 })
    expect(valid.actions[1]).toEqual({ type: 'triple-click', x: 300, y: 400, label: 'Address line' })

    const tooSmall = validateActionPlan({
      actions: [{ type: 'inspect', x: 10, y: 10, width: 4, height: 100 }]
    })
    expect(tooSmall.ok).toBe(false)
  })

  it('treats inspect as harmless/reversible and triple-click with full click risk checks', () => {
    const inspectAction = { type: 'inspect' as const, x: 100, y: 100, width: 200, height: 200 }
    expect(evaluateAction(inspectAction, makePolicyCtx()).effect).toBe('allow')
    const splitInspect = partitionEarlyActions([inspectAction])
    expect(splitInspect.executable).toHaveLength(1)
    expect(splitInspect.deferred).toHaveLength(0)

    const tripleAction = { type: 'triple-click' as const, x: 500, y: 500, label: 'Paragraph' }
    const splitTriple = partitionEarlyActions([tripleAction])
    expect(splitTriple.executable).toHaveLength(0)
    expect(splitTriple.deferred).toHaveLength(1)

    expect(assessAction({ type: 'triple-click', x: 500, y: 500, label: 'Delete' }).risk).toBe('destructive')
    expect(needsHandApproval(makeApproval({ type: 'triple-click', x: 500, y: 500 }, 'risky'))).toBe(true)
    expect(needsHandApproval(makeApproval({ type: 'triple-click', x: 500, y: 500, label: 'Heading' }, 'safe'))).toBe(false)
  })

  it('computes normalized changedBoundingBox from grayscale thumbnails', () => {
    const base: GrayThumb = { width: 100, height: 100, data: new Uint8Array(100 * 100).fill(50) }
    const nextData = new Uint8Array(base.data)
    for (let y = 20; y < 40; y += 1) {
      for (let x = 60; x < 80; x += 1) {
        nextData[y * 100 + x] = 200
      }
    }
    const next: GrayThumb = { width: 100, height: 100, data: nextData }
    const box = changedBoundingBox(base, next)
    expect(box).toEqual({ x: 600, y: 200, width: 200, height: 200 })

    const diff = diffGrayThumbs(base, next)
    expect(diff.changedBox).toEqual({ x: 600, y: 200, width: 200, height: 200 })

    expect(changedBoundingBox(base, base)).toBeUndefined()
  })

  it('scrubs secrets, OTPs, and tokens in cleanAxLabel and preserves normalized dimensions in mapRawAxElements', () => {
    expect(cleanAxLabel('Verification code 849201')).toBe('')
    expect(cleanAxLabel('Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.abcdef123456.sig123456')).toBe('')
    expect(cleanAxLabel('key sk-proj-abc12345678901234567890')).toBe('')
    expect(cleanAxLabel('Save Settings')).toBe('Save Settings')

    const mapped = mapRawAxElements(
      [
        {
          role: 'AXButton',
          label: 'Submit',
          cx: 640,
          cy: 400,
          width: 128,
          height: 40,
          handle: 'h1',
          pressable: true
        },
        {
          role: 'AXTextField',
          label: 'Token sk-secret123456789012345',
          cx: 320,
          cy: 200,
          width: 256,
          height: 32
        }
      ],
      DISPLAY.bounds
    )
    expect(mapped).toHaveLength(1)
    expect(mapped[0]).toMatchObject({ role: 'AXButton', label: 'Submit', x: 500, y: 500, width: 100, height: 50 })
  })

  it('uses exact bounding-box hitAt before center distance in withTargetLabel', () => {
    const elements: ScreenElement[] = [
      // Wide button spanning x=[300..700], y=[475..525]
      { role: 'Button', label: 'Publish Article', x: 500, y: 500, width: 400, height: 50 },
      // Small nearby icon outside the wide button's click point
      { role: 'Button', label: 'Help', x: 355, y: 550, width: 20, height: 20 }
    ]
    // Point (350, 500) is 150 units from Publish's center, yet inside Publish's bounding box!
    expect(hitAt(350, 500, elements)?.label).toBe('Publish Article')
    const labeled = withTargetLabel({ type: 'click', x: 350, y: 500 }, elements)
    expect(labeled.type === 'click' && labeled.label).toBe('Publish Article')

    // Nested overlapping controls pick the uniquely smaller innermost box.
    const nested: ScreenElement[] = [
      { role: 'Group', label: 'Toolbar', x: 500, y: 50, width: 900, height: 80 },
      { role: 'Button', label: 'Compose', x: 500, y: 50, width: 90, height: 32 }
    ]
    expect(hitAt(500, 50, nested)?.label).toBe('Compose')
  })

  it('disambiguates duplicate controls via findBySpatialHint and supports instant point-to local commands', () => {
    const elements: ScreenElement[] = [
      { role: 'Button', label: 'Close', x: 80, y: 40 },
      { role: 'Button', label: 'Close', x: 960, y: 40 },
      { role: 'Button', label: 'Close', x: 960, y: 920 }
    ]
    expect(findBySpatialHint('top right Close', elements)?.x).toBe(960)
    expect(findBySpatialHint('top right Close', elements)?.y).toBe(40)
    expect(findBySpatialHint('오른쪽 아래 Close', elements)?.y).toBe(920)
    expect(findBySpatialHint('왼쪽 위 Close', elements)?.x).toBe(80)

    const cmdEn = parseLocalCommand('highlight top right Close', {
      elements: elements.map(({ label, x, y }) => ({ label, x, y }))
    })
    expect(cmdEn?.actions.length).toBe(2)
    expect(cmdEn?.actions[0]?.type).toBe('annotate')
    expect(cmdEn?.actions[1]).toMatchObject({
      type: 'annotate',
      annotation: { kind: 'point', x: 960, y: 40, label: 'Close' }
    })

    const cmdKo = parseLocalCommand('오른쪽 아래 Close 가리켜줘', {
      elements: elements.map(({ label, x, y }) => ({ label, x, y }))
    })
    expect(cmdKo?.actions[1]).toMatchObject({
      type: 'annotate',
      annotation: { kind: 'point', x: 960, y: 920, label: 'Close' }
    })
  })

  it('executes inspect zoom across steps, feeds the cropped image to Step 2, and records changedBox in stepLedger', async () => {
    const events: EngineEvent[] = []
    const requests: ProviderRequest[] = []
    const croppedFrame = makeFrame('cropped-zoom-region', 2000)
    const fullFrame1 = makeFrame('full-frame-1', 1000)
    const fullFrame2 = makeFrame('full-frame-2', 3000)
    let snapCalls = 0
    let turnCall = 0

    const provider: Provider = {
      descriptor: {
        id: 'openai',
        label: 'Mock',
        kind: 'turn',
        transport: 'offline',
        description: 'mock',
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
      async plan(req: ProviderRequest) {
        requests.push(req)
        turnCall += 1
        if (turnCall === 1) {
          return {
            providerId: 'openai',
            actions: [{ type: 'inspect', x: 400, y: 200, width: 200, height: 150 }]
          }
        }
        if (turnCall === 2) {
          return {
            providerId: 'openai',
            actions: [{ type: 'triple-click', x: 500, y: 260, label: 'Line item' }]
          }
        }
        return {
          providerId: 'openai',
          actions: [{ type: 'done', summary: 'Selected line item' }]
        }
      }
    }

    const execute = vi.fn().mockResolvedValue({ ok: true })
    const cropRegion = vi.fn().mockResolvedValue(croppedFrame)
    const orchestrator = new Orchestrator({
      platform: {
        driver: {
          id: 'mock',
          execute,
          releaseKeys: vi.fn().mockResolvedValue(undefined)
        },
        activeApp: () => ({ name: 'Notes' })
      },
      frames: {
        snapshot: vi.fn().mockImplementation(async () => {
          snapCalls += 1
          return snapCalls === 1 ? fullFrame1 : fullFrame2
        }),
        cropRegion,
        diffFrames: vi.fn().mockResolvedValue({
          score: 14,
          changedRatio: 0.08,
          changedBox: { x: 420, y: 240, width: 160, height: 40 }
        })
      },
      getProvider: () => provider,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        approvalMode: 'full-access',
        providerId: 'openai',
        ttsEnabled: false,
        localCommands: false
      }),
      emit: (ev) => events.push(ev),
      now: () => 2200,
      sleep: async () => undefined,
      maxSteps: 4
    })

    await orchestrator.sendText('Select that small line item')

    // Step 1 invoked cropRegion and emitted a zoom box annotation.
    expect(cropRegion).toHaveBeenCalledWith(fullFrame1, {
      type: 'inspect',
      x: 400,
      y: 200,
      width: 200,
      height: 150
    })
    const zoomAnnotations = events.filter(
      (e) => e.type === 'annotation' && e.annotation.kind === 'box' && e.annotation.x === 400
    )
    expect(zoomAnnotations.length).toBe(1)

    // Step 2 received the cropped zoom image directly!
    expect(requests[1]?.frame?.dataBase64).toBe(croppedFrame.dataBase64)
    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'triple-click', x: 500, y: 260, label: 'Line item' }),
      expect.anything()
    )

    // Step 3 prompt received the changedBox coordinates in stepLedger!
    expect(requests[2]?.prompt).toContain('@ 420,240 160×40')
    expect(events.some((e) => e.type === 'session.done' && e.verification === 'verified')).toBe(true)
  })
})
