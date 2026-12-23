// Requests on public web pages as they are, scrolled as a person would have them (goal-bench-live.test.ts, set `sites`).
// Reading and moving around only: no account, nothing is posted or bought.
import type { GoalTask } from './goal-screens'

export interface SiteTask extends GoalTask {
  url: string
  /** Points scrolled down before the request. */
  scroll?: number
  /** The app in front; Google Chrome when not given. */
  app?: string
}

const site = (name: string, url: string, said: string, check: string, rest: { scroll?: number; app?: string } = {}): SiteTask => ({ name, url, said, check, script: '', ...rest })

export const SITE_TASKS: readonly SiteTask[] = [
  site('wikipedia contents', 'https://en.wikipedia.org/wiki/MacOS', '목차에서 보안 항목으로 가 줘', `location.hash.includes('Security')`, { scroll: 6000 }),
  site('github issues', 'https://github.com/microsoft/vscode', '이 저장소 이슈 목록 열어 줘', `location.pathname.endsWith('/issues')`, { scroll: 1200 }),
  site('hacker news page 2', 'https://news.ycombinator.com/', '다음 페이지 목록도 보여 줘', `location.search.includes('p=2')`),
  site('mdn section', 'https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements', '이 문서에서 Forms 부분으로 가 줘', `location.hash === '#forms'`, { scroll: 3000 }),
  site('todomvc', 'https://todomvc.com/examples/react/dist/', '할 일에 우유 사기랑 빵 사기 넣고, 우유 사기는 끝난 걸로 표시해 줘', `(() => { const all = [...document.querySelectorAll('.todo-list li')]; return all.length === 2 && all.every((li) => li.classList.contains('completed') === /우유/.test(li.innerText)) })()`),
  site('openstreetmap search', 'https://www.openstreetmap.org/', '서울역 찾아 줘', `(/query=/.test(location.search) && /서울역|seoul/i.test(decodeURIComponent(location.search))) || (/^\\/(?:node|way|relation)\\//.test(location.pathname) && /서울역|Seoul Station/i.test(document.body.innerText))`),
  site('excalidraw tool', 'https://excalidraw.com/', '네모 그리는 도구로 바꿔 줘', `Boolean(document.querySelector('[data-testid="toolbar-rectangle"]')?.matches('[aria-pressed=true], [data-state=on], [class*=selected], [class*=active]')) || [...document.querySelectorAll('input[type=radio]')].some((r) => r.dataset.testid?.startsWith('strokeWidth'))`),
  site('vs code extensions', 'https://vscode.dev/', '확장 프로그램 보는 데 열어 줘', `Boolean(document.querySelector('.extensions-viewlet'))`, { app: 'Visual Studio Code' }),
  site('ikea sort', 'https://www.ikea.com/kr/ko/cat/desks-20649/', '가격 낮은 순으로 정렬해 줘', `/PRICE_LOW_TO_HIGH/.test(location.search)`, { scroll: 900 }),
  site('youtube filter', 'https://www.youtube.com/results?search_query=macos+tips', '이번 주에 올라온 영상만 보여 줘', `/[?&]sp=/.test(location.search)`),
  site('naver news section', 'https://news.naver.com/', '경제 뉴스로 가 줘', `location.pathname.includes('/section/101')`, { scroll: 1500 })
]

/** Not looked at while anything was tuned: run once with the walk before wave 7 and once with everything after it. */
export const FRESH_SITE_TASKS: readonly SiteTask[] = [
  site('python docs section', 'https://docs.python.org/3/library/stdtypes.html', '문자열 메서드 설명하는 부분으로 가 줘', `location.hash === '#string-methods'`, { scroll: 5000 }),
  site('bbc sport', 'https://www.bbc.com/news', '스포츠 소식으로 넘어가 줘', `location.pathname.startsWith('/sport')`, { scroll: 1800 }),
  site('github releases', 'https://github.com/electron/electron', '릴리스 목록 보여 줘', `location.pathname.endsWith('/releases')`, { scroll: 3000 }),
  site('hugging face filter', 'https://huggingface.co/models', '텍스트 생성 모델만 골라 줘', `location.search.includes('pipeline_tag=text-generation')`, { scroll: 1200 }),
  site('wikipedia language', 'https://ko.wikipedia.org/wiki/%EB%8C%80%ED%95%9C%EB%AF%BC%EA%B5%AD', '이 문서 영어판으로 바꿔 줘', `location.hostname === 'en.wikipedia.org'`, { scroll: 7000 }),
  site('desmos graph', 'https://www.desmos.com/calculator', 'y = x^2 그래프 그려 줘', `(window.Calc?.getState?.().expressions.list ?? []).some((e) => /x\\^\\{?2/.test(e.latex ?? ''))`),
  site('arxiv next page', 'https://arxiv.org/list/cs.AI/recent', '다음 논문 목록으로 넘겨 줘', `/skip=50(&|$)/.test(location.search)`, { scroll: 2500 })
]

