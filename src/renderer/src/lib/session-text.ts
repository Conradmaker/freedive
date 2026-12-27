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
  'Held the draft after your steer.': 'demoHeldDraft',
  // The engine's own stops: the verdict already says "Stopped", so these name the cause.
  'Stopped after 3 failed steps in a row.': 'stoppedFailures',
  'Stopped: the same steps were repeated and changed nothing.': 'stoppedRound',
  'Stopped: no answer to the question.': 'stoppedNoAnswer',
  'Stopped after 3 consecutive steps with no visible screen change.': 'stoppedNoChange'
}

const STOP_REASON_KEYS: Record<string, string> = {
  user: 'stopReasonUser',
  escape: 'stopReasonEscape',
  skipped: 'stopReasonSkipped',
  interrupted: 'stopReasonInterrupted',
  restart: 'stopReasonRestart',
  clear: 'stopReasonClear',
  hotkey: 'stopReasonHotkey',
  tray: 'stopReasonTray',
  voice: 'stopReasonVoice',
  display: 'stopReasonDisplay',
  locked: 'stopReasonLocked'
}

/** "The model didn’t answer in time. Try again.": what happened, and what helps. */
export function inTwo(text: string): [string, string?] {
  const [, first, rest] = /^(.+?)[.。।]\s*(.+)$/su.exec(text) ?? []
  return first && rest ? [first, rest] : [text]
}

export function localizeSessionText(
  text: string | undefined,
  t: (key: string, params?: Record<string, string | number>) => string
): string | undefined {
  if (!text) return text
  const trimmed = text.trim()
  const demoKey = DEMO_SUMMARY_KEYS[trimmed]
  if (demoKey) return t(demoKey)
  const limit = /^Stopped after reaching the (\d+)-step limit\.$/.exec(trimmed)
  if (limit) return t('stoppedStepLimit', { count: Number(limit[1]) })
  // The engine's own answers, when no model wrote one.
  const own = /^(?:Pressed “(.+)”|“(.+)” is already (on|off))\.$/s.exec(trimmed)
  if (own) return own[1] ? t('pressedName', { name: own[1] }) : t(own[3] === 'on' ? 'alreadyOn' : 'alreadyOff', { name: own[2] ?? '' })
  const stopMatch = /^Stopped \((.+)\)$/.exec(trimmed)
  if (stopMatch) {
    const rawReason = stopMatch[1] ?? ''
    const reasonKey = STOP_REASON_KEYS[rawReason]
    return t('stoppedWithReason', { reason: reasonKey ? t(reasonKey) : rawReason })
  }
  return text
}

type ActivityT = (key: string, params?: Record<string, string | number>) => string

function localizeActionDescription(desc: string, t: ActivityT): string {
  const typeCount = /^Type (\d+) characters$/.exec(desc)
  if (typeCount) return t('activityTypeCount', { count: Number(typeCount[1]) })
  const key = /^Key (.+)$/.exec(desc)
  if (key) return t('activityKey', { keys: key[1] ?? '' })
  const open = /^Open (.+)$/.exec(desc)
  if (open) return t('actionOpenApp', { app: open[1] ?? '' })
  const pointer = /^(click|double-click|right-click|move) at (-?\d+),(-?\d+)$/.exec(desc)
  if (pointer) {
    const keyName =
      pointer[1] === 'double-click'
        ? 'actionDoubleClick'
        : pointer[1] === 'right-click'
          ? 'actionRightClick'
          : pointer[1] === 'move'
            ? 'actionMove'
            : 'actionClick'
    return t(keyName, { x: pointer[2] ?? '', y: pointer[3] ?? '' })
  }
  // Most clicks carry the control's name ("click “Send”"), as the step list shows them.
  const labeled = /^(click|double-click|right-click) “(.*)”$/.exec(desc)
  if (labeled) {
    const keyName = labeled[1] === 'double-click' ? 'actionDoubleClickLabel' : labeled[1] === 'right-click' ? 'actionRightClickLabel' : 'actionClickLabel'
    return t(keyName, { label: labeled[2] ?? '' })
  }
  const drag = /^Drag (-?\d+),(-?\d+) to (-?\d+),(-?\d+)$/.exec(desc)
  if (drag) return t('actionDrag', { x1: drag[1] ?? '', y1: drag[2] ?? '', x2: drag[3] ?? '', y2: drag[4] ?? '' })
  const wait = /^Wait (\d+) ms$/.exec(desc)
  if (wait) return t('actionWait', { ms: wait[1] ?? '' })
  const scroll = /^Scroll (down|up|left|right)$/.exec(desc)
  if (scroll) {
    const dirKey =
      scroll[1] === 'up'
        ? 'directionUp'
        : scroll[1] === 'left'
          ? 'directionLeft'
          : scroll[1] === 'right'
            ? 'directionRight'
            : 'directionDown'
    return t('activityScroll', { direction: t(dirKey) })
  }
  const say = /^Say “(.*)”$/.exec(desc)
  if (say) return t('actionSay', { text: say[1] ?? '' })
  const annotate = /^Annotate \((.+)\)$/.exec(desc)
  if (annotate) return t('actionAnnotatePlain')
  const ask = /^Ask: (.*)$/.exec(desc)
  if (ask) return t('actionAsk', { question: ask[1] ?? '' })
  if (desc === 'Done') return t('actionDone')
  const done = /^Done: (.*)$/.exec(desc)
  if (done) return t('actionDoneSummary', { summary: done[1] ?? '' })
  return desc
}

