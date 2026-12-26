import { lookupTable } from '@shared/lookup-table'
import type { ScreenElement } from './element-table'
import { asksToBeShown } from './local-commands'
import { pressRequest } from './press-by-name'
import { oneClickRequest } from './quick-pick'
import { maybeTwoThings } from './request-parts'
import { accounted, contentWords, goesAgainst, plain } from './said-words'
import { sameUnit, units } from './ui-words'

/**
 * Word pick: the one listed control a short spoken request names, found by its words, with no model at all.
 * Freefall's and open-skydive's Live resolvers match a target's words against the accessibility table before
 * they ask a decider or a grounder (`live/resolve.py` `match_ax`); this does the same for a whole request
 * ("switch to the light theme", "set action pacing to fast", "open the safety settings"). It answers only
 * when exactly one control fits and every word of its label was said, so a near miss goes to the model.
 * Subscription brains take 2-3 s a step (TASK-51); this takes well under a millisecond.
 */

// "show the safety settings" may mean point it out; teaching stays with the model too.
const SHOW_WORD = /\bshow\b|보여|見せ|显示|顯示|दिखा/i

/** A short one-click request word pick may answer: not "show me", not a lesson, nothing to type or send. */
export function wordPickRequest(text: string): boolean {
  return oneClickRequest(text) && !SHOW_WORD.test(text) && !asksToBeShown(text)
}

export type ToggleIntent = 'on' | 'off'

export interface WordPick<T extends ScreenElement = ScreenElement> {
  element: T
  /** A toggle already in the state asked for ("turn off X" when X is off): nothing to click. */
  already?: boolean
}

// Words that say what to do, not which control.
const VERBS = new Set([
  'click', 'tap', 'press', 'hit', 'open', 'go', 'select', 'choose', 'pick', 'switch', 'set', 'change', 'make',
  'turn', 'toggle', 'enable', 'disable', 'check', 'uncheck', 'activate', 'deactivate', 'use', 'navigate', 'jump',
  'on', 'off'
])
// Words that carry no name. "in", "out" and "up" are not here: "Sign in" is not "Sign out" or "Sign up".
const FILLERS = new Set([
  'the', 'a', 'an', 'my', 'your', 'this', 'that', 'please', 'to', 'into', 'of', 'at', 'for', 'with', 'from', 'it',
  'its', 'can', 'could', 'would', 'you', 'now', 'just', 'hey', 'and', 'then'
])
// Kinds of thing: they help a label match ("the Safety settings") but cannot name a control alone.
const GENERIC = new Set([
  'button', 'link', 'tab', 'menu', 'item', 'option', 'setting', 'settings', 'section', 'page', 'screen', 'window',
  'panel', 'pane', 'field', 'box', 'icon', 'theme', 'mode', 'toggle', 'switch', 'checkbox', 'radio', 'view', 'list'
])
const TOGGLE_ROLE = /check\s*box|checkbox|switch|toggle|radio/i
// A switch or checkbox is set, not opened: "open Wi-Fi" means the Wi-Fi row, not the Wi-Fi switch beside it.
const ON_OFF_ROLE = /check\s*box|checkbox|switch|toggle/i
const RADIO_ROLE = /radio/i
const OPEN_VERB = /\b(?:open|go|navigate|jump)\b|열어|들어가|開いて|打开|打開/i
// Typing into a field is not one click, and a static text or image does nothing when clicked.
const NOT_CLICKABLE = /text\s*(?:field|area)|search\s*field|combo\s*box|static\s*text|^text$|^image$|^group$|^heading$/i

const ON = /\b(?:turn|switch)\s+(?:\S+\s+){0,5}?on\b|\benable\b|\bactivate\b|(?<!un)\bcheck\b|켜|オンに|开启|開啟|启用|啟用/i
const OFF = /\b(?:turn|switch)\s+(?:\S+\s+){0,5}?off\b|\bdisable\b|\bdeactivate\b|\buncheck\b|꺼|オフに|停用/i