/** Made on 2026-12-22 after the changes the sets above led to: no site of theirs, and not looked at while anything was changed. */
export const HELD_OUT_SITE_TASKS: readonly SiteTask[] = [
  site('gutenberg top', 'https://www.gutenberg.org/', '사람들이 가장 많이 받은 책 목록 보여 줘', `location.pathname.startsWith('/browse/scores/top')`),
  site('rust install', 'https://www.rust-lang.org/', '설치하는 방법 나온 페이지 열어 줘', `/install|get-started/.test(location.pathname)`, { scroll: 1200 }),
  site('can i use grid', 'https://caniuse.com/', 'CSS 그리드 지원하는 브라우저 표 찾아 줘', `/grid|%EA%B7%B8%EB%A6%AC%EB%93%9C/i.test(location.href)`),
  site('drop-down', 'https://the-internet.herokuapp.com/dropdown', '드롭다운에서 옵션 2 골라 줘', `document.querySelector('#dropdown')?.value === '2'`),
  site('pypi history', 'https://pypi.org/project/requests/', '예전 버전들 나온 릴리스 기록 보여 줘', `location.hash === '#history'`, { scroll: 800 }),
  site('vue guide', 'https://kr.vuejs.org/', '가이드 문서 열어 줘', `location.pathname.startsWith('/guide')`),
  site('two todos', 'https://demo.playwright.dev/todomvc/', '할 일에 우유 사기랑 세탁소 가기 추가하고 우유 사기는 끝낸 걸로 표시해 줘', `(() => { const all = [...document.querySelectorAll('.todo-list li')]; const done = all.filter((li) => li.classList.contains('completed')); return all.length === 2 && done.length === 1 && done[0].textContent.includes('우유') })()`),
  site('draw a box', 'https://www.tldraw.com/', '캔버스에 네모 하나 그려 줘', `document.querySelectorAll('.tl-shape[data-shape-type=geo]').length === 1`),
  site('postgres index', 'https://www.postgresql.org/docs/current/index.html', '인덱스 설명하는 장으로 가 줘', `/\\/(?:indexes|sql-createindex)[\\w-]*\\.html/.test(location.pathname)`, { scroll: 600 })
]

/** Requests of more than one part, begun on a page that has nothing to do with them (TASK-73). Nothing is played, bought or signed in to. */
const NOWHERE = 'https://example.com/'
export const CHAIN_SITE_TASKS: readonly SiteTask[] = [
  site('chain wikipedia', NOWHERE, '위키백과에서 세종대왕 검색해서 업적 부분으로 가 줘', `location.hostname === 'ko.wikipedia.org' && /업적|치세/.test(decodeURIComponent(location.hash))`),
  site('chain github', NOWHERE, '깃허브에서 electron 검색해서 첫 번째 저장소 들어가서 릴리스 목록 보여 줘', `/^\\/electron\\/electron\\/releases/.test(location.pathname)`),
  site('chain news', NOWHERE, '네이버 뉴스 들어가서 경제 뉴스로 간 다음 첫 번째 기사 열어 줘', `location.pathname.includes('/article/')`),
  site('chain youtube', NOWHERE, '유튜브에서 macos tips 검색해서 이번 주에 올라온 영상만 보여 줘', `/[?&]sp=/.test(location.search)`),
  site('chain shop', NOWHERE, '무신사에서 검은색 후드티 검색해서 낮은 가격순으로 정렬해 줘', `/LOW_PRICE|price_low/i.test(location.search) && !/m(?:in|ax)_?price/i.test(location.search)`),
  site('chain map', NOWHERE, '네이버 지도에서 강남역 찾아서 길찾기 화면 열어 줘', `location.pathname.includes('/directions')`)
]
