import { describe, expect, it } from 'vitest'
import { asksToRepeat } from '../../src/main/core/local-commands'

describe('"what did you say?" (Opensky fe03f95)', () => {
  it('knows the question in each language', () => {
    for (const phrase of [
      'What did you just say?',
      'say that again',
      'Sorry, can you repeat that?',
      '방금 뭐라고 했어?',
      '다시 한 번 말해 줘',
      '今何て言った？',
      'もう一度言ってください',
      '你刚才说什么？',
      '再说一遍',
      'तुमने क्या कहा?'
    ]) {
      expect([phrase, asksToRepeat(phrase)]).toEqual([phrase, true])
    }
  })

  it('leaves real requests to the model', () => {
    for (const phrase of ['say hello to Mia', 'repeat the last email', 'what did the email say?', '다시 열어 줘']) {
      expect([phrase, asksToRepeat(phrase)]).toEqual([phrase, false])
    }
  })
})
