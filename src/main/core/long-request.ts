import type { Action } from '@shared/actions'
import { asksToKnow } from './done-check'
import { asksToClose } from './everyday-steps'
import { spokenNames } from './known-names'
import { maybeTwoThings } from './request-parts'
import { parseKeyCombo } from './risk'

/**
 * Requests that take several steps, often in more than one app ("enter the bill that came by mail in the ledger, then put the
 * mail away"). Two-app bench 2026-12-23: a brain that did 11 of 11 short requests did none of 3 long ones. It closed the mail
 * window to get at the app behind it, and wrote done with the form half filled or the reply unsent. So: it is told which apps
 * the request names, it keeps its own list of what is left (`left`; Freefall has `task add`/`task done`, NOCA steps end with
 * state and facts), and a done is held once while something the request names was not touched.
 */

export interface RequestShape {
  /** Apps of this computer that it names. */
  apps: readonly string[]
  /** Apps that were in front earlier during the request: the way back to the mail it began with. */
  used?: readonly string[]
  /** The buttons last seen in each of those, by app name. */
  buttons?: ReadonlyMap<string, readonly string[]>
  /** It asks for the most or least of something, to be picked rather than told. */
  compares?: boolean
  /** It takes several steps in all likelihood: the brain writes down what is left after each reply. */
  parts: boolean
  /** Surely so (another app is named, or it says "as the mail says"): a done without that list is asked about once. */
  long: boolean
}

/**
 * The buttons of a window that are worth knowing once another app is in front: with "보관" known, "back to the mail and
 * archive it" is one reply instead of two (Claude Sonnet, 1.5-2.5 s each time, 2026-12-23). Those the request speaks of first.
 */
export function buttonsToKnow(request: string, controls: ReadonlyArray<{ role: string; label: string }>): string[] {
  const said = flat(request)
  const names = [...new Set(controls.filter((one) => /button$/i.test(one.role) && one.label.trim().length > 1 && one.label.length <= 24).map((one) => one.label.trim()))]
  const spoken = names.filter((name) => said.includes(flat(name)))
  return [...spoken, ...names.filter((name) => !spoken.includes(name))].slice(0, 10)
}

/**
 * Whether an app that came back still shows what it showed when it was left. Its button is pressed in the same reply,
 * before the brain sees the window again, so another view (more than a quarter of the names gone) has to be looked at first.
 */
export function asItWasLeft(left: readonly string[], now: ReadonlyArray<{ label: string }>): boolean {
  const there = new Set(now.map((one) => one.label))
  return left.filter((label) => !there.has(label)).length * 4 <= left.length
}

export const SHORT_REQUEST: RequestShape = { apps: [], parts: false, long: false }

const flat = (text: string): string => text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Names of apps that are ordinary words first.
const EVERYDAY =
  /^(?:mail|email|notes?|music|home|calendar|photos?|messages?|reminders?|contacts?|maps?|books?|news|stocks?|weather|clock|preview|shortcuts?|numbers|pages|tips|tv|games?|journal|passwords?|phone|terminal|word|teams|line|arc|things|bear|signal|craft|linear|cursor|automator|dictionary|chess|stickies|podcasts|image capture|font book|메일|메모|메모장|음악|사진|달력|캘린더|미리\s?알림|지도|메시지|시계|날씨|설정|시스템\s?설정|미리\s?보기|커서|터미널|단축어|メール|メモ|カレンダー|リマインダー|终端|日历|日曆)$/i
const PARTICLE = '(?=$|[\\s"\'”’」』,.!?)]|앱|에|의|을|를|은|는|이|가|으?로|와|과|랑|도|만|부터|까지|하고|アプリ|に|の|で|を|から|へ|应用|里|中)'
// "메모에 적어줘", but not "메일에 적힌 대로": there the word is the thing, not the app.
const AS_PLACE = '\\s?(?:앱|アプリ|应用|應用)|에\\s+(?!적힌|적혀|있|온\\s|나온|나와|쓰인|써진|보이|들어온|들어와|저장된|담긴)'

/** An ordinary word that is not said as an app's name is left alone: a hint about Mail misleads in Gmail. */
function saysApp(said: string, name: string): boolean {
  const own = flat(name)
  if (own.length < 2 || (/^[a-z0-9]+$/.test(own) && own.length < 3)) return false
  const words = own.split(' ').map(escape).join('\\s?')
  const latin = /[a-z0-9]$/.test(own)
  const at = new RegExp(`(?:^|[\\s"'“‘「『(])${words}${latin ? '(?![a-z0-9])' : PARTICLE}`, 'u')
  if (!at.test(said)) return false
  if (!EVERYDAY.test(own)) return true
  const asApp = latin
    ? new RegExp(`\\b(?:in|into|open|using|switch to|launch)\\s+(?:the\\s+)?${words}(?!\\s+(?:of|about|from|i|that|you)\\b)(?![a-z0-9])|${words}\\s?(?:app\\b|앱)`, 'u')
    : new RegExp(`${words}(?:${AS_PLACE})`, 'u')
  return asApp.test(said)
}

