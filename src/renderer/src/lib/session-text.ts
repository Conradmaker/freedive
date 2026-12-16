/**
 * Fixed strings from the offline demo provider/studio scripts and the
 * orchestrator stop summary are shown in any UI locale (TASK-27 D-07). Map
 * them to localized session keys at render time so locale switches update
 * immediately; any other (model-generated) text passes through unchanged.
 */
const DEMO_SUMMARY_KEYS: Record<string, string> = {
  'Drafting a short reply and submitting it.': 'demoDraftReply',
  'I will clear the selected text after you confirm.': 'demoClearSelected',
  'Here is the control you asked about.': 'demoControl',
  'Opened Calculator.': 'demoOpenedCalculator',
  'Scrolled down.': 'demoScrolledDown',
  'Scrolling the page.': 'demoScrolling',
  'Clicking the main area and checking the result.': 'demoClicking',
  'Finished the demo task.': 'demoFinished',
  'Marked the control on screen.': 'demoMarkedControl',
  'Reply drafted and sent.': 'demoReplySent',
  'Cleared the selected text.': 'demoClearedSelected',
  'Stopped after approval was denied.': 'demoStoppedDenied',
  'Scrolling down (local command, zero provider cost).': 'demoLocalScroll'
}

const STOP_REASON_KEYS: Record<string, string> = {
  user: 'stopReasonUser',
  escape: 'stopReasonEscape',
  skipped: 'stopReasonSkipped',
  interrupted: 'stopReasonInterrupted',
  restart: 'stopReasonRestart',
  clear: 'stopReasonClear'
}

export function localizeSessionText(
  text: string | undefined,
  t: (key: string, params?: Record<string, string | number>) => string
): string | undefined {
  if (!text) return text
  const trimmed = text.trim()
  const demoKey = DEMO_SUMMARY_KEYS[trimmed]
  if (demoKey) return t(demoKey)
  const stopMatch = /^Stopped \((.+)\)$/.exec(trimmed)
  if (stopMatch) {
    const rawReason = stopMatch[1] ?? ''
    const reasonKey = STOP_REASON_KEYS[rawReason]
    return t('stoppedWithReason', { reason: reasonKey ? t(reasonKey) : rawReason })
  }
  return text
}
