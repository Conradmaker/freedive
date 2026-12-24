import type { Action } from '@shared/actions'
import { alikeNames } from './element-table'
import { maybeTwoThings } from './request-parts'
import { accounted, contentWords, plain } from './said-words'
import { sameUnit, units } from './ui-words'

/**
 * Whether a `done` can be taken at its word. A done written in the same reply as an action is a guess about what
 * that action does: nobody has seen the result yet. "The screen changed" does not settle it, because opening the
 * next page changes the screen as well. Goal bench 12-22: of 48 requests, 10 ended "verified" with the job undone.
 * A done sent on its own, after a look, is always taken.
 */

// The way out of a question: nearly every confirmation has one, and few ordinary screens gain one.
const WAY_OUT =
  /^(?:cancel|no|no,? thanks|not now|later|go back|keep\b.*|don['’]?t\b.*|취소|아니[요오]?|나중에|닫기|돌아가기|유지|저장 안 함|キャンセル|いいえ|後で|取消|否|不|稍后|रद्द करें|नहीं)$/i

/**
 * "무신사 추천순" opened a menu, "낮은 가격순" was picked in it, and the control in that place is called that now: it took. The
 * title of such a page never changes, so a brain that promised one was sent back and undid its own choice (2026-12-23).
 */
export function nowNames(
  opener: { label?: string; x?: number; y?: number },
  value: string,
  now: ReadonlyArray<{ label: string; x: number; y: number }>
): boolean {
  const wanted = plain(value)
  if (!wanted || opener.x === undefined || opener.y === undefined || plain(opener.label ?? '').includes(wanted)) return false
  const place = now.filter((element) => Math.abs(element.y - opener.y!) < 12 && Math.abs(element.x - opener.x!) < 60)
  // Its old name still there: that control did not change, whatever else came up beside it.
  return place.some((element) => plain(element.label).includes(wanted)) && !place.some((element) => plain(element.label) === plain(opener.label ?? ''))
}

/**
 * The last click brought up a question ("Delete it?" with a Cancel that was not there before): the names of its
 * buttons, or null when nothing asks.
 */
export function askedOnScreen(
  before: ReadonlyArray<{ label: string }>,
  after: ReadonlyArray<{ role: string; label: string }>
): string[] | null {
  const known = new Set(before.map((element) => element.label.trim().toLowerCase()))
  const fresh = after.filter((element) => {
    const label = element.label.trim().toLowerCase()
    return label.length > 0 && !known.has(label)
  })
  if (!fresh.some((element) => WAY_OUT.test(element.label.trim()))) return null
  return fresh
    .filter((element) => /button/i.test(element.role))
    .map((element) => element.label.trim())
    .slice(0, 5)
}

// Buttons that carry something out. After one of these the request can well be finished.
const COMMITS =
  /\b(?:add|save|send|submit|delete|remove|confirm|ok|okay|apply|buy|pay|order|book|create|post|publish|export|download|upload|print|share|copy|yes|allow|accept|agree|done|finish|start|stop|play|pause|mute|unmute|turn|enable|disable|switch|update|install|sign|log|reply|search|like|follow|close|clear|undo|redo|refresh|reload|next|previous|back|increase|decrease|raise|lower)\b|추가|늘리기|줄이기|높이기|낮추기|담기|저장|전송|보내기|제출|삭제|지우기|확인|적용|구매|결제|주문|예약|만들기|게시|올리기|내보내기|다운로드|업로드|인쇄|공유|복사|예$|허용|동의|완료|시작|중지|재생|일시|켜기|끄기|전환|업데이트|설치|로그|검색|좋아요|팔로우|닫기|취소|새로|다음|이전|뒤로|追加|保存|送信|提出|削除|確認|適用|購入|予約|作成|投稿|共有|コピー|はい|許可|同意|完了|開始|停止|再生|検索|閉じる|次|前|添加|保存|发送|提交|删除|确认|应用|购买|预订|创建|发布|分享|复制|是$|允许|同意|完成|开始|停止|播放|搜索|关闭|下一|上一/i

// Words that ask for the click itself, or carry no part of a request.
const FILLER =
  /^(?:please|can|could|you|would|use|the|a|an|to|on|in|at|for|my|me|and|then|open|go|show|click|press|tap|select|choose|pick|view|see|page|tab|menu|section|button|screen|window|app|열어|열어줘|열어주세요|가줘|가|이동|이동해|이동해줘|눌러|눌러줘|눌러주세요|클릭|클릭해줘|선택해줘|보여줘|들어가|들어가줘|좀|메뉴|탭|버튼|화면|페이지|창)$/i

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)

/** More of the request is left than the clicks and the typing say ("Export the March report as CSV" and a click on Reports). */
function asksForMore(request: string, label: string): boolean {
  const clicked = words(label)
  const left = words(request).filter(
    (word) => !FILLER.test(word) && !clicked.some((own) => own.startsWith(word) || word.startsWith(own))
  )
  // "움직임 효과 줄여줘" and "Reduce motion" can share no word: a short request is taken to be that one click
  // (looking again cost 2-7 s on every click in an app in another language, voice bench 12-22).
  if (left.length > (sameScript(request, label) ? 1 : 3)) return true
  // Japanese and Chinese put no spaces between words, so there is nothing to count: the verb tells ("…を予約して" and a
  // click on the hour, with the button that books still to press).
  const deed = UNSPACED_DEED.exec(request)?.[0]
  return deed !== undefined && !label.includes(deed)
}

const UNSPACED_DEED = /予約|送信|保存|削除|購入|注文|投稿|提出|申し込|登録|预订|预约|发送|删除|购买|下单|提交|发布/

const SCRIPTS = [/\p{Script=Latin}/u, /\p{Script=Hangul}/u, /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u, /\p{Script=Devanagari}/u]
/** Whether the two are written in a script they share, so their words can be compared at all. */
export function sameScript(a: string, b: string): boolean {
  return SCRIPTS.some((script) => script.test(a) && script.test(b))
}

// The request asks to be told something. "Can you open it?" does not.
const ASKS =
  /^\W*(?:what|which|who|whose|when|where|why|how)\b|\bhow (?:much|many|long|often|old|far)\b|\b(?:tell me|let me know)\b|얼마|몇\s|언제|누구|누가|어디|무엇|무슨|뭐야|뭐지|뭔지|인지\s|알려\s?줘|알려\s?주세요|いくら|いつ|どこ|何時|何人|誰|教えて|多少|几点|几个|什么时候|哪里|谁|告诉我|कितन|कब|कहाँ|कौन|बताओ|बताइए/i

/** The request is a question: its answer is on the screen the last action brought up, which nobody has read yet. */
export function asksToKnow(request: string): boolean {
  return ASKS.test(request)
}

const ORDINAL = /첫\s?번째|첫째|맨\s?(?:위|앞)|제일\s?(?:위|앞)|\b(?:first|top)\b|最初|一番上|先頭|第一|最上面|पहल/i
const ORDER = /순(?:서)?(?:으로)?$|(?:높은|낮은|최신|인기)\s?순|\b(?:low to high|high to low|newest|oldest|best rated|top rated|sort(?:ed)? by)\b|順$|(?:从低到高|从高到低|优先|排序)/i
/** "후기 좋은 순으로 정렬해서 첫 번째 거": which is the first is not known until the list stands in the new order. */
export const firstOfNewOrder = (request: string, chosen: string | undefined): boolean => chosen !== undefined && ORDER.test(chosen.trim()) && ORDINAL.test(request)

export const WORDLESS_FEEDBACK =
  'They asked to be told something, and your done says nothing. Reply with done alone, with the answer itself in its summary, from what you noted and what is on screen.'

export const ANSWER_FIRST_FEEDBACK =
  'The user asked a question, and you wrote done before seeing the screen your last action brought up. This is that screen: read the answer off it and give it (done with the answer itself in summary), or do the next step.'

// "Switched to Family plan", "다크 모드로 바꿨어요": says that something was made otherwise than it was.
const CLAIMS_DEED =
  /\b(?:switched|changed|set|turned|enabled|disabled|added|created|made|sent|saved|deleted|removed|moved|renamed|opened|closed|selected|chose|picked|filled|entered|typed|wrote|submitted|booked|ordered|updated|replied|finished|completed|archived|muted|unmuted|played|started|stopped|clicked|pressed|tapped|tried|attempted)\b|(?:바꿨|변경했|전환했|설정했|켰|껐|추가했|만들었|생성했|보냈|전송했|저장했|삭제했|지웠|옮겼|이동했|열었|닫았|선택했|골랐|채웠|입력했|적었|썼|제출했|예약했|주문했|수정했|답장했|보관했|재생했|시작했|멈췄|중지했|완료했|완료됐|마쳤|눌렀|클릭했|누르려고|열려고|시도했)|(?:しました|変えました|開きました|送りました|押しました|試しました)|(?:点击|按|尝试)了|已(?:切换|更改|打开|关闭|添加|创建|发送|保存|删除|移动|选择|填写|提交|设置)|(?:बदल|खोल|भेज|जोड़|हटा|सहेज) दिया/i
const WAS_SO = /\b(?:already|was (?:set|on|off|open)|no change|nothing to)\b|이미|원래|벌써|그대로|すでに|既に|もともと|已经(?:是|在)|本来|पहले से/i
const ONLY_TELLS =
  /읽어|요약|설명|번역|비교|가리켜|말해|알려|살펴|뭐라|어때|봐\s?(?:줘|주세요)|확인(?=\s?(?:해|좀|부탁))|\b(?:(?<!\bas )read|summari[sz]e|explain|describe|translate|compare|tell me|point (?:to|at)|show me where|look (?:at|over)|review|see (?:if|whether)|check(?! (?:the box|off|in\b|out\b)))\b|要約|説明|翻訳|確認して|見て|读|总结|解释|翻译|看看|检查/i

/**
 * A done that claims a deed although nothing was pressed, typed or opened for the request: "Switched to Family plan" came as
 * the whole first reply and ended "verified" (gpt-6-luna, 2026-12-23), and "I pressed the sports link but the page did not move"
 * with no press at all (gpt-6.1-terra). "It is on already" is an answer.
 */
export function claimsUndone(request: string, says: string): boolean {
  return CLAIMS_DEED.test(says) && !WAS_SO.test(says) && !asksToKnow(request) && !ONLY_TELLS.test(request)
}

export const NOTHING_DONE_FEEDBACK =
  'You wrote that something was pressed or done, but nothing was pressed, typed or opened for this request. Do it now. Only if the screen shows that it was so before, reply with done and say that it was so already.'

// "Not in this part of the list. Shall I scroll down and look?" has one answer, and nothing is lost by looking.
const ASKS_TO_LOOK =
  /(?:찾아|살펴|둘러|훑어|검색해|내려)\s?볼까요|스크롤[^?]{0,12}까요|\b(?:shall|should|may|can) i\b[^?]{0,60}\b(?:scroll|look|search|check|browse)\b|\b(?:want|like) me to\b[^?]{0,60}\b(?:scroll|look|search|check|browse|keep looking)\b|(?:探|スクロール|確認|見て)[^？?]{0,8}(?:ましょうか|ますか)|(?:往下|滚动|继续找|找找|搜索)[^？?]{0,8}[吗嗎]/i
const MORE_THAN_LOOKING =
  /삭제|지울|지워|보내|전송|결제|구매|주문|제출|만들|저장|\b(?:delete|remove|send|pay|buy|order|submit|create|save|sign|instead|or)\b|削除|送信|購入|删除|发送|购买/i

/** The question only asks leave to look further, which Freedive never needs. */
export function asksToLook(question: string): boolean {
  return ASKS_TO_LOOK.test(question) && !MORE_THAN_LOOKING.test(question)
}

export const LOOK_YOURSELF_FEEDBACK =
  'You asked whether to look further. Never ask that: scroll, open the next page or search now, and finish the request. Ask only for a choice that the screen cannot settle.'

const ASKS_LEAVE =
  /(?:할까요|될까요|드릴까요|볼까요|갈까요|줄까요|열까요|바꿀까요|누를까요|고를까요)\s*[?？]\s*$|\b(?:shall|should) i\b[^?]*\?\s*$|\b(?:want|like) me to\b[^?]*\?\s*$|(?:ましょうか|しますか)[?？]?\s*$|(?:要|需要)我[^?？]*[吗嗎][?？]?\s*$/i
// A choice to make, not leave to give.
const OFFERS_CHOICE = /아니면|또는|혹은|어느|어떤|몇|누구|개가|명이|\b(?:or|which|whether|two|several|multiple|both)\b|それとも|どちら|どの|还是|哪/i

// Which way to take, not which thing to pick: that is for the brain to settle.
const ASKS_WAY = /클릭할까요|누를까요|입력할까요|주소창|단축키|방법|(?:링크|메뉴|버튼)를? ?(?:찾아|통해|눌러)|\b(?:address bar|url|shortcut|by clicking|click (?:on )?the|type (?:it|the) )\b/i

// "Shall I open it in a new tab, or would you like another way?" offers nothing to choose from (real window, 2026-12-22).
const OR_ANOTHER_WAY = /[?？]?[,\s]*(?:아니면|혹은|또는)\s+(?:다른|원하시는)\s?(?:방법|방식|길)[^?？]{0,16}[?？]\s*$|[?？]?[,\s]*\bor\b[^?]{0,30}\b(?:another|different|other) (?:way|approach|method)\b[^?]{0,20}\?\s*$/i

/** "Shall I go to the English version?", asked of someone who just said to: the answer was given already. */
export function asksLeave(question: string): boolean {
  const asked = question.trim().replace(OR_ANOTHER_WAY, '?')
  return ASKS_LEAVE.test(asked) && (!OFFERS_CHOICE.test(asked) || ASKS_WAY.test(asked)) && !MORE_THAN_LOOKING.test(question.replace(/\b(?:or|instead)\b/gi, ' '))
}

export const ALREADY_ASKED_FEEDBACK =
  'You asked leave to do what the user just told you to do. Do it now: Freedive itself asks before anything risky. How to do it is yours to settle. Ask only for a choice between things on the screen that the request does not settle.'

// "There is no Trips album on this screen. Shall I make one?" with the albums behind the Move button (goal bench 12-22).
const NOT_SEEN =
  /보이지 않|찾지 못|못 찾|안 보[이여]|나와 있지 않|표시되지 않|찾을 수 없|(?:화면|목록|여기)에(?:는|선|서는)?[^.?!]{0,30}없(?:습니다|어요|네요|음)|\bthere(?:['’]s| is| are) no\b[^.?!]{0,40}\b(?:on (?:this|the) screen|here|listed)\b|(?:없어서|없으므로) (?:알|비교|확인)|\b(?:not|isn['’]t|aren['’]t|don['’]t|doesn['’]t|can['’]?not|can['’]t)\b[^.?!]{0,40}\b(?:see|show|shown|visible|listed|find|tell)\b|\bonly (?:shows?|lists?)\b|\bshows? only\b|見当たり|見えません|表示されていません|看不到|没有显示|找不到/i

/** It gives up or asks because something is not in view. */
export function saysNotSeen(text: string): boolean {
  // "Deleted, so it is no longer shown" is how a finished request sounds.
  return NOT_SEEN.test(text) && !/더 ?이상|이제 (?:[^\s.?!]+ )?(?:안|보이지|없)|\b(?:no longer|any ?more|now)\b|もう|不再|已经/i.test(text)
}

/** The request is about the screen as it is: "nothing of the kind here" is then the answer. */
export function aboutThisScreen(request: string): boolean {
  return /\b(?:screen|page|here|this|these)\b|화면|여기|페이지|이거|이게|이건|画面|ここ|ページ|これ|屏幕|这里|页面|这个/i.test(request)
}

export const LOOK_AROUND_FEEDBACK =
  'You say something is not in view, but you have only looked at what is on this screen. It is often one step away: an item to open, a button like Move, Add to, More or Edit, a menu, another page, or further down. Open the likeliest one and look; opening and scrolling change nothing. Only if it is not there either, ask or say so.'

// What is hard to take back, by the button's own name, and the choice that leads to it ("Choose Pro", then "Switch").
const COSTLY =
  /\b(?:choose|select|delete|remove|trash|bin|discard|buy|order|pay|purchase|checkout|send|submit|cancel|add (?:\S+ ){0,8}to (?:the |my |your )?(?:cart|bag|basket))\b|장바구니에 (?:추가|넣)|加入购物车|삭제|휴지통|제거|지우기|버리기|구매|주문|결제|담기|보내기|전송|취소|해지|선택|選択|选择|削除|ゴミ箱|購入|注文|カート|送信|删除|废纸篓|回收站|购买|下单|支付|发送|हटाएँ|खरीदें|भेजें/i

/** A click that deletes, buys or sends: worth one more look when which one it should be is still a guess. */
export function isCostlyClick(action: Action): boolean {
  return action.type === 'click' && (action.effect !== undefined || COSTLY.test(action.label ?? ''))
}

const FURTHER =
  /\b(?:next|previous|more|page \d+|sort(?:ed)?|show all|see all|size|price|date)\b|다음|이전|더 ?보기|모두 보기|전체 보기|정렬|크기순|가격순|次|前へ|もっと見る|並べ替え|下一页|上一页|更多|排序/i

/** It saw more of a list than one screenful: scrolled, turned the page or sorted. */
export function looksFurther(action: Action): boolean {
  if (action.type === 'scroll') return true
  if (action.type === 'key') return action.keys.some((key) => /^(?:page ?down|end|down)$/i.test(key))
  return action.type === 'click' && FURTHER.test(action.label ?? '')
}

/** There is more of the list than the page holds now. Sorting shows nothing that is not there already. */
export const listGoesFurther = (label: string): boolean => MORE.test(label)
const MORE = /\b(?:next|more|page \d+|show all|see all)\b|다음|더 ?보기|모두 보기|전체 보기|次|もっと見る|下一页|更多/i

/** A button that adds the rest of a list to the page it stands on. No next page. */
export const addsMore = (label: string): boolean =>
  label.length <= 24 && /더\s?(?:보기|불러오기)|\b(?:show|load|see|view) more\b|もっと(?:見る|表示)|さらに表示|加载更多|显示更多|查看更多|और (?:देखें|दिखाएँ)/i.test(label)

export const WHOLE_LIST_FEEDBACK =
  'Held back once: the request is about the most or least of something, and you chose from what is on screen without looking further. If the list goes on (a cut-off row, a scroll bar, more pages), go to its end first and note the candidates. If everything is already in view, do it now.'

export function listGoesOn(chosen: string): string {
  return `Held back once: the request is about the most or least of something, and you chose${chosen ? ` "${chosen}"` : ''} before seeing the whole list. Freedive scrolled down and there is more: this screenshot shows the next part. Note the best one so far with its value, scroll on until the end, then press the button of the right one, scrolling back up if it is above. Nothing has been pressed yet.`
}

// A Mac switch works at once; a box in a form often waits for its Save button.
export const BOX_NOT_SAVED_FEEDBACK =
  'You ticked or unticked a box and wrote done at once. On many pages that counts only after Save, Apply or Update, a button often at the very end, out of view. Unless the end of the page is in this screenshot, scroll down to it now: a button out of view is not in the list of controls either. Then press that button if there is one, or reply with done alone if there is none.'

// The button that makes a form count.
const SAVES = /^(?:save|apply|update|submit|confirm)\b|저장|적용|업데이트|제출|保存|適用|更新|应用|提交/i

export function hasSaveButton(elements: ReadonlyArray<{ role: string; label: string }> | null | undefined): boolean {
  return (elements ?? []).some((element) => /button/i.test(element.role) && SAVES.test(element.label.trim()))
}

export const BOX_SCROLLED_FEEDBACK =
  'You ticked or unticked a box and wrote done at once. On many pages that counts only after Save, Apply or Update, a button often out of view, so Freedive scrolled down: this screenshot shows what comes below. Press that button if it is there, scroll on if the page still goes on, or reply with done alone if there is none.'

export const PLANNED_UNSEEN_FEEDBACK =
  'You planned all of that without a screenshot. This is the screen now. Check that it went where the request says (the right list, page and values) and that nothing is missing. If so, reply with done alone; otherwise put it right.'

// Who something goes to, by the word that marks them. Not "민수한테서" (from Minsu) nor "민수한테 말고" (not to Minsu).
const RECIPIENTS = [
  /([\p{Script=Hangul}]{2,6}?)(?:님)?(?:한테|에게|께)(?!서|\s*말고)/gu,
  /([\p{Script=Han}\p{Script=Katakana}ー]{1,6})(?:さん|くん|ちゃん|様)[にへ]/gu,
  /(?:给|向)([\p{Script=Han}]{2,3}?)(?=发|说|寄|打|转|回)/gu,
  /\b(?:[Tt]ell|[Aa]sk|[Tt]ext|[Mm]essage|[Ee]mail|[Ii]nvite)\s+(\p{Lu}\p{Ll}+)/gu
]
const RECIPIENTS_SENT = /\bto\s+(\p{Lu}\p{Ll}+)/gu
const ANYBODY = /^(?:우리|모두|누구|누군가|아무|아무나|사람|사람들|친구들|여러분|각자|서로|자신|大家|我们|自己|皆)$/

/**
 * People the request sends something to whom nothing clicked or typed names, while another of them is named: "tell
 * Minsu … and Jiyoung …" ended after Minsu (goal bench 12-22, Codex). `did`: names clicked and text typed. With
 * none of them named, the screen may write names another way, and nothing is said.
 */
export function leftOutPeople(request: string, did: string): string[] {
  const patterns = /\b(?:send|share|forward|write|reply|say)\b/i.test(request) ? [...RECIPIENTS, RECIPIENTS_SENT] : RECIPIENTS
  const people = new Set<string>()
  for (const pattern of patterns) {
    for (const match of request.matchAll(pattern)) {
      // "지영이한테": the 이 is how a name is said, not part of it.
      const name = match[1]!.replace(/^([\p{Script=Hangul}]{2,})이$/u, '$1')
      if (!ANYBODY.test(name)) people.add(name)
    }
  }
  if (people.size < 2) return []
  const done = words(did)
  const left = [...people].filter((name) => {
    const own = name.toLowerCase()
    return !done.some((word) => word.includes(own) || (word.length > 1 && own.includes(word)))
  })
  return left.length < people.size ? left : []
}

/** Names of clicks that did not run in the last step and that the request, or the job itself, needed. */
export function skippedDeeds(request: string, results: readonly string[], acts: ReadonlyArray<{ action: Action } | undefined>): string[] {
  const said = words(request)
  const labels: string[] = []
  results.forEach((result, index) => {
    const action = acts[index]?.action
    // Left out because it had run already: told that it "never ran", gemma4:31b submitted a form twice (2026-12-23).
    if (!/^(?:skipped|error)/.test(result) || /^skipped: (?:it ran in the step before|look at the value first|sold out|enough of)/.test(result) || action?.type !== 'click' || !action.label) return
    // A press in one named row is no slip: "담기" ran for four of five, and the done was taken without the fifth (step-5, 12-25).
    if (action.row !== undefined) {
      labels.push(`${action.label} (${action.row})`)
      return
    }
    const own = words(action.label)
    if (COMMITS.test(action.label) || own.some((word) => word.length > 1 && said.some((other) => other.startsWith(word) || (other.length > 1 && word.startsWith(other))))) labels.push(action.label)
  })
  return [...new Set(labels)].slice(0, 3)
}

/** Waits for the person: "알려 주시면 진행하겠습니다" is a question without its mark. */
const ASKS_FIRST = /[?？]|주시면|주세요|알려\s*(?:줘|주)|말씀|if you|let me know|tell me|please|which one|教えて|ください|请|請|告诉|बताएं|कृपया/i
const WILL_DO = /(?:겠습니다|겠어요|(?:할|볼|을|를|열|누를|고를|바꿀)게요?|ㄹ게요?)[.!~\s]*$|^\W*(?:(?:now|next|so|okay|ok|then)[,\s]+)*(?:i['’]ll|i will|i am going to|i['’]m going to|let me)\b|我(?:会|來|来|将|將|再)|(?:開き|選び|クリックし|やり直し|戻り|探し)ます[。.\s]*$/i

/** Says what it does next, as a last sentence, and asks nothing: "언어 선택에서 영어판을 다시 선택하겠습니다." */
export const saysItWill = (say: string | undefined): boolean => say !== undefined && WILL_DO.test(say.trim()) && !ASKS_FIRST.test(say)

const AND_THEN = /(?:이어서|그\s?다음에?|그리고\s?나서|다음으로|계속해서)(?=[\s,])|\b(?:then|next)\b|続けて|その後|次に|接着|然后|然後|इसके बाद|फिर/i
/** "가장 싼 이어폰을 담고, 이어서 선크림 후기를 찾겠습니다", and done written with it: the second half was never begun (step-5, 12-25). */
export const saysItGoesOn = (say: string | undefined): boolean => {
  const last = say?.trim().split(/(?<=[.!。])\s+/).at(-1)
  return last !== undefined && AND_THEN.test(last) && (saysItWill(last) || /\b(?:i['’]ll|i will|i am going to|i['’]m going to)\b/i.test(last)) && !ASKS_FIRST.test(last)
}
/** The same without the "then": "…을 담고, 선크림 후기를 찾아보겠습니다", with the sunscreen in the request and in nothing that was done. */
export function announcesMore(request: string, say: string | undefined, deeds: string): boolean {
  const last = say?.trim().split(/(?<=[.!。])\s+/).at(-1)
  const clause = last?.split(/[,，、]\s*|(?<=\S고)\s/).at(-1)
  if (!last || !clause || clause === last || !saysItWill(clause)) return false
  const done = deeds.toLowerCase()
  return request.toLowerCase().split(/[\s,.!?]+/).some((word) => word.length >= 3 && clause.toLowerCase().includes(word) && !done.includes(word))
}
export const GOES_ON_FEEDBACK = 'You wrote done, and in the same reply that you go on with something else for this request. Look at the screen: do that part now. If every part of the request is there already, reply with done alone.'

const GOES =
  /(?:^|\s)(?:가|이동|열어|보여|들어가|넘어가|펼쳐)\s*(?:해|줘|주세요|줄래|줘요|봐|보자)?\s*(?:줘|주세요|줄래)?[.!~\s]*$|^\W*(?:please\s+)?(?:go to|open|show(?: me)?|take me to|jump to)\b/i
// Where it is, not what it is: "목차에서", "이 저장소", "in this document".
const WHERE = /(?:^|\s)(?:(?:이|그|저|현재|지금)\s+\S+|\S+에서는?)(?=\s)|\b(?:in|on|from)\s+(?:the|this|that)\s+\S+/gi
const PART = /^(?:부분|목록|섹션|구역|쪽|칸|란|목차|part|list|area)$/i

/** It asks only to go to one place, and that is the name that was clicked, in whatever language: nothing is left to see to. */
const goesThere = (request: string, label: string): boolean => GOES.test(request) && isNamed(request, label)

/** All that the request names is in this control's name. */
function isNamed(request: string, label: string): boolean {
  const wanted = contentWords(request.replace(WHERE, ' ')).filter((word) => !PART.test(word))
  const own = contentWords(label)
  const names = units(label)
  return wanted.length > 0 && wanted.every((word) => accounted(word, own, own.join(' ')) || units(word).some((unit) => names.some((name) => sameUnit(unit, name))))
}

const NEXT_ONE = /\b(?:next|previous|following)\b|다음|이전|次の|前の|下一|上一/i
// "다음에" and "그 다음" say then, not next; "next 3 pages" and "next week's report" are not one step on.
const NOT_ONE_STEP = /다음에|(?:그|한|은)\s?다음|(?:다음|이전)\s?(?:주|달|해|날|번)(?!\S*목록)(?:\s|에|의|$)|\d|\b(?:then|and|until|week|month|year|day|two|three|all|every|twice)\b|(?:두|세|네|몇)\s?(?:번|개|장|페이지|쪽)|까지|하고|모두|전부|次に|ずつ|まで|然后|直到/i
const PAGE_LABEL = /^[\d\s.,~–-]+$/

/**
 * The request is for one step on ("다음 목록으로 넘겨 줘") and this click took it. The new screen has a "next" of its own:
 * asked again, a brain went on to 101-150, 151-200 … (real window, 2026-12-22).
 */
export function tookTheStep(request: string, last: Action | undefined): boolean {
  if (last?.type !== 'click' || !NEXT_ONE.test(request) || NOT_ONE_STEP.test(request) || words(request).length > 8) return false
  const label = last.label?.trim() ?? ''
  return PAGE_LABEL.test(label) || NEXT_ONE.test(label) || /^(?:older|newer|›|»|>|→|次へ|前へ|次$|前$)/i.test(label)
}

export const NOT_THERE_YET_FEEDBACK =
  'You wrote done, but the window title does not show the words you gave in when. Look at the screen: if the request is finished, reply with done alone, without when; if not, do what is left.'

export const STEP_TAKEN_FEEDBACK =
  'The request was for one step on, and your last click took it. What this screen calls next is one step too far: do not click it. If this is the place, reply with done alone.'

// "Scroll down", "맨 아래로 내려 줘": moving the view is the whole request.
const SCROLL_ASKED =
  /\bscroll|\b(?:page|move|go) (?:up|down)\b|\b(?:bottom|top|end|further down)\b|스크롤|(?:아래|밑|위|끝|처음)(?:으?로|까지)|내려|올려|スクロール|(?:下|上|一番下|一番上)[にへまで]|滚|往下|往上|(?:底|顶)部/i

/**
 * The done came with a scroll, whose new view nobody has seen, for a request that was not about scrolling ("go to the next
 * list" ended "verified" that way, real window 2026-12-22); or with a click that only opens or selects something on the way. `option`: the click was on a
 * switch, checkbox, radio button or menu item, which is the deed itself. `before`: the names clicked and the text
 * typed earlier for this request, which say parts of it too.
 */
export function doneTooSoon(request: string, last: Action | undefined, option: boolean, before = ''): boolean {
  if (option || !last) return false
  if (last.type === 'scroll') return !SCROLL_ASKED.test(request)
  if (last.type !== 'click' && last.type !== 'double-click') return false
  // The brain marked it as the one that deletes or sends: that is the deed, whatever the button is called.
  if (last.type === 'click' && last.effect !== undefined) return false
  const label = last.label?.trim() ?? ''
  return label !== '' && !COMMITS.test(label) && !goesThere(request, label) && !tookTheStep(request, last) && asksForMore(request, `${before} ${label}`)
}

// "넘어가 줘", "찾아 줘", "영어판으로 바꿔 줘": one move, like the ones GOES knows.
const MOVES =
  /(?:넘겨|넘어가|찾아|띄워|만\s*(?:골라|추려|걸러|남겨)|(?:판|버전|언어|페이지|화면|탭)(?:으)?로\s?(?:바꿔|전환해))\s*(?:줘|주세요|줄래|줘요|봐)[.!~\s]*$|^\W*(?:please\s+)?(?:find|switch to|bring up|pull up)\b|(?:開いて|見せて|移動して|探して)(?:ください)?[。!\s]*$|^(?:请)?(?:打开|显示|切换到|转到|找到?)/i
const MOST = /가장|제일|\b(?:most|least|\w{3,}est)\b|一番|最/i
// "사람들이 가장 많이 받은 책 목록": the list is one place, and nothing on it has to be compared.
const LIST_OF_MOST = /(?:가장|제일)\s.*(?:목록|순위|랭킹|차트)(?:을|를|으로|로)?\s|\b(?:list|ranking|chart)s?\b|ランキング|一覧|排行|榜/i
// "첫 번째 기사", "the top result": which one it is can be told from the list, never from the page it opens.
const BY_PLACE = /(?:첫|두|세|네)\s?번째|\d\s?번째|맨\s?(?:위|처음|앞)|\b(?:first|second|third|top)\b|(?:最初|一番上|\d番目)の|第[一二三\d]/i
// "…해서", "들어가고", "간 다음", "and then": what comes after the last of these. "유튜브에서" is a place.
const LAST_JOINT = /^.*(?:[가-힣]고(?:서)?|[가-힣](?<!에)서|[가-힣]\s?(?:다음|뒤|후)에?|\b(?:and|then)|(?:て|から)|[,、，])(?:\s+|(?<=[、，てら]))(?=\S)/su

/** The last thing a request in several parts asks for; the whole of it when it has one. */
export function lastClause(request: string): string {
  const said = request.trim()
  const last = said.replace(LAST_JOINT, '')
  return last.length >= 4 ? last : said
}

/** The parts of a request in the order they were said. */
export function clauses(request: string): string[] {
  const parts: string[] = []
  let rest = request.trim()
  for (;;) {
    const last = lastClause(rest)
    if (last === rest || last === '') return rest === '' ? parts : [rest, ...parts]
    parts.unshift(last)
    rest = rest.slice(0, rest.length - last.length).trim()
  }
}

// "…만 보여 줘", "…순으로 정렬해 줘": one choice does it, whatever else the words say about it.
export const NARROWS = /만\s*(?:보여|보이|볼|골라|추려|걸러|남겨|나오)|정렬|순으로|\b(?:only|sort|filter)|だけ|絞|並べ|只看|只显示|排序/i

/**
 * Everything is done, writes the brain, and its last click was on the very thing the last part names ("이번 주" for "이번 주에
 * 올라온 영상만 보여 줘"). In 64 such replies out of all runs two had something left, both after typing; 13 times it pressed a
 * sorted list's button again (12-24).
 */
export function pressedTheAsked(request: string, last: Action | undefined, option: boolean): boolean {
  const label = last?.type === 'click' ? (last.label?.trim() ?? '') : ''
  const part = lastClause(request)
  const [name, said] = [label, part].map((text) => text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')) as [string, string]
  return part !== request.trim() && name.length >= 2 && said.includes(name) && !BY_PLACE.test(part) && !asksToKnow(part) && (NARROWS.test(part) || !doneTooSoon(part, last, option))
}

// A page that stands in the way of the one asked for.
const IN_THE_WAY =
  /\b(?:404|403|50\d|not found|error|forbidden|access denied|just a moment|attention required|verify|captcha|sign in|log ?in|sign up|untitled|loading|new tab)\b|로그인|오류|찾을 수 없|잠시만|ログイン|エラー|登录|错误/i

// "보안 항목에서", "in security settings": the place the asked thing is in, with the word before a bare 항목 or 탭.
const INSIDE = /(?:^|\s)(?:\S+\s+)?\S+(?:에서는?|에 있는|안에|의)(?=\s)|\b(?:in|on|from|under|inside|of)\s+(?:\S+\s+){0,2}\S+/gi

const titleWords = (text: string): string[] => plain(text).split(' ').filter(Boolean)

/** Every word of `when` is in this window title. */
export function titleHas(title: string, when: string): boolean {
  const wanted = titleWords(when)
  const words = titleWords(title)
  const run = words.join(' ')
  return wanted.length > 0 && wanted.every((word) => (/^[a-z0-9]+$/.test(word) ? words.some((own) => own === word || (word.length >= 4 && own.length >= 4 && Math.abs(own.length - word.length) <= 2 && (own.startsWith(word) || word.startsWith(own)))) : run.includes(word)))
}

/** One short text of the window has these words now, and none had them before the press. */
export function newlyWritten(when: string, before: readonly string[], now: readonly string[]): boolean {
  const has = (texts: readonly string[]): boolean => texts.some((text) => text.length <= 80 && titleHas(text, when))
  return has(now) && !has(before)
}

/**
 * A window says something else than a moment ago: "2개 있음" for "1개 있음", which is a few points of one digit in a picture. What
 * counts by itself (a clock, a percentage, "3초 전") says nothing.
 */
export function wordsChanged(before: readonly string[], now: readonly string[]): boolean {
  const own = (texts: readonly string[]): string[] => texts.map((text) => text.trim()).filter((text) => text !== '' && !RUNS_BY_ITSELF.test(text))
  const left = new Map<string, number>()
  for (const text of own(before)) left.set(text, (left.get(text) ?? 0) + 1)
  return own(now).some((text) => {
    const count = left.get(text) ?? 0
    left.set(text, count - 1)
    return count <= 0
  })
}
const RUNS_BY_ITSELF = /\d{1,2}:\d{2}|\d\s?%|\d+\s?(?:s|sec|seconds?|m|min|minutes?|초|분|秒|分钟?|सेकंड|मिनट)(?:\s?(?:ago|전|前|पहले))?$/i

/** The window's title shows these words now and did not before the click. */
export function titleNowShows(when: string, before: string, now: string): boolean {
  if (IN_THE_WAY.test(now) && !IN_THE_WAY.test(when)) return false
  return titleHas(now, when) && !titleHas(before, when)
}

/**
 * A followed link proves the click, not the choice of link ("more" for "the next list", gemma4:31b, real window
 * 2026-12-22): its name has to say something of the request or of what was promised, or the new title of the latter.
 * The summary often only repeats the link's own name, which proves nothing: it counts against the new title alone.
 */
export function linkFits(request: string, label: string, promised: string | undefined, before: string, now: string, summary?: string): boolean {
  const opened = (what: string | undefined): boolean => what !== undefined && now !== before && alikeNames(what, now)
  const own = titleWords(label)
  const title = titleWords(now).join(' ')
  const headline = own.length >= 3 && now !== before && own.filter((word) => title.includes(word)).length >= own.length * 0.6
  return alikeNames(request, label) || (promised !== undefined && alikeNames(promised, label)) || opened(promised) || opened(summary) || (headline && BY_PLACE.test(request))
}

/** A sign-in, an error or a page still on its way, by its title. */
export const inTheWay = (title: string): boolean => IN_THE_WAY.test(title)

/**
 * Whether this click may end the request without another look ("the next page" is `tookTheStep`'s: a page opened by another
 * link is not the next one), and the words in the title that then prove it: what the
 * brain promised with its done (`when`), or the name that was asked for and clicked. Only for a request to go to one place: not when it has a second
 * part, asks a question or for the most of something, and not for a click on the place the thing is in ("보안 항목에서
 * 비밀번호 변경 화면 열어 줘" and Security).
 */
export function provenBy(request: string, last: Action | undefined, done: Action | undefined): string[] | undefined {
  if (last?.type !== 'click' || last.effect !== undefined || !last.label?.trim()) return undefined
  if (!(GOES.test(request) || MOVES.test(request)) || maybeTwoThings(request) || asksToKnow(request) || (MOST.test(request) && !LIST_OF_MOST.test(request)) || NEXT_ONE.test(request)) return undefined
  const promised = done?.type === 'done' && done.when ? [done.when] : []
  // "Releases (릴리스)": what the control is called, and what the brain called it.
  const both = /^(.+?) \((.+)\)$/.exec(last.label.trim())
  const asked = [last.label, ...(both ? [both[1]!, both[2]!] : [])].filter((name) => isNamed(request, name))
  if (asked.length > 0) return [...promised, ...asked]
  // "The first article": its headline is the title of the page it opens, whatever the brain promised ("기사 본문", 12-24).
  if (BY_PLACE.test(request) && titleWords(last.label).length >= 3) return [...promised, last.label]
  if (done?.type !== 'done') return undefined
  const names = units(last.label)
  const own = contentWords(last.label)
  const onTheWay = [...request.matchAll(INSIDE)].some(([place]) => contentWords(place).some((word) => accounted(word, own, own.join(' ')) || units(word).some((unit) => names.some((name) => sameUnit(unit, name)))))
  return onTheWay ? undefined : promised
}

const MARKS =
  /(?:끝낸|끝난|완료|다 ?한|한)\s?(?:걸로|것으로|거로|로)?\s?(?:표시|처리|체크)|체크\s?(?:해|표시)|\b(?:mark|tick|check|cross)\b[^.]{0,60}\b(?:done|complete[d]?|finished|off|read)\b|完了(?:に|と)|チェック(?:を|して)|(?:标记|標記|勾选|勾選)/i

/**
 * "Add milk and laundry, and mark milk as done": typing was the last thing done, and marking takes a click. A quick
 * brain said so itself ("it has to be ticked once the list is there") and wrote done (real window, 2026-12-22).
 */
export function leftUnmarked(request: string, last: Action | undefined): boolean {
  return last?.type === 'type' && MARKS.test(request) && !MARKS.test(last.text)
}

/**
 * A text field was clicked and the next action was already a button, with nothing typed in between: the model
 * wrote the message in its summary instead of in the field. Returns the field's name.
 */
export function leftUntyped(acts: ReadonlyArray<{ action: Action; intoField?: boolean } | undefined>): string | undefined {
  for (let index = 0; index + 1 < acts.length; index += 1) {
    const [act, next] = [acts[index], acts[index + 1]]
    if (act?.intoField !== true || act.action.type !== 'click' || next?.action.type !== 'click' || next.intoField === true) continue
    return act.action.label ?? ''
  }
  return undefined
}

/** A pop-up menu was opened and the next click went to something else that was there before. Returns the menu's name. */
export function leftUnchosen(acts: ReadonlyArray<{ action: Action; popup?: boolean; listed?: boolean } | undefined>): string | undefined {
  for (let index = 0; index + 1 < acts.length; index += 1) {
    const [act, next] = [acts[index], acts[index + 1]]
    if (act?.popup === true && act.action.type === 'click' && next?.action.type === 'click' && next.listed === true) return act.action.label ?? ''
  }
  return undefined
}

/**
 * What was picked from a menu, when the last part of the request names it: "낮은 가격순" of "상품 상세로 이동 (낮은 가격순)" for
 * "낮은 가격순으로 정렬해 줘".
 */
export function askedChoice(request: string, picked: string | undefined): string | undefined {
  if (!picked) return undefined
  const plain = (text: string): string => text.normalize('NFC').toLowerCase().replace(/\s+/g, '')
  const asked = plain(lastClause(request))
  const inside = [...picked.matchAll(/[(（[]([^)）\]]+)[)）\]]/g)].map((one) => one[1]!.trim())
  return [picked.trim(), ...inside].find((words) => plain(words).length >= 2 && asked.includes(plain(words)))
}

/**
 * "Still to do: move the 3 notes into 메모", written with the very drags that do it (minimax, 12-24: it then opened folders for
 * 26 s). One thing only, naming where they went, and as many as were moved.
 */
export function leftWasMoved(left: string, moved: number, into: readonly string[]): boolean {
  const plain = (text: string): string => text.normalize('NFC').toLowerCase()
  const counts = [...left.matchAll(/\d+/g)].map((one) => Number(one[0]))
  return (
    moved > 0 && into.length > 0 && counts.length === 1 && counts[0] === moved &&
    into.every((name) => plain(left).includes(plain(name))) &&
    /옮|이동|넣|\b(?:move|put|drag|sort)|移動|移动|入れ/iu.test(left) && !/[,;·]|\band\b|\bthen\b|옮기고|이동하고|넣고|다음|그리고|확인/iu.test(left)
  )
}

const LOOKS_FOR = /찾|검색|\b(?:find|search|look for|highlight)\b|探|検索|查找|搜索|找/iu

const isKey = (action: Action | undefined, keys: RegExp): boolean => action?.type === 'key' && keys.test(action.keys.join('+').toLowerCase())
/** ⌘F or Ctrl+F. */
export const opensFind = (action: Action | undefined): boolean => isKey(action, /^(?:cmd|command|meta|ctrl|control)\+f$/)

/**
 * The last thing done was a word typed into the browser's find bar, shut again or not: that marks the first place the word
 * stands at, which was a line in the introduction and not the part "업적" (gpt-6.1-terra said it was there, 12-24).
 */
export function onlySearched(request: string, acts: readonly Action[]): string | undefined {
  let at = acts.length - 1
  while (isKey(acts[at], /^(?:esc|escape|enter|return)$/)) at -= 1
  const typed = acts[at]
  return typed?.type === 'type' && opensFind(acts[at - 1]) && !LOOKS_FOR.test(lastClause(request)) ? typed.text : undefined
}

export const ONLY_SEARCHED_FEEDBACK =
  'You wrote done after searching for a word on the page. That marks the first place it stands at, which is often not the part asked for. Look at the screen: if that very part is at the top of the view, reply with done alone; if not, click its name in the list of contents, or the nearest one to it.'

export const DONE_TOO_SOON_FEEDBACK =
  'You wrote done together with an action whose result you had not seen. That action ran: do not do it again. This is the screen after it. If every part of the request is finished, reply with done alone; otherwise do the next step.'