/** The apps of this Mac that the request names. Only their names ever leave the list: the others are nobody's business. */
export function namedApps(text: string, installed: ReadonlyArray<{ name: string }>): string[] {
  const said = flat(text)
  const found = new Map<string, string>()
  for (const { name } of installed) {
    if (!/^freedive$/i.test(name) && [name, ...spokenNames(name)].some((one) => saysApp(said, one))) found.set(flat(name), name)
  }
  // "Visual Studio Code" names no "Visual Studio" as well.
  return [...found].filter(([own]) => ![...found.keys()].some((other) => other !== own && other.includes(own))).map(([, name]) => name).slice(0, 4)
}

// The steps are written somewhere, to be read first.
const AS_WRITTEN =
  /(?:적힌|적혀\s?있는|쓰인|써\s?있는|나온|나와\s?있는|말한|시킨|요청한)\s*(?:대로|거|것|내용)|\b(?:as|like|what)\s+(?:the|this|that|her|his|their|my)\s+[\w\s]{2,30}\s+(?:says?|said|asks?|asked|lists?|describes?)\b|\b(?:according to|based on|from the (?:e-?mail|mail|message|invoice))\b|の(?:とおり|通り)に?|书面|按照|根据/iu
// "연습 장부 열어 줘", "switch to Slack": over with one step.
const OPENS_ONLY = /^(?:please\s+)?(?:open|launch|start|switch to|go to|show)?\s*(?:the\s+)?(?:app|앱)?\s*(?:을|를|으?로|좀)?\s*(?:열어|켜|띄워|실행해|실행|가|이동해|전환해|開いて|打开)?\s*(?:줘|주세요|줄래|줘요|ください|please|app)?\s*[.!]?$/iu

export function requestShape(text: string, installed: ReadonlyArray<{ name: string }>): RequestShape {
  const apps = namedApps(text, installed)
  let rest = flat(text)
  for (const app of apps) for (const name of [app, ...spokenNames(app)]) rest = rest.replace(new RegExp(flat(name).split(' ').map(escape).join('\\s?'), 'gu'), ' ')
  if (apps.length > 0 && OPENS_ONLY.test(rest.replace(/\s+/g, ' ').trim())) return { apps, parts: false, long: false }
  const written = AS_WRITTEN.test(text)
  const several = maybeTwoThings(text)
  return { apps, parts: apps.length > 0 || written || several, long: written || (apps.length > 0 && several) || apps.length > 1 }
}

export const sameApp = (a: string | undefined, b: string): boolean => {
  if (!a) return false
  const one = flat(a), two = flat(b)
  return one === two || one.replace(/\s/g, '') === two.replace(/\s/g, '') || spokenNames(b).some((name) => flat(name) === one)
}

const NOTHING_LEFT = /^(?:""|''|-+|—|none|nothing(?: left| more)?|no|n\/a|all done|done|complete[d]?|없음|없어요?|없습니다|남은\s?(?:것|거|일)\s?(?:이\s?)?없\S*|완료|모두\s?완료|なし|無し|ありません|完了|无|無|没有|कुछ नहीं)\s*[.!。]?$/i

// "각 폴더 안의 파일이 맞는지 확인하기": MiniMax had sorted the files in 20 s and went on opening folders for 40 more (TASK-72).
const ONLY_CHECKS =
  /^.{0,80}(?:확인|점검|검토|검증)(?:\s?(?:하기|할 것|만))?[.。]?$|^(?:just |only )?(?:verify|check|double-?check|confirm|review|make sure)\b.{0,80}$|^.{0,60}(?:確認|チェック)(?:する(?:こと)?)?[.。]?$|^(?:确认|确定|检查|核对|驗證|验证).{0,60}$/i
/** What the check is about: "저장됐는지", "that the note was saved". */
const WHETHER = /^.*(?:(?:는지|은지|인지)(?=\s|$)|ているか|たか|どうか)|\b(?:that|whether|if)\b.*$|是否.*$/i
const DOES_MORE =
  /저장|입력|적[기어고]|쓰[기고]|옮|이동|보내|전송|만들|생성|누르|눌러|클릭|열[기어고]|선택|고르|추가|삭제|바꾸|변경|수정|정리|하고|[한 ]뒤|\s후|\b(?:save|write|type|enter|fill|move|send|make (?!sure)|create|press|click|open|select|add|delete|change|edit|and|then|after)\b|保存|入力|移|送|作成|押|打开|输入|发送|选择|然后/i