/** "turn off X", "disable X", "X 꺼줘": the state asked for, when the request is about one. */
export function toggleIntent(text: string): ToggleIntent | undefined {
  const off = OFF.test(text)
  const on = ON.test(text)
  if (off === on) return undefined
  return off ? 'off' : 'on'
}

/** Lower-case ASCII words, with a plural "s" taken off (Freefall `words`). */
export function nameWords(text: string): string[] {
  const out: string[] = []
  for (const raw of text.toLowerCase().normalize('NFKD').match(/[a-z0-9]+/g) ?? []) {
    out.push(raw.length > 3 && raw.endsWith('s') && !raw.endsWith('ss') ? raw.slice(0, -1) : raw)
  }
  return out
}

// Korean, Japanese and Chinese words: a Korean Mac names its controls "자동으로 Dock 가리기 및 보기".
const CJK = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const CJK_FILLERS = new Set(['및', '와', '과', '또는', 'の', 'と', '和', '与', '與', '及'])
// What a request says around a name: the verb, its ending, particles, and kinds of thing ("설정", "버튼").
const CJK_NOT_NAME = new RegExp(
  [
    '(?:열어|켜|꺼|눌러|클릭해|바꿔|전환해|선택해|들어가|체크해|해제해|보여)\\s*(?:줘요?|주세요|줄래|봐)?',
    '(?:해줘|해 줘|해주세요|줘요?|주세요)',
    '(?:を|に)?(?:開いて|押して|クリックして|オンにして|オフにして|切り替えて|選択して)(?:ください)?',
    '(?:请|請)?(?:打开|打開|点击|點擊|切换到|切換到|开启|開啟|关闭|關閉|选择|選擇)',
    '(?<=\\S)(?:을|를|으로|로|에서|에|의|은|는|이|가|도)(?=\\s|$)',
    '(?:^|\\s)(?:좀|화면에서|여기서|여기|이|저|그|및|와|과)(?=\\s|$)',
    '설정|버튼|메뉴|탭|항목|스위치|체크박스|設定|ボタン|メニュー|タブ|设置|設置|按钮|按鈕|菜单|選單'
  ].join('|'),
  'g'
)

// A Korean particle stuck to a label word: macOS writes "가리기와 보기", "Dock에서 제안된 앱".
const KOREAN_PARTICLE = /(?:와|과|에서|으로|로|의|을|를|에|은|는|이|가|도)$/

/** Said, with or without the particle stuck to it: "가리기와" is heard in "가리기 보기 꺼줘". */
function heardWord(spoken: string, word: string): boolean {
  if (spoken.includes(word)) return true
  const stem = word.replace(KOREAN_PARTICLE, '')
  return stem !== word && [...stem].length >= 2 && spoken.includes(stem)
}

/** A label as a key for "the same name": letters and digits only ("Wi‑Fi" and "Wi-Fi" alike). */
const sameName = (label: string): string => label.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** A label's own Korean/Japanese/Chinese words ("자동으로", "가리기", "보기"), without "및". */
function cjkWords(label: string): string[] {
  return label
    .normalize('NFC')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && CJK.test(w) && !CJK_FILLERS.has(w))
}

/** What a request names in Korean/Japanese/Chinese, as one run of letters: "다크 모드 켜줘" → "다크모드". */
function cjkName(text: string): string {
  return [...text.normalize('NFC').replace(CJK_NOT_NAME, ' ')].filter((c) => CJK.test(c)).join('')
}

/** "notification" and "notifications", "safe" and "safety"; "playlist" is not "play". */
const sameWord = (a: string, b: string): boolean =>
  a === b || (a.length >= 4 && b.length >= 4 && Math.abs(a.length - b.length) <= 3 && (a.startsWith(b) || b.startsWith(a)))

// "set action pacing to fast", "switch to the light theme": the value after "to" is the control to press.
const TO_VALUE = /\b(?:set|switch|change|make|turn|put)\b.*?\b(?:to|into|as)\s+(.+)$/i

