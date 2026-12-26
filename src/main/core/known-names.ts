// Everyday names people say for sites and apps ("유튜브 열어줘", "계산기 켜줘"), so the most common
// requests run as instant commands with no model call (Freefall: instant commands, 23 ms p50).
import { lookupTable } from '@shared/lookup-table'

interface Site {
  url: string
  names: readonly string[]
  /** The app of the same service, opened instead where it is installed. */
  app?: string
  /** Search page; the query is appended URL-encoded. */
  search?: string
  /** Its own pages people ask for by what is on them ("내 구독 목록"): opened by address, not looked for. */
  places?: ReadonlyArray<readonly [RegExp, string]>
}

const BLOG_SEARCH = 'https://search.naver.com/search.naver?ssc=tab.blog.all&query='

const MAIN_SITES: readonly Site[] = [
  { url: 'https://www.youtube.com', names: ['youtube', '유튜브', '유투브', 'ユーチューブ', '油管', 'यूट्यूब'], search: 'https://www.youtube.com/results?search_query=', places: [
    [/구독\s*(?:중인|한|하는|하고\s*있는|해\s*둔)?\s*(?:목록|리스트|채널)|\bsubscriptions?\b|\bsubscribed\b|登録(?:して(?:い)?る|した|中の)?\s*チャンネル|订阅了?(?:的|哪些|什么)?(?:频道|列表|内容)|सब्सक्रिप्शन|सब्सक्राइब/i, 'https://www.youtube.com/feed/channels'],
    [/시청\s*기록|본\s*(?:영상|동영상)\s*(?:목록|기록)|\bwatch(?:ed)?\s+history\b|視聴履歴|(?:观看|历史)记录/i, 'https://www.youtube.com/feed/history'],
    [/나중에\s*볼|\bwatch\s+later\b|後で見る|稍后(?:观看|再看)/i, 'https://www.youtube.com/playlist?list=WL'],
    [/좋아요\s*(?:한|누른|표시한)|\bliked\s+videos\b|高く評価した|(?:点赞|赞)过的/i, 'https://www.youtube.com/playlist?list=LL'],
    [/재생\s*목록|\bplaylists\b|再生リスト|播放列表/i, 'https://www.youtube.com/feed/playlists']
  ] },
  { url: 'https://www.google.com', names: ['google', '구글', 'グーグル', '谷歌', 'गूगल'], search: 'https://www.google.com/search?q=' },
  { url: 'https://www.naver.com', names: ['naver', '네이버'], search: 'https://search.naver.com/search.naver?query=' },
  { url: 'https://section.blog.naver.com', names: ['naverblog', '네이버블로그'], search: BLOG_SEARCH },
  { url: 'https://map.naver.com', names: ['navermap', 'navermaps', '네이버지도'], search: 'https://map.naver.com/p/search/' },
  { url: 'https://news.naver.com', names: ['navernews', '네이버뉴스'] },
  { url: 'https://comic.naver.com', names: ['naverwebtoon', '네이버웹툰'], search: 'https://comic.naver.com/search?keyword=' },
  { url: 'https://www.daum.net', names: ['daum', '다음넷', '다음포털'], search: 'https://search.daum.net/search?q=' },
  { url: 'https://www.google.com/maps', names: ['googlemaps', 'googlemap', '구글지도', '구글맵', '구글맵스', 'グーグルマップ', '谷歌地图'], search: 'https://www.google.com/maps/search/' },
  { url: 'https://calendar.google.com', names: ['googlecalendar', '구글캘린더'] },
  { url: 'https://drive.google.com', names: ['googledrive', '구글드라이브'] },
  { url: 'https://papago.naver.com', names: ['papago', '파파고'] },
  { url: 'https://mail.google.com', names: ['gmail', '지메일', 'ジーメール', 'जीमेल'] },
  { url: 'https://github.com', names: ['github', '깃허브', '깃헙', 'ギットハブ'], search: 'https://github.com/search?q=' },
  { url: 'https://www.netflix.com', names: ['netflix', '넷플릭스', 'ネットフリックス', 'नेटफ्लिक्स', '网飞', '奈飞'], search: 'https://www.netflix.com/search?q=' },
  { url: 'https://www.tving.com', names: ['tving', '티빙'], search: 'https://www.tving.com/search?keyword=' },
  { url: 'https://www.wavve.com', names: ['wavve', '웨이브'], search: 'https://www.wavve.com/search?searchWord=' },
  { url: 'https://watcha.com', names: ['watcha', '왓챠', '왓차'], search: 'https://watcha.com/search?query=' },
  { url: 'https://laftel.net', names: ['laftel', '라프텔'], search: 'https://laftel.net/search?keyword=' },
  { url: 'https://www.disneyplus.com', names: ['disneyplus', 'disney+', '디즈니플러스', '디즈니+', 'ディズニープラス'] },
  { url: 'https://www.coupangplay.com', names: ['coupangplay', '쿠팡플레이'] },
  { url: 'https://www.primevideo.com', names: ['primevideo', 'amazonprime', '프라임비디오', '아마존프라임', 'プライムビデオ'], search: 'https://www.primevideo.com/search?phrase=' },
  { url: 'https://tv.apple.com', names: ['appletv', 'appletv+', '애플tv', '애플티비', '애플tv플러스', '애플티비플러스'], search: 'https://tv.apple.com/search?term=' },
  { url: 'https://x.com', names: ['twitter', '트위터', 'ツイッター', '推特', 'ट्विटर'] },
  { url: 'https://www.facebook.com', names: ['facebook', '페이스북', 'フェイスブック', '脸书', 'फेसबुक'] },
  { url: 'https://www.instagram.com', names: ['instagram', '인스타그램', '인스타', 'インスタ', 'インスタグラム', 'इंस्टाग्राम'] },
  { url: 'https://www.wikipedia.org', names: ['wikipedia', '위키백과', '위키피디아', 'ウィキペディア', '维基百科'], search: 'https://en.wikipedia.org/w/index.php?search=' },
  { url: 'https://www.amazon.com', names: ['amazon', '아마존', 'アマゾン', '亚马逊', 'अमेज़न', 'अमेज़ॉन'], search: 'https://www.amazon.com/s?k=' },
  { url: 'https://www.coupang.com', names: ['coupang', '쿠팡'], search: 'https://www.coupang.com/np/search?q=' },
  { url: 'https://www.11st.co.kr', names: ['11st', '11번가', '십일번가'], search: 'https://search.11st.co.kr/pc/total-search?kwd=' },
  { url: 'https://www.musinsa.com', names: ['musinsa', '무신사'], search: 'https://www.musinsa.com/search/goods?keyword=' },
  { url: 'https://www.daangn.com', names: ['daangn', 'karrot', '당근', '당근마켓'], search: 'https://www.daangn.com/kr/search/buy-sell/?q=' },
  { url: 'https://www.gmarket.co.kr', names: ['gmarket', '지마켓'] },
  { url: 'https://ohou.se', names: ['ohouse', '오늘의집'] },
  { url: 'https://namu.wiki', names: ['namuwiki', '나무위키'] },
  { url: 'https://www.reddit.com', names: ['reddit', '레딧'], search: 'https://www.reddit.com/search/?q=' },
  { url: 'https://chatgpt.com', names: ['chatgpt', '챗gpt', '챗지피티', 'チャットgpt', 'चैटजीपीटी'], app: 'ChatGPT' },
  { url: 'https://claude.ai', names: ['claude', '클로드'], app: 'Claude' },
  { url: 'https://www.notion.so', names: ['notionweb', '노션웹'] },
  { url: 'https://linear.app', names: ['linear', '리니어'], app: 'Linear' },
  { url: 'https://www.figma.com', names: ['figma', '피그마'], app: 'Figma' },
  { url: 'https://www.linkedin.com', names: ['linkedin', '링크드인', '领英', 'लिंक्डइन'] }
]
/**
 * Opened by name with no model call as well; every address answered on 2026-12-27. Names that are ordinary words ("알리", "note",
 * "medium", "인벤") stay out: they are looked for inside longer requests too.
 */