/** The person asked for a check, or for what it would show. */
const WANTS_A_LOOK = /확인|점검|검토|검증|살펴|봐\s?줘|읽어|찾아|구해|계산|비교|\b(?:check|verify|confirm|review|read|find|compare|calculate|look|see)\b|確認|確かめ|調べ|読|検|检查|确认|核对|读|找|算/i

/** "… 릴리스 목록 보여 줘": then "릴리스 목록 확인" is that very thing and no check of it (gemma4:31b was done one page early, 2026-12-23). */
const ASKED_TO_SEE = /보여|띄워|열어|펼쳐|들어가|가\s?(?:줘|주세요|자)|\b(?:show|open|display|bring up|go to)\b|見せ|開[いけ]|表示|显示|顯示|打开|打開/i
const showsIt = (line: string, request: string): boolean => {
  if (!ASKED_TO_SEE.test(request) || WHETHER.test(line)) return false
  const said = request.toLowerCase()
  return line.toLowerCase().split(/[\s,]+/).some((word) => word.length >= 2 && !ONLY_CHECKS.test(word) && !/^(?:결과|화면|페이지|the|and|result|page|screen)$/.test(word) && said.includes(word.replace(/(?:을|를|이|가|은|는|의)$/, '')))
}

/**
 * What the brain says is still to do, or '' when it says that nothing is; undefined when it said nothing about it.
 * With the request: a check of its own that nobody asked for is nothing left either.
 */
export function leftToDo(left: string | undefined, request?: string): string | undefined {
  if (left === undefined) return undefined
  const line = left.replace(/\s+/g, ' ').trim()
  const onlyChecks = request !== undefined && !WANTS_A_LOOK.test(request) && !asksToKnow(request) && ONLY_CHECKS.test(line) && !DOES_MORE.test(line.replace(WHETHER, '')) && !showsIt(line, request)
  return line === '' || onlyChecks || NOTHING_LEFT.test(line) ? '' : line.slice(0, 300)
}

/** Keys that close a window or quit an app. */
const CLOSING = /^(?:q|w|f4)$/

/**
 * A window about to be closed, or an app quit, in a long request that says nothing of it: to a brain it is a way to get at
 * the window behind (gpt-6-luna pressed ⌘W in the mail to reach the orders, 2026-12-23).
 */
export function closesUnasked(request: string, shape: RequestShape, action: Action): boolean {
  if (!shape.parts || action.type !== 'key' || asksToClose(request)) return false
  const combo = parseKeyCombo(action.keys)
  return combo.hasModifier && CLOSING.test(combo.key)
}

const SAVES = /^(?:save|apply|update|submit|confirm|create|add|register|저장|적용|업데이트|제출|등록|추가|만들기|생성|保存|適用|更新|登録|追加|提交|应用|添加|创建)(?![\p{L}\p{N}])/iu
const SENDS = /^(?:send|post|publish|share|보내기|전송|발송|게시|送信|发送|發送)(?![\p{L}\p{N}])/iu
const ASKED_TO_SEND = /\b(?:send|sent|reply|respond|answer|tell|post|publish|share)\b|보내|답장|회신|전송|알려|게시|送|返信|发|回复/i

/**
 * The last thing done was to fill in a field or choose from a menu, and the button that makes it count is there, not pressed:
 * its name. A Send button counts only when something was to be sent.
 */
export function notKept(request: string, last: Action | undefined, picked: boolean, buttons: readonly string[]): string | undefined {
  const toSend = (): string | undefined => (ASKED_TO_SEND.test(request) ? buttons.find((name) => SENDS.test(name.trim())) : undefined)
  // Return sends in a chat and starts a new line in a letter: a Send button that can still be pressed says which it was.
  if (last?.type === 'type' && endsWithReturn(last)) return toSend()
  if (last?.type !== 'type' && !picked) return undefined
  return buttons.find((name) => SAVES.test(name.trim())) ?? toSend()
}

const endsWithReturn = (action: Extract<Action, { type: 'type' }>): boolean => action.submit === true || /[\r\n]$/.test(action.text)