// "the second result", "the last link" (Freefall `match_ax` ordinals): counted in reading order. -1 is the last.
const ORDINAL_WORDS = lookupTable<number>({
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, last: -1
})
const CJK_ORDINAL: ReadonlyArray<[RegExp, number]> = [
  [/첫\s*번째|첫번째|最初の|一番目|1番目|第一(?:个|個|项|項|条|條)?/, 1],
  [/두\s*번째|二番目|2番目|第二(?:个|個|项|項|条|條)?/, 2],
  [/세\s*번째|三番目|3番目|第三(?:个|個|项|項|条|條)?/, 3],
  [/네\s*번째|四番目|4番目|第四(?:个|個|项|項|条|條)?/, 4],
  [/다섯\s*번째|五番目|5番目|第五(?:个|個|项|項|条|條)?/, 5],
  [/마지막|最後の|最后(?:一个|一個)?|最後(?:一个|一個)?/, -1]
]

/** The place in a list `text` asks for ("the second result", "두 번째 결과"), if any. */
export function ordinalIn(text: string): number | undefined {
  for (const word of nameWords(text)) if (word in ORDINAL_WORDS) return ORDINAL_WORDS[word]
  for (const [pattern, place] of CJK_ORDINAL) if (pattern.test(text)) return place
  return undefined
}

// Kinds of control a request can name ("the Search button", "the search field"); roles as the AX helper lists them.
const ROLE_WORDS: ReadonlyArray<[RegExp, RegExp]> = [
  [/^(?:button)$/, /^(?:ax)?(?:button|popupbutton|menubutton)$/i],
  [/^(?:link)$/, /^(?:ax)?link$/i],
  [/^(?:tab)$/, /^(?:ax)?(?:tab|radiobutton)$/i],
  [/^(?:checkbox)$/, /^(?:ax)?checkbox$/i],
  [/^(?:field|box|bar|input|textbox|searchbox)$/, /text\s*field|text\s*area|search\s*field|combo\s*box/i],
  [/^(?:menu)$/, /menu/i]
]
const TEXT_ROLE = /text\s*field|text\s*area|search\s*field|combo\s*box/i

function rolesNamed(words: readonly string[]): RegExp[] {
  const out: RegExp[] = []
  for (const w of words) for (const [word, role] of ROLE_WORDS) if (word.test(w)) out.push(role)
  return out
}

// Reading order on the [0, 1000] grid: rows a few units apart count as one line.
const readingOrder = (a: ScreenElement, b: ScreenElement): number => Math.round(a.y / 8) - Math.round(b.y / 8) || a.x - b.x

/**
 * The one listed control `text` names, or undefined. `names` stand in for the request's words when they came
 * from elsewhere (the on-device model's English names for "고급 설정"). Ties, partial labels, text fields and
 * toggles whose state is unknown are left to the model.
 */
export function wordPick<T extends ScreenElement>(
  text: string,
  elements: readonly T[] | null | undefined,
  options: { names?: readonly string[]; intent?: ToggleIntent } = {}
): WordPick<T> | undefined {
  if (!elements || elements.length === 0) return undefined
  const intent = options.intent ?? toggleIntent(text)
  // "turn off X on Y": on and off both said, so the state asked for is unclear; toggles are left alone.
  const unclearState = !intent && (ON.test(text) || OFF.test(text))
  const phrases = options.names && options.names.length > 0 ? options.names : [text]
  // "두 번째 결과": the place comes from what was said, the name from the on-device model.
  const place = ordinalIn(text)
  for (const phrase of phrases) {
    const picked = place !== undefined && !intent ? pickNth(phrase, elements, ordinalIn(phrase) ?? place) : pickFor(phrase, elements, intent)
    // A greyed-out match is left to the model, which sees it marked (disabled) and can enable it first.
    if (picked?.element.disabled && !picked.already) return undefined
    if (picked && !(unclearState && TOGGLE_ROLE.test(picked.element.role))) return picked
  }
  return undefined
}

