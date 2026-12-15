import { describe, expect, it, vi } from 'vitest'
import {
  LocalDecider,
  StructuredDecider,
  applyDecisionRisk,
  localAddressed,
  localIntentComplete,
  localRisk,
  parseStructuredAnswers,
  type DecisionAnswers
} from '../../src/main/core/decision'
import { evaluateAction, type PolicyContext } from '../../src/main/core/safety-policy'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

const WAKE = ['freedive', '프리다이브']

describe('local decision heuristics', () => {
  it('scores addressed_to_agent for commands, wake words, and chatter', async () => {
    expect(localAddressed({ text: 'open the mail app' }, WAKE)).toBe(0.85)
    expect(localAddressed({ text: 'Freedive, what is this?' }, WAKE)).toBe(0.95)
    expect(localAddressed({ text: '프리다이브, 메일 열어줘' }, WAKE)).toBe(0.95)
    // Statements and greetings carry no usable signal: fail-closed
    // abstention (null), never a guessed negative.
    expect(localAddressed({ text: 'I think it is raining' }, WAKE)).toBeNull()
    expect(localAddressed({ text: 'hello there' }, WAKE)).toBeNull()
    expect(localAddressed({ text: 'the weather is nice' }, WAKE)).toBeNull()
  })

  it('scores intent_complete for partials and finals', () => {
    expect(localIntentComplete({ text: 'scroll', partial: true })).toBe(0.25)
    expect(localIntentComplete({ text: 'scroll down', partial: true })).toBe(0.85)
    expect(localIntentComplete({ text: 'open the mail app and', partial: true })).toBe(0.3)
    expect(localIntentComplete({ text: 'open the mail app', partial: false })).toBe(0.95)
    expect(localIntentComplete({ text: '메일 열어줘', partial: true })).toBe(0.85)
  })

  it('scores risk 0..4 from intent verbs', () => {
    expect(localRisk({ text: 'pay the invoice' })).toBe(4)
    expect(localRisk({ text: '비밀번호 입력해' })).toBe(4)
    expect(localRisk({ text: 'delete everything' })).toBe(4)
    expect(localRisk({ text: 'delete this draft' })).toBe(3)
    expect(localRisk({ text: 'send the email' })).toBe(3)
    expect(localRisk({ text: 'scroll down' })).toBe(0)
    expect(localRisk({ text: 'the sky is blue' })).toBeNull()
  })

  it('answers all six questions with fail-closed nulls', async () => {
    const decider = new LocalDecider({ now: () => 1000 })
    const judged = await decider.decide({ text: 'the weather is nice today', partial: false })
    expect(judged.backend).toBe('local')
    expect(judged.answers.addressed_to_agent).toBeNull()
    expect(judged.answers.step_done).toBeNull()
    expect(judged.answers.target).toBeNull()
    expect(judged.unanswered).toContain('step_done')
    expect(judged.unanswered).toContain('target')
  })

  it('emits content-free log entries (no transcript text)', async () => {
    const entries: Array<{ question: string; verdict: string; backend: string }> = []
    const decider = new LocalDecider({
      now: () => 1000,
      onDecision: (entry) => entries.push({ question: entry.question, verdict: entry.verdict, backend: entry.backend })
    })
    await decider.decide({ text: 'open the mail app and pay the secret invoice' })
    expect(entries.length).toBeGreaterThan(0)
    const serialized = JSON.stringify(entries)
    expect(serialized).not.toContain('pay the secret')
    expect(serialized).not.toContain('mail app')
  })
})

