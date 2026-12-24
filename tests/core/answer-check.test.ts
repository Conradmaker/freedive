import { describe, expect, it } from 'vitest'
import { answerCheckPrompt, answerWrong, saidOnlyBehind } from '../../src/main/core/answer-check'

describe('an answer worked out once more', () => {
  it('gives the pages as they are read, and the answer last', () => {
    const { user } = answerCheckPrompt('가장 싼 건?', [{ name: '귤밭', text: '58,000원' }, { name: '동굴', text: '64,000원' }], '동굴, 64,000원')
    expect(user).toMatch(/=== 귤밭\n58,000원\n=== 동굴\n64,000원\nAnswer to check: 동굴/)
  })
  it('knows what only the pages behind a list say', () => {
    const list = '가람체육센터\n월 60,000원부터\n누리스포츠센터\n월 55,000원부터'
    const pages = ['가람체육센터\n저녁반 | 평일 19:00 | 70,000원\n사물함 5,000원', '누리스포츠센터\n저녁반 | 평일 20:00 | 55,000원\n사물함 무료']
    expect(saidOnlyBehind('아내랑 평일 저녁 수영반을 다니려고 해. 제일 싼 곳 알려줘. 사물함은 안 쓸 거야', list, pages)).toEqual(['평일', '저녁', '사물함'])
    expect(saidOnlyBehind('제일 싼 센터 알려줘', list, pages)).toEqual([])
    expect(saidOnlyBehind('Which of these is cheapest with breakfast?', 'Alder\nBirch', ['Breakfast included', 'No breakfast'])).toEqual(['breakfast'])
  })
  it('says what came out instead only when they differ', () => {
    expect(answerWrong('{"work":"귤밭 58,000 < 동굴 64,000","result":"귤밭, 58,000원","right":"no","actions":[]}')).toEqual({ work: '귤밭 58,000 < 동굴 64,000', result: '귤밭, 58,000원' })
    expect(answerWrong('{"work":"…","result":"귤밭","right":"yes"}')).toBeUndefined()
    expect(answerWrong('')).toBeUndefined()
  })
})
