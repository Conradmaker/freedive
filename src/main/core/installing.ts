// "피그마 깔아줘": from the maker's own address, checked, and copied into Applications (`install-app.ts`), after one card (TASK-85).

export interface Installable {
  /** The maker's name for it. */
  name: string
  /** What it is called in Applications; undefined for a package. */
  appFile?: string
  url: string
  /** Whose address it comes from, for the card. */
  from: string
  sha256?: string
}
export type InstallResult = { ok: true; name: string; path?: string; opened?: true } | { ok: false; detail: string }
export interface AppInstaller {
  find(name: string, signal?: AbortSignal): Promise<Installable | null>
  install(app: Installable, options: { signal: AbortSignal; onProgress?(share: number): void }): Promise<InstallResult>
}

/** Names in the list of apps (Homebrew's casks), and what people call them. */
const APPS: ReadonlyArray<readonly [token: string, ...names: string[]]> = [
  ['figma', '피그마', 'フィグマ', 'फिग्मा'],
  ['slack', '슬랙', 'スラック'],
  ['notion', '노션', 'ノーション'],
  ['google-chrome', 'chrome', '크롬', '구글크롬', 'クローム', '谷歌浏览器', 'क्रोम'],
  ['zoom', '줌', 'ズーム'],
  ['discord', '디스코드', 'ディスコード'],
  ['spotify', '스포티파이', 'スポティファイ'],
  ['visual-studio-code', 'vscode', 'vscode', '비주얼스튜디오코드', '브이에스코드'],
  ['obsidian', '옵시디언', 'オブシディアン'],
  ['raycast', '레이캐스트'],
  ['telegram', '텔레그램', 'テレグラム'],
  ['whatsapp', '왓츠앱', 'व्हाट्सऐप'],
  ['firefox', '파이어폭스', 'ファイアフォックス', '火狐'],
  ['brave-browser', 'brave', '브레이브'],
  ['arc', '아크', '아크브라우저'],
  ['docker-desktop', 'docker', '도커'],
  ['iterm2', 'iterm', '아이텀'],
  ['vlc', 'vlcplayer'],
  ['rectangle', '렉탱글'],
  ['postman', '포스트맨'],
  ['1password', '원패스워드'],
  ['dropbox', '드롭박스', 'ドロップボックス'],
  ['microsoft-word', 'word', '워드', 'ms워드'],
  ['microsoft-excel', 'excel', '엑셀', 'エクセル'],
  ['microsoft-powerpoint', 'powerpoint', '파워포인트'],
  ['microsoft-teams', 'teams', '팀즈'],
  ['microsoft-edge', 'edge', '엣지'],
  ['naver-whale', 'whale', '웨일', '네이버웨일', '웨일브라우저'],
  ['chatgpt', '챗gpt', '챗지피티'],
  ['claude', '클로드'],
  ['blender', '블렌더'],
  ['obs', '오비에스', 'obsstudio'],
  ['steam', '스팀']
]

const WHAT = String.raw`(?:\s*(?:앱|어플|어플리케이션|프로그램|데스크톱\s*앱|desktop\s+app|app|アプリ|应用|软件|ऐप))?`
const INSTALL = [
  new RegExp(String.raw`^(?:내\s*)?(?:맥(?:북)?에\s*|컴퓨터에\s*)?(.+?)${WHAT}\s*(?:을|를)?\s*(?:좀\s*)?(?:새로\s*)?(?:깔아|깔자|설치\s*(?:해|부탁|하자|좀))\s*(?:줘요?|주세요|줄래요?|봐)?[.!~?]*$`),
  new RegExp(String.raw`^(?:(?:can|could)\s+you\s+)?(?:please\s+)?(?:download\s+and\s+install|install|set\s+up)\s+(?:the\s+)?(.+?)${WHAT}(?:\s+(?:on|for)\s+(?:my\s+|this\s+)?(?:mac|macbook|computer))?(?:\s+please)?[.!?]*$`, 'i'),
  new RegExp(String.raw`^(.+?)${WHAT}\s*を?\s*(?:インストール|入れて)\s*(?:して)?\s*(?:ください|くれる|ほしい)?[。!]*$`),
  new RegExp(String.raw`^(?:请|帮我)?(?:下载并)?安装(?:一下)?\s*(.+?)${WHAT}[。!]*$`),
  new RegExp(String.raw`^(.+?)${WHAT}\s*(?:को\s*)?(?:इंस्टॉल|इन्स्टॉल)\s*(?:करो|कर\s*दो|करें|कीजिए)[।!]*$`)
]
/** An update, a font, a driver, a thing on the screen, or two things at once: the brain looks at those. */
const NOT_AN_APP = /업데이트|삭제|지우|폰트|글꼴|드라이버|플러그인|확장|패키지|위젯|이거|그거|저거|이\s|그\s|저\s|하고|이랑|랑\s|\b(?:it|this|that|these|update|font|driver|plugin|extension|package|npm|pip|brew|and|then)\b|と|和|और|\d+\s*번|,/i