const MORE_SITES: readonly Site[] = [
  { url: 'https://music.youtube.com', names: ['youtubemusic', '유튜브뮤직', 'ytmusic', 'youtubeミュージック'], app: 'YouTube Music', search: 'https://music.youtube.com/search?q=' },
  { url: 'https://studio.youtube.com', names: ['youtubestudio', '유튜브스튜디오'] },
  { url: 'https://docs.google.com/document', names: ['googledocs', '구글문서', '구글독스', '구글닥스', 'グーグルドキュメント', '谷歌文档'] },
  { url: 'https://docs.google.com/spreadsheets', names: ['googlesheets', '구글시트', '구글스프레드시트', 'グーグルスプレッドシート', '谷歌表格'] },
  { url: 'https://docs.google.com/presentation', names: ['googleslides', '구글슬라이드', '구글프레젠테이션', 'グーグルスライド'] },
  { url: 'https://photos.google.com', names: ['googlephotos', '구글포토', 'グーグルフォト', '谷歌相册'] },
  { url: 'https://translate.google.com', names: ['googletranslate', '구글번역', '구글번역기', 'グーグル翻訳', '谷歌翻译'], search: 'https://translate.google.com/?sl=auto&op=translate&text=' },
  { url: 'https://news.google.com', names: ['googlenews', '구글뉴스', 'グーグルニュース', '谷歌新闻'], search: 'https://news.google.com/search?q=' },
  { url: 'https://meet.google.com', names: ['googlemeet', '구글미트', '구글밋'] },
  { url: 'https://gemini.google.com', names: ['gemini', '제미나이', '재미나이', 'ジェミニ'], app: 'Gemini' },
  { url: 'https://www.perplexity.ai', names: ['perplexity', '퍼플렉시티'], app: 'Perplexity' },
  { url: 'https://www.deepl.com/translator', names: ['deepl', '딥엘'], app: 'DeepL' },
  { url: 'https://huggingface.co', names: ['huggingface', '허깅페이스'] },
  { url: 'https://stackoverflow.com', names: ['stackoverflow', '스택오버플로우', '스택오버플로', 'スタックオーバーフロー'], search: 'https://stackoverflow.com/search?q=' },
  { url: 'https://news.ycombinator.com', names: ['hackernews', '해커뉴스'] },
  { url: 'https://www.twitch.tv', names: ['twitch', '트위치', 'ツイッチ'], app: 'Twitch', search: 'https://www.twitch.tv/search?term=' },
  { url: 'https://www.tiktok.com', names: ['tiktok', '틱톡', 'ティックトック', 'टिकटॉक'], app: 'TikTok', search: 'https://www.tiktok.com/search?q=' },
  { url: 'https://www.pinterest.com', names: ['pinterest', '핀터레스트', 'ピンタレスト'], search: 'https://www.pinterest.com/search/pins/?q=' },
  { url: 'https://soundcloud.com', names: ['soundcloud', '사운드클라우드'], search: 'https://soundcloud.com/search?q=' },
  { url: 'https://www.bbc.com', names: ['bbc', '비비씨'], search: 'https://www.bbc.co.uk/search?q=' },
  { url: 'https://www.nytimes.com', names: ['nytimes', 'newyorktimes', '뉴욕타임스', '뉴욕타임즈'], search: 'https://www.nytimes.com/search?query=' },
  { url: 'https://www.cnn.com', names: ['cnn', '씨엔엔'] },
  { url: 'https://www.ebay.com', names: ['ebay', '이베이', 'イーベイ'], search: 'https://www.ebay.com/sch/i.html?_nkw=' },
  { url: 'https://www.etsy.com', names: ['etsy', '엣시'], search: 'https://www.etsy.com/search?q=' },
  { url: 'https://www.aliexpress.com', names: ['aliexpress', '알리익스프레스', '全球速卖通'] },
  { url: 'https://www.temu.com', names: ['temu', '테무'] },
  { url: 'https://www.imdb.com', names: ['imdb'], search: 'https://www.imdb.com/find/?q=' },
  { url: 'https://www.quora.com', names: ['quora', '쿼라'], search: 'https://www.quora.com/search?q=' },
  { url: 'https://www.airbnb.com', names: ['airbnb', '에어비앤비', 'エアビー', '爱彼迎'] },
  { url: 'https://www.booking.com', names: ['booking.com', 'bookingcom', '부킹닷컴'] },
  { url: 'https://www.agoda.com', names: ['agoda', '아고다', 'アゴダ'] },
  { url: 'https://www.canva.com', names: ['canva', '캔바', 'キャンバ'], app: 'Canva' },
  { url: 'https://www.coursera.org', names: ['coursera', '코세라'], search: 'https://www.coursera.org/search?query=' },
  { url: 'https://www.udemy.com', names: ['udemy', '유데미', 'ユーデミー'], search: 'https://www.udemy.com/courses/search/?q=' },
  { url: 'https://www.duolingo.com', names: ['duolingo', '듀오링고', 'デュオリンゴ'] },
  { url: 'https://finance.naver.com', names: ['naverfinance', '네이버증권', '네이버금융', '네이버주식'] },
  { url: 'https://shopping.naver.com', names: ['navershopping', '네이버쇼핑'], search: 'https://search.shopping.naver.com/search/all?query=' },
  { url: 'https://cafe.naver.com', names: ['navercafe', '네이버카페'] },
  { url: 'https://mail.naver.com', names: ['navermail', '네이버메일'] },
  { url: 'https://weather.naver.com', names: ['naverweather', '네이버날씨'] },
  { url: 'https://dict.naver.com', names: ['naverdictionary', '네이버사전'], search: 'https://dict.naver.com/search.dict?query=' },
  { url: 'https://chzzk.naver.com', names: ['chzzk', '치지직'], search: 'https://chzzk.naver.com/search?query=' },
  { url: 'https://www.sooplive.co.kr', names: ['sooplive', '아프리카티비', '아프리카tv'] },
  { url: 'https://map.kakao.com', names: ['kakaomap', '카카오맵', '카카오지도', '다음지도'], search: 'https://map.kakao.com/?q=' },
  { url: 'https://www.tistory.com', names: ['tistory', '티스토리'] },
  { url: 'https://velog.io', names: ['velog', '벨로그'], search: 'https://velog.io/search?q=' },
  { url: 'https://www.inflearn.com', names: ['inflearn', '인프런'], search: 'https://www.inflearn.com/search?s=' },
  { url: 'https://www.melon.com', names: ['melon', '멜론'], app: 'Melon', search: 'https://www.melon.com/search/total/index.htm?q=' },
  { url: 'https://www.genie.co.kr', names: ['geniemusic', '지니뮤직'] },
  { url: 'https://music.bugs.co.kr', names: ['bugsmusic', '벅스뮤직'] },
  { url: 'https://www.nate.com', names: ['nate', '네이트'] },
  { url: 'https://www.kurly.com', names: ['kurly', '마켓컬리', '컬리'], search: 'https://www.kurly.com/search?sword=' },
  { url: 'https://www.ssg.com', names: ['ssg', 'ssg.com', '쓱닷컴', '신세계몰'], search: 'https://www.ssg.com/search.ssg?query=' },
  { url: 'https://www.lotteon.com', names: ['lotteon', '롯데온'], search: 'https://www.lotteon.com/csearch/search/search?render=search&platform=pc&q=' },
  { url: 'https://www.auction.co.kr', names: ['auction.co.kr', '옥션'] },
  { url: 'https://www.oliveyoung.co.kr', names: ['oliveyoung', '올리브영'], search: 'https://www.oliveyoung.co.kr/store/search/getSearchMain.do?query=' },
  { url: 'https://www.29cm.co.kr', names: ['29cm', '이십구센티미터'], search: 'https://www.29cm.co.kr/store/search?keyword=' },
  { url: 'https://zigzag.kr', names: ['zigzag.kr', '지그재그'] },
  { url: 'https://www.yes24.com', names: ['yes24', '예스24', '예스이십사'] },
  { url: 'https://www.kyobobook.co.kr', names: ['kyobobook', '교보문고'], search: 'https://search.kyobobook.co.kr/search?keyword=' },
  { url: 'https://www.danawa.com', names: ['danawa', '다나와'], search: 'https://search.danawa.com/dsearch.php?query=' },
  { url: 'https://www.fmkorea.com', names: ['fmkorea', '에펨코리아', '펨코'] },
  { url: 'https://www.dcinside.com', names: ['dcinside', '디시인사이드'], search: 'https://search.dcinside.com/combine/q/' },
  { url: 'https://theqoo.net', names: ['theqoo', '더쿠'] },
  { url: 'https://bbs.ruliweb.com', names: ['ruliweb', '루리웹'] },
  { url: 'https://www.clien.net', names: ['clien', '클리앙'] },
  { url: 'https://www.ppomppu.co.kr', names: ['ppomppu', '뽐뿌'] },
  { url: 'https://www.jobkorea.co.kr', names: ['jobkorea', '잡코리아'] },
  { url: 'https://www.saramin.co.kr', names: ['saramin', '사람인'] },
  { url: 'https://www.yanolja.com', names: ['yanolja', '야놀자'] },
  { url: 'https://www.yeogi.com', names: ['yeogi', '여기어때'] },
  { url: 'https://www.zigbang.com', names: ['zigbang', '직방'] },
  { url: 'https://www.yahoo.co.jp', names: ['yahoojapan', 'yahoo!japan', '야후재팬', 'ヤフー', 'ヤフージャパン'], search: 'https://search.yahoo.co.jp/search?p=' },
  { url: 'https://www.rakuten.co.jp', names: ['rakuten', '라쿠텐', '楽天', '楽天市場'], search: 'https://search.rakuten.co.jp/search/mall/' },
  { url: 'https://jp.mercari.com', names: ['mercari', '메루카리', 'メルカリ'], search: 'https://jp.mercari.com/search?keyword=' },
  { url: 'https://www.nicovideo.jp', names: ['niconico', '니코니코동화', 'ニコニコ', 'ニコニコ動画'], search: 'https://www.nicovideo.jp/search/' },
  { url: 'https://www.pixiv.net', names: ['pixiv', '픽시브', 'ピクシブ'] },
  { url: 'https://qiita.com', names: ['qiita', 'キータ'], search: 'https://qiita.com/search?q=' },
  { url: 'https://tabelog.com', names: ['tabelog', '타베로그', '食べログ'] },
  { url: 'https://kakaku.com', names: ['kakaku.com', '価格.com', '価格コム', '価格ドットコム'] },
  { url: 'https://cookpad.com/jp', names: ['cookpad', 'クックパッド'], search: 'https://cookpad.com/jp/search/' },
  { url: 'https://www.bilibili.com', names: ['bilibili', '빌리빌리', '哔哩哔哩', 'b站', 'ビリビリ'], search: 'https://search.bilibili.com/all?keyword=' },
  { url: 'https://www.baidu.com', names: ['baidu', '바이두', '百度'], search: 'https://www.baidu.com/s?wd=' },
  { url: 'https://www.zhihu.com', names: ['zhihu', '知乎'], search: 'https://www.zhihu.com/search?type=content&q=' },
  { url: 'https://weibo.com', names: ['weibo', '웨이보', '微博'], search: 'https://s.weibo.com/weibo?q=' },
  { url: 'https://www.taobao.com', names: ['taobao', '타오바오', '淘宝', '淘寶'], search: 'https://s.taobao.com/search?q=' },
  { url: 'https://www.jd.com', names: ['jd.com', '京东', '京東'], search: 'https://search.jd.com/Search?keyword=' },
  { url: 'https://www.douyin.com', names: ['douyin', '더우인', '抖音'] },
  { url: 'https://www.xiaohongshu.com', names: ['xiaohongshu', '샤오홍슈', '小红书', '小紅書'] },
  { url: 'https://www.douban.com', names: ['douban', '豆瓣'], search: 'https://www.douban.com/search?q=' },
  { url: 'https://www.flipkart.com', names: ['flipkart', 'फ्लिपकार्ट'], search: 'https://www.flipkart.com/search?q=' },
  { url: 'https://www.hotstar.com', names: ['hotstar', 'jiohotstar', 'हॉटस्टार'] },
  { url: 'https://www.swiggy.com', names: ['swiggy', 'स्विगी'] },
  { url: 'https://www.zomato.com', names: ['zomato', 'ज़ोमैटो'] }
]
const SITES: readonly Site[] = [...MAIN_SITES, ...MORE_SITES]

