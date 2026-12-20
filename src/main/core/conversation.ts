import type { TurnHistoryEntry } from '@shared/provider'

const SCREEN_REFERENCE =
  /\b(screen|page|window|tab|button|here|this|that\s+one|image|text\s+on)\b|화면|페이지|창|버튼|여기|저기|画面|ページ|屏幕|页面/i

const FOLLOW_UP_PATTERNS: readonly RegExp[] = [
  /^(?:wait,?\s+)?(?:why\s+did\s+you|how\s+come\s+you|what\s+did\s+you\s+(?:just\s+)?do|what\s+have\s+you\s+done|what\s+did\s+i\s+(?:just\s+)?(?:say|ask)|explain\s+what\s+you\s+(?:just\s+)?did|summarize\s+what\s+you\s+(?:just\s+)?did)\b/i,
  /^(?:방금\s*(?:왜|뭐\s*했|무엇을\s*했|내가\s*뭐)|왜\s*(?:그랬|그렇게\s*했)|지금까지\s*(?:뭐|무엇)\s*했|방금\s*한\s*(?:거|것)\s*설명)/,
  /^(?:さっき(?:何|なに)をした|なんで(?:そう|それ)した|今まで何をした)/,
  /^(?:刚才(?:做了什么|为什么|我说了什么)|为什么(?:这样|那样)做)/
]

/**
 * True when the user's message is a pure conversational follow-up about prior
 * session history (Opensky `app/conversation.js`), so the orchestrator can skip
 * screen capture, AX probing, and image upload and answer directly from history.
 */
export function isScreenFreeFollowUp(
  text: string,
  history: readonly TurnHistoryEntry[]
): boolean {
  if (history.length === 0) return false
  const trimmed = text.trim()
  if (!trimmed || trimmed.length > 160) return false
  if (SCREEN_REFERENCE.test(trimmed)) return false
  return FOLLOW_UP_PATTERNS.some((pattern) => pattern.test(trimmed))
}