function pickFor<T extends ScreenElement>(phrase: string, elements: readonly T[], intent: ToggleIntent | undefined): WordPick<T> | undefined {
  const valueTail = TO_VALUE.exec(phrase)?.[1]
  // Every word heard, verbs too: "Open in New Tab" is named by "click open in new tab".
  const heard = nameWords(valueTail ?? phrase).filter((w) => !FILLERS.has(w))
  const said = heard.filter((w) => !VERBS.has(w))
  // The Korean/Japanese/Chinese part: what was said with spaces taken out, and the name in it.
  const spoken = (valueTail ?? phrase).normalize('NFC').toLowerCase().replace(/\s+/g, '')
  const named = cjkName(valueTail ?? phrase)
  if (said.length === 0 && named.length === 0) return undefined
  const core = said.filter((w) => !GENERIC.has(w))
  const wanted = core.length > 0 ? core : said
  const opening = !intent && OPEN_VERB.test(phrase)
  // "the Search button" next to a Search field: the kind said picks between them, when one of that kind is listed.
  const kinds = rolesNamed(said)
  const ofKind = kinds.length > 0 && elements.some((e) => kinds.some((k) => k.test(e.role)))
  type Scored = { element: T; covered: number; loose: number; size: number }
  const scored: Scored[] = []
  for (const element of elements) {
    // A field is clicked to put the cursor in it only when the request names a field ("click the search field").
    const namedField = ofKind && TEXT_ROLE.test(element.role) && kinds.some((k) => k.test(element.role))
    if (NOT_CLICKABLE.test(element.role) && !namedField) continue
    if (ofKind && !kinds.some((k) => k.test(element.role))) continue
    // "turn off X" means a toggle; a radio cannot be turned off by clicking it; "open X" is not a switch.
    if (intent && !TOGGLE_ROLE.test(element.role)) continue
    if (intent === 'off' && RADIO_ROLE.test(element.role)) continue
    if (opening && ON_OFF_ROLE.test(element.role)) continue
    const label = nameWords(element.label).filter((w) => !FILLERS.has(w))
    const local = cjkWords(element.label)
    // Korean labels run longer ("Dock에서 제안된 앱 및 최근 앱 보기"): a few more words, every one still heard.
    if (label.length + local.length === 0 || label.length + local.length > (local.length > 0 ? 8 : 6)) continue
    // Every word of the label was said: "Keep focus in Freedive" for "turn off keep focus in Freedive", and
    // "가리기" too for "자동으로 Dock 가리기 및 보기" ("Dock 확대 켜줘" must not reach it through "Dock" alone).
    if (!label.every((w) => heard.some((s) => sameWord(s, w)))) continue
    if (!local.every((w) => heardWord(spoken, w))) continue
    // Most of what was said must be in the label, in each script that was used.
    const asciiCovered = wanted.length > 0 ? wanted.filter((w) => label.some((l) => sameWord(l, w))).length / wanted.length : undefined
    const localCovered = named.length > 0 ? Math.min(1, local.join('').length / named.length) : undefined
    if (asciiCovered === undefined && localCovered === undefined) continue
    // A value after "to" must be the whole label.
    const least = valueTail ? 1 : 0.5
    if ((asciiCovered !== undefined && asciiCovered < least) || (localCovered !== undefined && localCovered < least)) continue
    const covered = Math.min(asciiCovered ?? 1, localCovered ?? 1)
    // Words heard only once their particle is dropped: "스테이지 매니저" is said exactly, "매니저에서" only nearly.
    const loose = local.filter((w) => !spoken.includes(w)).length
    scored.push({ element, covered, loose, size: label.length + local.length })
  }
  if (scored.length === 0) return undefined
  scored.sort((a, b) => b.covered - a.covered || a.loose - b.loose || b.size - a.size)
  const best = scored[0]!
  const rivals = scored.filter((s) => s !== best && s.covered === best.covered && s.loose === best.loose && s.size === best.size)
  // Two controls fit as well (two "Details…" buttons, "Junk" twice): the model looks at the screen.
  if (rivals.length > 0) return undefined
  if (intent) {
    // A toggle of unknown state might be turned the wrong way.
    if (best.element.on === undefined) return undefined
    // "Wi‑Fi 꺼줘" where Wi‑Fi is also a sidebar row: on a real Mac (macOS 26) the Wi‑Fi and Bluetooth panes' own
    // power toggle is a switch named like the row, but Control Center's "Wi‑Fi" checkbox only shows it in the
    // menu bar. A checkbox named like another kind of control may not be the thing itself: the model looks.
    const name = sameName(best.element.label)
    const checkbox = !/switch|toggle/i.test(best.element.role)
    if (checkbox && elements.some((e) => e !== best.element && !TOGGLE_ROLE.test(e.role) && sameName(e.label) === name)) return undefined
    if (best.element.on === (intent === 'on')) return { element: best.element, already: true }
  }
  return { element: best.element }
}

