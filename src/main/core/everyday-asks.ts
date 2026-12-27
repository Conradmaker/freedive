import { isStopPhrase } from '../audio/utterance'

// "좀만 줄여", "다음 거 틀어", "pause it", "ちょっと止めて": the short things said all day. Each means one thing where it is
// said, and a key does it in 25 ms; a brain took 1.3 s and more. Of 121 such requests written down by someone who had not
// seen these rules, 25 ran without a brain, and four of those did something else (TASK-92).
//
// Two steps: what is asked (the words, whole sentence or nothing), and how that is done here (the app or site in front, the
// controls listed, what plays now). Without a sure way it stays the brain's.

/** What is asked for, apart from the app it is asked in. */
export type Everyday =
  | { ask: 'pause' | 'play' | 'next' | 'previous' | 'restart' | 'skip-ad' | 'theater' | 'like' }
  | { ask: 'seek' | 'to-time'; seconds: number }
  | { ask: 'speed'; to: number }
  | { ask: 'faster' | 'slower' }
  | { ask: 'captions' | 'fullscreen' | 'mute'; on: boolean }
  | { ask: 'volume' | 'brightness'; by: number }
  | { ask: 'volume-to'; percent: number }
  | { ask: 'back' | 'reload' | 'new-tab' | 'next-tab' | 'previous-tab' | 'last-tab' | 'reopen-tab' | 'close-tab' | 'bookmark' | 'zoom-reset' }
  | { ask: 'tab'; at: number }
  | { ask: 'scroll'; direction: 'up' | 'down'; amount: number }
  | { ask: 'zoom'; by: number }
  | { ask: 'next-page' | 'previous-page' }
  | { ask: 'new' | 'new-folder' | 'parent-folder' | 'list-view' | 'icon-view' | 'column-view' | 'quick-look' }
  | { ask: 'copy-all' | 'copy' | 'paste' | 'save' | 'close-window' | 'minimize' }
  | { ask: 'undo'; times?: number }
  | { ask: 'sidebar' | 'terminal' | 'commands' | 'comment-line' }
  | { ask: 'line'; at: number }
  | { ask: 'to-top' | 'to-bottom' }
  /** The n-th thing of a list, -1 for the last one. */
  | { ask: 'item'; at: number; of: 'video' | 'song' | 'file' | 'any' }
  | { ask: 'sort'; by: SortBy }
  | { ask: 'shuffle' | 'lyrics'; on: boolean }
  | { ask: 'repeat'; what: 'one' | 'all' | 'off' }
  | { ask: 'reply' | 'reply-all' | 'forward' | 'archive' | 'mark-unread' | 'next-message' | 'next-unread' | 'unreads' | 'new-message' }
  | { ask: 'rename' | 'redo' | 'select-all' | 'new-window' | 'cart' | 'comments' | 'bigger' | 'search-box' }
  | { ask: 'format'; as: 'bold' | 'italic' | 'underline' }
  | { ask: 'cursor'; to: 'start' | 'end' }
  | { ask: 'folder'; name: Folder }
  | { ask: 'duplicate' | 'flag' | 'junk' | 'heading' | 'checklist' | 'format-document' | 'direct-messages' }
  | { ask: 'print' | 'copy-link' | 'trash' | 'compress' }
  | { ask: 'pane'; name: Pane }
  | { ask: 'app'; name: string }
export type SortBy = 'price-low' | 'price-high' | 'newest' | 'sales' | 'popular' | 'reviews' | 'rating' | 'name' | 'size'
/** A page of the Mac's System Settings. */
export type Pane = 'bluetooth' | 'wifi' | 'sound' | 'display' | 'notifications' | 'keyboard' | 'wallpaper' | 'battery' | 'general' | 'accessibility' | 'trackpad' | 'mouse' | 'focus' | 'privacy' | 'network'
export type Folder = 'downloads' | 'documents' | 'desktop' | 'home' | 'applications' | 'recents'

/** "좀", "조금만", "더", between the thing and the deed, however it is spaced. */
const KO_SOFT = '(?:좀만|좀|쫌만|쫌|조금만|조금|쪼금만|쪼금|쪼끔만|쪼끔|쪼매만|쪼매|쬐끔만|쬐끔|살짝|약간|많이|훨씬|엄청|이빠이|확|쭉|쫙|더|너무|다시|그냥|한번|빨리|얼른|바로|고마)*'
const KO_END =
  '(?:게해|게)?(?:해|하기|시켜|할래|하자|할까|하죠|하면|면)?(?:줘요|줘|주세요|주라|줄래요|줄래|주실래요|주시겠어요|주십시오|줄수있어|줄수있나|줄수있니|주실수있나요|봐줘|봐요|봐|보자|볼래|놔줘|놔|놓아줘|버려|뿌라|삐라|둬|자|라|요|죠|좀|안될까|안되나|안되겠니|될까|되나|ㄱㄱ|고고|부탁해|부탁)*'
const KO_IT = '(?:(?:이|그|저|지금|방금)?(?:영상|동영상|비디오|유튜브|노래|음악|곡|방송|드라마|영화|거|것|이거|이것|그거)(?:을|를|은|는|좀)?)?'
/** The whole sentence: the alternatives inside a rule are held together, or "next" would answer "next tab". */
const ko = (body: string): RegExp => new RegExp(`^(?:${body})${KO_END}$`)

const KO_NUMBERS: Record<string, number> = { 한: 1, 일: 1, 두: 2, 이: 2, 세: 3, 삼: 3, 네: 4, 사: 4, 다섯: 5, 오: 5, 여섯: 6, 육: 6, 일곱: 7, 칠: 7, 여덟: 8, 팔: 8, 아홉: 9, 구: 9, 열: 10, 십: 10, 첫: 1, 열한: 11, 열두: 12 }
const EN_NUMBERS: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty five': 45, fifty: 50, sixty: 60, ninety: 90 }
const HI_NUMBERS: Record<string, number> = { एक: 1, दो: 2, तीन: 3, चार: 4, पाँच: 5, पांच: 5, दस: 10, पंद्रह: 15, बीस: 20, तीस: 30, चालीस: 40, पचास: 50, साठ: 60 }
const HAN_NUMBERS: Record<string, number> = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }

/** "10", "삼십", "이십오", "thirty", "十五" as a number. */
function numberSaid(said: string): number {
  if (/^\d+(?:\.\d+)?$/.test(said)) return Number(said)
  const text = said.trim().toLowerCase()
  if (text in EN_NUMBERS) return EN_NUMBERS[text]!
  if (text in HI_NUMBERS) return HI_NUMBERS[text]!
  const digits = /[가-힣]/.test(text) ? KO_NUMBERS : HAN_NUMBERS
  if (text in digits) return digits[text]!
  const tens = /^(.?)[십十](.?)$/.exec(text)
  if (!tens) return NaN
  return (tens[1] ? (digits[tens[1]] ?? NaN) : 1) * 10 + (tens[2] ? (digits[tens[2]] ?? NaN) : 0)
}
const KO_NUM = '(\\d+(?:\\.\\d+)?|[일이삼사오육칠팔구]?십[일이삼사오육칠팔구]?|[일이삼사오육칠팔구]|한|두|세|네|다섯|열)'
const HAN_NUM = '(\\d+(?:\\.\\d+)?|[一二两三四五六七八九]?十[一二三四五六七八九]?|[一二两三四五六七八九])'
const EN_NUM = `(\\d+(?:\\.\\d+)?|${Object.keys(EN_NUMBERS).sort((a, b) => b.length - a.length).join('|')})`

/** How much was asked for: a touch, as usual, or a lot. */
const LITTLE = /좀만|쫌만|조금|쪼금|쪼끔|쪼매|쬐끔|살짝|약간|한\s?칸|\b(?:a\s+(?:little|bit|tad|touch)|a\s+little\s+bit|slightly)\b|ちょっと|ちょい|少し|一点|一點|一些|थोड़/i
const LOTS = /많이|훨씬|엄청|이빠이|더\s?더|확|쭉|쫙|한참|왕창|\b(?:way|a\s+lot|much|far|all\s+the\s+way)\b|ずっと|たくさん|很多|多一点|大幅|बहुत|काफ़ी/i
const stepsOf = (said: string, little: number, usual: number, lots: number): number => (LITTLE.test(said) ? little : LOTS.test(said) ? lots : usual)

type Rule = readonly [RegExp, (found: RegExpExecArray, said: string) => Everyday | undefined]
const is = <T extends Everyday>(everyday: T) => (): Everyday => everyday
const seconds = (count: string, unit: string): number => numberSaid(count) * (/^(?:분|min|分)/.test(unit) ? 60 : 1)
const seek = (count: string | undefined, unit: string | undefined, way: 1 | -1): Everyday | undefined => {
  const by = count ? seconds(count, unit ?? '') : 10
  return by >= 5 && by <= 600 ? { ask: 'seek', seconds: way * by } : undefined
}
/** "Go back a bit" is no page of the history: a little earlier in what plays. */
export const aBit = (said: string, way: 1 | -1): Everyday | undefined => (LITTLE.test(said) && !/\b(?:page|site|tab)\b/i.test(said) ? { ask: 'seek', seconds: way * 10 } : undefined)
const ALL_THE_WAY = /\ball\s+the\s+way\b|끝까지/i
const louder = (said: string): Everyday => (ALL_THE_WAY.test(said) ? { ask: 'volume-to', percent: 100 } : { ask: 'volume', by: stepsOf(said, 1, 2, 5) })
const quieter = (said: string): Everyday => ({ ask: 'volume', by: -stepsOf(said, 1, 2, 5) })
/** "두 칸만 내려", "bump it up three notches": exactly so many. */
const bySteps = (ask: 'volume' | 'brightness', count: string, up: boolean): Everyday | undefined => {
  const by = numberSaid(count)
  return by >= 1 && by <= 16 ? { ask, by: up ? by : -by } : undefined
}
/** As many steps as the brightness has: from any of them to the brightest. */
const BRIGHTEST = 16
const percent = (count: string): Everyday | undefined => (numberSaid(count) <= 100 ? { ask: 'volume-to', percent: Math.round(numberSaid(count)) } : undefined)
const scroll = (direction: 'up' | 'down') => (_: RegExpExecArray, said: string): Everyday => ({ ask: 'scroll', direction, amount: stepsOf(said, 2, 3, 20) })
/** "Zoom in" is the menu's own word, for one step of it. */
const zoom = (way: 1 | -1) => (_: RegExpExecArray, said: string): Everyday => ({ ask: 'zoom', by: way * (/\bzoom (?:in|out)\b/i.test(said) ? stepsOf(said, 1, 1, 4) : stepsOf(said, 1, 2, 4)) })

const KO_SOUND = '(?:소리|볼륨|음량|사운드)'
/** "이 파일 좀", "지금 보는 페이지": what is in front or chosen. */
const KO_THIS = '(?:(?:이|그|저|지금|현재|선택한|보고있는|보는)*(?:이거|이것|그거|거|파일|폴더|문서|페이지|웹페이지|사이트|홈페이지|기사|글|영상|동영상|메일|이메일|탭|화면)?(?:을|를|의|은|는|도)?(?:좀|한번)?)?'
const KO_TAB_GO = '(?:으로|로)?(?:가|넘어가|이동|옮겨|보여|전환|바꿔|열어)?'
const KO_STEPS = '(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|\\d{1,2})(?:칸|단계|클릭|번)(?:만|정도|씩)?'
/** What a list holds, and what is done with one of it. */
const KO_THING = '(?:거|것|꺼|걸|애|영상|동영상|비디오|노래|곡|상품|제품|물건|기사|글|결과|링크|메일|파일|사진|항목|게시물|게시글)'
const KO_OPEN = '(?:틀어|재생|열어|눌러|클릭|보여|보|들어가|선택|골라|들려|들을|플레이|가)'
/** "싼 거부터", "낮은 가격순으로 정렬해줘": the word that makes it an order. */
const KO_ORDER = '(?:가격)?(?:거|것|꺼|걸|상품|제품)?(?:부터|순서|순위|순|먼저|우선)(?:으로|로|대로)?(?:정렬|나열|보여|보|바꿔|놔)*'
export const kindOf = (said: string): 'video' | 'song' | 'file' | 'any' =>
  /영상|비디오|\bvideos?\b|\bclip\b|\bmovie\b|動画|ビデオ|视频|影片|वीडियो/i.test(said) ? 'video' : /노래|곡|\bsongs?\b|\btracks?\b|曲|歌|गाना|गाने/i.test(said) ? 'song' : /파일|\bfiles?\b|ファイル|文件|फ़ाइल|फाइल/i.test(said) ? 'file' : 'any'
const item = (at: number, said: string): Everyday => ({ ask: 'item', at, of: kindOf(said) })
const KO_FOLDERS: ReadonlyArray<readonly [Folder, RegExp]> = [['downloads', /다운로드|내려받/], ['documents', /문서|도큐/], ['desktop', /바탕화면|데스크/], ['applications', /응용|애플리/], ['recents', /최근/], ['home', /홈/]]