const plain = (text: string): string => text.normalize('NFC').toLowerCase().replace(/[\s.]+/g, '')

/** The app named for installing, when that is the whole request. */
export function appToInstall(said: string): string | undefined {
  const text = said.trim()
  if (text.length > 80) return undefined
  const name = INSTALL.map((pattern) => pattern.exec(text)?.[1]?.trim()).find(Boolean)
  return name && name.length <= 40 && !NOT_AN_APP.test(name) ? name : undefined
}

/** A longer request that installs something on the way: "피그마 깔고 새 파일 하나 만들어줘". */
export const installsOnTheWay = (said: string): boolean => /깔아|깔고|깐\s*다음|설치|\binstall\b|インストール|安装|इंस्टॉल/i.test(said)

export const INSTALL_NOTE =
  'To install an app: {"type":"install-app","app":"Figma"} with the app\'s own name in English. Freedive asks the user, downloads it from its maker, checks it and puts it into Applications; it takes a while, and the next step comes when it is there. Do not look for it on the web unless that fails.'
export const NO_SUCH_APP = 'is not in the list Freedive installs from. Look for it in the App Store app, or on its maker\'s own site; never on a download site.'

/** Names to look up in the list, the likeliest first. */
export function caskTokens(name: string): string[] {
  const words = plain(name)
  const known = APPS.find(([token, ...names]) => plain(token.replace(/-/g, '')) === words.replace(/-/g, '') || names.some((one) => plain(one) === words))?.[0]
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9.+@]+/g, '-').replace(/^-+|-+$/g, '')
  return [...new Set([...(known ? [known] : []), ...(/^[a-z0-9][a-z0-9.+@-]*$/.test(slug) ? [slug] : [])])]
}

export const INSTALLED: Record<string, { there(app: string): string; begun(app: string): string; done(app: string): string; opened(app: string): string }> = {
  Korean: { there: (app) => `${app}, 이미 깔려 있어요.`, begun: (app) => `${app} 내려받는 중이에요.`, done: (app) => `${app}, 응용 프로그램에 깔았어요.`, opened: (app) => `${app} 설치 창을 열었어요. 암호는 직접 넣어 주세요.` },
  Japanese: { there: (app) => `${app}はもう入っています。`, begun: (app) => `${app}をダウンロードしています。`, done: (app) => `${app}をアプリケーションに入れました。`, opened: (app) => `${app}のインストーラを開きました。パスワードはご自身で入力してください。` },
  Chinese: { there: (app) => `${app} 已经安装了。`, begun: (app) => `正在下载 ${app}。`, done: (app) => `${app} 已装进“应用程序”。`, opened: (app) => `已打开 ${app} 的安装器，密码请您自己输入。` },
  Hindi: { there: (app) => `${app} पहले से इंस्टॉल है।`, begun: (app) => `${app} डाउनलोड हो रहा है।`, done: (app) => `${app} ऐप्लिकेशन में इंस्टॉल हो गया।`, opened: (app) => `${app} का इंस्टॉलर खोल दिया है। पासवर्ड आप ख़ुद डालें।` },
  English: { there: (app) => `${app} is already installed.`, begun: (app) => `Downloading ${app}.`, done: (app) => `${app} is in your Applications folder now.`, opened: (app) => `I opened the ${app} installer. Please type the password yourself.` }
}
