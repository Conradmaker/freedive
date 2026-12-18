import { describe, expect, it } from 'vitest'
import { MAX_NOTES, addNote, parseRemember, withMemory } from '../../src/main/core/memory'

describe('spoken memory (Skydive Memory)', () => {
  it('keeps what follows "remember that" or "from now on" in each language', () => {
    expect(parseRemember('Remember that I use Apple Mail for email.')?.note).toBe('I use Apple Mail for email')
    expect(parseRemember('from now on, reply in English')?.note).toBe('reply in English')
    expect(parseRemember('기억해 줘: 메일은 Apple Mail로')).toMatchObject({ note: '메일은 Apple Mail로', saved: '기억해 둘게요.' })
    expect(parseRemember('앞으로는 존댓말로 답해')?.note).toBe('존댓말로 답해')
    expect(parseRemember('覚えて：メールは Apple Mail')?.note).toBe('メールは Apple Mail')
    expect(parseRemember('记住：用 Apple Mail 发邮件')?.note).toBe('用 Apple Mail 发邮件')
    expect(parseRemember('याद रखो: मेल के लिए Apple Mail')?.note).toBe('मेल के लिए Apple Mail')
  })

  it('leaves tasks and questions alone', () => {
    for (const text of ['앞으로 가', 'go forward', 'remember the milk in my list', 'remember that tab?', 'scroll down']) {
      expect(parseRemember(text), text).toBeNull()
    }
  })

  it('adds a note once, and refuses one when memory is full', () => {
    expect(addNote([], 'Use Apple Mail')).toEqual(['Use Apple Mail'])
    const notes = ['Use Apple Mail']
    expect(addNote(notes, 'Use Apple Mail')).toBe(notes)
    expect(addNote(Array.from({ length: MAX_NOTES }, (_, i) => `note ${i}`), 'one more')).toBeNull()
  })

  it('the model reads the instructions, then the notes', () => {
    expect(withMemory({ customInstructions: 'Be brief', memory: ['Use Apple Mail'] })).toBe('Be brief\nUse Apple Mail')
    expect(withMemory({ memory: ['Use Apple Mail'] })).toBe('Use Apple Mail')
    expect(withMemory({})).toBe('')
  })
})
