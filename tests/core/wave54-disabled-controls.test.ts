import { describe, expect, it } from 'vitest'
import { mapRawAxElements } from '../../src/main/platform/macos-ax'
import { buildTurnPrompt } from '../../src/main/core/prompt'
import { wordPick } from '../../src/main/core/word-pick'

describe('TASK-54: a greyed-out control is listed as (disabled) and not clicked by name', () => {
  it('keeps the flag from the AX helper', () => {
    const mapped = mapRawAxElements(
      [
        { role: 'Button', label: 'Send', cx: 100, cy: 100, disabled: true },
        { role: 'Button', label: 'Cancel', cx: 200, cy: 100 }
      ] as never,
      { x: 0, y: 0, width: 1000, height: 1000 }
    )
    expect(mapped.map((e) => [e.label, e.disabled ?? false])).toEqual([
      ['Send', true],
      ['Cancel', false]
    ])
  })

  it('tells the model what (disabled) means', () => {
    const prompt = buildTurnPrompt({
      userText: 'send it',
      activeApp: { name: 'Mail', title: 'New Message' },
      guard: true,
      excludedApps: [],
      mode: 'drive',
      approvalMode: 'full-access',
      uiElements: [
        { role: 'Button', label: 'Send', x: 900, y: 80, id: 1, disabled: true },
        { role: 'TextField', label: 'To', x: 300, y: 120, id: 2 },
        { role: 'Row', label: 'Draft 1', x: 100, y: 200, id: 3, selected: true }
      ]
    })
    expect(prompt).toContain('#1 [Button] "Send" (disabled) @ (900, 80)')
    expect(prompt).toContain('#3 [Row] "Draft 1" (selected) @ (100, 200)')
    expect(prompt).toContain('(selected) is the row chosen now')
    expect(prompt).toContain('(disabled) is greyed out and does nothing when clicked')
    const plain = buildTurnPrompt({ userText: 'x', activeApp: null, guard: true, excludedApps: [], mode: 'drive', approvalMode: 'full-access', uiElements: [{ role: 'Button', label: 'Send', x: 1, y: 1, id: 1 }] })
    expect(plain).not.toContain('(disabled)')
    expect(plain).not.toContain('(selected)')
  })

  it('leaves "click Send" to the model while Send is greyed out', () => {
    const controls = [
      { role: 'Button', label: 'Send', x: 900, y: 80 },
      { role: 'Button', label: 'Cancel', x: 800, y: 80 }
    ]
    expect(wordPick('click Send', controls)?.element.label).toBe('Send')
    expect(wordPick('click Send', [{ ...controls[0]!, disabled: true }, controls[1]!])).toBeUndefined()
  })
})

describe('TASK-54: a cut control list says so (open-skydive "more not listed")', () => {
  const many = Array.from({ length: 130 }, (_, i) => ({ role: 'Button', label: `Item ${i + 1}`, x: 10 + (i % 10) * 90, y: 10 + Math.floor(i / 10) * 70, id: i + 1 }))
  const base = { userText: 'click Item 130', activeApp: { name: 'Finder' }, guard: true, excludedApps: [], mode: 'drive' as const, approvalMode: 'full-access' as const }

  it('counts what was left out, and tells a blind step how to see the rest', () => {
    const blind = buildTurnPrompt({ ...base, uiElements: many, noScreenshot: true })
    expect(blind).toMatch(/\d+ more controls are on screen but not listed/)
    expect(blind).toContain('reply with no actions to get the screenshot')
  })

  it('adds nothing when every control fits', () => {
    expect(buildTurnPrompt({ ...base, uiElements: many.slice(0, 5) })).not.toContain('more controls are on screen')
  })
})

describe('TASK-55: a pop-up or slider shows its current value (open-skydive `= "value"`)', () => {
  it('keeps the value from the AX helper and prints it, so a step with no screenshot knows the setting', () => {
    const mapped = mapRawAxElements(
      [
        { role: 'PopUpButton', label: 'Sidebar icon size', cx: 500, cy: 300, value: 'Medium' },
        { role: 'Slider', label: 'Output volume', cx: 500, cy: 400, value: '0.47' },
        { role: 'Button', label: 'OK', cx: 500, cy: 500 }
      ] as never,
      { x: 0, y: 0, width: 1000, height: 1000 }
    )
    expect(mapped.map((e) => e.value)).toEqual(['Medium', '0.47', undefined])
    const prompt = buildTurnPrompt({
      userText: 'make the sidebar icons medium',
      activeApp: { name: 'System Settings' },
      guard: true,
      excludedApps: [],
      mode: 'drive',
      approvalMode: 'full-access',
      noScreenshot: true,
      uiElements: mapped.map((e, i) => ({ ...e, id: i + 1 }))
    })
    expect(prompt).toContain('#1 [PopUpButton] "Sidebar icon size" = "Medium" @ (500, 300)')
    expect(prompt).toContain('= "…" is a pop-up menu, slider or gauge’s current value')
  })
})
