import type { Action } from '@shared/actions'
import { HAS_DEICTIC } from './prompt'

/**
 * Text-first step: the first planning call of a turn goes without the screenshot when the screen's controls
 * are listed and the request is to do something with them. Freefall resolves a target the same way, by its
 * accessibility name first and its pixels only when that fails (`live/resolve.py`). Measured 12-20 on
 * Antigravity (gemini-helium-low, 12 interleaved rounds, settings screen): first action p50 2.34 s with the
 * 1280 px frame, 2.00 s without, p90 2.99 s and 2.17 s, all 12 right both ways. The frame is still captured
 * on this machine (the post-click check compares it); it is only not sent. A reply the list cannot ground
 * brings the screenshot on the next step.
 */

/** At least this many labeled controls, or the list is too thin to act from. */
export const BLIND_MIN_ELEMENTS = 4

// Questions and reading need the screen's content, which the control list does not carry.
const QUESTION =
  /[?？]|\b(?:what|what's|whats|how|why|where|when|who|which|whose|is|are|was|were|does|do|did|can|could|should|would|will)\b|뭐|무엇|무슨|어떻게|어디|언제|왜|누구|몇|인가요|나요|ㄴ가요|는지|을까|를까|일까|니\s*$|냐\s*$|까\s*$|ですか|ますか|何|どこ|なぜ|什么|怎么|哪|为什么|吗/i
const READS =
  /\b(?:read|summari[sz]e|explain|describe|tell me|say|look (?:at|for|up)|see (?:what|if|whether|how|which)|check|find|show me|compare|translate)\b|읽어|요약|설명|알려|말해|봐\s*줘|보여|찾아|확인|비교|번역|読んで|要約|説明|教えて|探して|读|总结|解释|告诉|找/i
// Words about how things look: only the picture shows them.
const VISUAL =
  /\b(?:red|green|blue|yellow|orange|purple|pink|black|white|gr[ae]y|colou?r|icon|image|picture|photo|logo|avatar|thumbnail|left|right|top|bottom|corner|above|below|under|next to|big|small|bigger|smaller)\b|빨간|파란|초록|노란|검은|흰|회색|색|아이콘|이미지|그림|사진|로고|왼쪽|오른쪽|위쪽|아래쪽|위에|아래|옆에|구석|큰|작은|赤|青|緑|色|アイコン|画像|写真|左|右|上|下|红|蓝|绿|颜色|图标|图片|照片/i

// "Can you turn on Wi-Fi" asks for a deed, not an answer.
const POLITE = /^(?:(?:hey|ok(?:ay)?|so)[,\s]+)?(?:(?:can|could|would|will) you\s+)?(?:please\s+)?/i

/** A request to do something with listed controls, that the list alone can answer. */
export function blindStepRequest(text: string): boolean {
  const said = text.trim().replace(POLITE, '')
  if (said.length === 0 || said.length > 120) return false
  // "click 3" means a number the user saw on screen ("show numbers"), never the list's own #3.
  if (/(?<![\d.])\d{1,3}(?![\d.])/.test(said)) return false
  return !QUESTION.test(said) && !READS.test(said) && !VISUAL.test(said) && !HAS_DEICTIC.test(said)
}

/** Enough labeled controls to act from. */
export function blindReady(elements: readonly { label: string }[] | null | undefined): boolean {
  return (elements ?? []).filter((element) => element.label.trim().length > 0).length >= BLIND_MIN_ELEMENTS
}

/**
 * Whether an action from a step planned without the screenshot can run: a pointer action needs a listed
 * control (a coordinate would be a guess), typing needs a listed field or a listed control clicked just
 * before it, and a crop or a drag needs the picture.
 */
export function groundedWithoutScreen(action: Action, previous: Action | undefined): boolean {
  switch (action.type) {
    case 'click':
    case 'double-click':
    case 'triple-click':
    case 'right-click':
      return action.element !== undefined
    case 'type':
      return action.element !== undefined || (previous?.type === 'click' && previous.element !== undefined)
    case 'scroll':
      return action.x === undefined && action.y === undefined
    case 'move':
    case 'drag':
    case 'inspect':
    case 'annotate':
      return false
    default:
      return true
  }
}

/** Feedback for the step after one the list could not ground. */
export const BLIND_LOOK_FEEDBACK =
  'The last step had no screenshot and could not act from the control list alone. The screenshot is attached now: act from it.'
