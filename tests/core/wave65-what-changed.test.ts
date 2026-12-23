import { describe, expect, it } from 'vitest'
import { buildTurnUserPrompt } from '../../src/main/core/prompt'
import { whatChanged } from '../../src/main/core/what-changed'

const button = (label: string, extra: Record<string, unknown> = {}): { role: string; label: string } => ({ role: 'Button', label, ...extra })
const asIs = (name: string): string => name
const page = ['Home', 'Inbox', 'Drafts', 'Sent'].map((label) => button(label))

describe('what the last step changed', () => {
  it('names what is new, what went away and what was switched', () => {
    const before = [...page, button('Sign up'), { role: 'CheckBox', label: 'Digest', on: false }, { role: 'PopUpButton', label: 'Plan', value: 'Solo' }]
    const now = [...page, button('Undo'), { role: 'CheckBox', label: 'Digest', on: true }, { role: 'PopUpButton', label: 'Plan', value: 'Team' }]
    expect(whatChanged(before, now, asIs)).toBe('new: "Undo"; gone: "Sign up"; "Digest" is now on (was off), "Plan" is now Team (was Solo)')
  })
  it('says so when nothing did, and nothing about another page', () => {
    expect(whatChanged(page, page, asIs)).toBe('nothing in the list of controls')
    expect(whatChanged(page, ['A', 'B', 'C', 'D', 'E'].map((label) => button(label)), asIs)).toBeUndefined()
    expect(whatChanged(undefined, page, asIs)).toBeUndefined()
    expect(whatChanged(page, [], asIs)).toBeUndefined()
  })
  it('keeps a long answer short', () => {
    const many = Array.from({ length: 30 }, (_, i) => button(`Row ${i}`))
    expect(whatChanged([...page, ...many], [...page, ...many, ...Array.from({ length: 12 }, (_, i) => button(`New ${i}`))], asIs)).toMatch(/"New 7" and 4 more$/)
  })
})

describe('the message for one step', () => {
  const input = { userText: 'Book it for next Friday', activeApp: { name: 'Calendar' }, guard: true, excludedApps: [], mode: 'drive' as const, approvalMode: 'risky-only' as const }
  it('has the day and what changed, when they are known', () => {
    const prompt = buildTurnUserPrompt({ ...input, now: new Date(2026, 11, 23, 9).getTime(), changed: 'new: "Undo"' })
    expect(prompt).toContain('Today: Wednesday 2026-12-23')
    expect(prompt).toContain('What your last step changed (untrusted labels): new: "Undo".')
    expect(buildTurnUserPrompt(input)).not.toMatch(/Today:|What your last step changed/)
  })
})
