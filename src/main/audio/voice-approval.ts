import type { ApprovalRequest } from '@shared/events'

/**
 * Quiet arming delay after an approval card opens (adapted from Opensky `controls/answer.js`):
 * prevents trailing syllables of the user's own command from accidentally self-approving.
 */
export const VOICE_APPROVAL_ARM_MS = 160
/** A typed "yes" sent sooner than this was written before the card came up, about something else. */
export const TYPED_ANSWER_ARM_MS = 700

const APPROVE_SESSION_PATTERN =
  /^(?:(?:allow|approve|confirm|yes)\s+(?:for\s+)?(?:this\s+|the\s+)?session|allow\s+all\s+(?:for\s+)?(?:this\s+)?session|이번\s*세션\s*(?:동안\s*)?(?:허용|승인)|이\s*세션에서\s*(?:허용|승인)|세션\s*(?:동안\s*)?(?:허용|승인)|セッション中(?:は)?許可|本次(?:会话|會話)(?:允许|允許))[.!。！,\s]*$/i

const APPROVE_PATTERN =
  /^(?:yes|yeah|yep|yup|sure|ok(?:ay)?|approve|allow|confirm|go\s+ahead|do\s+it|proceed|네|예|예스|오케이|응|어|좋아|좋아요|확인|허용|승인|진행해(?:요)?|해\s*(?:줘|주세요)|그래(?:요)?|はい|うん|いいよ|許可|承認|進めて|好的|好|允许|允許|同意|确认|確認|हां|हाँ|ठीक\s+है|haan(?:\s+ji)?|th[ie]+k\s+hai)[.!。！,\s]*$/i

