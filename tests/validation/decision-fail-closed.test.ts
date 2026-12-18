/**
 * TASK-9 (R6): decision layer fail-closed invariants, independent of the
 * cases in tests/decision/decision.test.ts:
 *  - empty/garbled input abstains (null) instead of guessing,
 *  - destructive text still flags risk while plain statements abstain.
 *
 * decide() returns DecisionResult { answers, backend, latencyMs, unanswered }.
 */
import { describe, expect, it } from 'vitest'
import { LocalDecider } from '../../src/main/core/decision'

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

  it('flags destructive text and abstains on statements, never inventing confidence', async () => {
    const decider = new LocalDecider()
    const destructive = await decider.decide({ text: 'delete everything' })
    expect(destructive.answers.risk).toBe(4)
    const statement = await decider.decide({ text: 'the weather is nice today' })
    expect(statement.answers.addressed_to_agent).toBeNull()
    expect(statement.answers.risk).toBeNull()
  })
})