const hostOf = (url: string): string => new URL(url).hostname.replace(/^www\./, '')
/** Some of these names are words as well ("멜론", "gemini"): the site is meant where it is the place for something. */
const asPlace = (name: string): RegExp => {
  const own = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (!/^[a-z0-9.!가-힣]+$/.test(name)) return new RegExp(own)
  const after = '\\s?(?:에서|에\\s|으?로\\s|열|켜|띄|실행|들어가|접속|가\\s?(?:줘|자|서)|앱|사이트|で|を|に|上|里|पर|में|खोल)'
  return new RegExp(`(?<![\\p{L}\\p{N}])${own}(?=${after})|(?:^|\\s)(?:on|in|at|to|from|open|visit)\\s+(?:the\\s+)?${own}(?![\\p{L}\\p{N}])`, 'iu')
}
let places: ReadonlyArray<readonly [readonly string[], readonly RegExp[]]> | undefined
/** The hosts of the less known sites that a request names as the place for it. */
export function hostsNamed(text: string): string[] {
  places ??= MORE_SITES.map(({ url, search, names }) => [[hostOf(url), ...(search ? [hostOf(search)] : [])], names.map(asPlace)] as const)
  return places.flatMap(([hosts, named]) => (named.some((one) => one.test(text)) ? hosts : []))
}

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
  텍스트편집기: 'TextEdit', 미리보기: 'Preview', 앱스토어: 'App Store', 브이에스코드: 'Visual Studio Code', 비주얼스튜디오코드: 'Visual Studio Code', 스포티파이: 'Spotify',
  텔레그램: 'Telegram', 왓츠앱: 'WhatsApp', व्हाट्सएप: 'WhatsApp', 라인: 'LINE', 위챗: 'WeChat', 微信: 'WeChat', 아웃룩: 'Microsoft Outlook', 팀즈: 'Microsoft Teams', 원노트: 'Microsoft OneNote', 스팀: 'Steam', 드롭박스: 'Dropbox',
  스포티파이뮤직: 'Spotify', スポティファイ: 'Spotify', スラック: 'Slack', ノーション: 'Notion', ズーム: 'zoom.us', クローム: 'Google Chrome', サファリ: 'Safari', 谷歌浏览器: 'Google Chrome'
})