const DENY_PATTERN =
  /^(?:no|nope|nah|deny|cancel|reject|don'?t(?:\s+do\s+(?:that|it))?|stop|never\s*mind|abort|아니|아니요|아니오|안\s*돼|안돼|거절|취소|하지\s*마(?:세요)?|멈춰|스톱|스탑|캔슬|いいえ|だめ|ダメ|キャンセル|拒否|やめて|不要|不|取消|拒绝|拒絕|別|别|नहीं|रद्द|nahi+n?|mat\s+karo|radd(?:\s+karo)?)[.!。！,\s]*$/i

export type VoiceApprovalAnswer = 'approve' | 'approve-session' | 'deny'

// "네 진행해", "yes please", "허용해줘": a yes with the words people put around it. The bare patterns above took only
// the shortest forms, and anything else denied the card and went to the brain as a new request (TASK-57).
const YES = '(?:yes|yeah|yep|yup|sure|ok(?:ay)?|네|넵|예|예스|오케이|응|어|그래(?:요)?|좋아(?:요)?|はい|うん|いいよ|好的|好|可以|हां|हाँ|haan)'
const GO =
  '(?:please(?:\\s+do)?|go\\s+ahead|go\\s+for\\s+it|do\\s+(?:it|that)|proceed|continue|allow\\s+(?:it|that|this)|approve\\s+(?:it|that|this)|that\'?s\\s+(?:fine|ok(?:ay)?|right)|' +
  '(?:그렇게\\s*)?(?:해|진행해|계속해|허용해|승인해|확인해)(?:요|\\s*줘요?|\\s*주세요|도\\s*돼요?|도\\s*됩니다)?|그렇게\\s*해|부탁해(?:요)?|맞아(?:요)?|' +
  '許可して(?:ください)?|進めて(?:ください)?|お願い(?:します)?|继续|繼續|可以|没问题|沒問題)'
const END = '[.!。！~\\s]*$'
const APPROVE_PHRASE = new RegExp(`^(?:(?:${YES})[,、，.\\s]*){0,3}(?:${GO})${END}|^(?:${YES})(?:[,、，.\\s]*(?:${YES})){0,3}${END}`, 'i')

// What the card is about, said back to it: "보내줘" on a Send card, "눌러줘" on a click, "type it" on typed text.
const DOES_IT: ReadonlyArray<{ about: (request: ApprovalRequest) => boolean; said: RegExp }> = (
  [
    {
      about: (r) => r.reasonKey === 'hud.reasonClickSends' || r.reasonKey === 'hud.reasonEnterSubmit',
      said: "(?:send|submit|post|publish)\\s+(?:it|that|this)|(?:보내|전송해|제출해|올려|게시해)(?:요|\\s*줘요?|\\s*주세요)?|送信して(?:ください)?|送って(?:ください)?|(?:发送|發送|发吧|發吧)"
    },
    {
      about: (r) => r.action.type === 'click' || r.action.type === 'double-click',
      said: '(?:click|press|tap)\\s+(?:it|that|this)|(?:눌러|클릭해)(?:요|\\s*줘요?|\\s*주세요)?|押して(?:ください)?|(?:点击|點擊|点吧|點吧)'
    },
    {
      about: (r) => r.action.type === 'type',
      said: '(?:type|enter|write)\\s+(?:it|that|this)|(?:입력해|써|적어)(?:요|\\s*줘요?|\\s*주세요)?|入力して(?:ください)?|(?:输入|輸入)吧?'
    },
    {
      about: (r) => r.action.type === 'install-app',
      said: '(?:install|download)\\s+(?:it|that|this)|(?:깔아|설치해)(?:요|\\s*줘요?|\\s*주세요)?|(?:インストールして|入れて)(?:ください)?|(?:安装|安裝)吧?'
    },
    {
      about: (r) => r.action.type === 'open-app',
      said: '(?:open|launch)\\s+(?:it|that|this)|(?:열어|실행해)(?:요|\\s*줘요?|\\s*주세요)?|開いて(?:ください)?|(?:打开|打開)吧?'
    }
  ] as Array<{ about: (request: ApprovalRequest) => boolean; said: string }>
).map(({ about, said }) => ({ about, said: new RegExp(`^(?:(?:${YES})[,、，.\\s]*){0,3}(?:${said})${END}`, 'i') }))

const DENY_PHRASE =
  /^(?:(?:no|nope|아니(?:야|요)?|아니오|いいえ|不)[,、，.\s]+)?(?:no\s+thanks?|no\s+thank\s+you|(?:please\s+)?(?:don'?t|do\s+not)(?:\s+(?:do|send|click|press|type|open|allow))?(?:\s+(?:it|that|this))?|cancel\s+(?:it|that|this)|(?:취소|거절)해(?:\s*줘요?|\s*주세요)?|(?:보내|누르|하|열|쓰|입력하)지\s*(?:마(?:요|세요)?|말아(?:\s*줘요?|\s*주세요)?)|안\s*(?:할래|해|보내|눌러|돼)(?:요)?|됐어(?:요)?|(?:しないで|送らないで|押さないで)(?:ください)?|不要(?:发|點|点|送)?)[.!。！~\s]*$/i

/**
 * Parse a spoken approval, session-approval, or denial while an approval card is open. With `request`, a verb that
 * says the card's own action back ("보내줘" on a Send card) counts too; on any other card it is a new request.
 */
export function parseVoiceApproval(text: string, request?: ApprovalRequest): VoiceApprovalAnswer | null {
  const trimmed = text.trim()
  if (!trimmed || trimmed.length > 64) return null
  if (DENY_PATTERN.test(trimmed) || DENY_PHRASE.test(trimmed)) return 'deny'
  if (APPROVE_SESSION_PATTERN.test(trimmed)) return 'approve-session'
  if (APPROVE_PATTERN.test(trimmed) || APPROVE_PHRASE.test(trimmed)) return 'approve'
  if (request && (DOES_IT.some(({ about, said }) => about(request) && said.test(trimmed)) || saysItsLabel(trimmed, request))) return 'approve'
  return null
}

/** "보내기 눌러줘" while the card asks about the button "보내기": the card's own click, named. */
function saysItsLabel(text: string, request: ApprovalRequest): boolean {
  const label = 'label' in request.action ? request.action.label?.trim() : undefined
  if (!label) return false
  const bare = (value: string): string => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  const said = bare(text)
  const name = bare(label)
  return name.length > 0 && [...CLICKS.map((verb) => name + verb), ...['click', 'press', 'tap', 'clickthe', 'pressthe', 'tapthe'].map((verb) => verb + name)].includes(said)
}
const CLICKS = ['눌러', '눌러줘', '눌러주세요', '클릭', '클릭해', '클릭해줘', '버튼눌러줘', 'を押して', 'を押してください']

const CORRECTS =
  /말고|아니|대신|잠깐|다시|취소|틀렸|\b(?:no|not|instead|wait|rather|actually|wrong|different|other)\b|じゃなくて|違う|ではなく|待って|不是|而是|等一下|等等/i

/**
 * Words heard while a card is open that are neither an answer, a request nor a correction: the room talking, or half
 * a word. They must not cancel the card (Opensky `spokenAnswer` returns null and the question stays open).
 */
export function leavesCardOpen(text: string, soundsLikeRequest: boolean): boolean {
  return !soundsLikeRequest && !CORRECTS.test(text)
}

/**
 * True when an approval request MUST be clicked by hand rather than approved by voice
 * (adapted from Opensky `controls/cost.js` `needsHand`):
 * - Destructive actions (delete, pay, send shell commands, erase, etc.)
 * - Unlabeled raw-coordinate clicks where speech cannot verify what sits under (x, y)
 * - Number-pick confirmations where STT already had ambiguity
 */
export function needsHandApproval(request: ApprovalRequest): boolean {
  if (request.risk === 'destructive') return true
  if (request.reasonKey === 'hud.reasonNumberPick') return true
  // A browser window control is approved by looking at it and clicking (Opensky reviews by hand).
  if (request.reasonKey === 'hud.reasonBrowser') return true
  const action = request.action
  if (
    (action.type === 'click' || action.type === 'double-click' || action.type === 'triple-click' || action.type === 'right-click') &&
    (!action.label || !action.label.trim())
  ) {
    return true
  }
  return false
}
