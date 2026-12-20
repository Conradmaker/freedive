import { describe, expect, it } from 'vitest'
import { soundsFinished } from '../../src/main/audio/sentence-end'

describe('a request that closes its sentence', () => {
  it('ends on a Korean or Japanese closing verb ending', () => {
    for (const said of ['화면에서 마이크 버튼 눌러줘', '메일 앱 열어주세요.', '이거 요약해 줄래?', '아래로 스크롤해', '불 꺼', '글 올리기 눌러', '설정 열어', '역사 섹션으로 이동', '로그인 버튼 클릭', 'メールを開いてください', 'マイクを押して', '読んで']) {
      expect(soundsFinished(said), said).toBe(true)
    }
  })

  it('waits when the sentence may go on: a pause for thought, a joining ending, or English', () => {
    for (const said of ['메일 앱을', '카메라', '메일 열고', '답장 누르고 나서', '메일 열어서', '이동하고', '天気について', 'メールで', 'open the mail app', 'click Save', '줘']) {
      expect(soundsFinished(said), said).toBe(false)
    }
  })
})
