import type { Action } from '@shared/actions'
import type {
  ApprovalMode,
  ApprovalScope,
  ExecutionMode,
  LocalizedTextRef,
  RiskLevel
} from '@shared/events'
import { DESTRUCTIVE_KEYS, actionSignature, assessAction, parseKeyCombo } from './risk'

export interface PolicyContext {
  approvalMode: ApprovalMode
  executionMode: ExecutionMode
  /** Signatures already approved for the session or process ("always"). */
  approved: ReadonlySet<string>
  /** Apps already brought into this session's scope. */
  sessionApps: ReadonlySet<string>
  /** Domains already seen in this session's scope. */
  sessionDomains: ReadonlySet<string>
  secureFieldFocused: boolean
  promptInjectionGuard: boolean
  /** Active window title/app looks like a password, payment or OTP form. */
  sensitiveTitle?: boolean
  /** The last step that changed anything was Select All. */
  afterSelectAll?: boolean
}

export interface PolicyDecision {
  effect: 'allow' | 'ask' | 'block'
  risk: RiskLevel
  reason: string
  reasonKey?: string
  reasonParams?: Record<string, string | number>
  preview: string[]
  previewKeys?: LocalizedTextRef[]
  scopes: ApprovalScope[]
  pinned: boolean
  scopeChange: boolean
  signature: string
}

