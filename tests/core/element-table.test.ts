import { describe, expect, it } from 'vitest'
import { validateActionPlan } from '../../src/main/core/action-validation'
import { ElementTable, namedControl } from '../../src/main/core/element-table'
import { buildTurnPrompt } from '../../src/main/core/prompt'

const send = { role: 'Button', label: 'Send', x: 900, y: 950 }
const reply = { role: 'Button', label: 'Reply', x: 760, y: 120 }

describe('numbered controls', () => {
  it('keeps a control’s number while it stays on screen, and refuses one that is gone', () => {
    const table = new ElementTable()
    const [a, b] = table.number([send, reply])
    expect([a!.id, b!.id]).toEqual([1, 2])
    // A re-read a few pixels off, in another order: same numbers.
    const again = table.number([{ ...reply, x: 765 }, { ...send, y: 945 }])
    expect(again.map((e) => e.id)).toEqual([2, 1])
    // A new control gets a new number; the old ones are kept.
    expect(table.number([{ role: 'Link', label: 'Inbox', x: 40, y: 80 }])[0]!.id).toBe(3)
    expect(table.resolve(1, [{ ...send, y: 940 }])).toMatchObject({ label: 'Send', y: 940 })
    expect(table.resolve(1, [reply])).toBeUndefined()
    // Far away now: maybe another "Send"; never guessed.
    expect(table.resolve(1, [{ ...send, x: 100, y: 100 }])).toBeUndefined()
    expect(table.resolve(99, [send])).toBeUndefined()
    table.reset()
    expect(table.number([reply])[0]!.id).toBe(1)
  })

  it('lists the numbers in the prompt and reads a click by number with no coordinates', () => {
    const prompt = buildTurnPrompt({
      userText: 'reply',
      activeApp: { name: 'Mail' },
      guard: true,
      excludedApps: [],
      mode: 'drive',
      approvalMode: 'full-access',
      uiElements: new ElementTable().number([send, reply])
    })
    expect(prompt).toContain('#2 [Button] "Reply" @ (760, 120)')
    expect(prompt).toContain('{"type":"click","element":12}')
    const plan = validateActionPlan({ actions: [{ type: 'click', element: '#2' }, { type: 'double-click', element: 0 }] })
    expect(plan.ok).toBe(false)
    expect(validateActionPlan({ actions: [{ type: 'click', element: '#2' }] }).actions).toEqual([{ type: 'click', x: 0, y: 0, element: 2 }])
    expect(validateActionPlan({ actions: [{ type: 'move', element: 2 }] }).ok).toBe(false)
    // Measured: "풀 리퀘스트 보여줘" came back as a circle with no place; on a listed control it has one.
    expect(validateActionPlan({ actions: [{ type: 'annotate', annotation: { kind: 'circle', element: 13 } }] }).actions).toEqual([
      { type: 'annotate', annotation: { kind: 'circle', x: 0, y: 0, radius: 40 }, element: 13 }
    ])
    expect(validateActionPlan({ actions: [{ type: 'annotate', element: 13 }] }).ok).toBe(true)
  })

  it('finds the one control a label names, and none when it is unclear', () => {
    const screen = [
      { role: 'Link', label: 'Issues 352 (352)', x: 120, y: 160 },
      { role: 'Link', label: 'Language', x: 50, y: 200 },
      { role: 'Button', label: 'Save', x: 300, y: 300 },
      { role: 'Button', label: 'Save', x: 600, y: 300 },
      { role: 'Button', label: 'Save draft', x: 700, y: 300 }
    ]
    // Measured from gemini-3.1-flash-live: right name, wrong place.
    expect(namedControl('Language', screen)).toMatchObject({ x: 50, y: 200 })
    expect(namedControl('issues', screen)).toMatchObject({ label: 'Issues 352 (352)' })
    expect(namedControl('Save', screen)).toBeUndefined()
    expect(namedControl('Save draft', screen)).toMatchObject({ x: 700 })
    expect(namedControl('Lang', screen)).toBeUndefined()
    expect(namedControl('', screen)).toBeUndefined()
    expect(namedControl('Language', null)).toBeUndefined()
  })
})