const SPOKEN = new Map<string, string[]>()
for (const [said, app] of Object.entries(APPS)) SPOKEN.set(app, [...(SPOKEN.get(app) ?? []), said])

const SITE_SUFFIX = /(?:사이트|홈페이지|홈|웹사이트|website|site|homepage|サイト|网站|網站)$/i
const BARE_DOMAIN = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+(?:com|net|org|io|co|kr|jp|cn|dev|app|so|me|tv|ai|gov|edu)(?:\/\S*)?)$/i

/** The recogniser writes one half of a name in Latin letters: "Google 지도", "YouTube", "NAVER 뉴스" (2026-12-23). */
const SPELLINGS: ReadonlyArray<[RegExp, string]> = [[/google(?=[가-힣])/, '구글'], [/naver(?=[가-힣])/, '네이버'], [/youtube(?=[가-힣])/, '유튜브'], [/apple(?=[가-힣])/, '애플']]

function key(name: string): string {
  return SPELLINGS.reduce((said, [latin, hangul]) => said.replace(latin, hangul), name.toLowerCase().replace(/\s+/g, ''))
}

function siteFor(name: string): Site | undefined {
  const said = key(name)
  const bare = said.replace(SITE_SUFFIX, '')
  return SITES.find((site) => site.names.includes(said) || site.names.includes(bare))
}

