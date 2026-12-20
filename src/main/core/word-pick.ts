import type { ScreenElement } from './element-table'
import { asksToBeShown } from './local-commands'
import { oneClickRequest } from './quick-pick'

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

const sameWord = (a: string, b: string): boolean => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)))

// "set action pacing to fast", "switch to the light theme": the value after "to" is the control to press.
const TO_VALUE = /\b(?:set|switch|change|make|turn|put)\b.*?\b(?:to|into|as)\s+(.+)$/i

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
  for (const phrase of phrases) {
    const picked = pickFor(phrase, elements, intent)
    if (picked && !(unclearState && TOGGLE_ROLE.test(picked.element.role))) return picked
  }
  return undefined
}

function pickFor<T extends ScreenElement>(phrase: string, elements: readonly T[], intent: ToggleIntent | undefined): WordPick<T> | undefined {
  const valueTail = TO_VALUE.exec(phrase)?.[1]
  // Every word heard, verbs too: "Open in New Tab" is named by "click open in new tab".
  const heard = nameWords(valueTail ?? phrase).filter((w) => !FILLERS.has(w))
  const said = heard.filter((w) => !VERBS.has(w))
  if (said.length === 0) return undefined
  const core = said.filter((w) => !GENERIC.has(w))
  const wanted = core.length > 0 ? core : said
  const opening = !intent && OPEN_VERB.test(phrase)
  type Scored = { element: T; covered: number; size: number }
  const scored: Scored[] = []
  for (const element of elements) {
    if (NOT_CLICKABLE.test(element.role)) continue
    // "turn off X" means a toggle; a radio cannot be turned off by clicking it; "open X" is not a switch.
    if (intent && !TOGGLE_ROLE.test(element.role)) continue
    if (intent === 'off' && RADIO_ROLE.test(element.role)) continue
    if (opening && ON_OFF_ROLE.test(element.role)) continue
    const label = nameWords(element.label).filter((w) => !FILLERS.has(w))
    if (label.length === 0 || label.length > 6) continue
    // Every word of the label was said: "Keep focus in Freedive" for "turn off keep focus in Freedive".
    if (!label.every((w) => heard.some((s) => sameWord(s, w)))) continue
    const covered = wanted.filter((w) => label.some((l) => sameWord(l, w))).length / wanted.length
    // A value after "to" must be the whole label; otherwise most of what was said must be in it.
    if (valueTail ? covered < 1 : covered < 0.5) continue
    scored.push({ element, covered, size: label.length })
  }
  if (scored.length === 0) return undefined
  scored.sort((a, b) => b.covered - a.covered || b.size - a.size)
  const best = scored[0]!
  const rivals = scored.filter((s) => s !== best && s.covered === best.covered && s.size === best.size)
  // Two controls fit as well (two "Details…" buttons, "Junk" twice): the model looks at the screen.
  if (rivals.length > 0) return undefined
  if (intent) {
    // A toggle of unknown state might be turned the wrong way.
    if (best.element.on === undefined) return undefined
    if (best.element.on === (intent === 'on')) return { element: best.element, already: true }
  }
  return { element: best.element }
}

// "고급 설정 열어줘", "ダークモードをオンにして", "打开高级设置": the name part of a request said in another language.
const NAMED = [
  /^(.+?)\s*(?:을|를|으로|로)?\s*(?:열어|들어가|선택해|켜|꺼|눌러|클릭해|바꿔|전환해)\s*(?:줘요?|주세요|봐)?[.!]?$/,
  /^(.+?)\s*(?:を|に)?\s*(?:開いて|押して|クリックして|オンにして|オフにして|切り替えて|選択して)(?:ください)?[。!]?$/,
  /^(?:请|請)?(?:打开|打開|点击|點擊|切换到|切換到|开启|開啟|关闭|關閉|选择|選擇)\s*(.+?)[。!]?$/
]
const WHERE = /^(?:(?:화면|여기|위|아래|오른쪽|왼쪽|상단|하단)\s*(?:에서|에|의)?\s+|(?:이|저|그)\s+)+/

/** The control's name in a non-English request, to ask the on-device model for its English label. */
export function requestedName(text: string): string | undefined {
  const said = text.trim()
  if (/[a-z]/i.test(said) || /\d/.test(said)) return undefined
  for (const pattern of NAMED) {
    const name = pattern.exec(said)?.[1]?.replace(WHERE, '').trim()
    if (name && name.length <= 40 && name.split(/\s+/).length <= 4) return name
  }
  return undefined
}