/**
 * "the second result", "the last link": among the controls the words fit, those of the most common kind, counted
 * in reading order (Freefall `match_ax`). With only a kind ("the first link") every listed control of it counts.
 */
function pickNth<T extends ScreenElement>(phrase: string, elements: readonly T[], place: number): WordPick<T> | undefined {
  const said = nameWords(phrase).filter((w) => !FILLERS.has(w) && !VERBS.has(w) && !(w in ORDINAL_WORDS))
  const kinds = rolesNamed(said)
  const content = said.filter((w) => !GENERIC.has(w) && !ROLE_WORDS.some(([word]) => word.test(w)))
  if (content.length === 0 && kinds.length === 0) return undefined
  const fits = elements.filter((element) => {
    if (NOT_CLICKABLE.test(element.role) && !(TEXT_ROLE.test(element.role) && kinds.some((k) => k.test(element.role)))) return false
    if (kinds.length > 0 && !kinds.some((k) => k.test(element.role))) return false
    if (content.length === 0) return true
    const label = nameWords(element.label)
    return content.filter((w) => label.some((l) => sameWord(l, w))).length / content.length >= 0.5
  })
  if (fits.length === 0) return undefined
  const counts = new Map<string, number>()
  for (const element of fits) counts.set(element.role, (counts.get(element.role) ?? 0) + 1)
  const role = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]![0]
  const row = fits.filter((element) => element.role === role).sort(readingOrder)
  const index = place === -1 ? row.length - 1 : place - 1
  // "the third result" with two listed: not on screen, the model scrolls or asks.
  const element = row[index]
  return element ? { element } : undefined
}

// "고급 설정 열어줘", "ダークモードをオンにして", "打开高级设置": the name part of a request said in another language.
const NAMED = [
  /^(.+?)\s*(?:을|를|으로|로)?\s*(?:열어|들어가|선택해|켜|꺼|눌러|클릭해|바꿔|전환해)\s*(?:줘요?|주세요|봐)?[.!]?$/,
  /^(.+?)\s*(?:を|に)?\s*(?:開いて|押して|クリックして|オンにして|オフにして|切り替えて|選択して)(?:ください)?[。!]?$/,
  /^(?:请|請)?(?:打开|打開|点击|點擊|切换到|切換到|开启|開啟|关闭|關閉|选择|選擇)\s*(.+?)[。!]?$/
]
const WHERE = /^(?:(?:화면|여기|위|아래|오른쪽|왼쪽|상단|하단)\s*(?:에서|에|의)?\s+|(?:이|저|그)\s+)+/
const ORDINAL_PREFIX = /^(?:(?:첫|두|세|네|다섯)\s*번째|마지막|最初の|最後の|[一二三四五1-5]番目の?|第[一二三四五](?:个|個|项|項|条|條)?|最后(?:一个|一個)?|最後(?:一个|一個)?)\s*(?:의\s*)?/