/** Every name in Korean letters that is known here, for one that was heard a little differently (heard-right.ts). */
export const koreanNames = (): string[] =>
  [...MAIN_SITES.flatMap(({ names }) => names), ...Object.keys(APPS), ...MORE_SITES.flatMap(({ names }) => names).filter((name) => name.length > 3)].filter((name) => /^[가-힣]+$/.test(name))

/** Letters by their names, as they are said: "VS 코드" is "브이에스코드", "애플 TV" is "애플티비". */
const LETTERS: Record<string, string> = {
  a: '에이', b: '비', c: '씨', d: '디', e: '이', f: '에프', g: '지', h: '에이치', i: '아이', j: '제이', k: '케이', l: '엘', m: '엠', n: '엔', o: '오', p: '피', q: '큐', r: '알', s: '에스', t: '티', u: '유', v: '브이', w: '더블유', x: '엑스', y: '와이', z: '제트'
}
export const lettersSaid = (words: string): string =>
  words.replace(/(?<=[가-힣]\s?)[A-Za-z]{1,4}(?![A-Za-z])|(?<![A-Za-z])[A-Za-z]{1,4}(?=\s?[가-힣])/g, (letters) => (letters === letters.toUpperCase() ? [...letters.toLowerCase()].map((one) => LETTERS[one] ?? one).join('') : letters))

