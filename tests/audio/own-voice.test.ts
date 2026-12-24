import { describe, expect, it } from 'vitest'
import { withoutOwnVoice } from '../../src/main/audio/own-voice'

// What Apple's recognizer really wrote on 2026-12-24 when Freedive's sentence came back through the microphone, alone
// and with a person over it (tests/live/voice-overlap-live.test.ts).
const EN = ['Photo 2 has its star now. I am moving on to the next photo.']
const KO = ['2번 사진에 별표를 달았어요. 이어서 다음 사진으로 넘어갈게요.']
const rest = (heard: string, spoken: string[]): string => withoutOwnVoice(heard, spoken).rest

describe("Freedive's own voice in what was heard", () => {
  it.each([
    ['Photos.', EN],
    ['Photo two.', EN],
    ['Photo 2 as it starved now.', EN],
    ['Photos do as it star now.', EN],
    ['Photo 2 and start now. I am moving on the next photo.', EN],
    ['Photo 10 as it star now.', ['Photo 10 has its star now.']],
    ['이번', KO],
    ['이번 사진에 별표를 알았어요.', KO],
    ['이번 사진에 별표를 알았어요. 이어서 다음 사진으로 넘어 갈게요.', KO],
    ['打开设置', ['打开设置窗口']],
    ['設定を開いて', ['設定を開いてください']],
    ['Open, the MAILBOX settings!', ['Open the mailbox settings']]
  ])('hears nobody else in %j', (heard, spoken) => {
    expect(withoutOwnVoice(heard, spoken)).toEqual({ rest: '', own: true })
  })

  it.each([
    ['No, use the heart instead of a star.', EN],
    ['Stop.', EN],
    ['아니 별표 말고 하트로 해줘.', KO],
    ['그만해.', KO],
    ['네', ['저장하겠네요. 저장할까요?']],
    ['메일을 보내줘', ['설정을 열어줘']],
    ['关闭窗口', ['打开设置窗口']],
    ['メールを送って', ['設定を開いてください']]
  ])('leaves %j as it was said', (heard, spoken) => {
    expect(withoutOwnVoice(heard, spoken)).toEqual({ rest: heard, own: false })
  })

  it('keeps only what the person said over it', () => {
    expect(rest('이번 사진에 그만해', KO)).toBe('그만해')
    expect(rest('이번 사진에 별표를 알았어요. 하트로 바꿔 줘', KO)).toBe('하트로 바꿔 줘')
    expect(rest('Photo 2. No.', EN)).toBe('No.')
    expect(rest('Photo 2 has its. No, use a heart instead', EN)).toBe('No, use a heart instead')
    // "star. No" is how "star now" sounds: the word goes, the request stays.
    expect(rest('Photo 2 has its star. No, use a heart instead', EN)).toBe('use a heart instead')
    expect(rest('設定を開いて止めて', ['設定を開いています'])).toBe('止めて')
  })

  it('has nothing to take away when it said nothing', () => {
    expect(withoutOwnVoice('scroll down', [])).toEqual({ rest: 'scroll down', own: false })
    expect(withoutOwnVoice('...', ['anything'])).toEqual({ rest: '...', own: false })
  })
})
