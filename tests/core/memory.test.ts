import { describe, expect, it } from 'vitest'
import { MAX_NOTES, addNote, parseRemember, parseRoutine, parseSaveLast, routineFor, withMemory } from '../../src/main/core/memory'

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

  it('saves a routine from "when I say …" in each language, and finds it by its phrase', () => {
    expect(parseRoutine('When I say morning, open Mail and Calendar.')).toMatchObject({
      note: 'When I say “morning”, open Mail and Calendar',
      saved: 'Got it. Say “morning” and I’ll do that.'
    })
    expect(parseRoutine('"아침"이라고 하면 메일 열어줘')?.note).toBe('When I say “아침”, 메일 열어줘')
    expect(parseRoutine('「朝」と言ったら、メールを開いて')?.note).toBe('When I say “朝”, メールを開いて')
    expect(parseRoutine('当我说早上，打开邮件')?.note).toBe('When I say “早上”, 打开邮件')
    for (const text of ['open Mail', 'remember that I say hi', 'what did you say?']) expect(parseRoutine(text), text).toBeNull()

    const notes = ['I use Apple Mail', 'When I say “morning”, open Mail and Calendar', 'When I say “아침”, 메일 열어줘']
    expect(routineFor(notes, 'Morning!')).toBe('open Mail and Calendar')
    expect(routineFor(notes, '아침')).toBe('메일 열어줘')
    expect(routineFor(notes, 'good morning')).toBeUndefined()
  })

  it('saves the last request as a routine, and leaves "save it as PDF" to the app', () => {
    const last = 'open Mail and Calendar'
    expect(parseSaveLast('Save that as a routine called morning.', last)).toMatchObject({ note: 'When I say “morning”, open Mail and Calendar' })
    expect(parseSaveLast('방금 거 아침 루틴으로 저장해줘', last)?.note).toBe('When I say “아침”, open Mail and Calendar')
    expect(parseSaveLast('今のを「朝」というルーティンとして保存して', last)?.note).toBe('When I say “朝”, open Mail and Calendar')
    expect(parseSaveLast('把刚才的保存为例程早上', last)?.note).toBe('When I say “早上”, open Mail and Calendar')
    expect(parseSaveLast('save that as a routine called morning', undefined)).toBeNull()
    for (const text of ['save it as PDF', '이거 PDF로 저장해줘', 'call it a day']) expect(parseSaveLast(text, last), text).toBeNull()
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