/** What people call this app besides its own name ("메모" for Notes). */
export function spokenNames(app: string): string[] {
  return SPOKEN.get(app) ?? []
}

/** The app of a site named by its bare name ("클로드", not "클로드 사이트"), when the service has one. */
export function appOfSite(name: string): string | undefined {
  return SITES.find((site) => site.names.includes(key(name)))?.app
}

/** A site or app the user named: the URL or app to open, or undefined when it is not a known name. */
export function knownTarget(name: string): string | undefined {
  const domain = BARE_DOMAIN.exec(name.trim())?.[1]
  if (domain) return `https://${domain}`
  return siteFor(name)?.url ?? APPS[key(name)] ?? APPS[key(lettersSaid(name))]
}

const languageOf = (words: string): string =>
  /[가-힣]/.test(words) ? 'ko' : /[ぁ-ヿ]/.test(words) ? 'ja' : /[一-鿿]/.test(words) ? 'zh' : /[ऀ-ॿ]/.test(words) ? 'hi' : 'en'

/** Every site known here by its everyday names: the safety scope has to know them as well. */
export const SITE_NAMES: ReadonlyArray<{ url: string; names: readonly string[] }> = SITES

/** Another search on the page an address of a known site's search leads to; undefined for any other address. */
export function searchInstead(url: string, query: string): string | undefined {
  for (const { names } of SITES) {
    const [before] = (searchUrl(names[0]!, 'WORDS') ?? '').split('WORDS')
    if (before && url.startsWith(before)) return searchUrl(names[0]!, query)
  }
  return undefined
}