const URL_PATTERN = /\bhttps?:\/\/([a-z0-9.-]+)(?:[/:?#]|$)/gi

/** Extract hostnames (lowercase) from free text. */
export function extractDomains(text: string): string[] {
  const domains = new Set<string>()
  for (const match of text.matchAll(URL_PATTERN)) {
    const host = match[1]?.toLowerCase()
    if (host) domains.add(host)
  }
  return [...domains]
}

interface ScopeReason {
  text: string
  key: string
  params?: Record<string, string | number>
}

// Steps that change nothing on screen never need an OK.
const HARMLESS = new Set(['move', 'wait', 'say', 'annotate', 'ask', 'done'])

/**
 * Decide what must happen before an action runs. Safety invariants:
 * - typing into a secure password field is always blocked;
 * - destructive actions are pinned: asked every time, never remembered;
 * - crossing the session's app/domain scope always asks while the guard is on;
 * - non-safe actions follow the approval mode, with session memory for risky actions.
 * - "Always ask" also asks before every step that touches the screen.
 */
export function evaluateAction(action: Action, ctx: PolicyContext): PolicyDecision {
  const assessment = assessAction(action)
  const signature = actionSignature(action)
  const preview = [...assessment.preview]
  const previewKeys: LocalizedTextRef[] = [...(assessment.previewKeys ?? [])]
  const reasons = [...assessment.reasons]
  const scopeReasons: ScopeReason[] = []

  if (action.type === 'type' && ctx.secureFieldFocused) {
    return {
      effect: 'block',
      risk: 'destructive',
      reason: 'Typing into a secure password field is blocked',
      reasonKey: 'hud.reasonSecureFieldBlocked',
      preview,
      previewKeys,
      scopes: ['once'],
      pinned: true,
      scopeChange: false,
      signature
    }
  }

  if (action.type === 'type' && ctx.sensitiveTitle) {
    return {
      effect: 'block',
      risk: 'destructive',
      reason: 'Typing into a window that looks like a password or payment form is blocked',
      reasonKey: 'hud.reasonSensitiveTitleBlocked',
      preview,
      previewKeys,
      scopes: ['once'],
      pinned: true,
      scopeChange: false,
      signature
    }
  }

  // Select All, then Delete: everything selected goes at once (Mail moves every message to the Trash).
  // Skydive slows or refuses bulk deletes; here it is asked every time.
  if (action.type === 'key' && ctx.afterSelectAll) {
    const combo = parseKeyCombo(action.keys)
    if (!combo.hasModifier && DESTRUCTIVE_KEYS.has(combo.key)) {
      return {
        effect: 'ask',
        risk: 'destructive',
        reason: 'Deletes everything selected',
        reasonKey: 'hud.reasonDeleteAll',
        preview: [...preview, 'May delete data'],
        previewKeys: [...previewKeys, { key: 'hud.previewMayDelete' }],
        scopes: ['once'],
        pinned: true,
        scopeChange: false,
        signature
      }
    }
  }

  if (ctx.promptInjectionGuard) {
    if (action.type === 'open-app') {
      const app = action.app.trim().toLowerCase()
      if (!ctx.sessionApps.has(app)) {
        scopeReasons.push({
          text: `Opening ${action.app} is outside this session's app scope`,
          key: 'hud.reasonScopeOpenApp',
          params: { app: action.app }
        })
      }
    }
    if (action.type === 'type') {
      for (const domain of extractDomains(action.text)) {
        if (!ctx.sessionDomains.has(domain)) {
          scopeReasons.push({
            text: `Typing a link to ${domain} is outside this session's domain scope`,
            key: 'hud.reasonScopeDomain',
            params: { domain }
          })
        }
      }
    }
    if (action.type === 'key') {
      const combo = parseKeyCombo(action.keys)
      if (combo.hasModifier && combo.key === 'l') {
        scopeReasons.push({
          text: 'Focusing the address bar can leave the current site',
          key: 'hud.reasonScopeAddressBar'
        })
      }
    }
  }

  const scopeChange = scopeReasons.length > 0
  reasons.push(...scopeReasons.map((item) => item.text))

  // Destructive and pinned actions never earn an "always" scope.
  if (assessment.risk === 'destructive' || assessment.pinned) {
    return {
      effect: 'ask',
      risk: assessment.risk,
      reason: reasons[0] ?? 'Destructive action requires confirmation',
      ...(assessment.reasonKey
        ? { reasonKey: assessment.reasonKey, reasonParams: assessment.reasonParams }
        : scopeReasons[0]
          ? { reasonKey: scopeReasons[0].key, reasonParams: scopeReasons[0].params }
          : { reasonKey: 'hud.reasonDestructiveGeneric' }),
      preview,
      previewKeys,
      scopes: ['once'],
      pinned: true,
      scopeChange,
      signature
    }
  }

  if (scopeChange) {
    const firstScope = scopeReasons[0]!
    return {
      effect: 'ask',
      risk: assessment.risk,
      reason: firstScope.text,
      reasonKey: firstScope.key,
      ...(firstScope.params ? { reasonParams: firstScope.params } : {}),
      preview: [...preview, ...scopeReasons.map((item) => item.text)],
      previewKeys: [
        ...previewKeys,
        ...scopeReasons.map((item) => ({
          key: item.key,
          ...(item.params ? { params: item.params } : {})
        }))
      ],
      scopes: ['once', 'session'],
      pinned: false,
      scopeChange,
      signature
    }
  }

  // "Always ask" means it: anything that touches the screen waits for an OK.
  if (assessment.risk === 'safe' && ctx.approvalMode === 'ask' && !HARMLESS.has(action.type)) {
    return {
      effect: 'ask',
      risk: 'safe',
      reason: 'Always ask is on',
      reasonKey: 'hud.reasonAlwaysAsk',
      preview,
      previewKeys,
      scopes: ['once'],
      pinned: false,
      scopeChange: false,
      signature
    }
  }

  if (assessment.risk === 'safe') {
    return {
      effect: 'allow',
      risk: 'safe',
      reason: 'Safe action',
      reasonKey: 'hud.reasonSafe',
      preview,
      previewKeys,
      scopes: [],
      pinned: false,
      scopeChange: false,
      signature
    }
  }

  // risk === 'risky'
  if (ctx.approvalMode === 'full-access') {
    return {
      effect: 'allow',
      risk: 'risky',
      reason: 'Full access allows risky actions',
      reasonKey: 'hud.reasonFullAccess',
      preview,
      previewKeys,
      scopes: [],
      pinned: false,
      scopeChange: false,
      signature
    }
  }

  if (ctx.approvalMode === 'risky-only' && ctx.approved.has(signature)) {
    return {
      effect: 'allow',
      risk: 'risky',
      reason: 'Previously approved in this session',
      reasonKey: 'hud.reasonPreviouslyApproved',
      preview,
      previewKeys,
      scopes: [],
      pinned: false,
      scopeChange: false,
      signature
    }
  }

  return {
    effect: 'ask',
    risk: 'risky',
    reason: reasons[0] ?? 'Risky action requires confirmation',
    ...(assessment.reasonKey
      ? { reasonKey: assessment.reasonKey, reasonParams: assessment.reasonParams }
      : { reasonKey: 'hud.reasonRiskyGeneric' }),
    preview,
    previewKeys,
    scopes: ctx.approvalMode === 'ask' ? ['once'] : ['once', 'session'],
    pinned: false,
    scopeChange: false,
    signature
  }
}
