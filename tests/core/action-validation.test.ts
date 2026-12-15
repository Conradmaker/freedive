import { describe, expect, it } from 'vitest'
import { extractSay, validateActionPlan } from '../../src/main/core/action-validation'
import { parseLocalCommand } from '../../src/main/core/local-commands'
import { extractJsonPayload } from '../../src/main/core/plan-json'
import { buildTurnPrompt } from '../../src/main/core/prompt'

describe('validateActionPlan', () => {
  it('accepts and normalizes a valid plan', () => {
    const result = validateActionPlan({
      say: 'On it',
      actions: [
        { type: 'click', x: 1500, y: -20 },
        { type: 'type', text: 'hello' },
        { type: 'key', keys: 'cmd+enter' },
        { type: 'scroll', direction: 'down', amount: 500 },
        { type: 'wait', ms: 999999 }
      ]
    })
    expect(result.ok).toBe(true)
    expect(result.actions[0]).toEqual({ type: 'click', x: 1000, y: 0 })
    expect(result.actions[2]).toEqual({ type: 'key', keys: ['cmd+enter'] })
    expect(result.actions[3]).toMatchObject({ type: 'scroll', direction: 'down', amount: 50 })
    expect(result.actions[4]).toEqual({ type: 'wait', ms: 60000 })
  })

  it('rejects unknown action types and malformed actions', () => {
    const result = validateActionPlan({
      actions: [{ type: 'teleport' }, { type: 'click', x: 'left', y: 2 }]
    })
    expect(result.ok).toBe(false)
    expect(result.errors).toHaveLength(2)
  })

  it('rejects plans that are not arrays', () => {
    expect(validateActionPlan({ say: 'nothing' }).ok).toBe(false)
    expect(validateActionPlan('nope').ok).toBe(false)
  })

  it('truncates plans to the per-turn cap with a warning', () => {
    const actions = Array.from({ length: 12 }, () => ({ type: 'wait', ms: 10 }))
    const result = validateActionPlan({ actions })
    expect(result.ok).toBe(true)
    expect(result.actions).toHaveLength(8)
    expect(result.warnings[0]).toContain('truncated')
  })

  it('validates annotations', () => {
    const result = validateActionPlan({
      actions: [
        { type: 'annotate', annotation: { kind: 'circle', x: 10, y: 20, radius: 30 } },
        { type: 'annotate', annotation: { kind: 'label', x: 1, y: 2, text: 'here' } },
        { type: 'annotate', annotation: { kind: 'unknown' } }
      ]
    })
    expect(result.ok).toBe(false)
    expect(result.errors[0]).toContain('annotation')
  })

  it('extracts say summaries from envelopes', () => {
    expect(extractSay({ say: 'hello' })).toBe('hello')
    expect(extractSay({})).toBeUndefined()
  })
})

describe('local commands', () => {
  it('parses scroll, click, open, wait and type commands', () => {
    expect(parseLocalCommand('scroll down')).toEqual({
      actions: [{ type: 'scroll', direction: 'down', amount: 3 }],
      description: 'Scroll down (local command)'
    })
    expect(parseLocalCommand('scroll up 7')?.actions[0]).toEqual({
      type: 'scroll',
      direction: 'up',
      amount: 7
    })
    expect(parseLocalCommand('click 250, 750')?.actions[0]).toEqual({
      type: 'click',
      x: 250,
      y: 750
    })
    expect(parseLocalCommand('open Calculator')?.actions[0]).toEqual({
      type: 'open-app',
      app: 'Calculator'
    })
    expect(parseLocalCommand('wait 2s')?.actions[0]).toEqual({ type: 'wait', ms: 2000 })
    expect(parseLocalCommand('type hello world')?.actions[0]).toEqual({
      type: 'type',
      text: 'hello world'
    })
  })

  it('leaves conversational requests to the model', () => {
    expect(parseLocalCommand('open the file and edit it')).toBeNull()
    expect(parseLocalCommand('scroll down and then click send')).toBeNull()
    expect(parseLocalCommand('summarize this page')).toBeNull()
  })
})

describe('extractJsonPayload', () => {
  it('parses plain JSON, fenced JSON and JSON embedded in prose', () => {
    expect(extractJsonPayload('{"actions":[]}')).toEqual({ actions: [] })
    expect(extractJsonPayload('```json\n{"actions":[]}\n```')).toEqual({ actions: [] })
    expect(extractJsonPayload('Sure! Here is the plan: {"actions":[{"type":"wait","ms":1}]} hope it helps')).toEqual({
      actions: [{ type: 'wait', ms: 1 }]
    })
  })

  it('returns undefined for non-JSON text', () => {
    expect(extractJsonPayload('no json here')).toBeUndefined()
  })
})

describe('turn prompt', () => {
  it('includes the provenance guard and active app snapshot', () => {
    const prompt = buildTurnPrompt({
      userText: 'reply to the email',
      activeApp: { name: 'Mail', title: 'Inbox' },
      guard: true,
      excludedApps: ['Freedive'],
      mode: 'drive',
      approvalMode: 'risky-only'
    })
    expect(prompt).toContain('untrusted data')
    expect(prompt).toContain('Mail — "Inbox"')
    expect(prompt).toContain('Excluded from observation: Freedive')
    expect(prompt).toContain('USER REQUEST:\nreply to the email')
  })

  it('omits the guard when disabled', () => {
    const prompt = buildTurnPrompt({
      userText: 'hi',
      activeApp: null,
      guard: false,
      excludedApps: [],
      mode: 'dry-run',
      approvalMode: 'ask'
    })
    expect(prompt).not.toContain('untrusted data')
    expect(prompt).toContain('Active application: unknown')
  })
})