/** The control's name in a non-English request, to ask the on-device model for its English label. */
export function requestedName(text: string): string | undefined {
  const said = text.trim()
  if (/[a-z]/i.test(said) || /\d/.test(said)) return undefined
  for (const pattern of NAMED) {
    const name = pattern.exec(said)?.[1]?.replace(WHERE, '').replace(ORDINAL_PREFIX, '').trim()
    // A description ("지운 메모 있는 데", "글자 넣는 도구") came back as the wrong control as often as the right one (12-22).
    if (name && name.length <= 40 && name.split(/\s+/).length <= 2) return name
  }
  return undefined
}

// What one click can do besides opening: every other word still has to name the control, so this may be wide.
const DOES = /(줄여|줄이|키워|늘려|높여|낮춰|숨겨|가려|적용|저장|취소|닫아|정렬|재생|멈춰|넘겨|돌아가|새로고침|\b(?:use|hide|reduce|increase|play|pause|mute|unmute|save|cancel|close|sort|apply|skip|refresh|reload|go back|make it)\b)/i

/** A short request that one listed control may do by its meaning: the word pick's own, and "줄여줘", "use the …". */
export function meaningRequest(text: string): boolean {
  if (wordPickRequest(text)) return true
  return DOES.test(text) && oneClickRequest(`${text} click`) && !SHOW_WORD.test(text) && !asksToBeShown(text)
}

/**
 * The one listed control a request names, by its words or by their meaning, with no model. `names` are the on-device
 * model's English names for it: used only when they do not go against what was said.
 */
export function pickControl<T extends ScreenElement>(
  text: string,
  elements: readonly T[] | null | undefined,
  options: { names?: readonly string[] } = {}
): WordPick<T> | undefined {
  const picked = pickSaid(text, elements, options)
  if (picked) return picked
  // "디스플레이 쪽으로 들어가 줘": the same without what is said around the name.
  const plain = pressRequest(text)?.plain
  return plain && plain !== text ? pickSaid(plain, elements, options) : undefined
}

function pickSaid<T extends ScreenElement>(
  text: string,
  elements: readonly T[] | null | undefined,
  options: { names?: readonly string[] }
): WordPick<T> | undefined {
  // "소리 설정 열고 디스플레이 열어줘" is two presses: the last one alone matched well enough to be taken for all of it.
  if (maybeTwoThings(text)) return options.names || !meaningRequest(text) ? undefined : meaningPick(text, elements)
  if (options.names) {
    const named = wordPickRequest(text) ? wordPick(text, elements, options) : undefined
    return named && !contradicts(text, named.element.label) ? named : undefined
  }
  const worded = wordPickRequest(text) ? wordPick(text, elements) : undefined
  const picked = worded && !leavesOut(text, worded.element.label) ? worded : meaningRequest(text) ? meaningPick(text, elements) : undefined
  return picked && !(picked.already === undefined && takesBack(text, picked.element)) ? picked : undefined
}

/**
 * A word was said that the label does not have, in letters or in meaning: "휴지통 비우기" is not 휴지통, "매일 반복" is not
 * 반복, "Extra Large Text" is not Larger Text (12-22: 6 of 72 requests nothing on screen fits were pressed so).
 */
function leavesOut(text: string, label: string): boolean {
  if (ordinalIn(text) !== undefined) return false
  const value = TO_VALUE.exec(text)?.[1] ?? text
  const shown = units(label)
  const words = contentWords(label)
  const run = plain(label).replace(/\s+/g, '')
  return units(value).some(
    (unit) => !unit.describes && !KIND_ONLY.test(unit.word) && !shown.some((other) => sameUnit(unit, other)) && !accounted(unit.word, words, run)
  )
}