/** What the engine writes in a step's detail, as `namespace.key`: the step list and the Activity log say it the same way. */
export const DETAIL_KEY: Record<string, string> = {
  'repeat-no-change': 'errors.repeatNoChange',
  'stale-target': 'errors.staleTarget',
  'post-check-unverified': 'errors.postCheckUnverified',
  'Dry run: input not injected': 'session.dryRunNotInjected',
  'Recorded by dry-run driver': 'session.dryRunRecorded',
  'Denied by user': 'session.approvalResolvedDenied',
  'Approval expired': 'session.activityApprovalExpired',
  'own-ui': 'session.detailOwnUi',
  'excluded-app': 'session.detailExcludedApp',
  'teach-only': 'session.detailTeachOnly',
  'app-not-found': 'session.detailAppNotFound',
  'app-ambiguous': 'session.detailAppAmbiguous',
  'Action failed': 'session.detailActionFailed'
}

function localizeActionDetail(detail: string, t: ActivityT, tError: (key: string) => string): string {
  const [ns, key] = DETAIL_KEY[detail]?.split('.') ?? []
  if (!key) return detail
  return ns === 'errors' ? tError(key) : t(key)
}

/**
 * Activity log summaries are generated by the controller in English. Map the
 * known grammar back to localized session copy; user transcripts, model text
 * and unknown provider diagnostics pass through unchanged.
 */
export function localizeActivitySummary(
  summary: string,
  type: string,
  t: ActivityT,
  tError: (key: string) => string = (key) => key
): string {
  const trimmed = summary.trim()
  const approval = /^Approval (allow|deny)(?: \((once|session)\))?$/.exec(trimmed)
  if (approval) {
    const base = t(approval[1] === 'allow' ? 'activityApprovalAllowed' : 'activityApprovalDenied')
    if (!approval[2]) return base
    const scopeKey = approval[2] === 'session' ? 'approvalScopeSession' : 'approvalScopeOnce'
    return `${base} · ${t(scopeKey)}`
  }
  const timeReached = /^Session time budget reached \((\d+) min\)$/.exec(trimmed)
  if (timeReached) return t('activityBudgetTimeReached', { minutes: timeReached[1] ?? '' })
  if (trimmed === 'Frame budget reached') return t('activityBudgetFrames')
  if (trimmed === 'Request budget reached') return t('activityBudgetRequests')
  const budgetUsed = /^Session has used (\d+)% of its time budget$/.exec(trimmed)
  if (budgetUsed) return t('activityBudgetWarn', { percent: budgetUsed[1] ?? '' })
  const budgetLevel = /^Budget (ok|warn|exceeded)$/.exec(trimmed)
  if (budgetLevel) {
    const levelKey =
      budgetLevel[1] === 'ok'
        ? 'budgetOnTrack'
        : budgetLevel[1] === 'warn'
          ? 'budgetWarning'
          : 'budgetExceeded'
    return t('activityBudgetLevel', { level: t(levelKey) })
  }
  if (trimmed === 'Session ended') return t('activitySessionEnded')
  if (trimmed === 'Provider timed out (recoverable)') return t('activityProviderTimeout')
  if (trimmed === 'Approval expired') return t('activityApprovalExpired')
  if (trimmed === 'Planning next actions') return t('activityPlanningNext')
  const planned = /^(\d+) actions? planned$/.exec(trimmed)
  if (planned) return t('activityActionsPlanned', { count: Number(planned[1] ?? 0) })

  const action = /^(.*) · (done|blocked|error|skipped)(?: — (.*))?$/.exec(trimmed)
  if (action) {
    const statusKey =
      action[2] === 'done'
        ? 'statusDone'
        : action[2] === 'blocked'
          ? 'statusBlocked'
          : action[2] === 'error'
            ? 'statusError'
            : 'statusSkipped'
    const desc = localizeActionDescription(action[1] ?? '', t)
    const status = t(statusKey)
    const detail = action[3] ? localizeActionDetail(action[3], t, tError) : ''
    return detail ? `${desc} · ${status} · ${detail}` : `${desc} · ${status}`
  }

  // What the user said stays as said; an error may be one of the engine's own lines.
  if (type === 'transcript') return summary
  const localized = localizeSessionText(trimmed, t)
  if (localized && localized !== trimmed) return localized
  return summary
}

/** Engine error codes with a plain cause and next step; any other error shows its own text. */
const ERROR_KEYS: Record<string, string> = {
  stuck: 'stuck',
  'provider-auth': 'providerAuth',
  'provider-rate': 'providerRate',
  'provider-model': 'providerModel',
  'provider-vision': 'providerVision',
  'provider-timeout': 'providerTimeout',
  'provider-offline': 'providerOffline',
  'provider-busy': 'providerBusy',
  'invalid-plan': 'invalidPlan',
  broke: 'generic'
}

/** The `errors` key for an engine error code, or nothing when its text is shown as it is. */
export function errorKey(code?: string): string | undefined {
  return code ? ERROR_KEYS[code] : undefined
}

/**
 * "80% of 30 min used" once a run passes its warn line (Settings › Safety › Limits); it stops at 100%.
 * Empty otherwise, so callers can show it only when there is something to say.
 */
export function budgetNote(
  budget: { level: string; stats?: { elapsedMs: number }; at?: number } | undefined,
  minutes: number | undefined,
  now: number,
  t: (key: string, params: Record<string, string | number>) => string
): string {
  if (budget?.level !== 'warn' || !minutes) return ''
  // The session's own clock, not the view's: a view can span sessions.
  const elapsed = (budget.stats?.elapsedMs ?? 0) + Math.max(0, now - (budget.at ?? now))
  return t('budgetNote', { percent: Math.min(99, Math.round(elapsed / (minutes * 600))), minutes })
}

