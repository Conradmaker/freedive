import type { Dict } from './en'

export const ko: Dict = {
  meta: {
    title: 'Freedive: 말만 하면 컴퓨터가 합니다',
    description:
      'macOS, Windows, Linux에서 쓰는 오픈소스 컴퓨터 조작 도우미. ⌃Space를 누르고 말하면 클릭하고, 입력하고, 스크롤합니다. 쓰고 있는 ChatGPT·Claude·Google 구독이나 로컬 모델로 움직입니다.'
  },
  nav: {
    how: '작동 방식',
    features: '기능',
    brains: '모델',
    safety: '안전',
    faq: '자주 묻는 질문',
    get: '설치하기',
    menu: '메뉴',
    close: '닫기',
    language: '언어',
    theme: '라이트·다크 바꾸기',
    skip: '본문으로 건너뛰기'
  },
  hero: {
    badge: '무료 오픈소스',
    title: ['말만 하세요.', '컴퓨터가 합니다.'],
    sub: '늘 쓰던 앱에서 Freedive가 대신 클릭하고, 입력하고, 스크롤합니다. 위험한 일은 먼저 묻고, 이미 내고 있는 AI 구독으로 움직입니다.',
    primary: '설치하기',
    secondary: 'GitHub에서 별 주기',
    note: 'Freedive 계정도, 사용 기록 수집도 없습니다.'
  },
  demo: {
    label: 'Freedive가 데스크톱에서 일하는 모습',
    play: '재생',
    pause: '일시정지',
    call: '{key}를 누르면 다시 시작합니다',
    idle: 'Freedive에게 할 일을 말해 보세요…',
    stopped: '멈췄습니다. 남아서 도는 일은 없습니다.',
    look: '화면을 보는 중',
    tabs: [
      { title: '말 한마디로 앱 두 개', ask: '지우 메일에 있는 회의 캘린더에 넣어줘' },
      { title: '보내기 전에 확인', ask: '간다고 답장해줘' },
      { title: '누르지 않고 가리키기만', ask: '보관 버튼 어디 있어?' }
    ],
    openMail: '지우 님 메일 여는 중',
    openCal: '캘린더 여는 중',
    addEvent: '목요일 오후 3시에 넣는 중',
    doneMeeting: '디자인 리뷰를 캘린더에 넣었습니다',
    typing: '답장 쓰는 중',
    askTitle: '김지우 님에게 보낼까요?',
    askWhy: '메시지를 보냅니다 · 직접 눌러 보세요',
    allow: '보내기',
    deny: '보내지 않기',
    sending: '보내는 중',
    doneSent: '답장을 보냈습니다',
    denied: '보내지 않았습니다. 쓴 글은 그대로 있습니다.',
    here: '여기 있습니다. 누르지는 않았어요.',
    menu: ['파일', '편집', '보기', '윈도우'],
    clock: '(화) 9:41',
    mail: {
      app: '메일',
      from: '김지우',
      initial: '지',
      subject: '디자인 리뷰',
      preview: '목요일에 볼 수 있을까요…',
      body: ['안녕하세요! 새 화면이 나왔어요.', '같이 보고 싶은데', '목요일 오후 3시', '괜찮으세요?'],
      others: [
        { from: '민준', initial: '민', subject: '금요일 점심', preview: '강변에 새로 생긴 데 어때요?' },
        { from: '결제팀', initial: '결', subject: '청구서 2041', preview: '청구서를 첨부합니다.' }
      ],
      reply: '지우 님에게 답장…',
      typed: '목요일 3시 좋아요. 그때 봬요!',
      send: '보내기',
      sent: '보냄',
      archive: '보관'
    },
    cal: { app: '캘린더', days: ['월', '화', '수', '목', '금'], busy: ['아침 회의', '기획', '운동'], event: '디자인 리뷰', time: '오후 3시' }
  },
  brands: { title: '쓰고 있는 구독, API 키, 로컬 모델이면 됩니다' },
  shift: {
    text: '무엇을 할지는 이미 알고 있습니다. 나머지는 클릭입니다. 열고, 찾고, 옮겨 적고, 보내기를 누르는 일. 그 클릭을 Freedive가 합니다.',
    stats: [
      { value: 3.5, decimals: 1, unit: '초', label: '가장 빠른 조합으로 일상 과제 하나를 끝낸 평균 시간¹' },
      { value: 5, decimals: 0, unit: '/5', label: '직접 잰 모델 14개가 저마다 끝낸 과제 수¹' },
      { value: 34, decimals: 0, unit: '가지', label: '모델 연결 방법. 구독, API 키, 로컬 서버' },
      { value: 0, decimals: 0, unit: '장', label: '저장하는 화면. 음성도 남기지 않습니다' }
    ],
    note: '¹ 파일 아홉 개 정리, 주문서 채우기 같은 연습 과제 다섯 개를 M2 Pro에서 한 번씩 잰 값입니다(2026년 12월 24일). Mac 한 대로 잰 작은 표본이라 환경에 따라 다릅니다.',
    link: '측정 방법 보기'
  },
  how: {
    title: '보고, 정하고, 움직입니다.',
    sub: '일이 끝나거나 멈추라고 할 때까지 반복합니다.',
    steps: [
      { title: '보고 있는 화면을 함께 봅니다.', text: '지금 쓰는 화면의 스크린샷 한 장과 그 안의 버튼 이름을 읽습니다.' },
      { title: '계획이 다 서기 전에 시작합니다.', text: '모델이 다음 단계를 흘려보내는 대로 받아서, 첫 클릭부터 바로 합니다.' },
      { title: '제대로 됐는지 직접 확인합니다.', text: '한 단계마다 창이 바뀌어야 할 대로 바뀌었는지 보고, 이어 가거나 다시 해 봅니다.' }
    ],
    visual: {
      window: '주문서',
      controls: ['이름', '수량', '주문하기'],
      plan: ['이름 칸 누르기', '“박하늘” 입력하기', '수량을 3으로 바꾸기', '주문하기 누르기'],
      planTitle: '다음 단계',
      streaming: '아직 쓰는 중',
      name: '박하늘',
      done: '주문 완료',
      checked: '확인됨: 창 제목이 “주문 완료”로 바뀜'
    }
  },
  features: {
    title: '옆자리 동료에게 말하듯 하세요.',
    sub: '화면 위쪽의 작은 패널 하나가 전부입니다.',
    steer: {
      title: '하다가 말을 바꿔도 됩니다.',
      text: '일하는 중에 “다른 계정으로 해줘”라고 하면 방향을 바꿔 이어서 합니다.',
      lines: ['sam@work로 로그인하는 중', '다른 계정으로 해줘', 'sam@home으로 바꾸는 중', '로그인했습니다']
    },
    instant: {
      title: 'AI가 필요 없는 일도 있습니다.',
      text: '간단한 요청은 스크린샷도 모델도 거치지 않고 바로 실행합니다.',
      lines: ['닫은 탭 다시 열어줘', '아래로 스크롤', '다운로드 폴더 열어줘', '세 번 실행 취소', '유튜브에서 로파이 찾아줘'],
      tag: '바로 실행'
    },
    point: {
      title: '어디 있는지 물어보세요.',
      text: '“저장 버튼 어디 있어?”라고 하면 동그라미만 치고 누르지 않습니다.',
      ask: '저장 버튼 어디 있어?',
      found: '여기 있습니다.',
      buttons: ['열기', '공유', '저장']
    },
    dictate: {
      title: '말한 그대로 받아씁니다.',
      text: '“받아쓰기 시작”이라고 하면 그다음부터는 말한 대로 입력합니다.',
      typed: '출시는 월요일로 미루고 팀에는 오늘 알릴게요.'
    },
    habits: {
      title: '한 번만 고쳐 주세요.',
      text: '고쳐 준 내용은 클릭 한 번으로 다음에도 쓰고, 규칙을 직접 적어도 됩니다.',
      rules: ['메일 서명은 “하늘 드림”', '링크는 Safari로 열기', '날짜는 12월 24일처럼'],
      keep: '기억함'
    },
    rehearse: {
      title: '맡기기 전에 지켜보세요.',
      text: '“리허설만”을 켜면 포인터로 누를 곳만 보여 주고 실제로는 누르지 않습니다.',
      tag: '리허설',
      buttons: ['취소', '모두 삭제']
    },
    agents: {
      title: '다른 에이전트도 일을 맡깁니다.',
      text: 'Claude Code나 Codex 같은 MCP 클라이언트가 화면 작업을 부탁할 수 있습니다. 확인을 받는 규칙은 똑같습니다.',
      command: 'electron . --cli run "다운로드 폴더 열어줘"',
      lines: ['다운로드 폴더 여는 중', '끝났습니다']
    }
  },
  showcase: {
    title: '나머지는 조용한 창 하나에.',
    sub: '무엇을 했는지, 어떤 모델을 썼는지, 어디까지 알아서 해도 되는지 여기서 봅니다.',
    tabs: [
      { id: 'session', title: '세션', text: '요청을 입력하거나 하던 일을 이어서 합니다.' },
      { id: 'activity', title: '기록', text: '요청마다 단계와 걸린 시간, 누가 허용했는지 남습니다.' },
      { id: 'models', title: '모델', text: '구독, API 키, 로컬 서버를 한 목록에서 고릅니다.' },
      { id: 'settings', title: '설정', text: '언제 물을지, 무엇을 뺄지, 얼마나 빨리 움직일지 정합니다.' }
    ],
    alt: 'Freedive 앱의 {name} 화면'
  },
  brains: {
    title: '모델은 쓰던 것으로.',
    sub: 'ChatGPT, Claude, Google의 공식 도구를 그대로 실행하고 로그인 정보는 복사하지 않습니다. 아래는 직접 재 보고 고른 조합입니다. 큰 모델이 일을 하고, 작은 모델이 말한 버튼을 찾습니다.',
    want: '이런 분께',
    pair: '조합',
    need: '필요한 것',
    time: '과제당 평균 시간',
    seconds: '{n}초',
    rows: [
      { want: '가장 먼저 움직이게', brain: 'Gemma 4 31B', maker: 'Ollama', quick: 'clef', need: 'Ollama Cloud 키', seconds: 3.5 },
      { want: '가볍고 빠르게', brain: 'GLM-5.3 Flash', maker: 'Ollama', quick: 'clef', need: 'Ollama Cloud 키', seconds: 4.7 },
      { want: '빠르고 정확하게', brain: 'Claude Sonnet 5.6', maker: 'Claude', quick: 'clef', need: 'Claude 구독, Ollama 키', seconds: 5.7 },
      { want: '로그인 하나로 둘 다', brain: 'Muse Ember 1.1', maker: 'OpenCode Go', quick: 'jev-1.16', need: 'OpenCode Go', seconds: 5.9 },
      { want: '긴 일도 꾸준하게', brain: 'GPT-6.1 Terra', maker: 'ChatGPT', quick: 'clef', need: 'ChatGPT 구독, Ollama 키', seconds: 6.5 },
      { want: '두루 무난하게', brain: 'Step 5', maker: 'Step', quick: 'clef', need: 'Step Plan, Ollama 키', seconds: 6.5 }
    ],
    local: '아무것도 밖으로 내보내고 싶지 않다면 Ollama나 LM Studio의 로컬 모델을 쓰세요.',
    link: '전체 벤치마크'
  },
  safety: {
    title: '언제나 사람 손이 먼저입니다.',
    sub: '마우스를 움직이거나 키를 누르면 바로 손을 뗍니다. Esc를 두 번 누르면 전부 멈춥니다.',
    pad: {
      working: 'Freedive가 일하는 중',
      yours: '직접 조작하는 중',
      stopped: '멈춤',
      hint: '이 안에서 마우스를 움직여 보세요',
      hintTouch: '여기를 눌러 보세요',
      back: '손을 떼면 이어서 합니다',
      again: '다시 시작'
    },
    items: [
      { title: '위험한 일은 기다립니다.', text: '보내기, 삭제, 결제는 허락을 받고 합니다. 네, 아니요로 답하거나 다르게 하라고 해도 됩니다.' },
      { title: '비밀번호는 건드리지 않습니다.', text: '비밀번호 칸은 절대 만지지 않습니다. 1Password나 은행처럼 제외한 앱이 앞에 있으면 멈춥니다.' },
      { title: '녹화하지 않습니다.', text: '화면과 음성은 저장하지 않습니다. 기억한 내용은 이 컴퓨터에 두고 언제든 지울 수 있습니다.' },
      { title: '웹페이지의 말은 듣지 않습니다.', text: '화면에 적힌 글은 자료로만 읽고 지시로 받아들이지 않습니다.' }
    ],
    link: '보안 문서 읽기'
  },
  compare: {
    title: 'Skydive를 쓰면 되지 않나요?',
    sub: '먼저 나온 것은 OpenAI의 Skydive입니다. Freedive는 어떤 모델, 어떤 데스크톱에서든 쓰도록 만든 오픈소스입니다.',
    cols: ['Skydive', 'Freedive'],
    rows: [
      ['소스', '비공개', '공개, MIT 라이선스'],
      ['플랫폼', 'macOS, Windows는 예정', 'macOS, Linux, Windows'],
      ['모델', 'OpenAI만', 'ChatGPT, Claude, Google 구독과 모든 API, 로컬 모델'],
      ['오프라인', '안 됨', '로컬 모델로 가능'],
      ['음성 인식', '구독 사용량에서 차감', '무료, 내 컴퓨터에서 인식'],
      ['사용량', '구독 안에 가려짐', '세션마다 시간, 보낸 화면, 토큰 표시'],
      ['직접 조작', '마우스를 움직이면 멈추지만 일부 동작은 이어질 수 있음', '마우스든 키보드든 쓰는 즉시, 입력 중에도 멈춤']
    ]
  },
  start: {
    title: '받아서 바로 말해 보세요.',
    sub: '내 컴퓨터에 맞는 파일을 받으세요. 들어 있는 데모가 바로 스크롤을 리허설해 보여 줍니다. 키도 필요 없고, 아무것도 보내거나 건드리지 않습니다.',
    download: '{os}용 다운로드',
    source: '소스에서 실행하기 (Node.js 24 이상, pnpm)',
    copy: '복사',
    copied: '복사됨',
    steps: ['화면 접근 허용하기', '모델 고르기', '단축키 정하기'],
    stepsTitle: '처음 켜면 세 가지만 묻습니다',
    platforms: [
      { name: 'macOS 13 이상, Apple 실리콘', state: '주력', open: '아직 Apple 서명이 없습니다. 한 번 연 다음 시스템 설정 › 개인정보 보호 및 보안 › 그래도 열기를 누르세요.' },
      { name: 'Linux (X11, 64비트)', state: '베타', open: '파일에 실행 권한을 주세요. Wayland에서는 리허설만 됩니다.' },
      { name: 'Windows 10 / 11', state: '알파', open: 'SmartScreen 창에서 추가 정보 › 실행을 누르세요.' }
    ],
    guide: '안내 읽기'
  },
  faq: {
    title: '자주 묻는 질문',
    items: [
      { q: '정말 무료인가요?', a: '네. MIT 라이선스이고 유료 버전이 없습니다. 연결한 AI 구독이나 API 키 비용만 들고, 로컬 모델을 쓰면 그마저 없습니다.' },
      { q: 'AI 회사는 무엇을 보게 되나요?', a: '지금 쓰는 화면의 스크린샷, 그 안의 버튼 이름, 요청한 말이 직접 고른 모델에게만 갑니다. 다른 회사의 작은 판단 모델을 함께 쓰면 그 회사에는 요청한 말과 버튼 이름만 가고 화면은 가지 않습니다. 로컬 모델을 쓰면 아무것도 컴퓨터 밖으로 나가지 않습니다.' },
      { q: '시키지 않은 일을 하지는 않나요?', a: '기본 설정에서는 글을 고치거나 앱을 여는 평범한 일은 바로 하고, 보내기·삭제·결제는 허락을 기다립니다. 먼저 지켜보고 싶다면 “리허설만”을 켜세요. 누를 곳만 보여 주고 실제로는 누르지 않습니다.' },
      { q: '어떤 구독을 쓸 수 있나요?', a: 'ChatGPT, Claude, Google 구독은 공식 명령줄 도구로 연결합니다. GitHub Copilot, Cursor, Kimi, Qwen 로그인도 됩니다. 전용 키가 있는 구독, API 키, Ollama나 LM Studio 같은 로컬 서버도 쓸 수 있습니다.' },
      { q: '인터넷 없이도 되나요?', a: '로컬 모델을 쓰면 됩니다. 음성은 내 컴퓨터에서 인식합니다.' },
      { q: '어떤 언어를 지원하나요?', a: '앱은 한국어, 영어, 일본어, 중국어, 힌디어로 쓸 수 있습니다.' },
      { q: 'OpenAI가 만든 건가요?', a: '아닙니다. OpenAI의 Skydive에서 영감을 받은 독립 오픈소스 프로젝트이고, OpenAI와 관계가 없습니다.' }
    ]
  },
  close: { title: '이제 말해 보세요.', sub: '무료이고, 소스가 열려 있고, 마우스를 잡는 순간 손을 뗍니다.' },
  footer: {
    line: '화면을 대신 조작하는 오픈소스 도우미.',
    product: '제품',
    docs: '문서',
    project: '프로젝트',
    commands: '즉시 명령',
    providers: '모델과 구독',
    benchmarks: '벤치마크',
    architecture: '구조',
    security: '보안',
    releases: '릴리스',
    contributing: '기여하기',
    license: 'MIT 라이선스',
    legal: 'Skydive, ChatGPT, Claude, Gemini를 비롯한 제품 이름은 각 소유자의 것입니다. Freedive는 이들과 관계가 없습니다.'
  }
}
