import { describe, expect, it } from 'vitest'
import { MAX_INSTRUCTIONS, parseRemember, withNote } from '../../src/main/core/memory'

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

  it('adds a line once, and refuses one that does not fit', () => {
    expect(withNote('', 'Use Apple Mail')).toBe('Use Apple Mail')
    expect(withNote('Be brief', 'Use Apple Mail')).toBe('Be brief\nUse Apple Mail')
    expect(withNote('Be brief\nUse Apple Mail', 'Use Apple Mail')).toBe('Be brief\nUse Apple Mail')
    expect(withNote('x'.repeat(MAX_INSTRUCTIONS - 3), 'Use Apple Mail')).toBeNull()
  })
})
