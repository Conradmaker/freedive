import { describe, expect, it } from 'vitest'
import { soundsFinished } from '../../src/main/audio/sentence-end'

describe('a request that closes its sentence', () => {
  it('ends on a Korean or Japanese closing verb ending', () => {
    for (const said of ['화면에서 마이크 버튼 눌러줘', '메일 앱 열어주세요.', '이거 요약해 줄래?', '아래로 스크롤해', '불 꺼', 'メールを開いてください', 'マイクを押して', '読んで']) {
      expect(soundsFinished(said), said).toBe(true)
    }
  })

  it('waits when the sentence may go on: a pause for thought, a joining ending, or English', () => {
    for (const said of ['메일 앱을', '카메라', '메일 열고', '답장 누르고 나서', '天気について', 'メールで', 'open the mail app', 'click Save', '줘']) {
      expect(soundsFinished(said), said).toBe(false)
    }
  })
})
