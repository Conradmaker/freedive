/**
 * TASK-9 (R6): decision layer fail-closed invariants, independent of the
 * cases in tests/decision/decision.test.ts:
 *  - empty/garbled input abstains (null) instead of guessing,
 *  - structured payloads with out-of-range values never become confident
 *    answers (invalid fields -> null; whole-payload garbage -> all null),
 *  - a throwing/timing-out structured backend abstains, never allow-shaped.
 *
 * API notes (verified against src/main/core/decision.ts): decide() returns
 * DecisionResult { answers, backend, latencyMs, unanswered }; the structured
 * decider is constructed with { ask, timeoutMs } and rejects invalid fields
 * per-field via parseStructuredAnswers.
 */
import { describe, expect, it } from 'vitest'
import { LocalDecider, StructuredDecider, parseStructuredAnswers } from '../../src/main/core/decision'

describe('decision fail-closed (validation)', () => {
  it('empty transcripts score addressed=0/intent=0 (hard zero, never a guess toward action)', async () => {
    // Verified behavior: localAddressed('') === 0 and localIntentComplete('') === 0
    // (explicit zeros, not null) — empty input can never clear the 0.7
    // early-start gate, which is the fail-closed property that matters.
    const decider = new LocalDecider()
    for (const text of ['', '   ', '\n\t']) {
      const result = await decider.decide({ text, partial: true })
      expect(result.answers.addressed_to_agent).toBe(0)
      expect(result.answers.intent_complete).toBe(0)
      expect(result.answers.risk).toBeNull()
      expect((result.answers.addressed_to_agent ?? 0) < 0.7).toBe(true)
      expect((result.answers.intent_complete ?? 0) < 0.7).toBe(true)
    }
  })

  it('statements with no command signal abstain instead of scoring addressed>=0.7', async () => {
    const decider = new LocalDecider()
    for (const text of ['I think it is raining', 'the weather is nice today', 'hello there']) {
      const result = await decider.decide({ text, partial: false })
      expect(result.answers.addressed_to_agent).toBeNull()
    }
  })

  it('parseStructuredAnswers rejects out-of-range/wrong-typed fields per-field (never clamps)', () => {
    const parsed = parseStructuredAnswers({
      addressed_to_agent: 2,
      intent_complete: 'yes',
      step_done: -0.5,
      risk: 99,
      target: 42,
      needs_replan: 'maybe'
    })
    expect(parsed.addressed_to_agent).toBeNull()
    expect(parsed.intent_complete).toBeNull()
    expect(parsed.step_done).toBeNull()
    expect(parsed.risk).toBeNull()
    expect(parsed.target).toBeNull()
    expect(parsed.needs_replan).toBeNull()
  })

  it('parseStructuredAnswers returns no answers for non-object payloads', () => {
    for (const payload of ['nope', 42, null, [1, 2, 3]] as unknown[]) {
      expect(Object.keys(parseStructuredAnswers(payload))).toEqual([])
    }
  })

  it('valid structured fields survive while invalid siblings abstain', () => {
    const parsed = parseStructuredAnswers({ addressed_to_agent: 0.9, intent_complete: 7 })
    expect(parsed.addressed_to_agent).toBe(0.9)
    expect(parsed.intent_complete).toBeNull()
  })

  it('a throwing structured backend degrades to LOCAL answers (documented fallback), never fabricated', async () => {
    // Verified behavior: StructuredDecider falls back to LocalDecider on
    // error/timeout. For destructive text the local risk must still flag 4;
    // for statement text it must abstain (null). The invariant is "no
    // invented confidence", not "all null".
    const decider = new StructuredDecider({
      ask: async () => {
        throw new Error('provider down')
      }
    })
    const destructive = await decider.decide({ text: 'delete everything' })
    expect(destructive.answers.risk).toBe(4)
    const statement = await decider.decide({ text: 'the weather is nice today' })
    expect(statement.answers.addressed_to_agent).toBeNull()
    expect(statement.answers.risk).toBeNull()
  })

  it('structured decider respects its timeout and falls back instead of hanging', async () => {
    // Real timers with a short timeout: the never-resolving ask must be cut
    // off at ~100ms and degrade to the local answer.
    const decider = new StructuredDecider({
      ask: () => new Promise(() => undefined) as never, // never resolves
      timeoutMs: 100
    })
    const started = Date.now()
    const result = await decider.decide({ text: 'open settings' })
    expect(Date.now() - started).toBeLessThan(2000)
    // Local fallback scores the command verb (0.85) — a real local answer,
    // not a fabricated structured one.
    expect(result.answers.addressed_to_agent).toBe(0.85)
  }, 5000)
})
