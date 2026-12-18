import { describe, expect, it } from 'vitest'
import { describeAction } from '../../src/renderer/src/lib/format'

describe('annotate labels', () => {
  it('names what is pointed at, never the raw shape', () => {
    expect(describeAction({ type: 'annotate', annotation: { kind: 'label', x: 1, y: 1, text: 'Save' } })).toBe(
      'Point out “Save”'
    )
    expect(describeAction({ type: 'annotate', annotation: { kind: 'circle', x: 1, y: 1, radius: 20 } })).toBe(
      'Point out on screen'
    )
  })
})

describe('click labels', () => {
  it('names the control for every kind of click, falling back to the point', () => {
    expect(describeAction({ type: 'double-click', x: 1, y: 2, label: 'Report.pdf' })).toBe('Double-click “Report.pdf”')
    expect(describeAction({ type: 'right-click', x: 1, y: 2, label: 'Inbox' })).toBe('Right-click “Inbox”')
    expect(describeAction({ type: 'right-click', x: 1, y: 2 })).toBe('Right-click at 1, 2')
  })

  it('shows hidden characters in text to type, so the text on screen is the text typed', () => {
    // A right-to-left override makes "invoice\u202Egpj.exe" look like "invoiceexe.jpg".
    const line = describeAction({ type: 'type', text: 'invoice\u202Egpj.exe' })
    expect(line).toContain('invoice⟨U+202E⟩gpj.exe')
    expect(describeAction({ type: 'type', text: 'pay\u200Bpal.com' })).toContain('pay⟨U+200B⟩pal.com')
    expect(describeAction({ type: 'type', text: 'Hello there' })).toContain('Hello there')
  })
})
