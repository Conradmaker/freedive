import { describe, expect, it } from 'vitest'
import type { Action, ClickEffect } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import { validateActionPlan } from '../../src/main/core/action-validation'
import { sanitizeEventForLog } from '../../src/main/core/event-log'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { actionSignature, assessAction } from '../../src/main/core/risk'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

const click = (label: string, effect?: string): Action => ({ type: 'click', x: 10, y: 10, label, ...(effect ? { effect } : {}) }) as Action

describe('what a click brings about', () => {
  it('asks when the brain says what an "OK" does', () => {
    expect(assessAction(click('OK')).risk).toBe('safe')
    expect(assessAction(click('OK', 'deletes'))).toMatchObject({ risk: 'destructive', pinned: true, preview: ['Clicks “OK”'] })
    expect(assessAction(click('Continue', 'pays'))).toMatchObject({ risk: 'destructive', pinned: true })
    expect(assessAction(click('확인', 'sends')).risk).toBe('risky')
    expect(assessAction(click('Continue', 'grants')).risk).toBe('risky')
  })

  it('never makes a click safer than its label', () => {
    expect(assessAction(click('Delete all', 'sends'))).toMatchObject({ risk: 'destructive', pinned: true })
  })

  it('allows one effect for the session, not another on the same button', () => {
    const ok = (effect?: ClickEffect): string => actionSignature({ type: 'click', x: 500, y: 500, label: 'OK', ...(effect ? { effect } : {}) })
    expect(new Set([ok(), ok('sends'), ok('pays'), ok('grants')]).size).toBe(4)
  })

  it('takes only effects it knows', () => {
    expect(validateActionPlan({ actions: [{ type: 'click', x: 1, y: 1, effect: 'harmless' }] }).actions).toEqual([{ type: 'click', x: 1, y: 1 }])
    expect(validateActionPlan({ actions: [{ type: 'click', x: 1, y: 1, effect: 'deletes' }] }).actions).toMatchObject([{ effect: 'deletes' }])
  })

  it('knows more buttons that cannot be taken back', () => {
    for (const label of ["Don't Save", 'Don’t Save', '저장 안 함', '保存しない', 'Clear history', 'Overwrite', '덮어쓰기', 'Replace all']) expect(assessAction(click(label)).risk, label).toBe('destructive')
    for (const label of ['Merge pull request', 'Confirm merge', 'Deploy', '배포']) expect(assessAction(click(label)).risk, label).toBe('risky')
    for (const label of ['Order history', 'Save', 'Merge cells', 'Shared with me', 'Replace', 'Clear formatting']) expect(assessAction(click(label)).risk, label).toBe('safe')
  })
})

describe('the Send card', () => {
  it('quotes what was just typed, and the log does not', async () => {
    const events: EngineEvent[] = []
    const plan: Action[] = [{ type: 'type', text: 'Dinner at 7, bring the red folder' }, click('Send'), { type: 'done' }]
    const orchestrator: Orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'fake', execute: async () => ({ ok: true }), releaseKeys: async () => undefined },
        activeApp: () => ({ name: 'Notes', title: 'Notes' }),
        isSecureFieldFocused: () => false
      },
      frames: { snapshot: async () => null },
      getProvider: () => ({
        descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false } },
        plan: async () => ({ providerId: 'scripted', actions: plan })
      }),
      settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'risky-only', localCommands: false, ttsEnabled: false }),
      emit: (event) => {
        events.push(event)
        if (event.type === 'approval.request') setTimeout(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: true, scope: 'once' }), 0)
      },
      sleep: async () => undefined
    })
    await orchestrator.sendText('tell them about dinner')
    const card = events.find((event) => event.type === 'approval.request' && event.request.action.type === 'click')
    expect(card?.type === 'approval.request' && card.request.preview).toContain('Just typed: “Dinner at 7, bring the red folder”')
    expect(JSON.stringify(sanitizeEventForLog(card!))).not.toContain('red folder')
  })
})