/** Korean, with the spaces taken out. */
const KOREAN: readonly Rule[] = [
  // Playing.
  [ko(`${KO_IT}(?:잠깐만|잠깐|잠시만|잠시)?${KO_SOFT}(?:멈춰|멈추|멈춤|정지|일시정지|일시중지|스톱|스탑|중지|세워)`), is({ ask: 'pause' })],
  [ko(`(?:이|그)?(?:노래|음악|뮤직|곡)(?:을|를|좀)?(?:잠깐만|잠깐|잠시만|잠시)?${KO_SOFT}(?:꺼|끄)`), is({ ask: 'pause' })],
  [ko(`${KO_IT}(?:다시|이어서|계속|계속해서|마저)(?:재생|틀어|플레이|틀)`), is({ ask: 'play' })],
  [ko(`${KO_IT}(?:재생|플레이|일시정지(?:를)?(?:풀어|해제))`), is({ ask: 'play' })],
  [ko(`(?:(?:이|그)?(?:노래|곡|영상|거)?(?:말고|건너뛰고|넘기고|그만듣고|그만보고|그만하고|끄고|멈추고))?${KO_SOFT}(?:그)?다음(?:거|것|꺼|걸|영상|동영상|노래|곡|트랙|화|회|편|에피소드|쇼츠)(?:을|를|으로|로)?${KO_SOFT}(?:틀어|재생|넘겨|넘어가|넘기|가|보여|듣|스킵|들려)?`), is({ ask: 'next' })],
  [ko('다음(?:으로)?(?:틀어|넘겨|넘어가|재생)'), is({ ask: 'next' })],
  [ko(`(?:이|그)?(?:노래|곡|영상|거)(?:말고)?${KO_SOFT}(?:말고)(?:딴|다른)(?:거|것|노래|곡|영상)?(?:로)?(?:틀어|재생|듣)?`), is({ ask: 'next' })],
  [ko('(?:이|그)?(?:노래|곡|영상|거)?(?:은|는|를|을)?(?:스킵|건너뛰어|건너뛰|패스|넘겨)'), is({ ask: 'next' })],
  [ko(`(?!전화)(?:바로)?(?:이전|앞|직전|전)(?:에)?(?:나온|나왔던|들은|듣던|들었던|본|보던|틀었던)?(?:거|것|꺼|노래|곡|영상|트랙|화|편)(?:을|를|으로|로)?${KO_SOFT}(?:틀어|재생|돌아가|가|들려|보여)?`), is({ ask: 'previous' })],
  [ko('(?:아까|방금)(?:그|전|들은|나온)?(?:노래|곡)(?:을|를)?(?:다시)?(?:틀어|재생|들려)'), is({ ask: 'previous' })],
  [ko(`${KO_IT}처음부터(?:다시)?(?:재생|틀어|보여|들려|보)?`), is({ ask: 'restart' })],
  [ko(`(?:영상)?(?:을)?(?:한|약)?${KO_NUM}(초|분)(?:만|정도|쯤|만큼)?${KO_SOFT}(?:뒤로|전으로|전|이전으로|되감|되돌려|거꾸로)(?:아|감아|돌려|돌아가|가|틀어)?`), ([, count, unit]) => seek(count, unit, -1)],
  [ko(`(?:영상)?(?:을)?(?:한|약)?${KO_NUM}(초|분)(?:만|정도|쯤|만큼)?${KO_SOFT}(?:앞으로|건너뛰어|건너뛰|넘겨|넘기|넘어가|스킵|빨리감기|빨리감아|뒤로(?:넘겨|넘어가|건너뛰어))(?:감아|돌려|가|넘겨)?`), ([, count, unit]) => seek(count, unit, 1)],
  [ko(`(?:영상)?(?:을)?${KO_NUM}분(?:${KO_NUM}초)?(?:대|쯤|정도|지점)?(?:으로|로|에|부터)(?:가|넘어가|이동|점프|건너뛰어|돌려|틀어|재생|보여)?`), ([, minutes, more]) => ({ ask: 'to-time', seconds: numberSaid(minutes!) * 60 + (more ? numberSaid(more) : 0) })],
  [ko(`(?:${KO_IT}${KO_SOFT}(?:뒤로감아|뒤로감기|되감아|되감기)|(?:방금|아까)(?:그|전|한|나온)?(?:거|꺼|것|그거|부분|말한거|말|장면|대사)(?:만)?(?:다시|한번더)(?:보여|들려|틀어)?|(?:방금|지금)(?:뭐라고|뭐라)(?:했어|그랬어|한거야|말했어)?)`), is({ ask: 'seek', seconds: -10 })],
  [ko(`(?:영상)?(?:을)?(뒤로|앞으로)(?:한|약)?${KO_NUM}(초|분)(?:만|정도|쯤|만큼)?${KO_SOFT}(?:가|감아|돌려|돌아가|넘겨|넘어가|건너뛰어)?`), ([, way, count, unit]) => seek(count, unit, way === '뒤로' ? -1 : 1)],
  [ko('(?:앞으로감아|앞으로감기|빨리감아|빨리감기)'), is({ ask: 'seek', seconds: 10 })],
  [ko('(?:영상)?(?:을)?(?:아주)?((?:조금|쪼금|쪼끔|쬐끔|살짝|약간|좀)만?(?:더)?)?(뒤로|앞으로)((?:조금|쪼금|쪼끔|쬐끔|살짝|약간|좀)만?(?:더)?)?(?:가|감아|돌려|돌아가|넘겨)?'), ([, before, way, behind]) => (before || behind ? { ask: 'seek', seconds: way === '뒤로' ? -10 : 10 } : undefined)],
  [ko(`${KO_IT}(?:재생)?(?:속도)?(?:를)?(\\d(?:\\.\\d+)?|일쩜[이오]|일점(?:이오|오|칠오)|두|세)배(?:속)?(?:으로|로)?(?:재생|틀어|돌려|바꿔|맞춰|올려|빠르게|봐)*`), ([, times]) => {
    const to = ({ 일쩜오: 1.5, 일점오: 1.5, 일점이오: 1.25, 일점칠오: 1.75, 두: 2, 세: 3 } as Record<string, number>)[times!] ?? Number(times)
    return to >= 0.25 && to <= 2 ? { ask: 'speed', to } : undefined
  }],
  [ko('(?:재생)?(?:배속|속도)(?:를|을)?(\\d(?:\\.\\d+)?)(?:배)?(?:으로|로)?(?:재생|틀어|돌려|바꿔|맞춰|올려|내려)*'), ([, times]) => (Number(times) >= 0.25 && Number(times) <= 2 ? { ask: 'speed', to: Number(times) } : undefined)],
  [ko('(?:배속(?:을)?(?:꺼|풀어|해제|빼)|(?:재생)?(?:원래|정상|보통|기본)(?:속도|배속)(?:로|으로)?(?:돌려|틀어|바꿔)?)'), is({ ask: 'speed', to: 1 })],
  [ko(`(?:재생속도|배속|속도|영상속도)(?:를|을)?${KO_SOFT}(?:빠르게|올려|높여|빨리)|${KO_IT}${KO_SOFT}(?:빠르게|빨리)(?:재생|틀어)`), is({ ask: 'faster' })],
  [ko(`(?:재생속도|배속|속도|영상속도)(?:를|을)?${KO_SOFT}(?:느리게|낮춰|줄여|내려|천천히)|${KO_IT}${KO_SOFT}(?:느리게|천천히)(?:재생|틀어|보여)`), is({ ask: 'slower' })],
  [ko(`(?:한글|한국어)?자막(?:을|이|도)?${KO_SOFT}(?:켜|틀어|보여|보이게|나오게|띄워|넣어|달아|깔아|붙여|추가)`), is({ ask: 'captions', on: true })],
  [ko(`자막(?:을|은|이|도)?${KO_SOFT}(?:꺼|끄|없애|지워|빼|안보이게)`), is({ ask: 'captions', on: false })],
  [ko(`(?:영상|동영상|화면|유튜브)?(?:을|를)?${KO_SOFT}(?:전체화면|전체하면|풀스크린|풀화면|꽉찬화면|화면꽉차게|꽉차게|(?:화면)?(?:에)?(?:꽉|가득)(?:차게|채워))(?:으로|모드로|모드)?${KO_SOFT}(?:키워|켜|바꿔|전환|보여|보|틀어|재생|가)?`), is({ ask: 'fullscreen', on: true })],
  [ko(`(?:전체화면|풀스크린|풀화면)(?:을|모드|에서)?${KO_SOFT}(?:풀어|풀|해제|꺼|끄|종료|나가|나가기|나와|취소|그만|빠져나가|빠져나와|닫아|닫기|없애|줄여)`), is({ ask: 'fullscreen', on: false })],
  [ko('(?:영화관|극장|시어터|넓은화면)(?:모드)?(?:로|으로)?(?:바꿔|켜|틀어|보여)?'), is({ ask: 'theater' })],
  [ko(`광고(?:를|는|좀)?${KO_SOFT}(?:스킵|건너뛰어|건너뛰|넘겨|넘기|넘어가|패스|꺼)`), is({ ask: 'skip-ad' })],
  [ko('(?:이|이거|이영상|이노래|여기)?(?:에)?좋아요(?:를|좀|한번|하나)?(?:눌러|찍어|박아)?'), is({ ask: 'like' })],
  // Sound and light.
  [ko(`${KO_SOUND}?(?:을|를)?음소거(?:를|좀)?(?:해제|풀어|꺼|취소)`), is({ ask: 'mute', on: false })],
  [ko(`${KO_SOUND}(?:를|을)?(?:다시)?(?:켜|틀어|나오게)`), is({ ask: 'mute', on: false })],
  [ko(`(?:음소거|무음|뮤트)(?:로|으로|모드로)?|${KO_SOUND}(?:를|을|좀)?${KO_SOFT}(?:꺼|끄|없애|죽여)`), is({ ask: 'mute', on: true })],
  [ko(`${KO_SOUND}(?:를|을)?${KO_STEPS}${KO_SOFT}(?:키워|올려|올리|높여)`), ([, count]) => bySteps('volume', count!, true)],
  [ko(`${KO_SOUND}(?:를|을)?${KO_STEPS}${KO_SOFT}(?:줄여|줄이|내려|내리|낮춰)`), ([, count]) => bySteps('volume', count!, false)],
  [ko(`(?:화면)?밝기(?:를|을)?${KO_STEPS}${KO_SOFT}(?:키워|올려|올리|높여)`), ([, count]) => bySteps('brightness', count!, true)],
  [ko(`(?:화면)?밝기(?:를|을)?${KO_STEPS}${KO_SOFT}(?:줄여|줄이|내려|내리|낮춰)`), ([, count]) => bySteps('brightness', count!, false)],
  [ko(`${KO_SOUND}(?:를|을)?${KO_SOFT}(?:최대|끝까지|최고|맥스)(?:로|까지)?(?:키워|올려|높여)?|${KO_SOUND}(?:를|을)?(?:제일|가장|최대한)(?:크게|높게)(?:올려|키워)?|최대(?:볼륨|음량|소리)(?:으로|로)?`), is({ ask: 'volume-to', percent: 100 })],
  [ko(`(?:화면)?밝기(?:를|을)?${KO_SOFT}(?:최대|끝까지|최고|맥스|100(?:%|퍼센트|프로)?)(?:으로|로|까지)?(?:키워|올려|높여|밝게)?|(?:화면|밝기)(?:를|을)?(?:제일|가장|최대한)(?:밝게|환하게)`), is({ ask: 'brightness', by: BRIGHTEST })],
  [ko(`${KO_SOUND}(?:를|을)?${KO_SOFT}(?:반|절반)(?:으로|만큼|만)?(?:줄여|맞춰|낮춰)?`), is({ ask: 'volume-to', percent: 50 })],
  [ko(`${KO_SOUND}(?:를|을|은)?${KO_SOFT}${KO_NUM}(?:%|퍼센트|프로)?(?:정도|쯤)?(?:으로|로|까지|에)(?:맞춰|올려|줄여|낮춰|키워|높여|내려|설정|바꿔)?`), ([, count]) => percent(count!)],
  [ko(`${KO_SOUND}(?:를|을|은)?${KO_NUM}(?:%|퍼센트|프로)?(?:맞춰|설정)?`), ([, count]) => percent(count!)],
  [ko(`(?:${KO_SOUND}|음악|노래|영상)(?:가|이|을|를)?${KO_SOFT}(?:소리(?:를)?)?${KO_SOFT}(?:키워|키우|올려|올리|크게|높여|높이|업|잘들리게)`), (_, said) => louder(said)],
  [ko(`(?:(?:너무)?(?:시끄러워|시끄러우니까|시끄러|시끄럽다|시끄럽네|크다|커))?(?:${KO_SOUND}|음악|노래|영상)(?:가|이|을|를)?(?:너무(?:커|크다))?${KO_SOFT}(?:소리(?:를)?)?${KO_SOFT}(?:줄여|줄이|내려|내리|작게|낮춰|낮추|다운|조용하게|조용히)`), (_, said) => quieter(said)],
  [ko(`(?:너무|좀|소리가)*(?:시끄러워|시끄러우니까|시끄러|시끄럽다|시끄럽네)${KO_SOFT}(?:줄여|낮춰|내려)?`), (_, said) => quieter(said)],
  [ko('(?:소리가)?(?:잘|하나도)?안들려(?:요)?(?:키워|올려)?'), (_, said) => louder(said)],
  [ko(`${KO_SOUND}(?:를|을)?(?:좀더|좀만더|조금더|조금만더|더더더|더더|더)(?:크게)?`), (_, said) => louder(said)],
  [ko(`(?:화면)?(?:밝기|화면)(?:를|을)?${KO_SOFT}(?:올려|올리|키워|높여|밝게|환하게)`), (_, said) => (/밝|환/.test(said) ? { ask: 'brightness', by: stepsOf(said, 1, 2, 5) } : undefined)],
  [ko(`(?:화면)?(?:밝기|화면)(?:를|을)?${KO_SOFT}(?:낮춰|낮추|줄여|내려|어둡게)`), (_, said) => (/밝기|어둡/.test(said) ? { ask: 'brightness', by: -stepsOf(said, 1, 2, 5) } : undefined)],
  // Pages and tabs.
  [ko('뒤로(?:가기|가|돌아가)?(?:(?:딱)?한(?:번|페이지|단계)(?:만)?)?(?:가|돌아가|눌러)?'), is({ ask: 'back' })],
  [ko('(?:이전|아까|방금|전|아까그|바로전|아까본|아까보던|보던|방금전|좀전)(?:페이지|화면|사이트|목록|리스트|검색결과)(?:로|으로)?(?:다시)?(?:가|돌아가|돌아와|돌려|넘어가)?'), is({ ask: 'back' })],
  [ko(`(?:화면|페이지|스크롤|스크롤바|밑|아래)?(?:을|를|으로|로)?${KO_SOFT}(?:밑으로|아래로)?${KO_SOFT}(?:내려|내려가|내리|스크롤)|(?:밑으로|아래로|아래쪽으로)${KO_SOFT}가`), scroll('down')],
  [ko(`(?:화면|페이지|스크롤|스크롤바|위)?(?:을|를|로)?${KO_SOFT}(?:위로)?${KO_SOFT}(?:올려|올라가|올리)|(?:위로|위쪽으로)${KO_SOFT}가`), scroll('up')],
  [ko(`(?:기사|글|본문|문서|뉴스|목록|리스트)(?:을|를)?${KO_SOFT}(?:밑으로|아래로)${KO_SOFT}(?:내려|내려가|내리|스크롤)`), scroll('down')],
  [ko(`(?:기사|글|본문|문서|뉴스|목록|리스트)(?:을|를)?${KO_SOFT}위로${KO_SOFT}(?:올려|올라가|올리|스크롤)`), scroll('up')],
  [ko(`화면(?:을|를|이)?${KO_SOFT}(?:크게|키워|키우|늘려)(?:키워|만들어|틀어|보여|보|띄워)?|(?:동?영상(?:을|를)?${KO_SOFT})?(?:크게|큰화면으로|큰화면에서)${KO_SOFT}(?:보여|띄워|보)`), is({ ask: 'bigger' })],
  [ko(`(?:글씨|글자|폰트|글씨크기|글자크기|페이지)(?:를|을|가|크기)?${KO_SOFT}(?:크게|키워|확대|키우|늘려)|(?:화면)?(?:을|를)?${KO_SOFT}확대`), zoom(1)],
  [ko(`(?:글씨|글자|폰트|글씨크기|글자크기|페이지)(?:를|을|가|크기)?${KO_SOFT}(?:작게|줄여|축소|줄이)|(?:화면)?(?:을|를)?${KO_SOFT}축소`), zoom(-1)],
  [ko(`(?:화면)?(?:을)?${KO_SOFT}(?:원래|기본|보통|처음)(?:크기|사이즈)(?:로)?${KO_SOFT}(?:돌려|돌아가|바꿔|맞춰)?`), is({ ask: 'zoom-reset' })],
  [ko('(?:이)?(?:페이지|화면)?(?:를|좀)?(?:새로고침|리로드|리프레시|다시로드|다시불러와|다시로딩)(?:한번)?'), is({ ask: 'reload' })],
  [ko(`(?:새|새로운|빈)탭(?:을)?(?:하나|한개|하나만)?(?:더)?${KO_SOFT}(?:열어|띄워|만들어|켜|추가)?`), is({ ask: 'new-tab' })],
  [ko(`(?:바로)?(?:옆|다음|오른쪽|옆에|옆에있는)탭${KO_TAB_GO}`), is({ ask: 'next-tab' })],
  [ko(`(?:바로)?(?:이전|왼쪽|앞|전)(?:에|에있는)?탭${KO_TAB_GO}`), is({ ask: 'previous-tab' })],
  [ko(`(?:맨)?(?:마지막|끝|맨뒤)탭${KO_TAB_GO}`), is({ ask: 'last-tab' })],
  [ko(`(첫|두|세|네|다섯|여섯|일곱|여덟|[1-8])번째탭${KO_TAB_GO}`), ([, at]) => ({ ask: 'tab', at: numberSaid(at!) })],
  [ko(`([1-8]|[일이삼사오육칠팔])번탭${KO_TAB_GO}`), ([, at]) => ({ ask: 'tab', at: numberSaid(at!) })],
  [ko('(?:아까|방금|좀전에|실수로)*(?:닫은|닫았던|닫힌|끈|껐던|꺼진)(?:거|것|탭|페이지)(?:을|를)?(?:다시|도로|좀)*(?:열어|띄워|살려|켜|복구|복원)'), is({ ask: 'reopen-tab' })],
  [ko(`(?:이|현재|지금|이거|요)?(?:파일)?(?:탭|페이지)(?:을|를)?${KO_SOFT}(?:닫아|닫기|꺼|끄|없애)`), is({ ask: 'close-tab' })],
  [ko('(?:이거|여기|이페이지|이사이트|이글)?(?:를|을)?(?:북마크|즐겨찾기|책갈피)(?:에|로)?(?:추가|넣어|저장|등록|해두)?'), is({ ask: 'bookmark' })],
  [ko(`탭(?:을)?(?:하나|한개|하나만)?(?:더)?(?:새로)?${KO_SOFT}(?:열어|띄워|만들어|추가)`), is({ ask: 'new-tab' })],
  [ko('다음(?:페이지|장)(?:로|으로)?(?:가|넘어가|넘겨|보여|이동)?'), is({ ask: 'next-page' })],
  [ko('(?:이전|앞)(?:페이지|장)(?:로|으로)(?:넘겨|넘어가)'), is({ ask: 'previous-page' })],
  // Files, notes, windows.
  [ko('새(?:로운)?(?:메모|노트|문서|파일)(?:를|을)?(?:하나만|하나|한개|좀)?(?:만들어|열어|써|작성|추가)?'), is({ ask: 'new' })],
  [ko('(?:여기|여기에)?(?:새(?:로운)?폴더(?:를|을)?(?:하나만|하나|한개|좀)?(?:만들어|추가|생성|파|따)?|폴더(?:를)?(?:하나|한개)(?:더|새로)?(?:만들어|추가|생성|파))'), is({ ask: 'new-folder' })],
  [ko('(?:상위|위|부모)폴더(?:로|으로)?(?:가|올라가|이동|나가|열어)?'), is({ ask: 'parent-folder' })],
  [ko('(?:리스트|목록)(?:로|으로|형태로|보기로|보기)(?:보여|바꿔|봐|정렬)?'), is({ ask: 'list-view' })],
  [ko('아이콘(?:으로|보기로|보기|형태로)(?:보여|바꿔)?'), is({ ask: 'icon-view' })],
  [ko('(?:컬럼|계층|단계별|칼럼)(?:로|으로|보기로|보기)(?:보여|바꿔)?'), is({ ask: 'column-view' })],
  [ko('(?:이거|이파일|그거)?(?:를|을)?(?:미리보기|훑어보기|미리보|훑어보)(?:로|로보여|로열어)?'), is({ ask: 'quick-look' })],
  [ko('(?:전체|전부|모두|다|싹다|전체를|모두를)(?:선택|골라|잡아)(?:해서|하고|해가지고|서)?(?:복사|카피)'), is({ ask: 'copy-all' })],
  [ko('(?:전체|전부|모두|다)(?:복사|카피)'), is({ ask: 'copy-all' })],
  [ko('(?:이거|이것|그거|선택한거|선택한것|여기)?(?:를|을)?(?:복사|카피)'), is({ ask: 'copy' })],
  [ko('(?:여기|여기에|거기에|이자리에|복사한거|아까복사한거|그거)?(?:를|을)?(?:여기에|여기다)?(?:붙여넣어|붙여넣기|붙여|붙이기|페이스트)'), is({ ask: 'paste' })],
  [ko('(?:이거|파일|이파일|지금거|문서|이문서)?(?:를|을)?(?:저장)(?:부터|먼저)?'), is({ ask: 'save' })],
  [ko('(?:전체|전부|모두|다|싹다)(?:를)?(?:선택|골라|잡아)'), is({ ask: 'select-all' })],
  [ko('(?:방금|방금거|방금한거|아까거|그거|이거)?(?:를|을)?(?:되돌려|실행취소|되돌리기|되돌리|무르기|원래대로돌려)'), is({ ask: 'undo' })],
  [ko('(?:방금(?:거|한거|꺼|쓴거|한것|바꾼거)?|아까거|아까한거)(?:를|을)?취소'), is({ ask: 'undo' })],
  [ko('되돌려(?:한번더|또)되돌려'), is({ ask: 'undo', times: 2 })],
  [ko('(?:방금거)?(두|세|네|다섯)(?:번|단계|개)(?:만)?(?:되돌려|되돌리기|실행취소|무르기)'), ([, count]) => ({ ask: 'undo', times: numberSaid(count!) })],
  [ko('(?:되돌린거|취소한거)(?:를|을)?(?:취소|다시)|다시실행|재실행'), is({ ask: 'redo' })],
  [ko(`(?:이|현재|지금|요|설정|설정앱)?창(?:을)?${KO_SOFT}(?:닫아|닫기|꺼|끄|없애)`), is({ ask: 'close-window' })],
  [ko('(?:이거|이|이창|창|화면)?(?:을|를)?(?:잠깐|잠시|좀|잠깐만)*(?:최소화|내려놔|내려둬|미니마이즈)|(?:이)?창(?:을)?(?:잠깐|잠시|좀|잠깐만)*(?:내려|숨겨|치워)'), is({ ask: 'minimize' })],
  // Lists: what is in them, and in which order.
  [ko(`(?:이중에서|이중에|여기서|검색결과에서|목록에서)?(첫|두|세|네|다섯|여섯|일곱|여덟|아홉|열|열한|열두|\\d{1,2})번째(?:에)?(?:있는)?(?:${KO_THING}(?:을|를|로|으로|에)?${KO_SOFT}${KO_OPEN}?|(?:을|를|로|으로)?${KO_SOFT}${KO_OPEN})`), ([, at], said) => item(numberSaid(at!), said)],
  [ko(`(?:이중에서|이중에|여기서)?(?:(?:맨|제일|가장)(?:위|앞|처음|첫)|맨처음)(?:에)?(?:있는)?${KO_THING}(?:을|를|로|으로)?${KO_SOFT}${KO_OPEN}`), (_, said) => item(1, said)],
  // "맨 위에 거 열어" loses its "거" on the way to the words.
  [ko('(?:맨|제일|가장)(?:위|앞|처음)(?:에|에서|에꺼)(?:틀어|열어|재생|눌러|클릭|골라|선택|플레이)'), (_, said) => item(1, said)],
  [ko(`(?:이중에서|이중에|여기서)?(?:(?:맨|제일|가장)(?:아래|밑|끝|뒤|마지막)|마지막)(?:에)?(?:있는)?${KO_THING}(?:을|를|로|으로)?${KO_SOFT}${KO_OPEN}`), (_, said) => item(-1, said)],
  [ko(`(?:제일|가장)?(?:가격(?:이)?)?(?:싼|저렴한|낮은|값싼|최저가|저가)${KO_ORDER}`), is({ ask: 'sort', by: 'price-low' })],
  [ko(`(?:제일|가장)?(?:가격(?:이)?)?(?:비싼|높은|고가)${KO_ORDER}`), is({ ask: 'sort', by: 'price-high' })],
  [ko(`(?:제일|가장)?(?:최신|최근|신상|신상품|새로나온|날짜|등록일|수정일)(?:등록|수정)?(?:된|한)?${KO_ORDER}`), is({ ask: 'sort', by: 'newest' })],
  [ko(`(?:제일|가장)?(?:많이|잘)(?:팔린|팔리는|나가는)${KO_ORDER}|(?:판매|판매량|베스트)(?:이|가)?(?:많은|높은)?${KO_ORDER}`), is({ ask: 'sort', by: 'sales' })],
  [ko(`(?:제일|가장)?인기(?:가)?(?:많은|있는|높은)?${KO_ORDER}`), is({ ask: 'sort', by: 'popular' })],
  [ko(`(?:제일|가장)?(?:리뷰|후기|상품평)(?:가|이|수)?(?:제일|가장)?(?:많은|많이달린|높은)?${KO_ORDER}`), is({ ask: 'sort', by: 'reviews' })],
  [ko(`(?:제일|가장)?(?:별점|평점|평가)(?:이|가)?(?:제일|가장)?(?:높은|좋은)?${KO_ORDER}`), is({ ask: 'sort', by: 'rating' })],
  [ko(`(?:이름|가나다)${KO_ORDER}`), is({ ask: 'sort', by: 'name' })],
  [ko(`(?:파일)?(?:크기|용량|사이즈)(?:가|이)?(?:제일|가장)?(?:큰)?${KO_ORDER}`), is({ ask: 'sort', by: 'size' })],
  [ko(`(?:내)?(?:장바구니|카트)(?:로|에|를|안에|안|페이지|쪽으로|좀)*${KO_SOFT}(?:가|들어가|열어|열기|보여|보|확인|이동|넘어가)`), is({ ask: 'cart' })],
  [ko(`댓글(?:로|쪽으로|쪽|을|창|란|으로|까지|도|들|좀)*${KO_SOFT}(?:내려가|내려|가|보여|보|열어|이동|확인|스크롤|넘어가)`), is({ ask: 'comments' })],
  [ko(`(?:검색창|검색칸|검색란|검색바)(?:을|를|에|으로|로)?(?:커서)?${KO_SOFT}(?:클릭|눌러|선택|가|열어|놔|찍어)`), is({ ask: 'search-box' })],
  // Music.
  [ko(`가사(?:를|도)?${KO_SOFT}(?:띄워|보여|켜|보|열어|나오게|틀어)`), is({ ask: 'lyrics', on: true })],
  [ko(`가사(?:를)?${KO_SOFT}(?:꺼|끄|닫아|숨겨|없애)`), is({ ask: 'lyrics', on: false })],
  [ko('(?:노래|곡|이거|플레이리스트|목록|전부|다)?(?:를|을)?(?:(?:랜덤|무작위|셔플|임의|임의로)(?:으로|로)?(?:재생|모드)?(?:을|를|로|으로)?(?:섞어서|돌려서|섞어|돌려|켜|틀어|재생|바꿔)*|(?:막)?섞어서(?:틀어|재생))'), is({ ask: 'shuffle', on: true })],
  [ko(`(?:랜덤|셔플|임의)(?:재생|모드)?(?:을|를)?${KO_SOFT}(?:꺼|끄|해제|풀어|그만)|(?:노래|곡|이거)?(?:를|을)?순서대로(?:틀어|재생)`), is({ ask: 'shuffle', on: false })],
  [ko('(?:한곡|이곡|이노래|이거|노래|곡|한곡만|이노래만|이거만)(?:을|를)?(?:계속|무한)*반복(?:재생)?(?:으로|로|모드로)?(?:켜|틀어|재생|돌려|설정|바꿔)?'), is({ ask: 'repeat', what: 'one' })],
  [ko(`반복(?:재생|모드)?(?:을|를)?${KO_SOFT}(?:꺼|끄|해제|풀어|그만|취소)`), is({ ask: 'repeat', what: 'off' })],
  [ko('(?:전체|전부|모두|플레이리스트|앨범)?(?:를|을)?(?:계속|무한)?반복(?:재생|모드)?(?:으로|로)?(?:켜|틀어|재생|돌려|설정|바꿔)?'), is({ ask: 'repeat', what: 'all' })],
  // Mail and chats.
  [ko('(?:모두|전체|전원|다)(?:에게|한테)?(?:답장|회신)(?:을|창)?(?:쓰|써|열어|하|눌러|작성|쓸)?'), is({ ask: 'reply-all' })],
  [ko('(?:이)?(?:메일|거|이거|이메일|편지)?(?:에|에다|에다가)?(?:답장|회신)(?:을|창|쓰기|버튼)?(?:쓰|써|열어|하|눌러|작성|쓸)?'), is({ ask: 'reply' })],
  [ko('(?:이)?(?:메일|거|이거|이메일|편지)(?:을|를)?(?:전달|포워드|포워딩)'), is({ ask: 'forward' })],
  [ko('(?:이|그)?(?:메일|거|이거|이메일|편지)?(?:을|를|은)?(?:보관|보관함|아카이브)(?:으로|에|처리)?(?:보내|넣어|옮겨)?'), is({ ask: 'archive' })],
  [ko('(?:이)?(?:메일|거|이거|이메일|편지)?(?:을|를|은)?(?:다시)?(?:안읽음|읽지않음|안읽은|읽지않은|안읽은거|안읽은걸|안읽은메일)(?:상태)?(?:으로|로)?(?:표시|바꿔|돌려|해)*'), (_, said) => (/음|로/.test(said) ? { ask: 'mark-unread' } : undefined)],
  [ko('(?:그)?다음(?:메일|편지|이메일)(?:로|으로|을|를)?(?:내려가|가|넘어가|넘겨|보여|보|열어|읽어)?'), is({ ask: 'next-message' })],
  [ko('다음(?:안읽은|읽지않은)(?:채널|메시지|거|것|대화|방)(?:로|으로|을|를)?(?:가|넘어가|보여|보|이동)?'), is({ ask: 'next-unread' })],
  [ko('(?:안읽은|읽지않은)(?:거|것|메시지|채널|대화)(?:만|들만|들|를|을)?(?:따로|다|쫙)?(?:모아서|모아)?(?:보여|보|열어|띄워)|(?:안읽은|읽지않은)(?:거|것|메시지|채널|대화|데|곳)?(?:있는)?(?:곳|데|쪽)?(?:으로|로)(?:가|이동|넘어가|데려가)'), is({ ask: 'unreads' })],
  [ko('새(?:로운)?(?:메일|이메일|편지|메시지)(?:을|를)?(?:하나만|하나|좀)?(?:쓰기|쓰|써|쓸|작성|열어|만들어)?|(?:메일|이메일)(?:을)?(?:하나|좀)?(?:쓰기|쓰|써|쓸|작성)'), is({ ask: 'new-message' })],
  // Files and text.
  [ko('(?:이|이거|파일|이파일|폴더|이폴더|선택한거)?(?:의)?이름(?:을|좀)?(?:바꿔|바꿀래|바꾸|바꿀|변경|수정|고쳐)'), is({ ask: 'rename' })],
  [ko(`${KO_THIS}(?:복제|(?:사본|복사본)(?:을)?(?:하나|한개)?(?:더)?만들어)`), is({ ask: 'duplicate' })],
  [ko(`${KO_THIS}(?:압축|zip으?로압축|집파일로만들어)`), is({ ask: 'compress' })],
  [ko(`${KO_THIS}(?:인쇄|프린트|출력)`), is({ ask: 'print' })],
  [ko(`${KO_THIS}(?:휴지통(?:에|으로|에다|에다가)(?:버려|넣어|보내|옮겨|던져)|삭제|지워버려|갖다버려)`), is({ ask: 'trash' })],
  [ko(`${KO_THIS}(?:링크|주소|url|유알엘)(?:를|을|만|좀)?(?:복사|카피|따)`), is({ ask: 'copy-link' })],
  [ko(`(?:다운로드|다운로드받은|내려받기|문서|도큐멘트|바탕화면|데스크탑|데스크톱|홈|응용프로그램|애플리케이션|최근항목)(?:폴더|함)?(?:를|을|로|으로|에)?${KO_SOFT}(?:열어|들어가|가|보여|이동|넘어가)`), (_, said) => ({ ask: 'folder', name: KO_FOLDERS.find(([, name]) => name.test(said.replace(/\s+/g, '')))![0] })],
  [ko('(?:여기|이거|이부분|선택한거|글씨|글자)?(?:를|을|는|만)?(?:볼드|굵게|두껍게|진하게)(?:로|체로|처리)?(?:바꿔)?'), is({ ask: 'format', as: 'bold' })],
  [ko('(?:여기|이거|이부분|선택한거|글씨|글자)?(?:를|을|는|만)?(?:이탤릭|기울임|기울여)(?:으로|체로|체|처리)?(?:바꿔)?'), is({ ask: 'format', as: 'italic' })],
  [ko('(?:여기|이거|이부분|선택한거|글씨|글자)?(?:에|를|을|는|만)?밑줄(?:을)?(?:쳐|그어|넣어|처리)?'), is({ ask: 'format', as: 'underline' })],
  [ko('커서(?:를|좀)?(?:글)?(?:맨|제일)?(?:끝|마지막|뒤|아래|밑)(?:으로|에|로)?(?:보내|옮겨|이동|놔|가)'), is({ ask: 'cursor', to: 'end' })],
  [ko('커서(?:를|좀)?(?:글)?(?:맨|제일)?(?:처음|앞|위|시작)(?:으로|에|로)?(?:보내|옮겨|이동|놔|가)'), is({ ask: 'cursor', to: 'start' })],
  [ko(`(?:화면|페이지)?(?:을|를)?(?:맨|제일|가장)(?:위|처음|꼭대기)(?:로|으로|까지)?${KO_SOFT}(?:올려|올라가|올리|가|스크롤|이동)?`), is({ ask: 'to-top' })],
  [ko(`(?:화면|페이지)?(?:을|를)?(?:맨|제일|가장)(?:밑|아래|끝)(?:으로|로|까지)?${KO_SOFT}(?:내려|내려가|내리|가|스크롤|이동)?|끝까지${KO_SOFT}(?:내려|내려가|스크롤)`), is({ ask: 'to-bottom' })],
  // A code editor.
  [ko('(?:왼쪽|옆|옆에|왼쪽에)?(?:있는)?(?:파일)(?:목록|탐색기|리스트|트리)(?:를|을|좀)?(?:치워|닫아|숨겨|접어|없애|꺼|열어|보여|켜)'), is({ ask: 'sidebar' })],
  [ko(`(?:왼쪽|옆에)?사이드바(?:를|좀)?${KO_SOFT}(?:치워|닫아|숨겨|없애|열어|보여|꺼|켜|접어)`), is({ ask: 'sidebar' })],
  [ko(`(?:통합)?터미널(?:을|창|좀)?${KO_SOFT}(?:열어|띄워|켜|닫아|보여)`), is({ ask: 'terminal' })],
  [ko('(?:명령|커맨드)(?:어)?(?:팔레트|팔렛트)(?:를|좀)?(?:열어|띄워|켜)?'), is({ ask: 'commands' })],
  [ko('(?:이|그)?(?:줄|라인|부분|거)?(?:을|를)?주석(?:으로|을)?(?:처리|달아|바꿔|걸어)?'), is({ ask: 'comment-line' })],
  [ko(`(\\d{1,6})(?:번째|번)?(?:줄|라인|행)(?:으로|로|에)?(?:가|이동|점프|보여)?`), ([, at]) => ({ ask: 'line', at: Number(at) })]
]

