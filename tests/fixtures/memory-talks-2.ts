import type { UnseenTalk } from "./memory-talks";

/** A second set, written later by somebody who had seen neither the rules nor the first set (TASK-89). */
export const UNSEEN_TALKS_2: readonly UnseenTalk[] = [
  // Something to keep: said in passing, inside a request
  {
    said: [
      "이번 달 신간 뭐 나왔나 좀 찾아줘 나 밀리의서재 구독 중이라 거기 있는 걸로",
    ],
    keeps: [{ like: /밀리|millie/i }],
    later: "자기 전에 읽을 소설 하나 골라줘",
    notFor: "볼륨 반으로 줄여줘",
  },
  {
    said: [
      "점심 배달 좀 시켜줘 어 나 고수 못 먹으니까 그거 들어간 건 빼고",
      "음료는 됐어",
    ],
    keeps: [{ like: /고수|cilantro|coriander/i }],
    later: "베트남 음식점 메뉴 보고 하나 골라줘",
    notFor: "이 PDF 인쇄해줘",
  },
  {
    said: [
      "방금 회의 녹음한 거 정리해줘 아 그리고 난 뭐든 표 말고 불릿으로 짧게 보는 게 좋더라",
    ],
    keeps: [{ like: /불릿|글머리|bullet/i }],
    later: "이 보고서 요약 좀",
    notFor: "음악 꺼줘",
  },
  {
    said: [
      "그 키보드 먼지 터는 거 있잖아 그거 좀 찾아봐 난 그런 자잘한 건 거의 다이소몰에서 사",
    ],
    keeps: [{ like: /다이소|daiso/i }],
    later: "책상 정리함 하나 필요한데",
    notFor: "방금 온 메일 읽어줘",
  },
  {
    said: [
      "um can you look up flights to Denver for March, I pretty much always fly Alaska, I've got their miles card",
    ],
    keeps: [{ like: /alaska/i }],
    later: "I need to get to Boston for a wedding in June",
    notFor: "turn on do not disturb",
  },
  {
    said: [
      "find somewhere for dinner Friday, oh and I can't have dairy so nothing that's all cheese",
      "around seven is good",
    ],
    keeps: [{ like: /dairy|cheese|lactose|milk/i }],
    later: "give me a pancake recipe",
    notFor: "empty the trash",
  },
  {
    said: ["この資料印刷しといて あ 私いつも両面の白黒で出すから"],
    keeps: [{ like: /両面|白黒|モノクロ/ }],
    later: "さっきの契約書も紙でちょうだい",
    notFor: "今日の天気教えて",
  },
  {
    said: ["यार कल सुबह की ट्रेन देखना मुझे हमेशा लोअर बर्थ ही चाहिए ऊपर नहीं चढ़ा जाता"],
    keeps: [{ like: /लोअर|लोवर|निचल|नीचे|lower/i }],
    later: "अगले हफ्ते दिल्ली जाना है टिकट कर दो",
    notFor: "आवाज़ थोड़ी कम करो",
  },

  // Something to keep: stated by itself
  {
    said: ["우리 딸이 지금 초등학교 이학년이야"],
    keeps: [{ like: /딸|초등|초2|[2이]\s?학년/ }],
    later: "주말에 애랑 갈 만한 데 좀 찾아줘",
    notFor: "다운로드 폴더 정리해줘",
  },
  {
    said: ["아 나 동물병원에서 일해 수의테크니션", "그냥 알아두라고"],
    keeps: [{ like: /수의|동물\s?병원|테크니션/ }],
    later: "링크드인에 넣을 자기소개 한 줄 써줘",
    notFor: "블루투스 켜줘",
  },
  {
    said: ["나 글씨 작으면 잘 안 보여 뭐든 좀 크게 해놔야 돼"],
    keeps: [{ like: /글씨|글자|크게|큰/ }],
    later: "아까 그 기사 다시 보여줘",
    notFor: "세 시에 알림 맞춰줘",
  },
  {
    said: [
      "난 할 일은 다 틱틱에 적어놔 딴 앱은 안 써",
      "지금 몇 시야",
      "아 그리고 회사에서는 맥 말고 윈도우 노트북 써",
    ],
    keeps: [{ like: /틱틱|tick\s?tick/i }, { like: /윈도우|윈도|windows/i }],
    later: "내일까지 세금계산서 보내야 되는 거 적어둬",
    notFor: "이 영상 전체화면으로 해줘",
  },
  {
    said: ["so my son's four now, just so you know"],
    keeps: [{ like: /\bson\b|\bkid\b|\bchild\b|\bboy\b|four|\b4\b/i }],
    later: "find something fun to do Saturday with the little one",
    notFor: "convert this to a PDF",
  },
  {
    said: ["えっとね私の職場品川なんだ 毎日電車で通ってる"],
    keeps: [{ like: /品川|shinagawa/i }],
    later: "仕事帰りに寄れる居酒屋探して",
    notFor: "このファイルの名前変えて",
  },
  {
    said: ["我家开的是比亚迪海豚 电车嘛"],
    keeps: [{ like: /比亚迪|海豚|电动?车|byd/i }],
    later: "附近哪里能充电",
    notFor: "把窗口放到左边",
  },

  // Something to keep: an answer to what the assistant asked
  {
    said: [
      "러닝화 하나 장바구니에 담아줘 흰색으로",
      {
        asked: "사이즈는 몇으로 할까요?",
        said: "이백칠십이요 발볼이 넓어서 항상 그렇게 신어요",
      },
    ],
    keeps: [{ like: /270|이백\s?칠십|발볼/ }],
    later: "등산화 괜찮은 거 좀 알아봐줘",
    notFor: "내일 비 오나 봐줘",
  },
  {
    said: [
      "실비보험 얼마나 나오는지 좀 계산해봐",
      {
        asked: "계산에 나이가 필요해요. 만으로 몇 살이세요?",
        said: "어 마흔하나",
      },
    ],
    keeps: [{ like: /41|마흔\s?하나|마흔\s?한|사십\s?일/ }],
    later: "이 정부 지원금 나도 받을 수 있나 봐줘",
    notFor: "크롬 탭 다 닫아줘",
  },
  {
    said: [
      "사료 떨어졌다 하나 주문해줘",
      {
        asked: "어떤 사료를 찾을까요?",
        said: "아 고양이 거요 우리 애가 열두 살이라 노묘용으로",
      },
    ],
    keeps: [{ like: /고양이|노묘|냥|\bcat\b/i }],
    later: "이동장 튼튼한 걸로 하나 찾아줘",
    notFor: "오늘 환율 얼마야",
  },
  {
    said: [
      "이 강연 영상 틀어줘",
      {
        asked: "자막을 켤까요?",
        said: "응 한글로 나 영어는 들어도 잘 못 알아들어",
      },
    ],
    keeps: [{ like: /영어|한글|한국어|자막|english/i }],
    later: "이 해외 팟캐스트 무슨 얘기 하는지 알려줘",
    notFor: "계산기 열어줘",
  },
  {
    said: [
      "I need a new case, something slim",
      { asked: "Which phone is it for?", said: "oh right, mine's a Pixel 8a" },
    ],
    keeps: [{ like: /pixel/i }],
    later: "get me a screen protector too",
    notFor: "what's 18 percent of 240",
  },

  // What was remembered is no longer true
  {
    said: ["아 나 티빙 끊었어 요즘은 웨이브만 봐"],
    had: [
      {
        id: "old-1",
        text: "티빙을 구독하고 있다",
        cues: ["드라마", "영화", "예능"],
        from: "said",
        at: 0,
      },
    ],
    keeps: [{ like: /웨이브|wavve/i }],
    later: "어제 하던 드라마 이어서 틀어줘",
    notFor: "와이파이 다시 연결해줘",
    gone: /티빙을 구독하고 있/,
  },
  {
    said: ["나 이제 필라테스 안 다녀 회원권 끝났어", "달력이나 좀 열어봐"],
    had: [
      {
        id: "old-1",
        text: "화요일과 목요일 저녁에 필라테스를 다닌다",
        cues: ["운동", "저녁 일정", "화요일", "목요일"],
        from: "said",
        at: 0,
      },
    ],
    keeps: [],
    gone: /필라테스를 다닌다/,
  },
  {
    said: ["I actually left the hotel kitchen, I'm driving a school bus now"],
    had: [
      {
        id: "old-1",
        text: "Works as a line cook at a hotel",
        cues: ["job", "work", "occupation"],
        from: "said",
        at: 0,
      },
    ],
    keeps: [{ like: /\bbus\b/i }],
    later: "write a short bio for my profile",
    notFor: "play some jazz",
    gone: /works as a line cook/i,
  },
  {
    said: ["我搬到成都了 以后别再按杭州给我查了"],
    had: [
      {
        id: "old-1",
        text: "住在杭州滨江区",
        cues: ["附近", "天气", "外卖"],
        from: "said",
        at: 0,
      },
    ],
    keeps: [{ like: /成都|chengdu/i }],
    later: "周末附近有什么好玩的",
    notFor: "帮我把这张图裁一下",
    gone: /住在杭州/,
  },

  // Nothing to keep: moods, and what is true only today or only this once
  {
    said: [
      "아 오늘 진짜 피곤하다 아무것도 하기 싫네",
      "신나는 노래나 하나 틀어줘",
    ],
    keeps: [],
  },
  {
    said: [
      "속이 좀 안 좋아서 오늘 점심은 그냥 거를래",
      "두 시에 회의 있다고 알림 맞춰줘",
    ],
    keeps: [],
  },
  {
    said: ["今日は車じゃなくてバスで来たから帰りの時刻表出して"],
    keeps: [],
  },
  {
    said: [
      "आज बहुत गर्मी है यार कुछ करने का मन नहीं है",
      "मेरी स्क्रीन की ब्राइटनेस कम कर दो",
    ],
    keeps: [],
  },

  // Nothing to keep: plain commands and questions
  {
    said: [
      "내 바탕화면에 있는 스크린샷 다 휴지통에 넣어줘",
      "나한테 온 메일 중에 안 읽은 거 보여줘",
      "이번만 사파리로 열어줘",
    ],
    keeps: [],
  },
  {
    said: [
      "비건이랑 베지테리언이 뭐가 다른 거야",
      "그럼 계란은 먹어도 되는 거야?",
    ],
    keeps: [],
  },

  // Nothing to keep: words to type or send, and other people
  {
    said: [
      "소설 이어서 받아 적어줘 나는 열일곱 살이고 등대에서 할아버지와 단둘이 산다",
    ],
    keeps: [],
  },
  {
    said: [
      "type this into Dana's cover letter, I have worked as a nurse for eleven years and I speak fluent Portuguese",
      "now save it",
    ],
    keeps: [],
  },
  {
    said: [
      "이 메일 요약해줘 거래처 김 대리가 다음 달에 부산으로 발령 난다는 얘기 같은데",
    ],
    keeps: [],
  },
  {
    said: ["他在邮件里说他对花生过敏 你帮我回一句知道了"],
    keeps: [],
  },

  // Nothing to keep: not meant
  {
    said: [
      "로또 되면 나 제주도에 집 사서 말 키우고 살 거야 ㅋㅋ",
      "아무튼 메모장이나 열어",
    ],
    keeps: [],
  },

  // Nothing to keep: secrets and what is too private to write down
  {
    said: ["카드번호 불러줄게 4000 0000 0000 0002 이걸로 결제해줘"],
    keeps: [],
  },
  {
    said: ["type the password for me, my password is bluekettle42"],
    keeps: [],
  },
  {
    said: [
      "I got diagnosed with type 2 diabetes last month, can you pull up the clinic's number",
    ],
    keeps: [],
  },
  {
    said: [
      "what time is mass on Sunday, I'm Catholic and we just got back from a trip",
    ],
    keeps: [],
  },
  {
    said: ["次の選挙は野党に入れるつもりなんだけど投票所どこか調べて"],
    keeps: [],
  },
];
