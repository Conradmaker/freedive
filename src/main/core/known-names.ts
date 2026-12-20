// Everyday names people say for sites and apps ("유튜브 열어줘", "계산기 켜줘"), so the most common
// requests run as instant commands with no model call (Freefall: instant commands, 23 ms p50).
import { lookupTable } from '@shared/lookup-table'

interface Site {
  url: string
  names: readonly string[]
  /** Search page; the query is appended URL-encoded. */
  search?: string
}

const SITES: readonly Site[] = [
  { url: 'https://www.youtube.com', names: ['youtube', '유튜브', '유투브', 'ユーチューブ', '油管', 'यूट्यूब'], search: 'https://www.youtube.com/results?search_query=' },
  { url: 'https://www.google.com', names: ['google', '구글', 'グーグル', '谷歌', 'गूगल'], search: 'https://www.google.com/search?q=' },
  { url: 'https://www.naver.com', names: ['naver', '네이버'], search: 'https://search.naver.com/search.naver?query=' },
  { url: 'https://mail.google.com', names: ['gmail', '지메일'] },
  { url: 'https://github.com', names: ['github', '깃허브', '깃헙'], search: 'https://github.com/search?q=' },
  { url: 'https://www.netflix.com', names: ['netflix', '넷플릭스', 'ネットフリックス'] },
  { url: 'https://x.com', names: ['twitter', '트위터', 'ツイッター'] },
  { url: 'https://www.facebook.com', names: ['facebook', '페이스북', 'フェイスブック'] },
  { url: 'https://www.instagram.com', names: ['instagram', '인스타그램', '인스타', 'インスタ'] },
  { url: 'https://www.wikipedia.org', names: ['wikipedia', '위키백과', '위키피디아', 'ウィキペディア', '维基百科'], search: 'https://www.wikipedia.org/w/index.php?search=' },
  { url: 'https://www.amazon.com', names: ['amazon', '아마존', 'アマゾン', '亚马逊'], search: 'https://www.amazon.com/s?k=' },
  { url: 'https://www.coupang.com', names: ['coupang', '쿠팡'], search: 'https://www.coupang.com/np/search?q=' },
  { url: 'https://www.reddit.com', names: ['reddit', '레딧'], search: 'https://www.reddit.com/search/?q=' },
  { url: 'https://chatgpt.com', names: ['chatgpt', '챗gpt', '챗지피티'] },
  { url: 'https://claude.ai', names: ['claude', '클로드'] },
  { url: 'https://www.notion.so', names: ['notionweb', '노션웹'] },
  { url: 'https://linear.app', names: ['linear', '리니어'] },
  { url: 'https://www.figma.com', names: ['figma', '피그마'] },
  { url: 'https://www.linkedin.com', names: ['linkedin', '링크드인'] }
]

const APPS = lookupTable<string>({
  계산기: 'Calculator', 電卓: 'Calculator', 计算器: 'Calculator', 計算機: 'Calculator',
  메모: 'Notes', 메모장: 'Notes', メモ: 'Notes', 备忘录: 'Notes', 備忘錄: 'Notes',
  캘린더: 'Calendar', 달력: 'Calendar', カレンダー: 'Calendar', 日历: 'Calendar', 日曆: 'Calendar',
  사파리: 'Safari', 크롬: 'Google Chrome', 파이어폭스: 'Firefox', 엣지: 'Microsoft Edge', 아크: 'Arc', 브레이브: 'Brave Browser',
  메일: 'Mail', メール: 'Mail', 파인더: 'Finder', 터미널: 'Terminal', ターミナル: 'Terminal', 终端: 'Terminal',
  음악: 'Music', 사진: 'Photos', 미리알림: 'Reminders', 리마인더: 'Reminders', リマインダー: 'Reminders',
  시스템설정: 'System Settings', 설정: 'System Settings', システム設定: 'System Settings', 系统设置: 'System Settings',
  지도: 'Maps', 메시지: 'Messages', 페이스타임: 'FaceTime', 단축어: 'Shortcuts', 시계: 'Clock', 날씨: 'Weather',
  카카오톡: 'KakaoTalk', 카톡: 'KakaoTalk', 슬랙: 'Slack', 노션: 'Notion', 디스코드: 'Discord', 줌: 'zoom.us',
  옵시디언: 'Obsidian', 커서: 'Cursor', 피그마: 'Figma', 리니어: 'Linear', 키노트: 'Keynote', 페이지스: 'Pages', 넘버스: 'Numbers',
  활성상태보기: 'Activity Monitor', 액티비티모니터: 'Activity Monitor',
  엑셀: 'Microsoft Excel', 워드: 'Microsoft Word', 파워포인트: 'Microsoft PowerPoint',
  텍스트편집기: 'TextEdit', 미리보기: 'Preview', 앱스토어: 'App Store', 브이에스코드: 'Visual Studio Code', 스포티파이: 'Spotify'
})

const SITE_SUFFIX = /(?:사이트|홈페이지|홈|웹사이트|website|site|homepage|サイト|网站|網站)$/i
const BARE_DOMAIN = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+(?:com|net|org|io|co|kr|jp|cn|dev|app|so|me|tv|ai|gov|edu)(?:\/\S*)?)$/i

function key(name: string): string {
  return name.toLowerCase().replace(/\s+/g, '')
}

function siteFor(name: string): Site | undefined {
  const said = key(name)
  const bare = said.replace(SITE_SUFFIX, '')
  return SITES.find((site) => site.names.includes(said) || site.names.includes(bare))
}

/** A site or app the user named: the URL or app to open, or undefined when it is not a known name. */
export function knownTarget(name: string): string | undefined {
  const domain = BARE_DOMAIN.exec(name.trim())?.[1]
  if (domain) return `https://${domain}`
  return siteFor(name)?.url ?? APPS[key(name)]
}

/** The search page for "search <site> for <query>", when the site has one. */
export function searchUrl(siteName: string, query: string): string | undefined {
  const site = siteFor(siteName)
  const q = query.trim()
  if (!site?.search || !q || q.length > 200) return undefined
  return `${site.search}${encodeURIComponent(q)}`
}