/** Said of the blogs written there, not of the service: "진관사 블로그 후기", "제주 맛집 블로그". */
const BLOGS = /\s*블로그(?:에서|에|의)?(?=\s*(?:글|후기|리뷰|포스팅|포스트|검색|추천)|\s*$)/

/** A page of the site that the words ask for: "유튜브 들어가서 내 구독 목록 확인해봐". Not when something is to be put there. */
export function placeUrl(siteUrl: string, words: string): string | undefined {
  if (/검색|추가|넣어|담아|저장|만들|취소|해지|\b(?:search|add|save|create|make|cancel)\b|検索|追加|搜索|添加/i.test(words)) return undefined
  return SITES.find((site) => site.url === siteUrl)?.places?.find(([about]) => about.test(words))?.[1]
}

/** What asks for a page and for nothing on it. */
const TO_SEE =
  /^(?:[\s,.!?。、，]|에서|에|의|로|으로|을|를|들어가서|들어가|가서|열고|켜서|켜고|내가|내|나의|제|좀|한번|들|목록|리스트|페이지|보여\s?(?:줘요?|주세요|줄래요?)|열어\s?(?:줘요?|주세요|줄래요?)|띄워\s?(?:줘요?|주세요)|가\s?(?:줘요?|주세요|자)|보자|and|then|please|show|open|see|me|go|to|take|pull|up|bring|my|the|on|in|of|page|list|の|を|で|に|へ|開いて|開き|見せて|見たい|表示して|行って|ください|リスト|一覧|ページ|私|自分|マイ|请|打开|打開|看看|看一下|看|给我|显示|去|到|我|的|页面|列表|一下|के|की|का|को|पर|में|मेरे|मेरी|मेरा|मुझे|दिखाओ|दिखा\s?दो|खोलो|खोल\s?दो|जाओ|पेज|लिस्ट)*$/i
/** "(유튜브) 내 구독 목록 보여 줘", "open my YouTube watch history": once that page is there, nothing is left to do. */
export function onlyToSee(siteUrl: string, words: string): boolean {
  const site = SITES.find(({ url }) => url === siteUrl)
  const about = site?.places?.find(([place]) => place.test(words))?.[0]
  if (!site || !about || words.length > 80) return false
  return TO_SEE.test(site.names.reduce((left, name) => left.replace(name, ' '), words.toLowerCase().replace(about, ' ')))
}

/** The search page for "search <site> for <query>", when the site has one. */
export function searchUrl(siteName: string, query: string): string | undefined {
  const site = siteFor(siteName)
  const q = query.trim()
  if (!site?.search || !q || q.length > 200) return undefined
  // The Wikipedia of the language the words are in: "세종대왕" on the English one is an English article (2026-12-23).
  if (site.names[0] === 'wikipedia') return `https://${languageOf(q)}.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}`
  if (site.names[0] === 'naver' && BLOGS.test(q)) {
    const about = q.replace(BLOGS, ' ').replace(/\s+/g, ' ').trim()
    if (about) return `${BLOG_SEARCH}${encodeURIComponent(about)}`
  }
  return `${site.search}${encodeURIComponent(q)}`
}
