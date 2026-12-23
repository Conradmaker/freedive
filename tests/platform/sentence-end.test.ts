import { describe, expect, it } from 'vitest'
import { soundsFinished } from '../../src/main/audio/sentence-end'

describe('a request that closes its sentence', () => {
  it('ends on a Korean or Japanese closing verb ending', () => {
    for (const said of ['화면에서 마이크 버튼 눌러줘', '메일 앱 열어주세요.', '이거 요약해 줄래?', '아래로 스크롤해', '불 꺼', '글 올리기 눌러', '설정 열어', '역사 섹션으로 이동', '로그인 버튼 클릭', 'メールを開いてください', 'マイクを押して', '読んで']) {
      expect(soundsFinished(said), said).toBe(true)
    }
  })

  it('knows plain commands and questions, which used to wait the whole 0.9 s', () => {
    for (const said of [
      '위로 올려', '제목 바꿔', '이거 지워', '첫 번째 거 골라', '음악 멈춰', '재즈 틀어', '맨 위로 올라가', '여기에 제목 적어', '다시 읽어봐', '이거 취소',
      '회의 언제야?', '이거 얼마예요', '저장됐어', '지금 몇 시야', '다음 회의 어디예요', '메일 온 거 있어?', '이게 무슨 뜻이야?', '오늘 날씨 어때', '이거 어떻게 해?',
      '今何時ですか', '開いてもらえる', 'メールをお願いします', '现在几点', '这是什么', '你能打开吗', '大きくしてちょうだい',
      'क्रोम खोलो', 'नीचे जाओ', 'यह बंद कर दो', 'यह क्या है', 'open that one instead'
    ]) expect(soundsFinished(said), said).toBe(true)
  })

  it('waits when the sentence may go on: a pause for thought, a joining ending, or English', () => {
    for (const said of ['메일 앱을', '카메라', '메일 열고', '답장 누르고 나서', '메일 열어서', '이동하고', '天気について', 'メールで', 'open the mail app', 'click Save', '줘',
      '애써', '보내', '취소', '새 창을 띄워서', '제목 바꾸고', '회의 언제', '무슨 색', '메일에 있는', '파일이 있으면', '저장', '검색', '이 사진을', 'राहुल को', 'अगर हो तो', '把这个', 'click the second one and', '알려진', '찾아본']) {
      expect(soundsFinished(said), said).toBe(false)
    }
  })
})