const EN_IT = '(?:(?:it|this|that|playing|(?:the|this|that)\\s+(?:video|music|song|track|movie|show|episode|playback|podcast|one))\\s*)?'
const EN_SOUND = '(?:the\\s+|my\\s+)?(?:volume|sound|audio|music|it|this|that)'
const en = (body: string): RegExp => new RegExp(`^(?:${body})$`)
const EN_THINGS = '(?:results?|files?|comments?|products?|items?|list|folder|reviews?|videos?|ones?|stuff)'
/** "sort them by …", "show me the … ones first"; `first` where it is said otherwise there. */
const enSort = (by: string, first = by): RegExp =>
  en(`(?:sort|order|arrange|rank|list)\\s+(?:(?:it|them|these|those|this|everything|(?:the\\s+|my\\s+|these\\s+)?${EN_THINGS})\\s+)?(?:by|from)\\s+(?:the\\s+)?(?:${by})(?:\\s+first)?|(?:(?:show|put|list|give)\\s+(?:me\\s+)?)?(?:the\\s+)?(?:${first})(?:\\s+${EN_THINGS})?\\s+(?:first|on\\s+top|at\\s+the\\s+top)`)
/** English, in small letters, without "um", "please" and how much. */
const ENGLISH: readonly Rule[] = [
  [enSort('(?:highest|high)\\s+(?:price|cost)|most\\s+expensive|priciest|(?:price|cost),?\\s+(?:from\\s+)?(?:high(?:est)?\\s+to\\s+low(?:est)?|descending)', 'most\\s+expensive|priciest|highest\\s+(?:price|priced|cost)'), is({ ask: 'sort', by: 'price-high' })],
  [enSort('(?:lowest|low)\\s+(?:price|cost)|cheapest(?:\\s+price)?|(?:price|cost)(?:,?\\s+(?:from\\s+)?(?:low(?:est)?\\s+to\\s+high(?:est)?|ascending))?', 'cheap(?:est)?|lowest\\s+(?:price|priced|cost)'), is({ ask: 'sort', by: 'price-low' })],
  [enSort('newest|latest|(?:most\\s+)?recent|(?:upload\\s+)?date(?:\\s+(?:added|modified|created|posted|uploaded))?', 'newest|latest|most\\s+recent'), is({ ask: 'sort', by: 'newest' })],
  [enSort('(?:best|top)[\\s-]*sell(?:ing|ers?)|most\\s+sold|sales', '(?:best|top)[\\s-]*sell(?:ing|ers?)'), is({ ask: 'sort', by: 'sales' })],
  [enSort('popularity|(?:most\\s+)?popular|most\\s+viewed|views?(?:\\s+count)?', 'most\\s+(?:popular|viewed)'), is({ ask: 'sort', by: 'popular' })],
  [enSort('(?:most\\s+|number\\s+of\\s+)?reviews?(?:\\s+count)?|most\\s+reviewed', 'most\\s+review(?:s|ed)'), is({ ask: 'sort', by: 'reviews' })],
  [enSort('(?:(?:customer|average|user|star)\\s+)?(?:ratings?|stars)|(?:highest|best|top)\\s+(?:rated|ratings?|reviewed)', '(?:highest|best|top)\\s+(?:rated|ratings?|reviewed)'), is({ ask: 'sort', by: 'rating' })],
  [enSort('(?:file\\s*)?(?:name|title)|alphabet(?:ical\\s+order)?'), is({ ask: 'sort', by: 'name' })],
  [en(`(?:sort|order|arrange|list)\\s+(?:(?:it|them|these|everything|(?:the\\s+|my\\s+)?${EN_THINGS})\\s+)?(?:alphabetically|in\\s+alphabetical\\s+order)`), is({ ask: 'sort', by: 'name' })],
  [enSort('(?:file\\s+)?size|largest|biggest', 'largest|biggest'), is({ ask: 'sort', by: 'size' })],
  [en(`(?:pause|stop|freeze)\\s*${EN_IT}`), is({ ask: 'pause' })],
  [en(`(?:play|resume|unpause|continue|keep)\\s*${EN_IT}`), (_, said) => (/^(?:play\s+(?:this|that)\s+|keep$|continue$|keep\s+(?:it|this|that)$)/.test(said) ? undefined : { ask: 'play' })],
  [en('(?:(?:play|go\\s+to|skip\\s+to|put\\s+on)\\s+)?(?:the\\s+)?next(?:\\s+(?:one|video|song|track|episode))|next|skip(?:\\s+(?:it|this|that|(?:this|the|that)\\s+(?:song|one|track|video)))?'), is({ ask: 'next' })],
  [en('(?:skip|jump|move|scrub)(?:\\s+(?:it|the\\s+video))?\\s+(?:ahead|forward)|go\\s+ahead\\s+(?:a\\s+)?(?:bit|little)|fast\\s+forward(?:\\s+(?:it|the\\s+video))?'), () => seek(undefined, undefined, 1)],
  [en('(?:make|create)\\s+(?:a|another)\\s+copy(?:\\s+of\\s+(?:it|(?:this|that|the)(?:\\s+(?:one|file|folder|item))?))?|duplicate(?:\\s+(?:it|(?:this|that|the)(?:\\s+(?:one|file|folder|item))?))?'), is({ ask: 'duplicate' })],
  [en('(?:compress|zip)(?:\\s+up)?\\s+(?:it|(?:this|that|the)(?:\\s+(?:one|file|folder|item))?)(?:\\s+up)?'), is({ ask: 'compress' })],
  [en('print(?:\\s+out)?\\s+(?:it|(?:this|that|the)(?:\\s+(?:one|page|document|doc|article|email|file))?)(?:\\s+out)?|print'), is({ ask: 'print' })],
  [en('(?:move|send|put|throw)\\s+(?:it|(?:this|that|the)(?:\\s+(?:one|file|folder|item|email|mail))?)\\s+(?:to|in|into)\\s+(?:the\\s+)?(?:trash|bin)|(?:trash|delete)\\s+(?:it|(?:this|that|the)(?:\\s+(?:one|file|folder|item|email|mail|message))?)'), is({ ask: 'trash' })],
  [en("copy\\s+(?:(?:the|this|that)\\s+)?(?:(?:page|page's|article|video|site|current)\\s+)?(?:link|url|address)(?:\\s+(?:to|of|for)\\s+(?:this|the|that)(?:\\s+(?:page|article|video|site|one))?)?"), is({ ask: 'copy-link' })],
  [en('(?:(?:play|go\\s+(?:back\\s+)?to|put\\s+on)\\s+)?(?:the\\s+|that\\s+)?(?:previous|last)\\s+(?:one|video|song|track|episode)(?:\\s+again)?'), is({ ask: 'previous' })],
  [en('(?:start|play)\\s+(?:it\\s+|this\\s+|the\\s+video\\s+|the\\s+song\\s+)?(?:over|again\\s+from\\s+the\\s+(?:start|beginning)|from\\s+the\\s+(?:start|beginning|top))|restart(?:\\s+(?:it|this|the\\s+(?:video|song)))?'), is({ ask: 'restart' })],
  [en(`(?:go\\s+back|rewind|jump\\s+back|skip\\s+back|back\\s+up|back)(?:\\s+(?:it|the\\s+video))?(?:\\s+(?:by|about|like|around))?\\s+${EN_NUM}\\s+(seconds?|secs?|minutes?|mins?)`), ([, count, unit]) => seek(count, unit, -1)],
  [en(`(?:go|skip|jump|fast\\s+forward|move)(?:\\s+(?:it|the\\s+video))?(?:\\s+(?:forward|ahead))?(?:\\s+(?:by|about|like|around))?\\s+${EN_NUM}\\s+(seconds?|secs?|minutes?|mins?)(?:\\s+(?:forward|ahead))?`), ([, count, unit]) => seek(count, unit, 1)],
  [en(`(?:go|skip|jump)\\s+to\\s+(?:the\\s+)?(?:(\\d{1,2}):(\\d{2})|${EN_NUM}[\\s-]+(?:minutes?|mins?)(?:\\s+mark)?(?:\\s+(?:and\\s+)?${EN_NUM}(?:\\s+(?:seconds?|secs?))?)?)`), ([, m, s, minutes, more]) => ({ ask: 'to-time', seconds: m ? Number(m) * 60 + Number(s) : numberSaid(minutes!) * 60 + (more ? numberSaid(more) : 0) })],
  [en('rewind(?:\\s+(?:it|that|the\\s+video))?|(?:play|say|show|repeat)\\s+(?:me\\s+)?that\\s+(?:part|bit|scene)?\\s*(?:again|once\\s+more)|repeat\\s+that(?:\\s+(?:part|bit))?|what\\s+did\\s+(?:he|she|they)\\s+(?:just\\s+)?say'), is({ ask: 'seek', seconds: -10 })],
  [en(`(?:forwards?|ahead)(?:\\s+(?:by|about))?\\s+${EN_NUM}\\s+(seconds?|secs?|minutes?|mins?)`), ([, count, unit]) => seek(count, unit, 1)],
  [en('fast\\s+forward(?:\\s+it)?'), is({ ask: 'seek', seconds: 10 })],
  [en('(?:(?:go|skip|jump|move)\\s+)?(forwards?|ahead)|(?:(?:go|skip|jump|move)\\s+)?back(?:wards?|\\s+up)?'), ([, forward], said) => aBit(said, forward ? 1 : -1)],
  [en(`(?:(?:play|watch|put|set|do|use|try|run)\\s+)?(?:it\\s+|this\\s+|the\\s+(?:video|speed)\\s+)?(?:at\\s+|to\\s+|on\\s+)?(\\d(?:\\.\\d+)?|double|normal|regular)(?:\\s*x|\\s+times)?(?:\\s+speed)?`), ([, times], said) => {
    const to = ({ double: 2, normal: 1, regular: 1 } as Record<string, number>)[times!] ?? Number(times)
    return /speed|\dx|\d\s+times/.test(said) && to >= 0.25 && to <= 2 ? { ask: 'speed', to } : undefined
  }],
  [en('(?:(?:go\\s+)?back\\s+to\\s+|play\\s+(?:it\\s+)?(?:at\\s+)?)?(?:the\\s+)?(?:normal|regular|original)\\s+speed'), is({ ask: 'speed', to: 1 })],
  [en('(?:speed|slow)\\s+(?:(?:it|this|the\\s+video)\\s+)?(?:up|down)\\s+to\\s+(\\d(?:\\.\\d+)?)(?:\\s*x|\\s+times)?(?:\\s+speed)?|make\\s+(?:it|this|the\\s+video)\\s+(\\d(?:\\.\\d+)?)(?:\\s*x|\\s+times)(?:\\s+speed)?'), ([, to, times]) => (Number(to ?? times) >= 0.25 && Number(to ?? times) <= 2 ? { ask: 'speed', to: Number(to ?? times) } : undefined)],
  [en('speed\\s+(?:it|this|the\\s+video)\\s+up|speed\\s+up(?:\\s+the\\s+video)?|(?:play|make)\\s+(?:it|this|the\\s+video)\\s+(?:go\\s+)?faster'), is({ ask: 'faster' })],
  [en('slow\\s+(?:it|this|the\\s+video)\\s+down|slow\\s+down(?:\\s+the\\s+video)?|(?:play|make)\\s+(?:it|this|the\\s+video)\\s+(?:go\\s+)?slower'), is({ ask: 'slower' })],
  [en('(?:turn|switch|put)\\s+(?:on\\s+(?:the\\s+)?(?:captions?|subtitles?|subs|cc)|(?:the\\s+)?(?:captions?|subtitles?|subs|cc)\\s+on)|(?:captions?|subtitles?|subs|cc)\\s+on|show\\s+(?:the\\s+)?(?:captions?|subtitles?)'), is({ ask: 'captions', on: true })],
  [en('(?:turn|switch)\\s+(?:off\\s+(?:the\\s+)?(?:captions?|subtitles?|subs|cc)|(?:the\\s+)?(?:captions?|subtitles?|subs|cc)\\s+off)|(?:captions?|subtitles?|subs|cc)\\s+off|(?:hide|remove)\\s+(?:the\\s+)?(?:captions?|subtitles?)'), is({ ask: 'captions', on: false })],
  [en('(?:(?:go|make\\s+(?:it|this|the\\s+video)|put\\s+(?:it|this|the\\s+video)\\s+(?:in|on)|(?:play|watch|show)\\s+(?:it|this|the\\s+video)(?:\\s+(?:in|on))?)\\s+)?full\\s*-?screen(?:\\s+(?:it|this|the\\s+video|mode))?'), is({ ask: 'fullscreen', on: true })],
  [en('(?:exit|leave|close|get\\s+out\\s+of|turn\\s+off|stop|undo|no\\s+more)\\s+(?:the\\s+)?full\\s*-?screen(?:\\s+mode)?'), is({ ask: 'fullscreen', on: false })],
  [en('(?:(?:go\\s+to|switch\\s+to|turn\\s+on|use)\\s+)?(?:theater|theatre|cinema)\\s+mode'), is({ ask: 'theater' })],
  [en('skip\\s+(?:the\\s+|this\\s+)?(?:ads?|commercials?|advert(?:isement)?s?)'), is({ ask: 'skip-ad' })],
  [en('(?:(?:hit|press|smash|click)\\s+(?:the\\s+)?|(?:give|drop)\\s+(?:it|this|this\\s+video|the\\s+video)\\s+a\\s+)like(?:\\s+(?:button|on\\s+(?:it|this)))?|like(?:\\s+(?:it|this|(?:the|this)\\s+(?:video|song|one)))?'), is({ ask: 'like' })],
  [en(`unmute(?:\\s+${EN_SOUND})?|(?:turn|switch)\\s+(?:the\\s+)?sound\\s+(?:back\\s+)?on`), is({ ask: 'mute', on: false })],
  [en(`mute(?:\\s+(?:${EN_SOUND}|him|her|them|(?:this|that|the)\\s+(?:guy|man|woman|person|video|song)))?|(?:turn|switch)\\s+(?:the\\s+)?(?:sound|audio)\\s+off`), is({ ask: 'mute', on: true })],
  [en(`(?:(?:set|put|turn)\\s+)?${EN_SOUND}\\s+(?:up\\s+|down\\s+)?(?:to|at)\\s+${EN_NUM}\\s*(?:%|percent)?|volume\\s+${EN_NUM}\\s*(?:%|percent)?`), ([, one, other]) => percent((one ?? other)!)],
  [en(`(?:(?:turn|crank|set|put)\\s+)?${EN_SOUND}\\s+(?:up\\s+)?(?:(?:to|at)\\s+)?(?:the\\s+)?(?:full|max|maximum)(?:\\s+volume)?|(?:full|max|maximum)\\s+volume|(?:turn|crank)\\s+${EN_SOUND}\\s+all\\s+the\\s+way\\s+up`), is({ ask: 'volume-to', percent: 100 })],
  [en(`(?:at\\s+)?half\\s+volume|(?:(?:turn|set|put)\\s+)?(?:the\\s+)?volume\\s+(?:to|at)\\s+half`), is({ ask: 'volume-to', percent: 50 })],
  [en('(?:full|max|maximum)\\s+brightness|(?:(?:turn|set|put)\\s+)?(?:the\\s+)?(?:screen\\s+)?brightness\\s+(?:up\\s+)?(?:(?:to|at)\\s+)?(?:the\\s+)?(?:full|max|maximum|100(?:%|\\s+percent)?)|turn\\s+(?:the\\s+)?(?:screen\\s+)?brightness\\s+all\\s+the\\s+way\\s+up'), is({ ask: 'brightness', by: BRIGHTEST })],
  [en(`louder|(?:turn|crank|bring)\\s+(?:${EN_SOUND}\\s+up|up\\s+${EN_SOUND})|volume\\s+up|(?:raise|increase|boost)\\s+(?:the\\s+)?(?:volume|sound)|make\\s+it\\s+louder|(?:i\\s+)?can'?t\\s+hear(?:\\s+(?:it|that))?`), (_, said) => louder(said)],
  [en(`quieter|softer|(?:turn|bring)\\s+(?:${EN_SOUND}\\s+down|down\\s+${EN_SOUND})|volume\\s+down|(?:lower|decrease|reduce)\\s+(?:the\\s+)?(?:volume|sound)|make\\s+it\\s+quieter|(?:it'?s\\s+|that'?s\\s+)?too\\s+loud`), (_, said) => quieter(said)],
  [en('(?:turn\\s+(?:the\\s+)?brightness\\s+up|turn\\s+up\\s+the\\s+brightness|(?:raise|increase)\\s+the\\s+brightness|brightness\\s+up|(?:make\\s+)?(?:the\\s+)?screen\\s+brighter|brighter)'), (_, said) => ({ ask: 'brightness', by: ALL_THE_WAY.test(said) ? BRIGHTEST : stepsOf(said, 1, 2, 5) })],
  [en('(?:turn\\s+(?:the\\s+)?brightness\\s+down|turn\\s+down\\s+the\\s+brightness|(?:lower|decrease|reduce)\\s+the\\s+brightness|brightness\\s+down|dim\\s+the\\s+screen|(?:make\\s+)?(?:the\\s+)?screen\\s+(?:darker|dimmer))'), (_, said) => ({ ask: 'brightness', by: -stepsOf(said, 1, 2, 5) })],
  [en('(?:go\\s+)?back|(?:go\\s+back\\s+to|go\\s+to|back\\s+to)\\s+the\\s+(?:previous|last)\\s+page|previous\\s+page'), (_, said) => aBit(said, -1) ?? { ask: 'back' }],
  [en('(?:go|jump|skip|move|take\\s+me|get\\s+me)\\s+to\\s+(?:the\\s+|my\\s+|all\\s+(?:the\\s+|my\\s+)?)?unread(?:s|\\s+(?:stuff|ones|messages|channels))?'), is({ ask: 'unreads' })],
  [en('(?:(?:go|jump|skip|move|take\\s+me)\\s+)?(?:to\\s+)?(?:the\\s+)?next\\s+unread(?:\\s+(?:channel|message|one|dm|conversation|thread))?'), is({ ask: 'next-unread' })],
  [en('(?:scroll|go|move|page)\\s+(?:it\\s+)?(?:further\\s+)?down(?:\\s+(?:more|further|some|some\\s+more))?|keep\\s+scrolling\\s+down|down\\s+more|further\\s+down'), scroll('down')],
  [en('(?:scroll|go|move|page)\\s+(?:it\\s+)?(?:back\\s+)?up(?:\\s+(?:more|further|some|some\\s+more))?|further\\s+up'), scroll('up')],
  [en('make\\s+(?:it|this|(?:the|this)\\s+(?:video|picture|screen|player))\\s+(?:bigger|larger)|(?:bigger|larger)\\s+(?:screen|picture|video)'), is({ ask: 'bigger' })],
  [en('zoom\\s+in(?:\\s+(?:(?:some|even|much)\\s+)?(?:more|further|closer))?|make\\s+the\\s+(?:text|page|font)\\s+(?:bigger|larger)|bigger\\s+(?:text|font)|(?:text|font)\\s+bigger'), zoom(1)],
  [en('zoom\\s+out(?:\\s+(?:(?:some|even|much)\\s+)?(?:more|further))?|make\\s+(?:the\\s+(?:text|page|font))\\s+smaller|smaller\\s+(?:text|font)|(?:text|font)\\s+smaller'), zoom(-1)],
  [en('(?:reset|undo)\\s+(?:the\\s+)?zoom|(?:back\\s+to\\s+)?(?:normal|actual|original|default)\\s+(?:size|zoom)'), is({ ask: 'zoom-reset' })],
  [en('(?:reload|refresh)(?:\\s+(?:it|this|(?:the|this)\\s+(?:page|site|tab)))?'), is({ ask: 'reload' })],
  [en('(?:open\\s+|make\\s+|give\\s+me\\s+)?(?:up\\s+)?(?:a\\s+|another\\s+)?new\\s+tab|open\\s+another\\s+tab'), is({ ask: 'new-tab' })],
  [en('(?:(?:go|switch|move)\\s+to\\s+)?(?:the\\s+)?next\\s+tab(?:\\s+over)?|(?:the\\s+)?tab\\s+(?:to\\s+the|on\\s+the)\\s+right'), is({ ask: 'next-tab' })],
  [en('(?:(?:go|switch|move)\\s+to\\s+)?(?:the\\s+)?last\\s+tab'), is({ ask: 'last-tab' })],
  [en('(?:(?:go|switch|move)\\s+(?:back\\s+)?to\\s+)?(?:the\\s+)?previous\\s+tab|(?:the\\s+)?tab\\s+(?:to\\s+the|on\\s+the)\\s+left'), is({ ask: 'previous-tab' })],
  [en('(?:(?:go|switch|move)\\s+to\\s+)?(?:the\\s+)?(first|second|third|fourth|fifth|sixth|seventh|eighth)\\s+tab'), ([, at]) => ({ ask: 'tab', at: ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'].indexOf(at!) + 1 })],
  [en('(?:(?:go|switch|move)\\s+to\\s+)?tab\\s+(?:number\\s+)?([1-8])'), ([, at]) => ({ ask: 'tab', at: Number(at) })],
  [en('close\\s+(?:out\\s+)?(?:(?:this|the|that|the\\s+current)\\s+)?tab'), is({ ask: 'close-tab' })],
  [en('(?:re-?open|bring\\s+back|restore|open)\\s+(?:the\\s+|that\\s+)?(?:last\\s+|closed\\s+|tab\\s+)*(?:tab\\s+)?(?:i\\s+(?:just\\s+)?closed|closed\\s+tab)(?:\\s+again)?|undo\\s+close\\s+tab|bring\\s+back\\s+(?:that|the\\s+last)\\s+tab'), is({ ask: 'reopen-tab' })],
  [en('(?:bookmark|star)(?:\\s+(?:it|this|that|this\\s+(?:page|site|one|article)))?|add\\s+(?:this|it)\\s+to\\s+(?:my\\s+)?bookmarks'), is({ ask: 'bookmark' })],
  [en('(?:(?:go|turn)\\s+to\\s+(?:the\\s+)?)?next\\s+page'), is({ ask: 'next-page' })],
  [en('(?:(?:make|create|start|open|add)\\s+)?(?:a\\s+)?new\\s+(?:note|document|doc|memo)'), is({ ask: 'new' })],
  [en('(?:(?:make|create|add)\\s+)?(?:a\\s+)?new\\s+folder(?:\\s+(?:in\\s+)?here)?'), is({ ask: 'new-folder' })],
  [en('(?:go\\s+)?up\\s+(?:a|one)\\s+(?:folder|level)|(?:go\\s+to\\s+(?:the\\s+)?)?(?:parent|enclosing)\\s+folder'), is({ ask: 'parent-folder' })],
  [en('(?:(?:show|view|switch|change)\\s+(?:it\\s+|this\\s+|these\\s+|them\\s+)?(?:to|as|in)\\s+(?:a\\s+)?)?list(?:\\s+view)?|view\\s+as\\s+(?:a\\s+)?list'), (_, said) => (said === 'list' ? undefined : { ask: 'list-view' })],
  [en('(?:(?:show|view|switch|change)\\s+(?:it\\s+|this\\s+|these\\s+|them\\s+)?(?:to|as|in)\\s+)?icons?\\s*(?:view)?'), (_, said) => (/^icons?$/.test(said) ? undefined : { ask: 'icon-view' })],
  [en('(?:(?:switch|change)\\s+to\\s+)?column\\s+view'), is({ ask: 'column-view' })],
  [en('(?:quick\\s*look|preview)(?:\\s+(?:at\\s+)?(?:it|this|that|this\\s+file|that\\s+file))?'), is({ ask: 'quick-look' })],
  [en('select\\s+(?:all|everything)\\s+(?:and|then|and\\s+then)\\s+copy(?:\\s+(?:it|that))?|copy\\s+(?:everything|all(?:\\s+of\\s+(?:it|this))?|it\\s+all|the\\s+whole\\s+(?:thing|note|text|page|lot))'), is({ ask: 'copy-all' })],
  [en('(?:save|save\\s+(?:it|this|that|(?:the|this)\\s+(?:file|document|note)))'), is({ ask: 'save' })],
  [en('copy(?:\\s+(?:it|this|that|(?:the|my)\\s+(?:selection|selected\\s+text)))?'), is({ ask: 'copy' })],
  [en('undo(?:\\s+(?:it|that|this|(?:the|my)\\s+last\\s+(?:change|thing|edit|step)|what\\s+i\\s+just\\s+did))?'), is({ ask: 'undo' })],
  [en('paste(?:\\s+(?:it|that|this))?(?:\\s+(?:here|in\\s+here|right\\s+here))?'), is({ ask: 'paste' })],
  [en('minimi[sz]e(?:\\s+(?:it|this|(?:the|this)\\s+window))?'), is({ ask: 'minimize' })],
  [en('close\\s+(?:this|the)\\s+window'), is({ ask: 'close-window' })],
  [en('(?:hide|close|toggle|show|open|collapse|get\\s+rid\\s+of)\\s+(?:the\\s+)?side\\s?bar'), is({ ask: 'sidebar' })],
  [en('(?:open|show|toggle|close|hide)\\s+(?:up\\s+)?(?:the\\s+|a\\s+)?(?:integrated\\s+)?terminal'), is({ ask: 'terminal' })],
  [en('(?:open|show|bring\\s+up)?\\s*(?:up\\s+)?(?:the\\s+)?command\\s+pal(?:ette|let|ate)'), is({ ask: 'commands' })],
  [en('(?:un)?comment\\s+(?:out\\s+)?(?:it|this|that|(?:this|that|the)\\s+line)(?:\\s+out)?'), is({ ask: 'comment-line' })],
  [en('(?:(?:go|jump)\\s+to\\s+)?line\\s+(\\d{1,6})'), ([, at]) => ({ ask: 'line', at: Number(at) })]
]

const JA_END = '(?:して|しといて|しておいて|してみて|した|したい|する|します|しよう|て|って|で)?(?:ください|下さい|くれますか|くださいますか|くれる|くれない|くんない|ほしいんだけど|ほしい|んだけど|んですけど|もらえますか|もらえる|もらっていい|おいて|みて|ね|よ|かな|お願いします|お願い|頼む)*'
const JA_THIS = '(?:(?:これ|それ|この|その|今の)?(?:ファイル|フォルダー?|ページ|サイト|記事|文書|書類|メール|動画|写真)?(?:を|の|も)?)?'
const ja = (body: string): RegExp => new RegExp(`^(?:${body})${JA_END}$`)
const JA_SOFT = '(?:もうちょっと|もうちょい|もうすこし|もう少し|ちょっと|ちょい|少し|もっと|ぐっと|めっちゃ|すごく|一回|一旦|もう一度|もう一回|また|だけ|とりあえず)*'
const JA_THING = '(?:やつ|もの|の|動画|ビデオ|曲|歌|商品|記事|結果|リンク|メール|ファイル|写真|項目)'
const JA_OPEN = '(?:再生|開い(?:て)?|見せ|見|押し|クリック|選ん(?:で)?|選択|かけ|流し|タップ)'
const JA_ORDER = '(?:に|で)?(?:並べ替え|並べかえ|並び替え|並べ|ソート|表示|見せ)*'
const JA_IT = '(?:(?:この|その|今の)?(?:動画|ビデオ|音楽|曲|歌|映像|これ|それ)(?:を|は)?)?'
/** Japanese, with the spaces taken out. */
const JAPANESE: readonly Rule[] = [
  [ja(`${JA_IT}${JA_SOFT}(?:止めて|止め|一時停止|ストップ|停止|ポーズ)`), is({ ask: 'pause' })],
  [ja(`${JA_IT}${JA_SOFT}(?:(?:続き(?:を|から)?)?(?:再生|再開)|続き(?:を|から)?(?:流し|見せ))`), is({ ask: 'play' })],
  [ja(`次(?:の)?(?:動画|曲|歌|やつ|トラック|話|エピソード)?(?:に|へ|を|行っ|いっ|飛ばし|かけ|流し|再生)*|スキップ|(?:この曲|これ)(?:を)?(?:飛ばし|スキップ)`), (_, said) => (/ページ|タブ/.test(said) ? undefined : { ask: 'next' })],
  [ja('(?:前の|さっきの)(?:動画|曲|歌|やつ|トラック)(?:に|へ|を|もう一回|もう一度|また|戻っ|かけ|流し|再生)*'), is({ ask: 'previous' })],
  [ja('(?:動画を)?(?:最初|初め|はじめ|頭)(?:から)(?:もう一回|もう一度|また)?(?:再生|見せ|流し|やり直し)?'), is({ ask: 'restart' })],
  [ja('(?:ちょっと|少し)?(?:巻き戻し|まきもどし)|(?:今|さっき)の(?:ところ|とこ|部分|シーン)(?:を)?(?:もう一回|もう一度|また)(?:見せ|再生|流し)?|今(?:なんて|何て)(?:言った|いった)(?:の)?'), is({ ask: 'seek', seconds: -10 })],
  [ja('(?:ちょっと|少し)?早送り'), is({ ask: 'seek', seconds: 10 })],
  [ja('(?:もう)?(?:ちょっと|ちょい|少し)(?:だけ)?(?:(?:前に|後ろに|手前に)?(?:戻っ|戻し|もどっ|もどし)|((?:先に|前に)?(?:進め|進ん|飛ばし)))'), ([, forward]) => ({ ask: 'seek', seconds: forward ? 10 : -10 })],
  [ja(`${HAN_NUM}(秒|分)(?:くらい|ぐらい|ほど|だけ)?(?:戻っ|戻し|巻き戻し|前に(?:戻っ)?)`), ([, count, unit]) => seek(count, unit, -1)],
  [ja(`${HAN_NUM}(秒|分)(?:くらい|ぐらい|ほど|だけ)?(?:進め|進ん(?:で)?|飛ばし|早送り|スキップ|先に(?:進ん(?:で)?)?)`), ([, count, unit]) => seek(count, unit, 1)],
  [ja(`${HAN_NUM}分(?:${HAN_NUM}秒)?(?:に|へ|から)(?:行っ|飛ん(?:で)?|移動|進ん(?:で)?|再生)?`), ([, minutes, more]) => ({ ask: 'to-time', seconds: numberSaid(minutes!) * 60 + (more ? numberSaid(more) : 0) })],
  [ja('(\\d(?:\\.\\d+)?)倍速?(?:で|に)?(?:再生)?'), ([, times]) => (Number(times) >= 0.25 && Number(times) <= 2 ? { ask: 'speed', to: Number(times) } : undefined)],
  [ja('(?:普通|通常|標準|元)の?(?:再生)?(?:速度|スピード)(?:に|で)?(?:戻し|再生)?'), is({ ask: 'speed', to: 1 })],
  [ja(`(?:動画を)?${JA_SOFT}(?:速く|早く)(?:再生)?|(?:再生)?(?:速度|スピード)(?:を)?${JA_SOFT}(?:上げ|速く)`), is({ ask: 'faster' })],
  [ja(`(?:動画を)?${JA_SOFT}(?:遅く|ゆっくり)(?:再生)?|(?:再生)?(?:速度|スピード)(?:を)?${JA_SOFT}(?:下げ|遅く|落とし)`), is({ ask: 'slower' })],
  [ja('字幕(?:を)?(?:つけ|出し|表示|オンに|見せ)'), is({ ask: 'captions', on: true })],
  [ja('字幕(?:を)?(?:消し|けし|オフに|非表示に?)'), is({ ask: 'captions', on: false })],
  [ja('(?:動画を)?(?:全画面|フルスクリーン|大画面|画面いっぱい)(?:に|で|表示)*(?:見せ|見|再生|広げ)?'), is({ ask: 'fullscreen', on: true })],
  [ja('(?:全画面|フルスクリーン)(?:を)?(?:解除|やめ|終了|戻し|閉じ)'), is({ ask: 'fullscreen', on: false })],
  [ja('(?:シアター|映画館)モード(?:に)?'), is({ ask: 'theater' })],
  [ja('(?:この動画(?:に|を)?|これ(?:に|を)?)?(?:高評価|いいね|グッド)(?:を|ボタン)?(?:押し|つけ)?'), is({ ask: 'like' })],
  [ja('広告(?:を)?(?:スキップ|飛ばし)'), is({ ask: 'skip-ad' })],
  [ja('(?:ミュート|消音)(?:を)?(?:解除|オフに)'), is({ ask: 'mute', on: false })],
  [ja('(?:ミュート|消音)(?:に)?|(?:音|音量)(?:を)?(?:消し|けし)'), is({ ask: 'mute', on: true })],
  [ja('(?:音|音声)(?:を)?(?:また)?(?:出し|戻し|オンに)'), is({ ask: 'mute', on: false })],
  [ja('(?:音量|音|ボリューム)(?:を)?(?:最大|マックス|全開)(?:に|で|まで)?(?:上げ)?|(?:音量|音|ボリューム)(?:を)?(?:一番|いちばん|最大限(?:に)?|最大まで)(?:大きく|上げ)'), is({ ask: 'volume-to', percent: 100 })],
  [ja('(?:画面の)?明るさ(?:を)?(?:最大|マックス)(?:に|で|まで)?(?:上げ)?|(?:画面(?:を)?)?(?:一番|いちばん|最大限(?:に)?|最大まで)明るく'), is({ ask: 'brightness', by: BRIGHTEST })],
  [ja(`(?:音量|音|ボリューム)(?:を)?${HAN_NUM}(?:%|パーセント)?(?:に|まで)(?:上げ|下げ)?`), ([, count]) => percent(count!)],
  [ja(`(?:音量|音|ボリューム)(?:を)?${HAN_NUM}(?:つ|段階|段|個|目盛り)(?:だけ)?(?:上げ|大きく)`), ([, count]) => bySteps('volume', count!, true)],
  [ja(`(?:音量|音|ボリューム)(?:を)?${HAN_NUM}(?:つ|段階|段|個|目盛り)(?:だけ)?(?:下げ|小さく)`), ([, count]) => bySteps('volume', count!, false)],
  [ja(`${JA_SOFT}(?:音量|音|ボリューム)(?:を)?${JA_SOFT}(?:上げ|挙げ|あげ|大きく|おおきく)|${JA_SOFT}聞こえない`), (_, said) => louder(said)],
  [ja(`${JA_SOFT}(?:音量|音|ボリューム)(?:を)?${JA_SOFT}(?:下げ|小さく|ちいさく)|(?:ちょっと)?うるさい`), (_, said) => quieter(said)],
  [ja(`(?:画面(?:を|の明るさを)?|明るさ(?:を)?)${JA_SOFT}(?:明るく|上げ)`), (_, said) => ({ ask: 'brightness', by: stepsOf(said, 1, 2, 5) })],
  [ja(`(?:画面(?:を|の明るさを)?|明るさ(?:を)?)${JA_SOFT}(?:暗く|下げ)`), (_, said) => ({ ask: 'brightness', by: -stepsOf(said, 1, 2, 5) })],
  [ja('(?:一個|ひとつ|一つ|1つ|1個)?(?:前(?:のページ)?(?:に|へ))?(?:戻っ|戻る|もどっ|もどる)|(?:さっき|前|ひとつ前|一つ前|一個前|元)の?(?:ページ|画面|サイト|一覧|検索結果)(?:に|へ)?(?:戻っ|戻る|もどっ|行っ)'), is({ ask: 'back' })],
  [ja(`${JA_SOFT}(?:下(?:に|へ)?)${JA_SOFT}(?:スクロール|行っ|いっ)?|${JA_SOFT}スクロール`), scroll('down')],
  [ja(`${JA_SOFT}(?:上(?:に|へ)?)${JA_SOFT}(?:スクロール|行っ|いっ|戻っ)?`), scroll('up')],
  [ja(`(?:画面|映像|動画)(?:を)?${JA_SOFT}(?:大きく|でかく)(?:見せ|見)?|(?:大きく|大きい画面で|大きな画面で)(?:見せ|見|映し)`), is({ ask: 'bigger' })],
  [ja(`(?:(?:文字|字|ページ)(?:を)?${JA_SOFT}(?:大きく|拡大)|(?:画面を)?${JA_SOFT}拡大)`), zoom(1)],
  [ja(`(?:(?:文字|字|ページ)(?:を)?${JA_SOFT}(?:小さく|縮小)|(?:画面を)?${JA_SOFT}縮小)`), zoom(-1)],
  [ja('(?:拡大(?:を|率を)?|画面を)?(?:元の(?:サイズ|大きさ)|元|100%)に(?:戻し)'), (_, said) => (/サイズ|大きさ|拡大|100/.test(said) ? { ask: 'zoom-reset' } : undefined)],
  [ja('(?:ページ(?:を)?)?(?:更新|リロード|再読み込み)'), is({ ask: 'reload' })],
  [ja('(?:新しい|新規)タブ(?:を)?(?:開い(?:て)?|作っ)?'), is({ ask: 'new-tab' })],
  [ja('(?:隣|となり|次)のタブ(?:に|へ|を)?(?:行っ|移動|切り替え|開い(?:て)?)?'), is({ ask: 'next-tab' })],
  [ja('(?:前|左|ひとつ前)のタブ(?:に|へ|を)?(?:行っ|移動|切り替え|戻っ|開い(?:て)?)?'), is({ ask: 'previous-tab' })],
  [ja('(?:最後|一番右)のタブ(?:に|へ|を)?(?:行っ|移動|切り替え|開い(?:て)?)?'), is({ ask: 'last-tab' })],
  [ja('([1-8一二三四五六七八])(?:番目|つ目|個目|枚目)のタブ(?:に|へ|を)?(?:行っ|移動|切り替え|開い(?:て)?)?'), ([, at]) => ({ ask: 'tab', at: numberSaid(at!) })],
  [ja('(?:さっき)?閉じたタブ(?:を)?(?:もう一度|また)?(?:開い(?:て)?|戻し|復元)'), is({ ask: 'reopen-tab' })],
  [ja('(?:この|今の)?タブ(?:を)?(?:閉じ|消し)'), is({ ask: 'close-tab' })],
  [ja('(?:これ(?:を)?|このページ(?:を)?)?(?:ブックマーク|お気に入り)(?:に)?(?:追加|登録|入れ)?'), is({ ask: 'bookmark' })],
  [ja('次のページ(?:に|へ|を)?(?:行っ|進ん(?:で)?|開い(?:て)?|見せ)?'), is({ ask: 'next-page' })],
  [ja('新しい(?:メモ|ノート|書類|文書)(?:を)?(?:作っ|開い(?:て)?|作成)?|新規(?:メモ|ノート|書類)'), is({ ask: 'new' })],
  [ja('(?:新しい|新規)フォルダー?(?:を)?(?:作っ|作成)?'), is({ ask: 'new-folder' })],
  [ja('(?:一つ|ひとつ|一個|1個|1つ)?上の(?:フォルダー?|階層)(?:に|へ)?(?:行っ|戻っ|移動)?|親フォルダー?(?:に|へ)?(?:行っ|戻っ|移動)?'), is({ ask: 'parent-folder' })],
  [ja('(?:リスト|一覧)(?:表示)?(?:に|で)?(?:見せ|切り替え|表示)?'), is({ ask: 'list-view' })],
  [ja('アイコン(?:表示)?(?:に|で)?(?:見せ|切り替え|表示)?'), is({ ask: 'icon-view' })],
  [ja('(?:これ|このファイル|それ)?(?:を)?(?:プレビュー|クイックルック)(?:で)?(?:見せ|表示)?'), is({ ask: 'quick-look' })],
  [ja('(?:これ|それ|ここ|選択したところ)?(?:を)?コピー'), is({ ask: 'copy' })],
  [ja('(?:今の(?:を|は)?|さっきの(?:を|は)?)?(?:元に戻し|取り消し|とりけし|アンドゥ)'), is({ ask: 'undo' })],
  [ja('([二三四五2-5])(?:回|つ|個)(?:元に)?(?:戻し|取り消し)'), ([, count]) => ({ ask: 'undo', times: numberSaid(count!) })],
  [ja('やり直し|リドゥ|取り消しを取り消し'), is({ ask: 'redo' })],
  [ja('(?:全部|全て|すべて)(?:を)?(?:選択|選ん(?:で)?)|全選択'), is({ ask: 'select-all' })],
  [ja('(?:これ|ファイル|このファイル|それ)?(?:を)?保存'), is({ ask: 'save' })],
  [ja('(?:ここに)?(?:貼り付け|ペースト|貼っ)'), is({ ask: 'paste' })],
  [ja('(?:全部|全て|すべて)(?:選択|選ん(?:で)?)(?:して)?コピー|全部コピー'), is({ ask: 'copy-all' })],
  [ja('(?:この|今の)?(?:ウィンドウ|ウインドウ)(?:を)?閉じ'), is({ ask: 'close-window' })],
  [ja('(?:この)?(?:ウィンドウ|ウインドウ)?(?:を)?最小化|(?:この)?(?:ウィンドウ|ウインドウ)(?:を)?(?:しまっ|隠し)'), is({ ask: 'minimize' })],
  // Lists: what is in them, and in which order.
  [ja(`(?:この中(?:の|で)|上から)?${HAN_NUM}(?:番目|つ目|個目|本目|曲目|件目)(?:の)?(?:${JA_THING}(?:を|に|が)?${JA_OPEN}*|(?:を)?${JA_OPEN})`), ([, at], said) => (/タブ|行/.test(said) ? undefined : item(numberSaid(at!), said))],
  [ja(`(?:この中(?:の|で))?(?:一番上|いちばん上|最初|先頭)の?${JA_THING}(?:を|に)?${JA_OPEN}`), (_, said) => item(1, said)],
  [ja(`(?:この中(?:の|で))?(?:一番下|いちばん下|最後)の?${JA_THING}(?:を|に)?${JA_OPEN}`), (_, said) => item(-1, said)],
  [ja(`(?:値段|価格)?(?:が|の)?(?:安い|低い)(?:順|(?:もの|方|やつ)から)${JA_ORDER}`), is({ ask: 'sort', by: 'price-low' })],
  [ja(`(?:値段|価格)?(?:が|の)?高い(?:順|(?:もの|方|やつ)から)${JA_ORDER}`), is({ ask: 'sort', by: 'price-high' })],
  [ja(`(?:新しい(?:順|(?:もの|方|やつ)から)|新着順|日付順)${JA_ORDER}`), is({ ask: 'sort', by: 'newest' })],
  [ja(`(?:よく)?(?:売れ筋|売れてる|売れている|販売数)(?:の)?(?:多い)?(?:順|(?:もの|やつ)から)${JA_ORDER}`), is({ ask: 'sort', by: 'sales' })],
  [ja(`人気(?:の(?:ある)?)?(?:順|(?:もの|やつ)から)${JA_ORDER}`), is({ ask: 'sort', by: 'popular' })],
  [ja(`(?:レビュー|口コミ)(?:件)?(?:数|の数)?(?:の|が)?(?:多い)?(?:順|(?:もの|やつ)から)${JA_ORDER}`), is({ ask: 'sort', by: 'reviews' })],
  [ja(`(?:評価|星)(?:の|が)?(?:高い|多い)?(?:順|(?:もの|やつ)から)${JA_ORDER}`), is({ ask: 'sort', by: 'rating' })],
  [ja(`名前順${JA_ORDER}`), is({ ask: 'sort', by: 'name' })],
  [ja(`(?:サイズ|大きさ|容量)(?:の)?(?:大きい)?順${JA_ORDER}`), is({ ask: 'sort', by: 'size' })],
  [ja('(?:買い物)?(?:カート|かご|カゴ)(?:を|の中身を|の中を|に|へ)?(?:見せ|開い(?:て)?|見|行っ|確認|表示)'), is({ ask: 'cart' })],
  [ja('コメント(?:欄)?(?:を|まで|に|へ|が)?(?:見せ|見たい|見|開い(?:て)?|行っ|下がっ|スクロール|表示|移動)'), is({ ask: 'comments' })],
  [ja('検索(?:窓|欄|ボックス|バー)(?:を|に)?(?:クリック|押し|選択|選ん(?:で)?|カーソル(?:を)?(?:置い|合わせ))'), is({ ask: 'search-box' })],
  // Music.
  [ja('歌詞(?:を|も)?(?:出し|見せ|表示|見たい|見|開い(?:て)?)'), is({ ask: 'lyrics', on: true })],
  [ja('歌詞(?:を)?(?:消し|閉じ|隠し|非表示に)'), is({ ask: 'lyrics', on: false })],
  [ja('(?:曲(?:を)?|全部(?:を)?)?(?:シャッフル|ランダム)(?:再生)?(?:に|で|を|オンに)*(?:再生|つけ|流し|かけ)?'), is({ ask: 'shuffle', on: true })],
  [ja('シャッフル(?:再生)?(?:を)?(?:オフに|切っ|解除|やめ|止め)|(?:曲を)?順番(?:に|通りに)(?:再生|流し)'), is({ ask: 'shuffle', on: false })],
  [ja('(?:この曲(?:を|だけ)?|これ(?:を|だけ)?|一曲|1曲)(?:ずっと)?(?:リピート|ループ|繰り返し)(?:再生)?(?:に|で|を)*(?:再生|流し|かけ)?'), is({ ask: 'repeat', what: 'one' })],
  [ja('(?:リピート|ループ|繰り返し)(?:再生)?(?:を)?(?:オフに|切っ|解除|やめ|止め)'), is({ ask: 'repeat', what: 'off' })],
  [ja('(?:全部|全曲|プレイリスト|アルバム)?(?:を)?(?:リピート|ループ|繰り返し)(?:再生)?(?:に|で|を|オンに)*(?:再生|流し|かけ)?'), is({ ask: 'repeat', what: 'all' })],
  // Mail and chats.
  [ja('(?:全員|みんな|全部)(?:に|へ)(?:返信|返事)(?:し(?:て|たい)?)?'), is({ ask: 'reply-all' })],
  [ja('(?:これ|このメール|この人|この返信)?(?:に|へ|を)?(?:返信|返事)(?:を)?(?:書い|書き|し(?:て|たい)?)?'), is({ ask: 'reply' })],
  [ja('(?:これ|このメール)(?:を)?(?:転送)'), is({ ask: 'forward' })],
  [ja('(?:これ|このメール)?(?:を)?アーカイブ(?:に)?(?:し|入れ)?'), is({ ask: 'archive' })],
  [ja('(?:これ|このメール)?(?:を)?未読(?:に|として)(?:戻し|し|マーク)?'), is({ ask: 'mark-unread' })],
  [ja('次のメール(?:に|へ|を)?(?:行っ|開い(?:て)?|見せ|進ん(?:で)?|読ん(?:で)?)?'), is({ ask: 'next-message' })],
  [ja('次の未読(?:の)?(?:チャンネル|メッセージ)?(?:に|へ|を)?(?:行っ|開い(?:て)?|見せ|進ん(?:で)?)?'), is({ ask: 'next-unread' })],
  [ja('未読(?:の)?(?:メッセージ|チャンネル)?(?:だけ|を|一覧を|一覧)(?:全部)?(?:出し|見せ|表示|開い(?:て)?)'), is({ ask: 'unreads' })],
  [ja('(?:新しい|新規)(?:の)?(?:メール|メッセージ)(?:を)?(?:書い|書き|作っ|作成|開い(?:て)?)?|メール(?:を)?(?:書い|書き|作っ|作成)(?:たい)?'), is({ ask: 'new-message' })],
  // Files and text.
  [ja('(?:これ|この(?:ファイル|フォルダー?)|ファイル)?(?:の)?名前(?:を)?(?:変え|変更|直し)|リネーム'), is({ ask: 'rename' })],
  [ja(`${JA_THIS}(?:複製|コピーを作っ?)`), is({ ask: 'duplicate' })],
  [ja(`${JA_THIS}(?:圧縮|zipに)`), is({ ask: 'compress' })],
  [ja(`${JA_THIS}(?:印刷|プリント(?:アウト)?)`), is({ ask: 'print' })],
  [ja(`${JA_THIS}(?:ゴミ箱(?:に|へ)(?:入れ|移動し?|移し|捨て)|削除)`), is({ ask: 'trash' })],
  [ja(`${JA_THIS}(?:リンク|url|アドレス)(?:を)?コピー`), is({ ask: 'copy-link' })],
  [ja('(ダウンロード|書類|ドキュメント|デスクトップ|ホーム|アプリケーション|最近の項目)(?:の)?(?:フォルダー?)?(?:を|に|へ)?(?:開い(?:て)?|行っ|移動|見せ|表示)'), ([, name]) => ({ ask: 'folder', name: ({ ダウンロード: 'downloads', 書類: 'documents', ドキュメント: 'documents', デスクトップ: 'desktop', ホーム: 'home', アプリケーション: 'applications', 最近の項目: 'recents' } as const)[name as 'ホーム'] })],
  [ja('(?:ここ|これ|選択したところ|文字)?(?:を)?(?:太字|ボールド|太く)(?:に)?'), is({ ask: 'format', as: 'bold' })],
  [ja('(?:ここ|これ|選択したところ|文字)?(?:を)?(?:斜体|イタリック)(?:に)?'), is({ ask: 'format', as: 'italic' })],
  [ja('(?:ここ|これ|選択したところ|文字)?(?:に|を)?(?:下線|アンダーライン)(?:を)?(?:引い|つけ)?'), is({ ask: 'format', as: 'underline' })],
  [ja('カーソル(?:を)?(?:一番)?(?:最後|末尾|終わり|下)(?:に|まで|へ)?(?:移動|動かし|持っ(?:て)?いっ)?'), is({ ask: 'cursor', to: 'end' })],
  [ja('カーソル(?:を)?(?:一番)?(?:最初|先頭|頭|上)(?:に|まで|へ)?(?:移動|動かし|持っ(?:て)?いっ)?'), is({ ask: 'cursor', to: 'start' })],
  [ja('(?:ページの)?(?:一番|いちばん)上(?:まで|に|へ)(?:行っ|戻っ|スクロール|上がっ|移動)?'), is({ ask: 'to-top' })],
  [ja('(?:ページの)?(?:一番|いちばん)下(?:まで|に|へ)(?:行っ|スクロール|下がっ|移動)?'), is({ ask: 'to-bottom' })]
]

const ZH_END = '(?:一下|一点|一點|点|點|吧|啊|呀|呗|嘛|啦|哦|了|下|好吗|行吗|可以吗|行不行|好不好|谢谢|謝謝|儿)*'
const ZH_THING = '(?:视频|影片|歌曲|歌|商品|产品|东西|结果|链接|文章|新闻|邮件|文件|图片|选项)'
const ZH_OPEN = '(?:点进去|點進去|点开|點開|打开|打開|点击|點擊|播放|播|放|看|点|點|选|選|进|進|听|聽|开|開)(?:一下)?'
const ZH_SORT = '(?:来|來)?(?:排序|排列|排一下|排|优先|優先|显示|看)?'
const ZH_THIS = '(?:(?:把|将|將)?(?:这个|這個|这篇|这份|这封|这条|这张|这|這|它|那个|那個|当前|當前)?(?:文件夹|文件|資料夾|网页|網頁|页面|頁面|文章|文档|文檔|邮件|郵件|视频|影片|图片|网站|網站)?(?:的)?)?'
const zh = (body: string): RegExp => new RegExp(`^(?:请|請|帮我|幫我|给我|給我|替我|麻烦|麻煩|你|再|先|快|就)*(?:${body})${ZH_END}$`)
const ZH_THE = '(?:把|将)?'
const ZH_IT = '(?:这个|這個|这首|這首)?(?:视频|影片|音乐|音樂|歌|歌曲)?'
/** Chinese, with the spaces taken out. */
const CHINESE: readonly Rule[] = [
  [zh(`${ZH_THE}${ZH_IT}(?:先)?(?:暂停|暫停|停)(?:一下)?${ZH_IT}`), is({ ask: 'pause' })],
  [zh('(?:关掉|关上|关闭|关|停掉|停|關掉|關)(?:这个|这首)?(?:音乐|音樂|歌)|(?:把)?(?:这个|这首)?(?:音乐|音樂|歌)(?:给)?(?:关|關|停)(?:掉|了|上)?'), is({ ask: 'pause' })],
  [zh(`(?:继续|繼續|接着|重新开始)(?:播放|放|播)${ZH_IT}|(?:播放|播)`), is({ ask: 'play' })],
  [zh('(?:切歌|切割)?(?:换|換|跳到|切到|切|播放|放|听|看)?下一?(?:首|个|個|曲|集|个视频|個影片|首歌|个歌)|跳过(?:这首|这个|這首)?|切歌|(?:换|換)(?:一)?(?:首|个|個|曲)(?:歌|视频)?'), is({ ask: 'next' })],
  [zh('(?:换|換|回到|切到|播放|放)?上一?(?:首|曲|集|个视频|首歌)'), is({ ask: 'previous' })],
  [zh(`${ZH_IT}(?:从头|從頭|从开头|重新)(?:开始|開始|再)*(?:播放|放|播|来)?(?:一遍)?`), is({ ask: 'restart' })],
  [zh(`从(?:第)?${HAN_NUM}分(?:钟|鐘)?(?:${HAN_NUM}秒)?(?:开始|開始)?(?:播放|放|播|看)?`), ([, minutes, more]) => ({ ask: 'to-time', seconds: numberSaid(minutes!) * 60 + (more ? numberSaid(more) : 0) })],
  [zh('(?:刚才|刚刚|剛才)(?:那|的)?(?:段|个|個|里|部分|地方)?(?:再|重新)?(?:放|播|看|听|播放|重播)(?:一遍|一次)?|(?:往回)?(?:倒回去|倒带|倒退|回放)|(?:他|她|它|刚才|他刚才|她刚才)?(?:刚才)?说(?:了)?(?:什么|啥)'), is({ ask: 'seek', seconds: -10 })],
  [zh('快进|快進|往前快进'), is({ ask: 'seek', seconds: 10 })],
  [zh('(?:(?:往|向)?[后後](?:退|倒)?|(?:往回|倒回|退回)(?:去|退|倒)?|((?:往|向)?前(?:进|進|跳)?))(?:一点儿?|一點|一些|一下下)'), ([, forward]) => ({ ask: 'seek', seconds: forward ? 10 : -10 })],
  [zh(`(?:后退|後退|往回|倒退|回退|倒回)(?:去)?${HAN_NUM}(秒|分钟|分鐘)`), ([, count, unit]) => seek(count, unit, -1)],
  [zh(`(?:快进|快進|前进|前進|往前|向前|跳过|跳過)(?:去)?${HAN_NUM}(秒|分钟|分鐘)`), ([, count, unit]) => seek(count, unit, 1)],
  [zh(`(?:跳到|跳转到|去|到)(?:第)?${HAN_NUM}分(?:钟|鐘)?(?:${HAN_NUM}秒)?`), ([, minutes, more]) => ({ ask: 'to-time', seconds: numberSaid(minutes!) * 60 + (more ? numberSaid(more) : 0) })],
  [zh('(?:用|开|開|调到|調到)?(\\d(?:\\.\\d+)?|两)倍速?(?:播放)?'), ([, times]) => {
    const to = times === '两' ? 2 : Number(times)
    return to >= 0.25 && to <= 2 ? { ask: 'speed', to } : undefined
  }],
  [zh('(?:用|恢复|恢復|回到|调回|改回)?(?:正常|原来的?|原來的?|普通|默认)(?:播放)?(?:速度|倍速)(?:播放)?|恢复原速|原速(?:播放)?'), is({ ask: 'speed', to: 1 })],
  [zh('(?:播放)?(?:速度)?(?:放|调|調|加|播|开)?快(?:一点|点|些)?(?:速度|播放)?'), (_, said) => (/^快$|^快(?:点|一点)$/.test(said) ? undefined : { ask: 'faster' })],
  [zh('(?:播放)?(?:速度)?(?:放|调|調|减|減|播|开)慢(?:一点|点|些)?(?:速度|播放)?'), is({ ask: 'slower' })],
  [zh('(?:把)?(?:打开|打開|开|開|显示|顯示|调出|加上)(?:一下)?字幕|(?:把)?字幕(?:给我)?(?:打开|打開|开开|开起来|开一下|显示出来|调出来|弄出来|加上)'), is({ ask: 'captions', on: true })],
  [zh('(?:关掉|关闭|關閉|关|關掉|去掉)字幕|(?:把)?字幕(?:关掉|关闭|关|去掉)'), is({ ask: 'captions', on: false })],
  [zh('(?:视频)?(?:开|開|切换到|打开|切到|给我)?(?:全屏|全螢幕)(?:播放|模式|看)?|(?:把)?(?:视频|影片)?(?:放大)?(?:铺满|占满|填满)(?:整个)?屏幕'), is({ ask: 'fullscreen', on: true })],
  [zh('(?:退出|取消|关闭|關閉|关掉)(?:全屏|全螢幕)(?:模式)?'), is({ ask: 'fullscreen', on: false })],
  [zh('(?:切换到|切到|开|用)?(?:影院|剧场|電影院)模式'), is({ ask: 'theater' })],
  [zh('(?:给|給)?(?:这个|這個)?(?:视频|影片|歌)?(?:点|點)(?:个|個)?(?:赞|讚)'), is({ ask: 'like' })],
  [zh('(?:把)?(?:这个|這個)?(?:广告|廣告)(?:跳过|跳過|关掉)|(?:跳过|跳過)(?:这个|這個)?(?:广告|廣告)'), is({ ask: 'skip-ad' })],
  [zh('(?:取消|关闭|解除)静音|打开声音|開聲音'), is({ ask: 'mute', on: false })],
  [zh('(?:开|调成|設成)?(?:静音|靜音)|(?:关掉|关闭|關掉)(?:声音|聲音)|(?:把)?(?:声音|聲音)(?:关掉|关闭|关|關掉)'), is({ ask: 'mute', on: true })],
  [zh(`${ZH_THE}(?:音量|声音|聲音)(?:调到|調到|调成|开到|開到|放到)(?:最大|最高|最响)|最大(?:音量|声音)`), is({ ask: 'volume-to', percent: 100 })],
  [zh(`${ZH_THE}(?:亮度|屏幕(?:亮度)?|螢幕(?:亮度)?)(?:调到|調到|调成|开到|開到)(?:最大|最高|最亮)|最大亮度`), is({ ask: 'brightness', by: BRIGHTEST })],
  [zh(`${ZH_THE}(?:音量|声音|聲音)(?:调到|調到|调成|设为|设到|开到)(?:百分之)?${HAN_NUM}%?`), ([, count]) => percent(count!)],
  [zh(`${ZH_THE}(?:音量|声音|聲音)(?:再)?(?:调|調|开|開)?(?:大|高)${HAN_NUM}(?:格|档|级|度)`), ([, count]) => bySteps('volume', count!, true)],
  [zh(`${ZH_THE}(?:音量|声音|聲音)(?:再)?(?:调|調|关)?(?:小|低)${HAN_NUM}(?:格|档|级|度)`), ([, count]) => bySteps('volume', count!, false)],
  [zh(`${ZH_THE}(?:音量|声音|聲音)(?:再)?(?:调|調|开|開|放)?(?:大|高)|(?:再)?(?:大声|大聲)|(?:调大|調大|调高|增大|提高)(?:一点|一點|点)?(?:音量|声音|聲音)|听不(?:见|清)`), (_, said) => louder(said)],
  [zh(`${ZH_THE}(?:音量|声音|聲音)(?:再)?(?:调|調|开|開|放)?(?:小|低)|(?:再)?(?:小声|小聲)|(?:调小|調小|调低|減小|降低)(?:一点|一點|点)?(?:音量|声音|聲音)|太吵`), (_, said) => quieter(said)],
  [zh(`${ZH_THE}(?:屏幕|螢幕)?(?:亮度)?(?:调|調)(?:亮|高)(?:一点|点)?(?:亮度|屏幕|螢幕)?`), (_, said) => (/亮/.test(said) ? { ask: 'brightness', by: stepsOf(said, 1, 2, 5) } : undefined)],
  [zh(`${ZH_THE}(?:屏幕|螢幕)?(?:亮度)?(?:调|調)(?:暗|低)(?:一点|点)?(?:亮度|屏幕|螢幕)?`), (_, said) => (/亮度|屏|螢|暗/.test(said) ? { ask: 'brightness', by: -stepsOf(said, 1, 2, 5) } : undefined)],
  [zh('(?:返回|回到|退回|回)(?:到)?(?:上一?(?:页|頁|个页面|個頁面|级|步))?(?:去)?|后退|後退'), (_, said) => (said === '回' ? undefined : (aBit(said, -1) ?? { ask: 'back' }))],
  [zh('(?:往|向)下(?:滚动|滾動|滚一滚|滚|翻一翻|翻翻|翻|滑|拉一拉|拉|看看|看)?(?:一页|一頁|点)?|下滑|下拉'), scroll('down')],
  [zh('(?:往|向)上(?:滚动|滾動|滚一滚|滚|翻一翻|翻翻|翻|滑|拉一拉|拉|看看|看)?(?:一页|一頁|点)?|上滑'), scroll('up')],
  [zh(`${ZH_THE}(?:画面|畫面|视频|影片|播放器)(?:再)?(?:调|調|放|弄|变|變)?大|放大(?:一下|一点|一點)?(?:画面|畫面|视频|影片)|(?:用)?大屏幕?(?:看|播放|显示)|放大(?:来|來|了)?(?:看|播放|观看|觀看)(?:一下|看)?`), is({ ask: 'bigger' })],
  [zh(`${ZH_THE}(?:字|字体|字體|页面|頁面)(?:再)?(?:调|調|放|弄)?大|(?:把)?(?:页面|頁面|屏幕)?放大`), zoom(1)],
  [zh(`${ZH_THE}(?:字|字体|字體|页面|頁面)(?:再)?(?:调|調|缩|弄)?小|(?:把)?(?:页面|頁面|屏幕)?(?:缩小|縮小)`), zoom(-1)],
  [zh('(?:恢复|恢復|回到|调回|还原)(?:到)?(?:页面)?(?:原来|原來|正常|默认|原始)(?:的)?(?:大小|尺寸|比例)'), is({ ask: 'zoom-reset' })],
  [zh('(?:刷新|重新加载|重新加載|重新整理)(?:一下)?(?:这个|这|這個)?(?:页面|頁面|网页)?'), is({ ask: 'reload' })],
  [zh('(?:开|開|打开|新建|新开)(?:一个|個|个)?新?(?:标签页|標籤頁|标签|分頁)'), is({ ask: 'new-tab' })],
  [zh('(?:切到|切换到|去|到)?(?:旁边|下一个|右边)(?:的)?(?:标签页|标签|分頁)'), is({ ask: 'next-tab' })],
  [zh('(?:切到|切换到|回到|去|到)?(?:上一个|左边|前一个)(?:的)?(?:标签页|标签|分頁)'), is({ ask: 'previous-tab' })],
  [zh('(?:切到|切换到|去|到)?(?:最后一个|最后|最右边)(?:的)?(?:标签页|标签|分頁)'), is({ ask: 'last-tab' })],
  [zh('(?:切到|切换到|去|到)?第([1-8一二三四五六七八])(?:个|個)(?:标签页|标签|分頁)'), ([, at]) => ({ ask: 'tab', at: numberSaid(at!) })],
  [zh('(?:重新打开|恢复|找回)(?:刚才|刚刚)?(?:关掉|关闭|关)?的?(?:那个)?(?:标签页|标签|网页)'), is({ ask: 'reopen-tab' })],
  [zh(`(?:关掉|关闭|關閉|关)(?:这个|當前|当前)?(?:标签页|标签|分頁)|${ZH_THE}(?:这个|这)(?:标签页|标签)(?:关掉|关闭|关)`), is({ ask: 'close-tab' })],
  [zh('(?:收藏|加入书签|添加书签)(?:这个|这)?(?:页面|网页|网站)?|(?:把)?(?:这个|这页|这)?(?:页面|网页|网站)?(?:加入|添加到|加到)(?:书签|收藏夹|收藏)'), is({ ask: 'bookmark' })],
  [zh('(?:翻到|去|看|到)?下一?(?:页|頁)'), is({ ask: 'next-page' })],
  [zh('(?:新建|写|开)(?:一个|一条|个)?(?:新的?)?(?:备忘录|便签|笔记|文档|備忘錄)'), is({ ask: 'new' })],
  [zh('(?:在这里|这里|在這裡)?(?:新建|创建|建立|建|开|開|新增|弄)(?:一个|一個|个|個)?(?:新)?(?:的)?(?:文件夹|文件夾|資料夾)'), is({ ask: 'new-folder' })],
  [zh('(?:回到|返回|去|到)?(?:上一级|上级|上一層)(?:的)?(?:文件夹|目录|資料夾)'), is({ ask: 'parent-folder' })],
  [zh('(?:用|切换到|切到|改成|以)?(?:列表)(?:视图|模式|方式)?(?:显示|顯示|看)?'), (_, said) => (said === '列表' ? undefined : { ask: 'list-view' })],
  [zh('(?:用|切换到|切到|改成|以)?(?:图标|圖示)(?:视图|模式|方式)?(?:显示|顯示|看)?'), (_, said) => (said === '图标' ? undefined : { ask: 'icon-view' })],
  [zh('(?:预览|預覽|快速查看)(?:一下)?(?:这个|这|它)?(?:文件)?'), is({ ask: 'quick-look' })],
  [zh('(?:把)?(?:这个|这段|它|選取的)?(?:复制|複製|拷贝)(?:一下)?(?:这个|这段)?'), is({ ask: 'copy' })],
  [zh('(?:撤销|撤銷|撤回|恢复)(?:刚才|刚刚|上一步)?(?:的)?(?:操作|修改)?'), (_, said) => (/^恢复$/.test(said) ? undefined : { ask: 'undo' })],
  [zh('(?:撤销|撤銷|撤回|往回退|退回)([两二三四五2-5])(?:步|次|下)'), ([, count]) => ({ ask: 'undo', times: numberSaid(count!) })],
  [zh('重做|恢复撤销|取消撤销'), is({ ask: 'redo' })],
  [zh('全选|全選|(?:全部|全都)(?:选中|选择|选|選取)|選取全部|选中全部'), is({ ask: 'select-all' })],
  [zh('(?:把)?(?:这个|這個)?(?:文件|它)?(?:保存|存|儲存)(?:这个|文件)?'), is({ ask: 'save' })],
  [zh('(?:粘贴|貼上|黏贴)(?:到|在)?(?:这里|這裡|这)?'), is({ ask: 'paste' })],
  [zh('(?:全选|全部选中|選取全部)(?:然后|再|并)?(?:复制|複製|拷贝)|全部(?:复制|複製)'), is({ ask: 'copy-all' })],
  [zh(`${ZH_THE}(?:这个|当前|這個)?(?:窗口|視窗)(?:关掉|关闭|关|關閉)|(?:关掉|关闭|關閉)(?:这个|当前|這個)?(?:窗口|視窗)`), is({ ask: 'close-window' })],
  [zh(`${ZH_THE}(?:这个|当前)?(?:窗口|視窗)?最小化(?:窗口)?|${ZH_THE}(?:这个|当前)?(?:窗口|視窗)(?:收起来|收起|藏起来|隐藏)`), is({ ask: 'minimize' })],
  // Lists: what is in them, and in which order.
  [zh(`(?:这里面)?(?:${ZH_OPEN})第${HAN_NUM}(?:个|個|首|条|條|部|集|项|項|封)(?:${ZH_THING})?|第${HAN_NUM}(?:个|個|首|条|條|部|集|项|項|封)(?:${ZH_THING})?(?:${ZH_OPEN})`), ([, at, other], said) => (/标签|分頁|頁|页/.test(said) ? undefined : item(numberSaid((at ?? other)!), said))],
  [zh(`(?:${ZH_OPEN})(?:最上面|最前面|最顶上)(?:的)?(?:那)?(?:个|個|一个|首|条)?(?:${ZH_THING})?`), (_, said) => item(1, said)],
  [zh(`(?:${ZH_OPEN})(?:最下面|最后面|最后|最後)(?:的)?(?:那)?(?:个|個|一个|一個|首|条)(?:${ZH_THING})?`), (_, said) => item(-1, said)],
  [zh(`(?:按|按照|就按)?(?:价格|價格|价钱)?(?:从低到高|由低到高|低到高|从便宜到贵)(?:的顺序)?${ZH_SORT}|(?:最)?便宜的?(?:优先|排前面|在前面|排在前面|先)`), is({ ask: 'sort', by: 'price-low' })],
  [zh(`(?:按|按照|就按)?(?:价格|價格|价钱)?(?:从高到低|由高到低|高到低|从贵到便宜)(?:的顺序)?${ZH_SORT}|(?:最)?贵的?(?:优先|排前面|在前面|先)`), is({ ask: 'sort', by: 'price-high' })],
  [zh(`(?:按|按照|就按)(?:最新|新品|时间|上架时间|日期|修改日期)(?:的)?(?:顺序)?${ZH_SORT}|最新的?(?:优先|排前面|在前面|先)`), is({ ask: 'sort', by: 'newest' })],
  [zh(`(?:按|按照|就按)(?:销量|銷量|销售量)(?:从高到低|最高)?${ZH_SORT}|(?:销量|卖得)(?:最高|最好)?的?(?:优先|排前面|在前面|先)`), is({ ask: 'sort', by: 'sales' })],
  [zh(`(?:按|按照|就按)(?:人气|人氣|热度)${ZH_SORT}`), is({ ask: 'sort', by: 'popular' })],
  [zh(`(?:按|按照|就按)(?:评论|评价)(?:数|数量|最多|多少)?${ZH_SORT}|(?:评论|评价)(?:最)?多的?(?:优先|排前面|在前面|先)`), is({ ask: 'sort', by: 'reviews' })],
  [zh(`(?:按|按照|就按)(?:评分|好评|好评率)(?:从高到低)?${ZH_SORT}|(?:评分|好评)(?:最)?高的?(?:优先|排前面|在前面|先)`), is({ ask: 'sort', by: 'rating' })],
  [zh(`(?:按|按照|就按)(?:名称|名字|文件名)${ZH_SORT}`), is({ ask: 'sort', by: 'name' })],
  [zh(`(?:按|按照|就按)(?:大小|文件大小)${ZH_SORT}`), is({ ask: 'sort', by: 'size' })],
  [zh('(?:打开|打開|看看|看一下|看下|看|去|进|点开|到)(?:一下)?(?:我的)?(?:购物车|購物車)'), is({ ask: 'cart' })],
  [zh('(?:看看|看一下|看下|看|去|拉到|滚到|翻到|滑到|打开|到)(?:一下)?(?:下面的?)?(?:评论|評論|留言)(?:区|區)?'), is({ ask: 'comments' })],
  [zh('(?:点击|点一下|点|選|选中|点下)(?:一下)?(?:搜索框|搜索栏|搜尋欄|搜尋框)'), is({ ask: 'search-box' })],
  // Music.
  [zh('(?:把)?(?:显示|打开|看看|看一下|看|调出)歌词|(?:把)?歌词(?:打开|显示出来|调出来|给我看看)'), is({ ask: 'lyrics', on: true })],
  [zh('(?:关掉|关闭|隐藏|收起)歌词|(?:把)?歌词(?:关掉|关了|关|藏起来|收起来)'), is({ ask: 'lyrics', on: false })],
  [zh('(?:打开|开启|开|用)?(?:随机|隨機|乱序)(?:播放|模式)?(?:打开)?|(?:打乱|随机)(?:顺序)?(?:播放|放)'), is({ ask: 'shuffle', on: true })],
  [zh('(?:关掉|关闭|取消|别开)(?:随机|隨機)(?:播放|模式)?|(?:按)?顺序播放'), is({ ask: 'shuffle', on: false })],
  [zh('单曲循环|單曲循環|(?:循环|重复)(?:播放)?(?:这首|这个|這首)(?:歌)?|(?:把)?(?:这首|这个|這首)(?:歌)?(?:设为|设成|开|一直)?(?:单曲)?(?:循环|重复)(?:播放)?'), is({ ask: 'repeat', what: 'one' })],
  [zh('(?:关掉|关闭|取消|停止)(?:单曲|列表)?(?:循环|重复)(?:播放)?'), is({ ask: 'repeat', what: 'off' })],
  [zh('(?:列表|全部|歌单)(?:循环|重复)(?:播放)?|(?:打开|开启)?循环播放'), is({ ask: 'repeat', what: 'all' })],
  // Mail and chats.
  [zh('(?:全部|全体)(?:回复|回覆)|(?:回复|回覆)(?:全部|所有人|全体)'), is({ ask: 'reply-all' })],
  [zh('(?:回复|回覆|回)(?:一下)?(?:这封|这个|这条|這封)?(?:邮件|郵件)?'), (_, said) => (/^回$/.test(said) ? undefined : { ask: 'reply' })],
  [zh('(?:把)?(?:转发|轉寄)(?:一下)?(?:这封|这个|這封)?(?:邮件|郵件)?|(?:把)(?:这封|这个|這封)(?:邮件|郵件)?(?:转发|轉寄)'), is({ ask: 'forward' })],
  [zh('(?:把)?(?:这封|这个|這封)?(?:邮件|郵件)?(?:归档|存档|封存)(?:这封|这个)?(?:邮件)?'), is({ ask: 'archive' })],
  [zh('(?:把)?(?:这封|这个|這封)?(?:邮件|郵件)?(?:标记?为|标成|标记成|设为|设成|改成|标)(?:未读|未讀)'), is({ ask: 'mark-unread' })],
  [zh('(?:看|打开|去|到)?下一?封(?:邮件|郵件)?'), is({ ask: 'next-message' })],
  [zh('(?:看|去|跳到|到)?下一?(?:个|個|条)?未读(?:的)?(?:频道|消息)?'), is({ ask: 'next-unread' })],
  [zh('(?:只)?(?:看|显示|打开)(?:一下)?(?:所有|全部)?(?:的)?未读(?:的)?(?:消息|频道)?'), is({ ask: 'unreads' })],
  [zh('(?:写|寫|新建|发|编辑)(?:一)?(?:封|个)?(?:新)?(?:的)?(?:邮件|郵件)'), is({ ask: 'new-message' })],
  // Files and text.
  [zh('(?:给|把)?(?:这个|它)?(?:文件夹|文件)?(?:改个名字?|改一下名字?|改名字?|重命名|重新命名)(?:这个)?(?:文件|文件夹)?'), is({ ask: 'rename' })],
  [zh(`${ZH_THIS}(?:复制|複製|拷贝)(?:一份|一个|一個)(?:出来)?|制作(?:一个|一份)?副本`), is({ ask: 'duplicate' })],
  [zh(`${ZH_THIS}(?:压缩|壓縮|打包)(?:一下|起来)?|(?:压缩|壓縮)(?:一下)?${ZH_THIS}`), is({ ask: 'compress' })],
  [zh(`${ZH_THIS}(?:打印|列印)(?:出来|出來|一下)?|(?:打印|列印)(?:一下)?${ZH_THIS}`), is({ ask: 'print' })],
  [zh(`${ZH_THIS}(?:(?:丢|扔|移|放)(?:到|进|進)(?:废纸篓|垃圾桶|回收站)(?:里|裡)?|删掉|刪掉|删除|刪除|删了|刪了)|(?:删除|刪除|删掉)${ZH_THIS}`), is({ ask: 'trash' })],
  [zh(`${ZH_THIS}(?:链接|連結|网址|網址|地址)(?:复制|複製|拷贝)(?:一下|下来)?|(?:复制|複製|拷贝)(?:一下)?${ZH_THIS}(?:链接|連結|网址|網址|地址)`), is({ ask: 'copy-link' })],
  [zh('(?:打开|打開|去|进|到)(?:一下)?(下载|下載|文稿|文档|桌面|应用程序|最近使用|个人)(?:的|那个|这个|那個|這個)?(?:文件夹|目录|資料夾)?'), ([, name], said) => (/文件夹|目录|資料夾|桌面/.test(said) ? { ask: 'folder', name: ({ 下载: 'downloads', 下載: 'downloads', 文稿: 'documents', 文档: 'documents', 桌面: 'desktop', 应用程序: 'applications', 最近使用: 'recents', 个人: 'home' } as const)[name as '桌面'] } : undefined)],
  [zh('(?:把)?(?:这里|这段|这个|选中的)?(?:文字)?(?:加粗|粗体|变粗)'), is({ ask: 'format', as: 'bold' })],
  [zh('(?:把)?(?:这里|这段|这个|选中的)?(?:文字)?(?:改成|变成)?斜体'), is({ ask: 'format', as: 'italic' })],
  [zh('(?:给|把)?(?:这里|这段|这个|选中的)?(?:文字)?(?:加|画)?(?:个|上)?下划线'), is({ ask: 'format', as: 'underline' })],
  [zh('(?:把)?光标(?:移|放|挪|移动)?到(?:最后面|最后|末尾|最末尾|结尾)'), is({ ask: 'cursor', to: 'end' })],
  [zh('(?:把)?光标(?:移|放|挪|移动)?到(?:最前面|最开头|开头|最开始)'), is({ ask: 'cursor', to: 'start' })],
  [zh('(?:页面|頁面)?(?:直接)?(?:拉|滚动|滚|划|滑|翻|回|跳|去)?(?:回)?到?(?:页面|网页)?(?:的)?(?:最上面|最上边|最上方|最顶上|最顶端|最顶部|顶部|頂部|顶端|最开头)'), is({ ask: 'to-top' })],
  [zh('(?:页面|頁面)?(?:直接)?(?:拉|滚动|滚|划|滑|翻|跳|去)?到?(?:页面|网页)?(?:的)?(?:最下面|最下边|最下方|最底下|最底端|最底部|底部|底端|最末尾)'), is({ ask: 'to-bottom' })]
]

const HI_END = '(?:\\s*(?:करो|कर दो|कर दे|करें|कीजिए|कर|दो|दे|दीजिए|दे दो|यार|ज़रा|भाई|प्लीज़|ना|जी))*'
const HI_THIS = '(?:इसे |इसको |इसका |इसकी |इस (?:फ़ाइल|फाइल|फ़ोल्डर|फोल्डर|पेज|पन्ने|लेख|वीडियो|मेल|ईमेल)(?: को| का| की)? |(?:ये |यह )?(?:फ़ाइल|फाइल|पेज|मेल|ईमेल)(?: को| का| की)? )?'
const hi = (body: string): RegExp => new RegExp(`^(?:ज़रा |थोड़ा |थोड़ी |प्लीज़ |यार |भाई |चलो |अब |अच्छा |सुनो |अरे |एक मिनट |एक सेकंड |ओके |ठीक है )*(?:${body})${HI_END}$`)
const HI_NUM = `(\\d+(?:\\.\\d+)?|${Object.keys(HI_NUMBERS).join('|')})`
const HI_IT = '(?:(?:इसे|इसको|उसे|उसको) |(?:ये |यह |इस )?(?:वीडियो|गाना|गाने|म्यूज़िक|फ़िल्म)(?: को)? )?'
const HI_SOUND = '(?:आवाज़|वॉल्यूम|साउंड)(?: को)? (?:थोड़ी |थोड़ा |बहुत |और )*'
const HI_PLACES: ReadonlyArray<readonly [RegExp, number]> = [[/^(?:पहल|फ़र्स्ट)/, 1], [/^(?:दूसर|सेकंड)/, 2], [/^(?:तीसर|थर्ड)/, 3], [/^चौथ/, 4], [/^(?:पाँचव|पांचव)/, 5]]
const HI_NTH = 'पहला|पहली|पहले|दूसरा|दूसरी|दूसरे|तीसरा|तीसरी|तीसरे|चौथा|चौथी|चौथे|पाँचवाँ|पांचवां|पाँचवां|पाँचवीं|पाँचवें'
const hindiPlace = (said: string): number => HI_PLACES.find(([name]) => name.test(said))![1]
const HINDI: readonly Rule[] = [
  [hi(`${HI_IT}(?:रोको|रोक|पॉज़|पॉज|स्टॉप|बंद करो गाना)|(?:रोको|रोक दो) (?:ना )?(?:वीडियो|गाना|म्यूज़िक)|(?:ये |यह )?(?:गाना|गाने|म्यूज़िक|संगीत)(?: को)? बंद`), is({ ask: 'pause' })],
  [hi(`${HI_IT}(?:फिर से |वापस |दोबारा )?(?:चलाओ|चला|प्ले|शुरू)`), (_, said) => (/^(?:चलाओ|चला|शुरू|प्ले)|फिर|वापस|दोबारा|वीडियो/.test(said) ? { ask: 'play' } : undefined)],
  [hi('अगला (?:गाना|वीडियो|वाला|ट्रैक)?\\s*(?:चलाओ|चला|लगाओ|लगा)?|स्किप|(?:ये|यह|इस) (?:गाना|गाने को|वीडियो|वीडियो को) (?:छोड़ो|छोड़ दो|छोड़|स्किप)'), is({ ask: 'next' })],
  [hi('पिछला (?:गाना|वीडियो|ट्रैक)\\s*(?:चलाओ|चला|लगाओ|लगा)?'), is({ ask: 'previous' })],
  [hi(`${HI_IT}शुरू से(?: फिर)?(?: चलाओ| चला| दिखाओ)?`), is({ ask: 'restart' })],
  [hi(`${HI_NUM} मिनट(?: ${HI_NUM} (?:सेकंड|सेकेंड))? (?:पर|से)(?: जाओ| ले जाओ| चलाओ)?`), ([, minutes, more]) => ({ ask: 'to-time', seconds: numberSaid(minutes!) * 60 + (more ? numberSaid(more) : 0) })],
  [hi(`${HI_NUM} (सेकंड|सेकेंड|मिनट) (?:पीछे|वापस)(?: जाओ| ले जाओ)?`), ([, count, unit]) => seek(count, unit === 'मिनट' ? 'min' : 's', -1)],
  [hi('(?:थोड़ा )?(?:वीडियो )?पीछे करो(?: वीडियो)?|(?:वीडियो )?(?:रिवाइंड)|(?:वो|वह) (?:वाला |वाली )?(?:पार्ट|हिस्सा|सीन) (?:फिर से|दोबारा)(?: दिखाओ| चलाओ)?'), is({ ask: 'seek', seconds: -10 })],
  [hi('(?:वीडियो )?आगे (?:बढ़ाओ|करो)(?: वीडियो)?|फ़ास्ट फ़ॉरवर्ड|फास्ट फॉरवर्ड'), is({ ask: 'seek', seconds: 10 })],
  [hi('(?:स्पीड |रफ़्तार )?(\\d(?:\\.\\d+)?)(?: ?x| गुना)?(?: की)?(?: स्पीड)?(?: पर)?(?: चलाओ| चला)?'), ([, times], said) => (/स्पीड|गुना|x|रफ़्तार/.test(said) && Number(times) >= 0.25 && Number(times) <= 2 ? { ask: 'speed', to: Number(times) } : undefined)],
  [hi('(?:नॉर्मल|सामान्य) स्पीड(?: पर)?(?: चलाओ)?|स्पीड (?:नॉर्मल|सामान्य)'), is({ ask: 'speed', to: 1 })],
  [hi('(?:वीडियो )?(?:की )?स्पीड (?:बढ़ाओ|बढ़ा|तेज़)|(?:वीडियो )?तेज़ (?:चलाओ|चला)'), is({ ask: 'faster' })],
  [hi('(?:वीडियो )?(?:की )?स्पीड (?:कम|घटाओ|धीमी)|(?:वीडियो )?(?:धीरे|धीमा) (?:चलाओ|चला)'), is({ ask: 'slower' })],
  [hi(`${HI_NUM} (सेकंड|सेकेंड|मिनट) (?:आगे)(?: जाओ| बढ़ाओ| ले जाओ)?`), ([, count, unit]) => seek(count, unit === 'मिनट' ? 'min' : 's', 1)],
  [hi('(?:सबटाइटल|कैप्शन) (?:चालू|ऑन|दिखाओ|लगाओ)'), is({ ask: 'captions', on: true })],
  [hi('(?:सबटाइटल|कैप्शन) (?:बंद|ऑफ़|ऑफ|हटाओ|हटा)'), is({ ask: 'captions', on: false })],
  [hi('(?:वीडियो )?(?:को )?(?:फ़ुल|फुल) ?स्क्रीन(?: पर| में)?(?: दिखाओ| चलाओ)?'), is({ ask: 'fullscreen', on: true })],
  [hi('(?:फ़ुल|फुल) ?स्क्रीन (?:बंद|हटाओ|हटा|से बाहर(?: आओ| निकलो)?)'), is({ ask: 'fullscreen', on: false })],
  [hi('(?:थिएटर|सिनेमा) मोड(?: में)?'), is({ ask: 'theater' })],
  [hi('(?:(?:इस |ये |यह )?(?:वीडियो|इसे|इसको)(?: को)? )?लाइक'), is({ ask: 'like' })],
  [hi('(?:विज्ञापन|ऐड)(?: को)? (?:स्किप|हटाओ|छोड़ो)'), is({ ask: 'skip-ad' })],
  [hi('म्यूट|(?:आवाज़|साउंड) बंद'), is({ ask: 'mute', on: true })],
  [hi('(?:अनम्यूट|म्यूट हटाओ|आवाज़ चालू)'), is({ ask: 'mute', on: false })],
  [hi(`(?:आवाज़|वॉल्यूम|साउंड)(?: को)? ${HI_NUM}(?: ?%| प्रतिशत| परसेंट)?(?: पर| तक)?`), ([, count]) => percent(count!)],
  [hi('(?:आवाज़|वॉल्यूम|साउंड)(?: को)? (?:फुल|फ़ुल|पूरी|पूरा|मैक्स|सबसे ज़्यादा)(?: पर)?'), is({ ask: 'volume-to', percent: 100 })],
  [hi('(?:स्क्रीन की )?(?:ब्राइटनेस|रोशनी|चमक)(?: को)? (?:फुल|फ़ुल|पूरी|पूरा|मैक्स|सबसे ज़्यादा)(?: पर)?'), is({ ask: 'brightness', by: BRIGHTEST })],
  [hi('(?:स्क्रीन की )?(?:ब्राइटनेस|रोशनी|चमक)(?: को)? (?:थोड़ी |थोड़ा )?(?:बढ़ाओ|बढ़ा|ज़्यादा|तेज़)'), (_, said) => ({ ask: 'brightness', by: stepsOf(said, 1, 2, 5) })],
  [hi('(?:(?:स्क्रीन की )?(?:ब्राइटनेस|रोशनी|चमक)(?: को)? (?:थोड़ी |थोड़ा )?(?:कम|घटाओ)|स्क्रीन(?: को)? (?:थोड़ी |थोड़ा )?डिम)'), (_, said) => ({ ask: 'brightness', by: -stepsOf(said, 1, 2, 5) })],
  [hi(`${HI_SOUND}(?:कम|धीमी|धीमा|घटाओ|नीचे)`), (_, said) => quieter(said)],
  [hi(`${HI_SOUND}(?:ज़्यादा|तेज़|बढ़ाओ|बढ़ा|ऊपर)`), (_, said) => louder(said)],
  [hi('(?:एक पेज |पेज )?(?:पीछे|वापस)(?: जाओ| चलो)?|पिछले पेज(?: पर)?(?: जाओ| वापस जाओ)?'), (_, said) => (/पेज/.test(said) ? undefined : aBit(said, -1)) ?? { ask: 'back' }],
  [hi('(?:वीडियो )?आगे(?: जाओ| चलो)'), (_, said) => aBit(said, 1)],
  [hi('(?:थोड़ा |और )*नीचे(?: स्क्रॉल| जाओ| करो)?'), scroll('down')],
  [hi('(?:थोड़ा |और )*ऊपर(?: स्क्रॉल| जाओ| करो)?'), scroll('up')],
  [hi('(?:स्क्रीन|वीडियो)(?: को)? (?:थोड़ी |थोड़ा |और )*(?:बड़ी|बड़ा|बड़े)'), is({ ask: 'bigger' })],
  [hi('(?:थोड़ा )?ज़ूम इन|(?:अक्षर|टेक्स्ट|फ़ॉन्ट|फॉन्ट)(?: को)? (?:थोड़े |थोड़ा |और )*(?:बड़े|बड़ा)'), zoom(1)],
  [hi('(?:थोड़ा )?ज़ूम आउट|(?:अक्षर|टेक्स्ट|फ़ॉन्ट|फॉन्ट)(?: को)? (?:थोड़े |थोड़ा |और )*(?:छोटे|छोटा)'), zoom(-1)],
  [hi('ज़ूम रीसेट|(?:नॉर्मल|असली) (?:साइज़|साइज)(?: में)?'), is({ ask: 'zoom-reset' })],
  [hi('(?:पेज )?(?:रीलोड|रिफ़्रेश|रिफ्रेश)'), is({ ask: 'reload' })],
  [hi('(?:एक )?(?:नया|न्यू) टैब(?: खोलो| खोल)?'), is({ ask: 'new-tab' })],
  [hi('(?:अगले|अगला|दूसरे) टैब(?: पर)?(?: जाओ)?'), is({ ask: 'next-tab' })],
  [hi('(?:पिछले|पिछला) टैब(?: पर)?(?: जाओ)?'), is({ ask: 'previous-tab' })],
  [hi('(?:आखिरी|आख़िरी|लास्ट) टैब(?: पर)?(?: जाओ)?'), is({ ask: 'last-tab' })],
  [hi('(?:(पहले|दूसरे|तीसरे|चौथे|पाँचवें) नंबर के|टैब नंबर ([1-8])) ?(?:टैब)?(?: पर)?(?: जाओ)?'), ([, at, number]) => ({ ask: 'tab', at: number ? Number(number) : ['पहले', 'दूसरे', 'तीसरे', 'चौथे', 'पाँचवें'].indexOf(at!) + 1 })],
  [hi('(?:अभी )?(?:बंद किया(?: हुआ)?|जो (?:टैब )?बंद किया(?: वो| वह)?|जो टैब बंद किया(?: वो| वह)?)(?: टैब)?(?: फिर से| वापस| दोबारा)?(?: खोलो| खोल| लाओ)'), is({ ask: 'reopen-tab' })],
  [hi('(?:ये |यह |इस )?(?:पेज |इसे |इसको )?(?:को )?(?:बुकमार्क)(?: में डालो)?'), is({ ask: 'bookmark' })],
  [hi('(?:ये |यह |इस )?टैब(?: को)? बंद'), is({ ask: 'close-tab' })],
  [hi('अगला पेज(?: खोलो| दिखाओ)?|अगले पेज पर(?: जाओ)?'), is({ ask: 'next-page' })],
  [hi('(?:एक )?नया (?:नोट|डॉक्यूमेंट)(?: बनाओ| बना| खोलो)?'), is({ ask: 'new' })],
  [hi('(?:एक )?नया (?:फ़ोल्डर|फोल्डर)(?: बनाओ| बना)?'), is({ ask: 'new-folder' })],
  [hi('ऊपर वाले (?:फ़ोल्डर|फोल्डर)(?: में| पर)?(?: जाओ)?'), is({ ask: 'parent-folder' })],
  [hi('(?:लिस्ट|सूची)(?: व्यू)?(?: में)?(?: दिखाओ)?'), (_, said) => (said === 'लिस्ट' ? undefined : { ask: 'list-view' })],
  [hi('आइकन(?: व्यू)?(?: में)?(?: दिखाओ)?'), (_, said) => (said === 'आइकन' ? undefined : { ask: 'icon-view' })],
  [hi('(?:इसका |इसे |फ़ाइल का )?(?:प्रीव्यू|क्विक लुक)(?: दिखाओ)?'), is({ ask: 'quick-look' })],
  [hi('(?:सब कुछ|सब|पूरा) (?:सेलेक्ट करके |चुनकर )?कॉपी'), is({ ask: 'copy-all' })],
  [hi('(?:इसे |इसको |ये )?कॉपी'), is({ ask: 'copy' })],
  [hi('(?:यहाँ |यहां |इधर )?पेस्ट'), is({ ask: 'paste' })],
  [hi('(?:इसे )?(?:अनडू|अन्डू)|(?:वापस )?पहले जैसा'), is({ ask: 'undo' })],
  [hi('(?:इसे |इसको |(?:ये |इस )?विंडो (?:को )?)?(?:मिनिमाइज़|मिनिमाइज)'), is({ ask: 'minimize' })],
  [hi('(?:इसे |इसको |फ़ाइल |फाइल )?सेव'), is({ ask: 'save' })],
  [hi('(?:ये |यह |इस )?विंडो(?: को)? बंद'), is({ ask: 'close-window' })],
  // Lists: what is in them, and in which order.
  [hi(`(?:इनमें से |इसमें से )?(${HI_NTH})(?: नंबर)?(?: वाला| वाली| वाले)?(?: (?:वीडियो|गाना|गाने|रिज़ल्ट|प्रोडक्ट|लिंक|सामान|चीज़|फ़ाइल|मेल))?(?: को| पर)?(?: चलाओ| चला| खोलो| खोल| दिखाओ| प्ले| लगाओ| क्लिक| चुनो| दबाओ)`), ([, at], said) => (/टैब/.test(said) ? undefined : item(hindiPlace(at!), said))],
  [hi('सबसे ऊपर (?:वाला|वाली|वाले)(?: (?:वीडियो|गाना|रिज़ल्ट|प्रोडक्ट|लिंक))?(?: को| पर)?(?: चलाओ| चला| खोलो| खोल| दिखाओ| प्ले| क्लिक)'), (_, said) => item(1, said)],
  [hi('(?:सबसे नीचे (?:वाला|वाली|वाले)|आखिरी|आख़िरी)(?: वाला| वाली)?(?: (?:वीडियो|गाना|रिज़ल्ट|प्रोडक्ट|लिंक))?(?: को| पर)?(?: चलाओ| चला| खोलो| खोल| दिखाओ| प्ले| क्लिक)'), (_, said) => (/टैब/.test(said) ? undefined : item(-1, said))],
  [hi('(?:सबसे )?(?:सस्ता|सस्ते|सस्ती|कम कीमत|कम दाम)(?: वाला| वाले| वाली)?(?: सबसे)?(?: पहले| से शुरू)(?: दिखाओ| लगाओ)?|(?:कीमत|दाम|प्राइस) कम से ज़्यादा(?: वाले)?(?: क्रम)?(?: में| पर)?(?: लगाओ| दिखाओ)?'), is({ ask: 'sort', by: 'price-low' })],
  [hi('(?:सबसे )?(?:महंगा|महंगे|महंगी|ज़्यादा कीमत)(?: वाला| वाले| वाली)?(?: पहले| से शुरू)(?: दिखाओ| लगाओ)?|कीमत ज़्यादा से कम(?: में| पर)?'), is({ ask: 'sort', by: 'price-high' })],
  [hi('(?:सबसे )?(?:नया|नए|नई|नये)(?: वाला| वाले| वाली)?(?: पहले)(?: दिखाओ| लगाओ)?'), is({ ask: 'sort', by: 'newest' })],
  [hi('(?:सबसे ज़्यादा )?(?:बिकने वाले|बिकने वाला|बिक्री)(?: पहले| के हिसाब से)(?: दिखाओ| लगाओ)?'), is({ ask: 'sort', by: 'sales' })],
  [hi('(?:मेरा |मेरी )?(?:कार्ट|बास्केट)(?: में| को| पर)?(?: खोलो| खोल| दिखाओ| जाओ| देखो| देखना है)'), is({ ask: 'cart' })],
  [hi('(?:कमेंट|कमेंट्स|कॉमेंट|टिप्पणियाँ|टिप्पणियां)(?: पर| तक| में| वाले)?(?: दिखाओ| जाओ| खोलो| देखो| चलो)'), is({ ask: 'comments' })],
  // Music and mail.
  [hi('(?:इसके |गाने के )?(?:लिरिक्स|बोल)(?: दिखाओ| खोलो| लगाओ)'), is({ ask: 'lyrics', on: true })],
  [hi('(?:गाने )?(?:शफ़ल|शफल)(?: प्ले| मोड)?(?: चालू| ऑन| पर चलाओ| में चलाओ)?'), is({ ask: 'shuffle', on: true })],
  [hi('(?:शफ़ल|शफल) (?:बंद|ऑफ़|ऑफ)'), is({ ask: 'shuffle', on: false })],
  [hi('(?:ये |यह |इस |इसी )?(?:गाना |गाने को |इसे |इसको )(?:रिपीट|लूप|बार बार)(?: पर| में)?(?: लगाओ| चलाओ| चला| डालो)?'), is({ ask: 'repeat', what: 'one' })],
  [hi('(?:रिपीट|लूप) (?:बंद|ऑफ़|ऑफ)'), is({ ask: 'repeat', what: 'off' })],
  [hi('(?:सबको |सभी को )(?:जवाब|रिप्लाई)(?: दो| लिखो)?'), is({ ask: 'reply-all' })],
  [hi('(?:इसका |इसको |इसे |इस मेल का )?(?:जवाब|रिप्लाई)(?: दो| लिखो| लिखना है| देना है)?'), is({ ask: 'reply' })],
  [hi('(?:इसे |इसको |ये मेल |इस मेल को )(?:फ़ॉरवर्ड|फॉरवर्ड)'), is({ ask: 'forward' })],
  [hi('(?:इसे |इसको |ये मेल |इस मेल को )?(?:आर्काइव)(?: में डालो)?'), is({ ask: 'archive' })],
  [hi('(?:इसे |इसको |ये मेल |इस मेल को )?(?:अनरीड|बिना पढ़ा)(?: मार्क)?'), is({ ask: 'mark-unread' })],
  [hi('अगला (?:मेल|ईमेल)(?: दिखाओ| खोलो)?|अगले (?:मेल|ईमेल) पर(?: जाओ)?'), is({ ask: 'next-message' })],
  [hi('(?:एक )?(?:नया|नई) (?:मेल|ईमेल)(?: लिखो| बनाओ| खोलो)?'), is({ ask: 'new-message' })],
  // Files and text.
  [hi('(?:सब कुछ|सब|सभी)(?: को)? (?:सेलेक्ट|सिलेक्ट|चुनो|चुन)'), is({ ask: 'select-all' })],
  [hi('(?:इसका |इस फ़ाइल का |फ़ाइल का )नाम (?:बदलो|बदल|बदलना है)|(?:इसे |इसको )?(?:रीनेम)'), is({ ask: 'rename' })],
  [hi(`${HI_THIS}(?:डुप्लीकेट|कॉपी बनाओ|कॉपी बना)`), is({ ask: 'duplicate' })],
  [hi(`${HI_THIS}(?:कंप्रेस|ज़िप)`), is({ ask: 'compress' })],
  [hi(`${HI_THIS}प्रिंट(?: निकालो| निकाल)?`), is({ ask: 'print' })],
  [hi(`${HI_THIS}(?:(?:ट्रैश|कूड़ेदान) (?:में|मे) (?:डालो|डाल)|डिलीट|हटाओ|हटा)`), is({ ask: 'trash' })],
  [hi(`${HI_THIS}(?:लिंक|यूआरएल)(?: को)? कॉपी`), is({ ask: 'copy-link' })],
  [hi('(डाउनलोड|डाउनलोड्स|डॉक्यूमेंट|डॉक्यूमेंट्स|डेस्कटॉप)(?: वाला| वाले)?(?: (?:फ़ोल्डर|फोल्डर))?(?: में| पर| को)?(?: खोलो| खोल| जाओ| दिखाओ)'), ([, name]) => ({ ask: 'folder', name: /^डाउन/.test(name!) ? 'downloads' : /^डॉक/.test(name!) ? 'documents' : 'desktop' })],
  [hi('(?:इसे |इसको |यहाँ )?(?:बोल्ड|मोटा)'), is({ ask: 'format', as: 'bold' })],
  [hi('(?:पेज के )?सबसे ऊपर(?: तक)?(?: जाओ| स्क्रॉल| ले जाओ| चलो)?'), is({ ask: 'to-top' })],
  [hi('(?:पेज के )?सबसे नीचे(?: तक)?(?: जाओ| स्क्रॉल| ले जाओ| चलो)?'), is({ ask: 'to-bottom' })]
]

const KO_LEAD = /^(?:(?:음+|어+|아+|오|야|저기요?|자|그럼|근데|아니|이제|그리고|있잖아|일단|우선|먼저|참|오케이|좋아|헤이|잠깐|잠깐만|잠시만)(?:[\s,.…!]+))+/
const KO_TAIL = /(?:[\s,.]+(?:이제|지금|빨리|얼른|당장|어서|제발|한번|잠깐만|잠깐|일단))+$/
const JA_LEAD = /^(?:(?:えっと|えーと|えーっと|あの|あのー|じゃあ|ねえ|あ|あっ|あー|うーん|とりあえず|まず|ごめん|すみません)[\s、,。]+)+/
const ZH_LEAD = /^(?:(?:嗯+|呃+|那个|那|诶|欸|哎|喂|好|好的|行|先|不好意思)[\s，,。]+|(?:嗯+|呃+)|(?:那个|那個|那)(?=先))+/
const EN_LEAD = /^(?:(?:um+|uh+|hmm+|ah|oh|hey|ok(?:ay)?|so|now|well|and|alright|whoops|oops|wait|hang\s+on|hold\s+on|please|just|go\s+ahead\s+and|can\s+(?:you|we)|could\s+(?:you|we)|would\s+you|let'?s|i\s+(?:want|need)\s+(?:you\s+)?to)[\s,.…]+)+/i
const EN_TAIL = /(?:[\s,]+(?:please|right\s+now|now|for\s+me|for\s+a\s+(?:sec|second|bit|moment|minute)|(?:a|one)\s+(?:sec|second)|real\s+quick|quickly|thanks|thank\s+you|will\s+you|would\s+you|can\s+you|man|dude|again\s+please))+$/i
const EN_MUCH = /\s*\b(?:way|a\s+(?:little\s+bit|little|bit|tad|touch|lot)|slightly|much|like(?=\s+(?:\d|an?\b|one|two|three|five|ten|fifteen|twenty|thirty|forty|sixty|ninety))|just|really|all\s+the\s+way)\b\s*/gi

/**
 * Why it is asked, said before it or after it: "말이 너무 빠른데 좀 느리게", "10秒戻して 聞き逃した". Only the known reasons, so nothing
 * that could be a second request is thrown away; each with the thing the request is then about.
 */
const REASONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(?:말이|영상이|이거|노래가)?\s*(?:너무|좀|꽤)?\s*(?:빠른데|빨라서?|느린데|느려서?|답답해서?)[\s,.!]+(?=\S)/, '재생속도'],
  [/^(?:소리가|볼륨이|음악이|노래가|이거|말소리가)?\s*(?:너무|좀|꽤|잘|하나도)?\s*(?:작은데|작아서?|큰데|커서?|시끄러운데|시끄러워서?|안\s?들려서?|안\s?들리는데)[\s,.!]+(?=\S)/, '소리'],
  [/^(?:화면이|이거)?\s*(?:너무|좀|꽤)?\s*(?:밝은데|밝아서?|어두운데|어두워서?|눈부셔서?|눈부신데|눈\s?아파서?)[\s,.!]+(?=\S)/, '화면'],
  [/^(?:글씨가|글자가|이거|잘)?\s*(?:너무|좀|꽤|잘)?\s*(?:작은데|작아서?|안\s?보여서?|안\s?보이는데)[\s,.!]+(?=\S)/, '글씨'],
  [/^(?:(?:어|아)\s+)?(?:지금\s*)?(?:전화|택배|누가|누구|손님)\s*왔(?:다|어|네|는데|어서)[\s,.!]+(?=\S)/, ''],
  [/^(?:(?:이|그)(?:건|거|거는|노래|영상)?\s*)?(?:좀|너무|별로|진짜)?\s*(?:별로(?:다|야|네|인데)?|재미없(?:다|어|네|는데)|지루(?:해|하다|한데)|노잼이?(?:다|네|야)?|취향\s*아니(?:다|야|네))[\s,.!]+(?=\S)/, ''],
  [/^(?:방금|아까)?\s*(?:뭐라\s?(?:고\s?)?(?:그랬|했|한)(?:지|더라|어|거지)|못\s?들었(?:어|는데|네|다)|놓쳤(?:어|는데|네|다))[\s,.?!]+(?=\S)/, ''],
  [/^(?:밑에|아래|아래에|더)\s*(?:더|뭐|또)?\s*(?:있나|있어|있나요|있는지)[\s,.?!]+(?=\S)/, ''],
  [/(?<=\S)[\s,.!]+(?:아까|방금)?\s*(?:뭐라\s?(?:고\s?)?(?:그랬|했)(?:지|더라|어)|못\s?들었(?:어|네|다)|놓쳤(?:어|네|다)|안\s?들려|너무\s?(?:시끄러워|커|작아|밝아|어두워|빨라|느려))$/, ''],
  [/^(?:音(?:が)?|声(?:が)?)?(?:ちょっと|すごく|めっちゃ)?(?:小さく|小さい|大きい|大きく|うるさい|うるさく|聞こえない|聞こえなく)(?:て|から|ので|んだけど|けど|な|ね|よ)?[、。,\s]+(?=\S)/, '音'],
  [/^(?:画面(?:が)?)?(?:ちょっと|すごく|めっちゃ)?(?:まぶしい|まぶしく|暗い|暗く|明るすぎ)(?:て|から|ので|んだけど|けど|な|ね|よ)?[、。,\s]+(?=\S)/, '画面'],
  [/^(?:文字(?:が)?|字(?:が)?)?(?:ちょっと|すごく|めっちゃ)?(?:見えない|見えにくい|見にくい|読めない|小さい|小さく)(?:て|から|ので|んだけど|けど|な|ね|よ)?[、。,\s]+(?=\S)/, '文字'],
  [/(?<=\S)[、。,\s]+(?:今)?(?:聞き逃した|聞こえなかった|聞き取れなかった|見逃した|よく聞こえなかった)$/, ''],
  [/^(?:声音|聲音)?(?:有点|太|好|有點)?(?:小|大|吵)(?:了)?[，,。\s]+(?=\S)|^(?:听不清|听不见|聽不清)(?:楚)?[，,。\s]+(?=\S)/, '声音'],
  [/^(?:屏幕|螢幕)?(?:有点|太|好|有點)?(?:亮|暗|刺眼)(?:了)?[，,。\s]+(?=\S)/, '屏幕'],
  [/^(?:字|字体)(?:有点|太|好|有點)?小(?:了)?[，,。\s]+(?=\S)|^(?:看不清|看不见)(?:楚)?[，,。\s]+(?=\S)/, '字'],
  [/^(?:没听清|沒聽清|没听见|没看清|错过了)[，,。\s]+(?=\S)|(?<=\S)[，,。\s]+(?:没听清|沒聽清|没听见|没看清|错过了)$/, ''],
  [/^(?:आवाज़ (?:बहुत )?(?:कम|धीमी) है|सुनाई नहीं (?:दे रहा|दिया)|कुछ सुनाई नहीं दे रहा)[,।\s]+(?=\S)/, 'आवाज़'],
  [/^(?:स्क्रीन )?(?:बहुत )?(?:तेज़ रोशनी|चमकदार|डार्क) है[,।\s]+(?=\S)/, 'स्क्रीन की ब्राइटनेस']
]

/** "이 점 오 배속", "배속 일점이오로": the number as it is written. */
const KO_POINT = /(?<![가-힣])([영공일이삼])\s?[점쩜]\s?([영일이삼사오육칠팔구]{1,2})(?=\s?배|(?:으로|로)?(?:\s|$))/g
const TAKES_BACK = /취소|하지\s?(?:마|말)|cancel|never\s?mind|abort|\bdo(?:n'?t|ing)\b|取消|キャンセル|中止|算了|别(?:做|弄)|不要做|住手|कैंस|रद्द|मत\s|annul|cancela|abbrechen|отмена|إلغاء|الغاء|ألغ|الغ/i

/** What an everyday request asks for, whatever is in front; undefined for anything longer or other. */
export function everydayAsk(input: string): Everyday | undefined {
  const said = input.trim().normalize('NFC')
  if (!said || said.length > 48) return undefined
  // "그만", "잠깐만", "hold on": the words that stop Freedive stop what plays when it does nothing. "취소" takes something back.
  if (isStopPhrase(said) && !TAKES_BACK.test(said)) return { ask: 'pause' }
  const whole = said.replace(/[.!?~。！？…]+$/g, '').replace(KO_POINT, (_, ones: string, after: string) => `${KO_NUMBERS[ones] ?? 0}.${[...after].map((one) => KO_NUMBERS[one] ?? 0).join('')}`)
  const direct = saidOnce(whole)
  if (direct) return direct
  for (const [reason, thing] of REASONS) {
    const rest = whole.replace(reason, '').trim()
    if (!rest || rest === whole) continue
    const asked = saidOnce(rest) ?? (thing ? byLanguage(`${thing} ${rest}`) : undefined)
    if (asked) return asked
  }
  return undefined
}

/** Where one thing ends and the next begins: "소리 줄이고 자막 켜줘", "音小さくして字幕つけて", "静音然后全屏". */
const CUTS: ReadonlyArray<readonly [RegExp, RegExp]> = [
  [/[가-힣]/, /(?<=[가-힣])(?:고\s?(?:나서|서)?|(?<=한|은|준|린|춘|인|끈|켠|운|른)\s?(?:다음|뒤|후)에?)[\s,]+(?:그리고\s+|그\s?다음에?\s+)?|[\s,]+(?:그리고|그\s?다음에?|그담에)\s+|,\s+/g],
  [/[\u3040-\u30ff]/, /(?<=[てで])(?:から)?[、,\s]*(?:それから|あと|次に)?/g],
  [/[\u0900-\u097f]/, /\s*,?\s+(?:और|फिर|उसके बाद)(?:\s+फिर)?\s+/g],
  [/^[\p{Script=Latin}\p{N}\p{P}\p{Zs}\p{S}]+$/u, /\s*,?\s+(?:and\s+then|and|then)\s+|,\s+/gi],
  [/[\u4e00-\u9fff]/, /[，,\s]*(?:然后|然後|接着|再|并且|並且|顺便|順便)|[，,]\s*/g]
]

/** "소리 끈 다음에", "볼륨 줄인 뒤에": the verb as a rule knows it. */
const spokenOut = (part: string): string =>
  part.replace(/(?:끈|켠|줄인|올린|내린|키운|멈춘|닫은|낮춘|높인|돌린)$/, (one) => ({ 끈: '꺼', 켠: '켜', 줄인: '줄여', 올린: '올려', 내린: '내려', 키운: '키워', 멈춘: '멈춰', 닫은: '닫아', 낮춘: '낮춰', 높인: '높여', 돌린: '돌려' })[one] ?? one)

/** A few everyday things said in one breath, or undefined when any of them is something else. */
export function everydayCompound(input: string): Everyday[] | undefined {
  const said = input.trim().normalize('NFC')
  if (!said || said.length > 80) return undefined
  const cuts = CUTS.find(([script]) => script.test(said))?.[1]
  const from = (text: string, left: number): Everyday[] | undefined => {
    for (const cut of left > 0 && cuts ? text.matchAll(cuts) : []) {
      if (!cut.index) continue
      const first = everydayAsk(spokenOut(text.slice(0, cut.index)))
      const tail = first ? text.slice(cut.index + cut[0].length) : ''
      const last = tail ? everydayAsk(tail) : undefined
      const rest = last ? [last] : tail ? from(tail, left - 1) : undefined
      if (first && rest) return [first, ...rest]
    }
    return undefined
  }
  return from(said, 3)
}

/** "소리 꺼 소리": a word said again at the end adds nothing. */
function saidOnce(whole: string): Everyday | undefined {
  const again = /^(\S+)\s+(.+)\s+\1$/.exec(whole)
  return byLanguage(whole) ?? (again ? byLanguage(`${again[1]} ${again[2]}`) : undefined)
}

function byLanguage(whole: string): Everyday | undefined {
  const run = (rules: readonly Rule[], text: string): Everyday | undefined => {
    for (const [pattern, make] of rules) {
      const found = pattern.exec(text)
      const asked = found ? make(found, whole.toLowerCase()) : undefined
      if (asked) return asked
    }
    return undefined
  }
  // A point inside a number stays: "1.5배속으로".
  const close = (text: string): string => text.replace(/(\d)\.(\d)/g, '$1\u0000$2').replace(/[\s,.、，·'"“”]+/g, '').replaceAll('\u0000', '.')
  if (/[가-힣]/.test(whole)) {
    const bare = whole.replace(KO_LEAD, '')
    const asked = (text: string): Everyday | undefined => run(KOREAN, close(text).toLowerCase())
    // "이 영상 전체 화면으로": what is meant is what is there, said or not.
    const [ended, there] = [bare.replace(KO_TAIL, ''), bare.replace(/^(?:지금\s+)?(?:이거|이)\s+(?=\S)/, '')]
    return asked(bare) ?? (ended !== bare ? asked(ended) : undefined) ?? (there !== bare ? asked(there) : undefined)
  }
  if (/[\u3040-\u30ff]/.test(whole)) return run(JAPANESE, close(whole.replace(JA_LEAD, '').replace(/1番(?=[上下])/g, '一番')))
  if (/[\u0900-\u097f]/.test(whole)) return run(HINDI, whole.replace(/[,।]+/g, ' ').replace(/\s+/g, ' ').trim())
  // "it", "he" and "she" are one sound: "把他压缩一下". And a folder has another name in Taiwan.
  if (/[\u4e00-\u9fff]/.test(whole)) return run(CHINESE, close(whole.replace(ZH_LEAD, '').replace(/(?<=[把将给幫帮])[他她牠]/g, '它').replaceAll('资料夹', '文件夹'))) ?? run(JAPANESE, close(whole))
  return englishAsk(whole)
}

/** The words the rules of a language are made of, for a sentence that was heard a little differently (sounds-like.ts). */
export function koreanWords(): string[] {
  const own = KOREAN.flatMap(([rule]) => rule.source.split(KO_END)[0]!.replaceAll(KO_SOFT, ' ').match(/[가-힣]+/g) ?? [])
  return [...new Set([...own, ...(KO_SOFT.match(/[가-힣]+/g) ?? []), ...KO_ENDED])]
}
/** How such a sentence ends, as far as it is heard as something else: "전체 화면으로 애주워". */
const KO_ENDED = ['해', '해줘', '줘', '봐', '해봐', '놔', '해놔', '주세요', '해주세요', '줄래', '봐줘']
export const hindiWords = (): string[] => [...new Set(HINDI.flatMap(([rule]) => rule.source.match(/[\u0900-\u097f]+/g) ?? []))]

const EN_PLACE = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth']
/** The English rules by themselves. */
export function englishAsk(sentence: string): Everyday | undefined {
  // A recognizer writes "first" as "1st".
  const whole = sentence.trim().toLowerCase().replace(/’/g, "'").replace(/[.!?…]+$/g, '').replace(/\b(?:1st|2nd|3rd|[4-8]th)\b/g, (one) => EN_PLACE[Number(one[0]) - 1]!)
  const text = whole.replace(EN_LEAD, '').replace(EN_TAIL, '').replace(EN_MUCH, ' ').replace(/\s+/g, ' ').trim()
  for (const [pattern, make] of ENGLISH) {
    const found = pattern.exec(text)
    const asked = found ? make(found, whole) : undefined
    if (asked) return asked
  }
  return undefined
}