/** "음소거 해제" with only 음소거 listed, "장바구니 열어줘" with only "Add to Cart": the other way, or another thing done to it. */
export function takesBack(text: string, element: ScreenElement): boolean {
  if (TOGGLE_ROLE.test(element.role)) return false
  if (WRITES.test(text) && !WRITES.test(element.label)) return true
  return goesAgainst(text, element.label) || (OPEN_VERB.test(text) && DOES_TO.test(element.label) && !DOES_TO.test(text))
}
// "리뷰 쓰기" is not the list of reviews.
const WRITES = /쓰기|작성|글쓰|편집|추가|만들|새로|새\s|\b(?:write|compose|new|add|create|edit)\b/i
const DOES_TO = /^(?:add|remove|delete|clear|empty|edit|new|create)\b|(?:추가|제거|삭제|비우기|편집|만들기)$/i

const KIND_ONLY = /^(?:folder|file|document|photo|picture|image|video|message|mail|email|chat|song|event|note|app|폴더|파일|문서|사진|영상|메시지|메일|채팅|노래|곡|일정|메모|앱)s?$/

/**
 * The one listed control the request means, in whatever words or language: "소리 설정 열어줘" with "사운드" listed,
 * "밝은 테마로 바꿔줘" with "Light". Every word said has to be accounted for by the label, so "글자 크기 크게" finds nothing
 * on a screen that only lists "Dock 크기", and what is not on screen is left to the model. `names` stand in for the
 * request's words when the on-device model wrote them.
 */
export function meaningPick<T extends ScreenElement>(
  text: string,
  elements: readonly T[] | null | undefined,
  options: { names?: readonly string[] } = {}
): WordPick<T> | undefined {
  if (!elements || elements.length === 0 || ordinalIn(text) !== undefined) return undefined
  const intent = toggleIntent(text)
  if (!intent && (ON.test(text) || OFF.test(text))) return undefined
  const opening = !intent && OPEN_VERB.test(text)
  const labels = elements.map((element) => ({ element, shown: units(element.label) }))
  for (const phrase of options.names ?? [text]) {
    const all = units(phrase)
    const named = all.filter((unit) => !unit.describes)
    // "the dark theme" is Dark; "테마" alone is still a name.
    const said = named.length > 0 && !labels.some(({ shown }) => all.every((unit) => shown.some((other) => sameUnit(unit, other)))) ? named : all
    if (said.length === 0) continue
    // "소리 꺼줘" is one name for Mute; the "off" in it is not a state to set.
    const wholeName = said.length === 1 && /[꺼끄켜]$/.test(said[0]!.word)
    const fits = labels.filter(({ element, shown }) => {
      if (shown.length === 0 || NOT_CLICKABLE.test(element.role)) return false
      if (intent && !wholeName && !TOGGLE_ROLE.test(element.role)) return false
      if (intent === 'off' && !wholeName && RADIO_ROLE.test(element.role)) return false
      if (opening && ON_OFF_ROLE.test(element.role)) return false
      return said.every((unit) => shown.some((other) => sameUnit(unit, other)) || (KIND_ONLY.test(unit.word) && said.length > 1))
    })
    const exact = fits.filter(({ shown }) => shown.every((unit) => said.some((other) => sameUnit(unit, other))))
    // Part of a longer label counts only when it is most of it: "team" is not "Team lunch on Friday".
    const near = fits.filter(
      ({ shown }) => shown.filter((unit) => said.some((other) => sameUnit(unit, other))).length * 2 >= shown.length && !said.some((unit) => KIND_ONLY.test(unit.word) && !shown.some((other) => sameUnit(unit, other)))
    )
    const pool = exact.length > 0 ? exact : near
    if (pool.length !== 1) continue
    const { element } = pool[0]!
    if (element.disabled) return undefined
    if (intent && !wholeName) {
      if (element.on === undefined) return undefined
      if (element.on === (intent === 'on')) return { element, already: true }
    }
    return { element }
  }
  return undefined
}

/**
 * A word of the request has a known meaning and `label` shares none of its words: the name the on-device model gave is
 * wrong ("보낸 편지함" came back as Inbox, "재생목록 만들기" as Play).
 */
export function contradicts(text: string, label: string): boolean {
  const said = units(text)
  const shown = units(label)
  return said.some((unit) => unit.means) && !said.some((unit) => shown.some((other) => sameUnit(unit, other)))
}
