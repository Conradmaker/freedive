/**
 * What a window writes after a button was pressed (TASK-62): "Submitted", "Saved", "Email is required". One model call in
 * four only said "done" to a text like that, 1.1 s each; and "Submit" with a done was taken for finished whatever it said.
 * Read and judged on this Mac: none of it goes to a model or into a log.
 */

const DONE =
  /\b(?:done|saved|sent|submitted|applied|created|added|updated|deleted|removed|renamed|moved|copied|published|posted|booked|reserved|confirmed|completed?|finished|registered|subscribed|enrolled|signed up|scheduled|uploaded|success(?:ful(?:ly)?)?|thank(?:s| you))\b|완료|감사합니다|(?:저장|전송|발송|제출|적용|생성|추가|등록|가입|예약|삭제|변경|수정|게시|업로드|이동|복사|접수)(?:이|가|을|를)?\s?(?:됨|되었|됐|했|하였)|보냈|만들었|完了|(?:保存|送信|提出|適用|作成|追加|登録|予約|削除|変更|更新)(?:し|され)ました|ありがとうございます|成功|已(?:保存|发送|提交|应用|创建|添加|注册|预订|删除|更新|完成)|谢谢/iu

const PROBLEM =
  /\b(?:errors?|fail(?:ed|ure)?|invalid|incorrect|required|missing|denied|declined|expired|rejected|unable|try again|went wrong|(?:could|can|did|does|do|is|are|was|were|has|have)(?: ?n['’]t| ?not)|cannot|must (?:be|have|contain|include|enter|select|choose|agree|accept))\b|\bnot (?:saved|sent|submitted|applied|valid|found|available|allowed)\b|실패|오류|에러|필수|올바르지|올바른 |잘못|다시 (?:시도|입력|확인)|(?:할|될|찾을|보낼|저장할) 수 없|못했|않았|않습니다|거부|만료|(?:입력|선택|동의)(?:해|하여|하셔야|하세요)|エラー|失敗|必須|正しく|できません|无效|失败|错误|必填|无法|请(?:输入|选择|重试)/iu

// "Saved searches", "Sent", "Done" on a filter: a name of a thing, or a deed still to come ("not saved yet", "once submitted").
const NOT_YET = /\b(?:not|never|yet|unsaved|before|once|when|if|until|will|to be|unless|please)\b|아직|전에|하면|되면|할 때|まだ|前に|尚未|还没/iu

/** More than this came up at once: another page, whose words say nothing about the press. */
const FEW = 12

const plain = (text: string): string => text.toLowerCase().replace(/\s+/gu, ' ').trim()

/** Texts that were not there before the press; without what this request typed itself. */
export function newTexts(before: readonly string[], now: readonly string[], typed = ''): string[] {
  const old = new Set(before.map(plain))
  const own = plain(typed)
  return [...new Set(now.map((text) => text.trim()))].filter((text) => {
    const words = plain(text)
    return words !== '' && !old.has(words) && !(own !== '' && own.includes(words))
  })
}

/** The window now says that it is done, or that something is wrong; nothing when neither is clear. */
export function screenSays(before: readonly string[] | null | undefined, now: readonly string[] | null | undefined, typed = ''): 'done' | 'problem' | undefined {
  if (!before || !now) return undefined
  const came = newTexts(before, now, typed)
  if (came.length === 0 || came.length > FEW) return undefined
  if (came.some((text) => PROBLEM.test(text))) return 'problem'
  return came.some((text) => DONE.test(text) && !NOT_YET.test(text)) ? 'done' : undefined
}

/** Which of the new texts read like a problem. */
export function problemTexts(before: readonly string[], now: readonly string[], typed = ''): string[] {
  return newTexts(before, now, typed).filter((text) => PROBLEM.test(text))
}

export const PROBLEM_ON_SCREEN_FEEDBACK =
  'You wrote done, but after your last action the window shows a new text that reads like a problem (something missing, not valid, or failed). Read it. If it is one, put it right and finish the request; if it is not, reply with done alone.'

const AFTER_IT =
  /^(?:button|buttons|key|link|icon|once|now|again|please|the|a|an|it|its|below|above|under|list|form|page|window|screen|at|of|on|in|to|for|me|bottom|top|end|and|that['’]?s|all|버튼|버튼을|버튼도|단추|키|을|를|도|눌러|눌러줘|눌러주세요|누르고|클릭|클릭해|클릭해줘|해|해줘|해주세요|줘|주세요|줘요|한|번|한번|만|한번만|번만|마지막으로|끝|끝내|끝내줘|좀|ボタン|を|押して|ください|按钮|一次)$/iu
// "Do not click any other button", "Leave everything else as it is": how to do it, not one thing more to do.
const ONLY_HOW =
  /^\W*(?:do not|don['’]?t|never|leave|be careful|make sure|handle|both|all)\b|말고|말아|마세요|하지\s?마|않게|않도록|그대로|しないで|不要|别/iu

/** The control just pressed is the last thing the request asks for: whatever comes after its name says how, not what else. */
export function lastAsked(request: string, label: string | undefined): boolean {
  const name = label?.trim().toLowerCase() ?? ''
  if (name === '') return false
  const all = request.toLowerCase()
  let at = all.lastIndexOf(name)
  const letter = /[\p{Script=Latin}\d]/u
  while (at >= 0 && ((letter.test(name[0]!) && letter.test(all[at - 1] ?? '')) || (letter.test(name.at(-1)!) && letter.test(all[at + name.length] ?? '')))) at = at === 0 ? -1 : all.lastIndexOf(name, at - 1)
  if (at < 0) return false
  const [tail = '', ...more] = request.slice(at + name.length).split(/[.!?。！？\n]+/u)
  const rest = tail.split(/[^\p{L}\p{N}'’]+/u).filter(Boolean)
  return rest.every((word) => AFTER_IT.test(word)) && more.every((sentence) => !/[\p{L}\p{N}]/u.test(sentence) || ONLY_HOW.test(sentence))
}

const DISMISSES =
  /^\W*(?:later|not now|no,? thanks?|maybe later|remind me later|dismiss|close|got it|skip|cancel|only necessary|necessary only|reject(?: all)?|decline(?: all)?|deny|don['’]?t allow|나중에|다음에|닫기|건너뛰기|괜찮아요|거부|모두 거부|필수만(?: 허용)?|허용 안 함|취소|後で|閉じる|今はしない|拒否|以后|稍后|关闭|拒绝|跳过)\W*$/iu

/** Sends away what came up in between: no part of the request, and nothing it was waiting for. */
export function dismisses(label: string | undefined): boolean {
  return label !== undefined && DISMISSES.test(label)
}

// "The order was saved, but it doesn't match the requested sequence", with a done (gpt-6-luna, 2026-12-23).
const NOT_AS_ASKED =
  /\b(?:does|do|did|is|are|was|were)(?: ?n['’]t| not) (?:yet )?(?:match|as (?:requested|asked)|(?:in )?(?:the )?(?:requested|right|correct|same)|what (?:was|you) (?:asked|requested))|\b(?:still|now|but(?: it)?(?:['’]s| is| are)?) (?:wrong|incorrect|out of order|mismatched|unfinished|incomplete)\b|\bmismatch|\b(?:could ?n['’]t|could not|was ?n['’]t able to|was not able to|unable to|failed to) (?:finish|complete|set|change|move|reorder|do|apply|save|send|find)|요청(?:하신|한)?[^.!?]{0,24}(?:다르|다릅|달라|일치하지|맞지)|(?:순서|값|내용|결과)[^.!?]{0,14}(?:다르|다릅|달라|일치하지|맞지 않)|(?:완료|저장|변경|적용|이동|전송)하지 못했|아직 (?:안 |덜 |끝나지|완료되지)|아직 [가-힣]{1,8}지 (?:않|못)|(?:다만|하지만|그런데|단,)[^.!?]{0,40}(?:부족(?:합|해|하)|모자라|좁(?:습|아|은)|초과|맞지 않|벗어)|(?:依頼|指定)[^。！？]{0,16}(?:異な|違|一致し(?:て|ま))|(?:完了|変更|保存)できませんでした|(?:与|和)[^。！？]{0,12}(?:不符|不一致|不匹配)|未能(?:完成|保存|更改)/iu

/** It wrote done and says in the same breath that the result is not what was asked for. */
export function admitsMiss(text: string): boolean {
  return NOT_AS_ASKED.test(text)
}

export const ADMITTED_FEEDBACK =
  'You wrote done, but you say yourself that the result is not what was asked for. Put it right now. Only if that is not possible, reply with done and say plainly what is not as asked.'

export const DRAGGED_FEEDBACK =
  'Those drags ran one after another; each one moved the things the next was aimed at, so nothing after them has run. This is the screen now. Compare it with the request item by item: put right what is in the wrong place, else do the next step (with done if it is the last).'
