import type { ApprovalRequest } from '@shared/events'

/**
 * Quiet arming delay after an approval card opens (adapted from Opensky `controls/answer.js`):
 * prevents trailing syllables of the user's own command from accidentally self-approving.
 */
export const VOICE_APPROVAL_ARM_MS = 160

const APPROVE_SESSION_PATTERN =
  /^(?:(?:allow|approve|confirm|yes)\s+(?:for\s+)?(?:this\s+|the\s+)?session|allow\s+all\s+(?:for\s+)?(?:this\s+)?session|이번\s*세션\s*(?:동안\s*)?(?:허용|승인)|이\s*세션에서\s*(?:허용|승인)|세션\s*(?:동안\s*)?(?:허용|승인)|セッション中(?:は)?許可|本次(?:会话|會話)(?:允许|允許))[.!。！,\s]*$/i

const APPROVE_PATTERN =
  /^(?:yes|yeah|yep|yup|sure|ok(?:ay)?|approve|allow|confirm|go\s+ahead|do\s+it|proceed|네|예|응|어|좋아|좋아요|확인|허용|승인|진행해(?:요)?|해\s*(?:줘|주세요)|그래(?:요)?|はい|うん|いいよ|許可|承認|進めて|好的|好|允许|允許|同意|确认|確認|हां|हाँ|ठीक\s+है)[.!。！,\s]*$/i

const DENY_PATTERN =
  /^(?:no|nope|nah|deny|cancel|reject|don'?t(?:\s+do\s+(?:that|it))?|stop|never\s*mind|abort|아니|아니요|아니오|안\s*돼|안돼|거절|취소|하지\s*마(?:세요)?|멈춰|いいえ|だめ|ダメ|キャンセル|拒否|やめて|不要|不|取消|拒绝|拒絕|別|别|नहीं|रद्द)[.!。！,\s]*$/i

export type VoiceApprovalAnswer = 'approve' | 'approve-session' | 'deny'

/** Parse a short spoken approval, session-approval, or denial answer while an approval card is open. */
export function parseVoiceApproval(text: string): VoiceApprovalAnswer | null {
  const trimmed = text.trim()
  if (!trimmed || trimmed.length > 64) return null
  if (DENY_PATTERN.test(trimmed)) return 'deny'
  if (APPROVE_SESSION_PATTERN.test(trimmed)) return 'approve-session'
  if (APPROVE_PATTERN.test(trimmed)) return 'approve'
  return null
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