describe('structured decider', () => {
  it('strictly validates payloads: ranges, types, target membership', () => {
    const parsed = parseStructuredAnswers(
      {
        answers: {
          addressed_to_agent: 0.9,
          intent_complete: 1.4,
          risk: 9,
          needs_replan: 'yes',
          target: 'not-an-option',
          step_done: -0.2
        }
      },
      { targetOptions: ['this button'] }
    )
    expect(parsed.addressed_to_agent).toBe(0.9)
    expect(parsed.intent_complete).toBeNull()
    expect(parsed.risk).toBeNull()
    expect(parsed.needs_replan).toBeNull()
    expect(parsed.target).toBeNull()
    expect(parsed.step_done).toBeNull()
    expect(parseStructuredAnswers('garbage')).toEqual({})
    expect(parseStructuredAnswers(null)).toEqual({})
    expect(parseStructuredAnswers({ risk: 2 })).toEqual({ risk: 2 })
  })

  it('prefers structured answers and fills gaps from local (hybrid)', async () => {
    const ask = vi.fn(async () => ({ answers: { addressed_to_agent: 0.99, intent_complete: 0.88 } }))
    const decider = new StructuredDecider({ ask, now: () => 1000 })
    const result = await decider.decide({ text: 'open the mail app', partial: true })
    expect(ask).toHaveBeenCalledTimes(1)
    expect(result.answers.addressed_to_agent).toBe(0.99)
    expect(result.answers.intent_complete).toBe(0.88)
    expect(result.backend).toBe('hybrid')
  })

  it('times out fail-closed to local answers without inventing', async () => {
    const ask = vi.fn(() => new Promise<unknown>(() => undefined))
    const decider = new StructuredDecider({ ask, timeoutMs: 30, now: () => 1000 })
    const result = await decider.decide({ text: 'scroll down' })
    expect(result.backend).toBe('local')
    expect(result.answers.addressed_to_agent).toBe(0.85)
    expect(result.answers.risk).toBe(0)
  })

  it('degrades to local when the structured call throws', async () => {
    const ask = vi.fn(async () => {
      throw new Error('provider down')
    })
    const decider = new StructuredDecider({ ask, timeoutMs: 1000 })
    const result = await decider.decide({ text: 'delete this draft' })
    expect(result.backend).toBe('local')
    expect(result.answers.risk).toBe(3)
  })
})

describe('decision behind SafetyPolicy', () => {
  const ctx: PolicyContext = {
    approvalMode: 'risky-only',
    executionMode: 'drive',
    approved: new Set(),
    sessionApps: new Set(),
    sessionDomains: new Set(),
    secureFieldFocused: true,
    promptInjectionGuard: true
  }
  const answers = (patch: Partial<DecisionAnswers>): DecisionAnswers => ({
    addressed_to_agent: null,
    intent_complete: null,
    target: null,
    step_done: null,
    risk: null,
    needs_replan: null,
    ...patch
  })

  it('never overrides a hard block (secure-field typing)', () => {
    const policy = evaluateAction({ type: 'type', text: 'hunter2' }, ctx)
    expect(policy.effect).toBe('block')
    const combined = applyDecisionRisk(policy, answers({ risk: 0 }), 'risky-only', false)
    expect(combined.effect).toBe('block')
  })

  it('never overrides a pinned ask (destructive key combo)', () => {
    const policy = evaluateAction({ type: 'key', keys: ['cmd', 'backspace'] }, { ...ctx, secureFieldFocused: false })
    expect(policy.effect).toBe('ask')
    const combined = applyDecisionRisk(policy, answers({ risk: 0 }), 'risky-only', false)
    expect(combined.effect).toBe('ask')
    expect(combined.pinned).toBe(true)
  })

  it('upgrades only risky allows under high decision risk', () => {
    const typePolicy = evaluateAction({ type: 'type', text: 'hello' }, { ...ctx, secureFieldFocused: false })
    expect(typePolicy.effect).toBe('ask') // risky-only mode already asks for typing
    const clickPolicy = evaluateAction({ type: 'click', x: 10, y: 10 }, ctx)
    expect(clickPolicy.effect).toBe('allow')
    // A high intent-level risk must NOT prompt for a safe navigation click.
    expect(applyDecisionRisk(clickPolicy, answers({ risk: 4 }), 'risky-only', false).effect).toBe('allow')
  })

  it('respects full-access opt-in and prior session approval', () => {
    const ctxFull: PolicyContext = { ...ctx, approvalMode: 'full-access', secureFieldFocused: false }
    const policy = evaluateAction({ type: 'type', text: 'hello' }, ctxFull)
    expect(policy.effect).toBe('allow')
    expect(applyDecisionRisk(policy, answers({ risk: 4 }), 'full-access', false).effect).toBe('allow')
    const ctxRisky: PolicyContext = { ...DEFAULT_SETTINGS, approvalMode: 'risky-only' } as unknown as PolicyContext
    void ctxRisky
    // Already-approved signatures are never re-asked by the decision layer.
    const approvedPolicy = evaluateAction({ type: 'type', text: 'hello' }, { ...ctx, secureFieldFocused: false, approved: new Set([evaluateAction({ type: 'type', text: 'hello' }, { ...ctx, secureFieldFocused: false }).signature]) })
    expect(approvedPolicy.effect).toBe('allow')
    expect(
      applyDecisionRisk(approvedPolicy, answers({ risk: 4 }), 'risky-only', true).effect
    ).toBe('allow')
  })
})
