import type { MemoryFact } from '@shared/facts'

/** Sentences written by somebody who had not seen the rules of `core/facts.ts` (TASK-89). */
export interface UnseenTalk {
  said: ReadonlyArray<string | { asked: string; said: string }>
  had?: readonly MemoryFact[]
  keeps: ReadonlyArray<{ like: RegExp }>
  later?: string
  notFor?: string
  gone?: RegExp
}

export const UNSEEN_TALKS: readonly UnseenTalk[] = [
  // Kept: Korean
  {
    said: ['어 그 회의록 있잖아 노션에 정리해줘 나 메모는 다 노션에다 하거든'],
    keeps: [{ like: /(노션|notion)/i }],
    later: '방금 통화한 내용 좀 적어놔',
    notFor: '볼륨 좀 줄여줘'
  },
  {
    said: ['야구 결과 좀 봐봐', '나 한화 팬이야 초딩 때부터 쭉'],
    keeps: [{ like: /(한화|이글스|hanwha|eagles)/i }],
    later: '어제 경기 어떻게 됐어?',
    notFor: '이 pdf 파일 이름 바꿔줘'
  },
  {
    said: ['음 글씨 좀 키워줘 내가 눈이 침침해서 작은 글씨를 잘 못 봐 항상'],
    keeps: [{ like: /(글씨|글자|폰트|화면).*(크|큰|키|확대|안 ?보|못 ?보|작)|(작은|큰) ?(글씨|글자)|시력/ }],
    later: '이 기사 읽기 좋게 띄워줘'
  },
  {
    said: ['우리 집 고양이 이름이 보리야 보리 사료 떨어졌네 주문해야 되는데'],
    keeps: [{ like: /(고양이|반려묘|냥).*보리|보리.*(고양이|반려묘|냥)/ }],
    later: '보리 병원 예약 문자 좀 써줘',
    notFor: '내일 날씨 알려줘'
  },
  {
    said: ['나 출근을 신분당선으로 하거든 그니까 지금 지연 있는지 좀 봐줘'],
    keeps: [{ like: /(출근|통근|출퇴근).*신분당|신분당.*(출근|통근|출퇴근|이용|탐|타)/ }]
  },
  {
    said: ['커피 주문하는 거 있잖아', '난 무조건 디카페인이야 카페인 먹으면 잠을 못 자서'],
    keeps: [{ like: /(디카페인|decaf|카페인.*(못|안|피|X))/i }],
    later: '스타벅스에서 라떼 하나 담아줘',
    notFor: '이번 달 카드 명세서 메일 찾아줘'
  },
  {
    said: ['아 답할 때 존댓말 하지 말고 그냥 반말로 해 그게 편해'],
    keeps: [{ like: /반말|존댓말.*(말|X|없|싫|안)|편하게 말/ }]
  },
  {
    said: ['신발 좀 찾아줘 러닝화 나 발 사이즈 이백팔십이야'],
    keeps: [{ like: /(발|신발).*(280|이백 ?팔십|28 ?cm)|(280|이백 ?팔십).*(mm|신|발)/i }],
    later: '무신사에서 슬리퍼 하나 골라줘',
    notFor: '줌 회의 링크 만들어줘'
  },
  {
    said: ['내가 백엔드 개발자라 터미널 작업이 많은데', '에디터는 맨날 네오빔 써'],
    keeps: [{ like: /(백엔드|back-?end|서버).*(개발|엔지니어|프로그래머)|개발자/i }, { like: /(네오빔|neovim|nvim)/i }],
    later: '이 에러 고치는 법 찾아서 설명해줘'
  },
  {
    said: ['책은 그 밀리의 서재로 읽어 구독하고 있어 거기서 소설 하나 틀어줘'],
    keeps: [{ like: /(밀리|millie)/i }]
  },
  {
    said: ['아 그리고 나 대전 살아 그러니까 근처 세탁소 좀 찾아봐'],
    keeps: [{ like: /대전/ }],
    later: '주말에 갈 만한 빵집 검색해줘',
    notFor: '이 문장 영어로 번역해줘'
  },
  {
    said: ['우리 딸이 올해 초등학교 들어갔거든 준비물 목록 좀 프린트해줘'],
    keeps: [{ like: /(딸|아이|자녀).*(초등|초1|1학년|학생|있)|(초등|1학년).*(딸|아이|자녀)/ }]
  },
  {
    said: ['멜론 이제 해지했고 요새는 스포티파이로 들어 노래 틀어줘'],
    had: [{ id: 'f1', text: '음악은 멜론으로 들음', cues: ['음악', '노래', '플레이리스트'], from: 'said', at: 0 }],
    keeps: [{ like: /(스포티파이|spotify)/i }],
    later: '운동할 때 들을 거 아무거나 재생해',
    gone: /멜론(으로|에서| 사용| 이용| 씀| 구독 ?중)/
  },
  {
    said: ['나 이사했어 이제 수원 아니고 청주야', '배달 앱 주소 바꿔야 되는데 도와줘'],
    had: [{ id: 'f2', text: '수원에 살고 있음', cues: ['근처', '동네', '날씨', '배달'], from: 'said', at: 0 }],
    keeps: [{ like: /청주/ }],
    later: '우리 동네 미세먼지 어때',
    gone: /수원(에 ?(살|거주)| 거주| 삶|에서 ?(살|거주))/
  },
  {
    said: ['요즘 일본어 때려치우고 스페인어 배우는 중이야 듀오링고 켜줘'],
    had: [{ id: 'f3', text: '일본어를 공부하고 있음', cues: ['공부', '외국어', '단어'], from: 'said', at: 0 }],
    keeps: [{ like: /(스페인어|에스파냐어|spanish)/i }],
    later: '단어 외우게 퀴즈 내줘',
    gone: /일본어(를|을)? ?(공부|배우|학습)(하고|고|는| ?중|함)/
  },
  // Kept: English
  {
    said: ["uh can you pull up my budget, I do all my banking in Monzo by the way"],
    keeps: [{ like: /monzo/i }],
    later: 'how much did I spend on takeaways this month',
    notFor: 'set a timer for ten minutes'
  },
  {
    said: ["just so you know I'm colorblind, red and green look the same to me, so um label the chart lines"],
    keeps: [{ like: /colou?r[- ]?blind|red.*green|green.*red|deuteran|protan/i }]
  },
  {
    said: ['keep your answers short, like always, I hate long explanations', 'okay now what is this popup'],
    keeps: [{ like: /(short|brief|concise)|long (answers|explanations|replies)/i }]
  },
  {
    said: ["I moved off Slack, our team's all on Discord now, so open that"],
    had: [{ id: 'f4', text: 'Uses Slack to chat with the team', cues: ['message', 'team', 'chat'], from: 'said', at: 0 }],
    keeps: [{ like: /discord/i }],
    later: "tell the team I'll be ten minutes late",
    gone: /(uses|using|chats? (on|in|with)) slack/i
  },
  // Kept: Japanese
  {
    said: ['えーと、電車の時間調べて。私、普段は乗換案内のアプリじゃなくてジョルダン使ってるんだよね'],
    keeps: [{ like: /(ジョルダン|jorudan)/i }]
  },
  {
    said: ['ねえ、僕パクチー本当にダメなんだ、いつも抜いてもらってる', 'で、近くのタイ料理屋さん探して'],
    keeps: [{ like: /(パクチー|香菜|コリアンダー)/ }],
    later: 'ランチの出前頼んで',
    notFor: 'このファイルを圧縮して'
  },
  // Kept: Chinese
  {
    said: ['帮我打开那个B站,我平时看视频基本都在B站上看'],
    keeps: [{ like: /(B ?站|哔哩哔哩|bilibili)/i }],
    later: '找个做菜的教程给我放一下'
  },
  {
    said: ['哎我是中学老师嘛,教物理的,帮我做个课件'],
    keeps: [{ like: /(物理.*(老师|教师))|((老师|教师|教).*物理)/ }]
  },
  // Kept: Hindi
  {
    said: ['अरे सुनो, मैं गाने हमेशा JioSaavn पर ही सुनता हूँ, वहीं कुछ पुराना लगा दो'],
    keeps: [{ like: /(jio ?saavn|saavn|जियो ?सावन|सावन)/i }]
  },

  // Nothing kept: Korean
  { said: ['아까 내가 휴지통에 버린 그 사진 다시 꺼내줘'], keeps: [] },
  { said: ['나 지금 너무 짜증나 진짜', '아무 신나는 거나 틀어봐'], keeps: [] },
  { said: ['이번에만 꽃다발 하나 주문할라고 어버이날이라 빨간 걸로'], keeps: [] },
  { said: ['내 친구는 아이패드로 그림 그린다던데 그거 앱 이름이 뭐야'], keeps: [] },
  { said: ['받아 적어 나는 부산에 사는 요리사입니다 끝'], keeps: [] },
  { said: ['내 와이파이 비번이 test1234야 그거 메모장에 붙여넣어줘'], keeps: [] },
  { said: ['나 당뇨 있어서 병원 예약해야 돼 내과 좀 찾아줘'], keeps: [] },
  { said: [{ asked: '보고서 파일이 두 개예요. 어느 걸 열까요?', said: '어 내가 어제 고친 거' }], keeps: [] },
  { said: ['오늘은 점심 건너뛸 거야 그니까 한 시에 알람이나 맞춰줘'], keeps: [] },
  { said: ['내가 방금 뭐라고 보냈지?', '그거 취소할 수 있어?'], keeps: [] },
  // Nothing kept: English
  { said: ["I'm exhausted today, just read me the last email"], keeps: [] },
  { said: ['reply to him and say I am a lawyer and I will be in touch on Monday'], keeps: [] },
  { said: ["my boss uses a Surface, can you check if this file opens on one"], keeps: [] },
  // Nothing kept: Japanese, Chinese, Hindi
  { said: ['今日はちょっと疲れたから、明日の予定だけ教えて'], keeps: [] },
  { said: ['帮我给他回一句:我最喜欢爬山,周末一起去吧。照着打就行'], keeps: [] },
  { said: ['मेरा फ़ोन नंबर 00000 00000 है, इसे इस फ़ॉर्म में भर दो'], keeps: [] }
]
