import { describe, expect, it } from 'vitest'
import type { DisplaySnapshot } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderResponse } from '@shared/provider'
import { Orchestrator, type InputDriver, type ObservedFrame } from '../../src/main/core/orchestrator'
import { evaluateAction, extractTypedDomains, type PolicyContext } from '../../src/main/core/safety-policy'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

const DISPLAY: DisplaySnapshot = {
  id: 1,
  name: 'Main',
  bounds: { x: 0, y: 0, width: 1280, height: 800 },
  workArea: { x: 0, y: 0, width: 1280, height: 800 },
  scaleFactor: 1,
  primary: true
}

function baseCtx(overrides: Partial<PolicyContext> = {}): PolicyContext {
  return {
    approvalMode: 'full-access',
    executionMode: 'drive',
    approved: new Set(),
    sessionApps: new Set(),
    sessionDomains: new Set(),
    secureFieldFocused: false,
    promptInjectionGuard: true,
    ...overrides
  }
}

function makeProvider(response: ProviderResponse): Provider {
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
    plan: async () => response
  }
}

describe('TASK-53 Wave 6: Safety hardening & hands-free voice UX', () => {
  it('blocks Cmd+V / Ctrl+V / Shift+Insert paste into a focused secure password field', () => {
    for (const keys of [['cmd', 'v'], ['ctrl', 'v'], ['shift', 'insert']]) {
      const decision = evaluateAction(
        { type: 'key', keys },
        baseCtx({ secureFieldFocused: true })
      )
      expect(decision.effect).toBe('block')
      expect(decision.reasonKey).toBe('hud.reasonSecureFieldBlocked')
    }
    // Non-paste navigation keys (e.g. Tab) are still not hard-blocked by paste guard.
    const tab = evaluateAction({ type: 'key', keys: ['tab'] }, baseCtx({ secureFieldFocused: true }))
    expect(tab.effect).toBe('allow')
  })

  it('catches bare domains typed into address bars while ignoring email addresses', () => {
    expect(extractTypedDomains('evil.com/phish')).toEqual(['evil.com'])
    expect(extractTypedDomains('alice@example.com')).toEqual([])

    const bareBlocked = evaluateAction(
      { type: 'type', text: 'evil.com/collect?d=private' },
      baseCtx({ sessionDomains: new Set(['google.com']) })
    )
    expect(bareBlocked.effect).toBe('ask')
    expect(bareBlocked.scopeChange).toBe(true)

    const allowedDomain = evaluateAction(
      { type: 'type', text: 'google.com' },
      baseCtx({ sessionDomains: new Set(['google.com']) })
    )
    expect(allowedDomain.effect).toBe('allow')

    const emailAllowed = evaluateAction(
      { type: 'type', text: 'alice@example.com' },
      baseCtx({ sessionDomains: new Set(['google.com']) })
    )
    expect(emailAllowed.effect).toBe('allow')
  })

  it('uses freshActiveApp to close TOCTOU, re-checks secureField after approval, propagates batched SearchField clicks, and lets safe wordPick run hands-free in risky-only', async () => {
    let clock = 10_000
    // 1. Batched [click SearchField, type "lo-fi", key Enter] runs without spurious modal in risky-only!
    const executed: string[] = []
    const events1: EngineEvent[] = []
    const driver1: InputDriver = {
      id: 'fake',
      execute: async (action) => {
        executed.push(action.type)
        clock += 20
        return { ok: true }
      },
      releaseKeys: async () => undefined
    }
    const provider1 = makeProvider({
      providerId: 'scripted',
      actions: [
        { type: 'click', element: 1, x: 400, y: 60, label: 'Search' },
        { type: 'type', text: 'lo-fi music' },
        { type: 'key', keys: ['enter'] },
        { type: 'done', summary: 'Searched' }
      ]
    })
    const settings1: FreediveSettings = {
      ...DEFAULT_SETTINGS,
      providerId: 'scripted',
      mode: 'drive',
      approvalMode: 'risky-only',
      actionSpeed: 'fast',
      localCommands: true,
      ttsEnabled: false
    }
    const orch1 = new Orchestrator({
      platform: {
        driver: driver1,
        activeApp: () => ({ name: 'Safari' }),
        refreshActiveApp: async () => ({ name: 'Safari' }),
        focusedField: () => null, // Stale/null before click! Must inherit from index - 1 SearchField click.
        visibleElements: () => [{ role: 'SearchField', label: 'Search', x: 400, y: 60 }]
      },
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
      getProvider: () => provider1,
      settings: () => ({ ...settings1, localCommands: false }),
      emit: (e) => events1.push(e),
      now: () => clock,
      sleep: async () => {
        clock += 5
      }
    })
    await orch1.sendText('search lo-fi music in safari')
    expect(events1.some((e) => e.type === 'approval.request')).toBe(false)
    expect(executed).toEqual(['click', 'type', 'key', 'done'])

    // 2. Unambiguous safe single-click wordPick runs hands-free in risky-only (no manual-click inversion),
    // while risky labels ("Allow") STILL ask!
    const executed2: string[] = []
    const events2: EngineEvent[] = []
    const orch2 = new Orchestrator({
      platform: {
        driver: {
          id: 'fake',
          execute: async (action) => {
            executed2.push(action.type === 'click' ? action.label ?? 'click' : action.type)
            clock += 20
            return { ok: true }
          },
          releaseKeys: async () => undefined
        },
        activeApp: () => ({ name: 'System Settings' }),
        refreshActiveApp: async () => ({ name: 'System Settings' }),
        resolveApp: () => ({ ok: false as const, reason: 'not-found' as const, candidates: [] }),
        refreshElements: async () => [
          { role: 'RadioButton', label: 'Light', x: 500, y: 200, on: false },
          { role: 'Button', label: 'Allow', x: 500, y: 400 }
        ],
        visibleElements: () => [
          { role: 'RadioButton', label: 'Light', x: 500, y: 200, on: false },
          { role: 'Button', label: 'Allow', x: 500, y: 400 }
        ]
      },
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
      getProvider: () => makeProvider({ providerId: 'scripted', actions: [{ type: 'done' }] }),
      settings: () => ({ ...settings1, approvalMode: 'risky-only' }),
      emit: (e) => events2.push(e),
      now: () => clock,
      sleep: async () => {
        clock += 5
      }
    })
    await orch2.sendText('switch to light theme')
    expect(events2.some((e) => e.type === 'approval.request')).toBe(false)
    expect(executed2).toEqual(['Light'])

    // 3. Post-approval secure-field re-check blocks typing if a password field gained focus while waiting for approval!
    let secureFocused = false
    const events3: EngineEvent[] = []
    const executed3: string[] = []
    const orch3 = new Orchestrator({
      platform: {
        driver: {
          id: 'fake',
          execute: async (action) => {
            executed3.push(action.type)
            return { ok: true }
          },
          releaseKeys: async () => undefined
        },
        activeApp: () => ({ name: 'Safari' }),
        refreshActiveApp: async () => ({ name: 'Safari' }),
        isSecureFieldFocused: () => secureFocused
      },
      frames: {
        snapshot: async (): Promise<ObservedFrame> => ({
          mimeType: 'image/jpeg',
          dataBase64: 'F',
          width: 1280,
          height: 800,
          display: DISPLAY,
          capturedAt: clock
        })
      },
      getProvider: () =>
        makeProvider({
          providerId: 'scripted',
          actions: [{ type: 'type', text: 'secret' }]
        }),
      settings: () => ({ ...settings1, approvalMode: 'risky-only', localCommands: false }),
      emit: (e) => events3.push(e),
      now: () => clock,
      sleep: async () => undefined
    })
    const turn3 = orch3.sendText('type something')
    await new Promise((r) => setTimeout(r, 15))
    const req3 = events3.find((e) => e.type === 'approval.request')
    expect(req3?.type).toBe('approval.request')
    // Password field gains focus right before the user clicks Approve!
    secureFocused = true
    if (req3?.type === 'approval.request') {
      orch3.respondToApproval({ requestId: req3.request.id, allow: true, scope: 'once' })
    }
    await turn3
    expect(executed3).toEqual([])
    expect(events3.some((e) => e.type === 'action' && e.status === 'blocked')).toBe(true)

    // 4. freshActiveApp() closes stale activeApp() TOCTOU on excluded-app checks.
    const events4: EngineEvent[] = []
    const orch4 = new Orchestrator({
      platform: {
        driver: {
          id: 'fake',
          execute: async () => ({ ok: true }),
          releaseKeys: async () => undefined
        },
        activeApp: () => ({ name: 'Safari' }), // Stale cache still says Safari!
        refreshActiveApp: async () => ({ name: '1Password' }) // Live AX says 1Password!
      },
      frames: {
        snapshot: async (): Promise<ObservedFrame> => ({
          mimeType: 'image/jpeg',
          dataBase64: 'F',
          width: 1280,
          height: 800,
          display: DISPLAY,
          capturedAt: clock
        })
      },
      getProvider: () => makeProvider({ providerId: 'scripted', actions: [{ type: 'done' }] }),
      settings: () => ({ ...settings1, excludedApps: ['1Password'], localCommands: false }),
      emit: (e) => events4.push(e),
      now: () => clock
    })
    await orch4.sendText('check my screen')
    expect(events4.some((e) => e.type === 'error' && e.code === 'excluded-app')).toBe(true)
  })
})