/** A button that was on screen and is called what the request says to do ("답장 보내 줘", "then archive the mail"), never pressed. */
export function notUsed(request: string, seen: Iterable<string>, pressed: readonly string[]): string | undefined {
  const said = flat(request)
  const did = new Set(pressed.map(flat))
  for (const name of new Set(seen)) {
    const own = flat(name)
    if (own.length < 2 || own.length > 24 || did.has(own) || !/\p{L}/u.test(own)) continue
    const words = own.split(' ').map(escape).join('\\s?')
    const asked = /[a-z]$/.test(own)
      ? new RegExp(`(?:^|[,;.]|\\b(?:and|then|please|to))\\s*(?:then\\s+|also\\s+|please\\s+)?${words}\\s+(?!and\\b|or\\b)\\S`, 'u')
      : new RegExp(`(?:^|[\\s"'“‘])${words}(?:을|를|도|만|も|を)?\\s?(?:해|하(?:고|여|면|자|기)|한|할|보내|눌러|누르|して|する)`, 'u')
    if (asked.test(said)) return name
  }
  return undefined
}

export interface OpenParts {
  request: string
  shape: RequestShape
  /** `leftToDo` of this reply. */
  left: string | undefined
  /** How often a done was held because of what it said is left. */
  toldLeft: number
  /** The other reasons it was held for: each counts once, the second done is the brain's considered answer. */
  asked: ReadonlySet<string>
  /** Apps that were in front during the request. */
  fronts: Iterable<string>
  /** Buttons that were on screen during the request, and those there now. */
  seen: Iterable<string>
  buttons: readonly string[]
  /** What was done for it, in order, and whether the last of that chose something (a menu item, a switch). */
  acts: readonly Action[]
  picked: boolean
}

export type OpenPart = { why: 'left' | 'app' | 'kept' | 'button' | 'unsaid'; what: string }

const TOLD_LEFT_MAX = 3
const SEARCHES = /^(?:search|find|검색|검색하기|찾기|検索|搜索|搜尋|खोजें)$/iu

/** A part of the request that a done leaves open, by the brain's own words or because nothing touched what it names. */
export function openPart(input: OpenParts): OpenPart | undefined {
  const { shape, left, asked, acts } = input
  if (!shape.parts) return undefined
  if (left && input.toldLeft < TOLD_LEFT_MAX) return { why: 'left', what: left }
  const pressed = acts.flatMap((act) => (act.type === 'click' && act.label ? [act.label] : []))
  const fronts = [...input.fronts, ...acts.flatMap((act) => (act.type === 'open-app' ? [act.app] : []))]
  const away = shape.apps.find((app) => !fronts.some((one) => sameApp(one, app)))
  if (away && !asked.has('app')) return { why: 'app', what: away }
  const kept = notKept(input.request, acts.at(-1), input.picked, input.buttons)
  if (kept && !asked.has('kept')) return { why: 'kept', what: kept }
  const unused = notUsed(input.request, input.seen, pressed)
  // "세종대왕 검색해서": the page of what was looked for was opened by its address, or the words went in with Return.
  const searched = unused !== undefined && SEARCHES.test(unused.trim()) && acts.some((act) => (act.type === 'open-app' && /^https?:\/\//.test(act.app)) || (act.type === 'type' && act.submit === true) || (act.type === 'key' && act.keys.some((key) => /^(?:return|enter)$/i.test(key))))
  if (unused && !searched && !asked.has('button')) return { why: 'button', what: unused }
  return shape.long && left === undefined && !asked.has('unsaid') ? { why: 'unsaid', what: '' } : undefined
}

/**
 * "left":"" without done: gemma4:31b had changed the four orders of the mail, wrote that, and went on to the next six in the
 * list, "guessed from the mail" (2026-12-23).
 */
export const NOTHING_LEFT_NOTE =
  'You wrote that nothing is left to do. Look at the result: if every part of the request is there, reply with done now. Change nothing the request does not ask for, and never guess what else might be wanted.'

/** `what` comes from the screen or the brain: the caller makes it safe to quote. */
export function openPartNote({ why, what }: OpenPart): string {
  const close = 'If that is not needed after all, reply with done and "left":"".'
  switch (why) {
    case 'left':
      return `You wrote done, and also that this is still to do: "${what}". Do it now. Write done only when every part of the request is finished.`
    case 'app':
      return `You wrote done, but the request names "${what}" and that app was never in front: nothing was done there. Open it with open-app and do that part. ${close}`
    case 'kept':
      return `You wrote done after filling something in, but "${what}" in the same window was not pressed, and what is filled in usually counts only after it. Finish the rest of the form, then press it. Return in a letter only starts a new line. ${close}`
    case 'button':
      return `You wrote done, but the request says to do what "${what}" does, and that button was on screen and never pressed. ${close}`
    case 'unsaid':
      return 'You wrote done. Go through the request part by part against the completed steps: the last step of each part (saving, sending, putting away) counts too. If something is left, do it now; if nothing is, reply with done and "left":"".'
  }
}
