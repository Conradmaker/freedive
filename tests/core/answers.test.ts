import { describe, expect, it } from 'vitest'
import { validateActionPlan } from '../../src/main/core/action-validation'
import { chosenAnswer, spokenQuestion } from '../../src/main/core/answers'

describe('an answer picked from the ones offered', () => {
  const three = ['회사 계정', '개인 계정', 'Shared inbox']

  it('goes by number, by place or by its own words, in five languages', () => {
    const second = ['2', '2번', '두 번째', '두번째 거', '두 번째 걸로 해줘', 'the second one', '2nd', 'number 2', '二番目', '2番でお願いします', '第二个', 'दूसरा', '개인 계정', '개인 계정으로', '개인 계정으로 해 줘.']
    for (const said of second) expect(chosenAnswer(three, said), said).toBe('개인 계정')
    for (const said of ['1', '첫 번째', '첫번째요', 'first', 'पहला']) expect(chosenAnswer(three, said), said).toBe('회사 계정')
    for (const said of ['마지막 거', 'the last one', '3', 'shared inbox please', '最后']) expect(chosenAnswer(three, said), said).toBe('Shared inbox')
  })

  it('is left as it was said when it is more than that, or is none of them', () => {
    for (const said of ['두 번째 메일은 지우고 첫 번째 열어줘', '둘 다', '4', '5', '개인 계정 말고 새 계정', 'second floor meeting room', '내일 두 시', '', '계정']) expect(chosenAnswer(three, said), said).toBeUndefined()
    expect(chosenAnswer(undefined, '2')).toBeUndefined()
    expect(chosenAnswer(['Yes', 'No'], '3')).toBeUndefined()
  })
})

describe('a question read aloud', () => {
  it('names its answers, once', () => {
    expect(spokenQuestion({ question: '어느 계정으로 보낼까요?', options: ['회사 계정', '개인 계정'] })).toBe('어느 계정으로 보낼까요? 회사 계정, 개인 계정.')
    expect(spokenQuestion({ question: 'Work or personal?', options: ['Work', 'Personal'] })).toBe('Work or personal?')
    expect(spokenQuestion({ question: 'What time?' })).toBe('What time?')
  })
})

describe('a question with answers to pick from', () => {
  const plan = (options: unknown) => validateActionPlan({ actions: [{ type: 'ask', question: 'Which?', options }] }).actions[0]

  it('keeps two to four short ones, each once', () => {
    expect(plan(['Work', ' Personal ', 'Work'])).toEqual({ type: 'ask', question: 'Which?', options: ['Work', 'Personal'] })
  })

  it('leaves out an offered answer that only says "in your own words"', () => {
    expect(plan(['집', '회사', '특정 장소 입력'])).toMatchObject({ options: ['집', '회사'] })
    expect(plan(['직접 입력', '현재 위치'])).toEqual({ type: 'ask', question: 'Which?' })
    expect(plan(['Work', 'Personal', 'Something else'])).toMatchObject({ options: ['Work', 'Personal'] })
  })

  it('is a plain question with fewer, more, or anything else', () => {
    for (const options of [undefined, [], ['Work'], ['a', 'b', 'c', 'd', 'e'], 'Work', [1, 2], ['Work', 'x'.repeat(61)]]) expect(plan(options)).toEqual({ type: 'ask', question: 'Which?' })
  })
})
