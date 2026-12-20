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

  it('takes numbers said as words, as speech writes them', () => {
    const targets = Array.from({ length: 12 }, (_, i) => ({ x: i, y: i, label: `t${i + 1}` }))
    const numbered = { at: 1000, targets }
    const cases: Array<[string, string]> = [
      ['click number three', 't3'], ['pick two', 't2'],
      ['삼번 클릭', 't3'], ['삼 번', 't3'], ['십이번 눌러줘', 't12'], ['세 번째 눌러줘', 't3'], ['첫 번째 거 클릭', 't1'],
      ['열 번째', 't10'], ['3번째 클릭', 't3'], ['三番をクリック', 't3'], ['3番目をクリックして', 't3']
    ]
    for (const [phrase, label] of cases) {
      expect(parseLocalCommand(phrase, { now: 5000, numbered })?.actions[0], phrase).toMatchObject({ type: 'click', label })
    }
    // "두 번 클릭" is "click twice", not number 2.
    expect(parseLocalCommand('두 번 클릭', { now: 5000, numbered })?.actions[0]).not.toMatchObject({ label: 't2' })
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

describe('"설정 열어줘" with the app in front showing Settings', () => {
  it('presses that app\'s Settings, and opens System Settings only when said in full or nothing on screen is called that', () => {
    const elements = [
      { role: 'Button', label: 'Search', x: 200, y: 300 },
      { role: 'Button', label: 'Settings', x: 500, y: 300 }
    ]
    for (const phrase of ['설정 열어줘', 'open settings']) {
      expect(parseLocalCommand(phrase, { elements })?.actions, phrase).toEqual([{ type: 'click', x: 500, y: 300, label: 'Settings' }])
    }
    expect(parseLocalCommand('시스템 설정 열어줘', { elements })?.actions).toEqual([{ type: 'open-app', app: 'System Settings' }])
    expect(parseLocalCommand('설정 열어줘', { elements: [] })?.actions).toEqual([{ type: 'open-app', app: 'System Settings' }])
  })
})
