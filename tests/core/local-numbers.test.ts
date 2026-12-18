import { describe, expect, it } from 'vitest'
import { parseLocalCommand } from '../../src/main/core/local-commands'

const elements = [
  { label: 'Reply', x: 100, y: 200 },
  { label: '', x: 1, y: 1 },
  { label: 'Archive', x: 300, y: 200 }
]

describe('show numbers, then click N (no model call)', () => {
  it('numbers the labelled controls in every language', () => {
    for (const phrase of ['show numbers', '번호 보여줘', '番号を表示', '显示编号']) {
      const shown = parseLocalCommand(phrase, { elements })
      expect(shown?.numbered).toEqual([elements[0], elements[2]])
      expect(shown?.actions[1]).toMatchObject({ type: 'annotate', annotation: { kind: 'label', text: '2', x: 300 } })
    }
  })

  it('clicks the numbered control by name', () => {
    const numbered = { at: 1000, targets: [elements[0]!, elements[2]!] }
    for (const phrase of ['click 2', '2', '2번', '2번 클릭', '2をクリック', '点击2']) {
      expect(parseLocalCommand(phrase, { now: 5000, numbered })?.actions).toEqual([
        { type: 'click', x: 300, y: 200, label: 'Archive' }
      ])
    }
  })

  it('marks a pick to ask first and uses its number up', () => {
    const numbered = { at: 1000, targets: [elements[0]!] }
    expect(parseLocalCommand('click 1', { now: 2000, numbered })).toMatchObject({ confirm: true, numbered: [] })
  })

  it('never guesses: expired, unknown or missing numbers go to the model', () => {
    const numbered = { at: 1000, targets: [elements[0]!] }
    expect(parseLocalCommand('click 1', { now: 1000 + 21_000, numbered })).toBeNull()
    expect(parseLocalCommand('click 5', { now: 2000, numbered })).toBeNull()
    expect(parseLocalCommand('click 1', { now: 2000 })).toBeNull()
    expect(parseLocalCommand('show numbers', { elements: [] })).toBeNull()
  })
})
