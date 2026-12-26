import { describe, expect, it } from 'vitest'
import { soundsFinished, soundsUnfinished } from '../../src/main/audio/sentence-end'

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

  it('knows the rest of the plain commands, and what is asked with a question mark', () => {
    for (const said of [
      '소리 줄여', '글씨 좀 키워', '밝기 낮춰줄래', '이거 휴지통에 버려', '전화 끊어', '파일 다운받아', '이 광고 건너뛰어', '창 최소화', '이름순으로 정렬', '댓글 좀 보자', '그냥 둬', '저기다 놔', '그거 열어 봐라',
      'もう終わった？', '把字幕打开', '把这个窗口关掉', '把它归档', '快点呗'
    ]) expect(soundsFinished(said), said).toBe(true)
    for (const said of ['把字幕', '把字幕打开，然后', '글자', '최소', '소리 줄여서', '이거 두자마자']) expect(soundsFinished(said), said).toBe(false)
  })

  it('hears that more is to come after a joining verb, and not in a word that only ends alike', () => {
    for (const said of ['소리 줄이고', '창 최소화하고', '위로 올리고', '두 번째 영상 틀고', '이거 지우고 나서', '새 탭 만든 다음', '음악 멈춘 뒤에', '맨 위로 올라가서', '이름 바꿔서', '저기 음', '그러니까 어']) expect(soundsUnfinished(said), said).toBe(true)
    // Each of these waited two seconds for a rest that never came: "어" was taken for a hesitation wherever it stood.
    for (const said of ['전화 끊어', '노래 틀어', '고등어', '이거 풀어', '다음 거 들어', '웃음', '마음', '창고', '참고']) expect(soundsUnfinished(said), said).toBe(false)
  })
})
