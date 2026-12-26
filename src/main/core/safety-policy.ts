import type { Action } from '@shared/actions'
import type {
  ApprovalMode,
  ApprovalScope,
  ExecutionMode,
  LocalizedTextRef,
  RiskLevel
} from '@shared/events'
import { asksToClose, deletesText, isAppName, isEverydayStep, isOrdinaryApp, isPasteCommand, type EverydayContext } from './everyday-steps'
import { hostsNamed } from './known-names'
import { carriesData, linksTo } from './links'
import { DESTRUCTIVE_KEYS, actionSignature, assessAction, isDestructiveTypedText, parseKeyCombo } from './risk'

export interface PolicyContext extends EverydayContext {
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
  /** This session's own requests from the user (trusted, never screen text), lowercase. */
  requestText?: string
  /** Active window belongs to an OS authentication/security dialog (never auto-interact). */
  systemAuthApp?: boolean
  /** In-memory rolling text typed recently in the same window (detects split shell commands; never logged). */
  recentTypedText?: string
  /** Freefall fast_path: typing plain single-line text into an ordinary SearchField/TextField (non-terminal/messenger). */
  safeTextField?: boolean
  /** Freefall Return guard: focused or targeted control is a verified AXSearchField (non-terminal/messenger). */
  safeSearchField?: boolean
  /** The whole request was heard, so an ordinary app it needs may be opened without having been named. */
  opensApps?: boolean
}

/**
 * OS-level authentication, elevation, and security prompts that Freedive MUST NEVER
 * type into, press keys in, or click automatically (Opensky `ADOPT_NEVER`).
 */
export const SYSTEM_AUTH_APPS =
  /securityagent|coreservicesuiagent|localauthentication|usernotificationcenter|credentialuibroker|authorizationhost|keychain\s*access|키체인\s*접근|consent\.exe|logonui|lockapp|polkit|gcr-prompter|pinentry/i

export function isSystemAuthApp(
  activeApp: { name?: string; title?: string; file?: string; bundleId?: string } | null | undefined
): boolean {
  if (!activeApp) return false
  const haystack = `${activeApp.name ?? ''} ${activeApp.title ?? ''} ${activeApp.file ?? ''} ${activeApp.bundleId ?? ''}`
  return SYSTEM_AUTH_APPS.test(haystack)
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

// Sites and apps people name by their everyday name ("유튜브 열어줘"): the user asked for them,
// so the guard must not treat them as a jump the screen talked the model into. Only names that
// are not ordinary words (Daum's "다음" means "next", so it is left out).
const WEB_SEARCH_WORDS =
  /\b(?:search(?:\s+the\s+web)?\s+for|look\s+up)\b|\b(?:find|search)\b.{1,100}?\b(?:on|in)\s+(?:google\s+chrome|chrome|safari|arc|firefox|edge|brave)\b|검색|찾아\s*(?:봐|줘|주세요|줄래)|検索|搜索|搜一下|查一下/i

const SERVICE_NAMES: ReadonlyArray<[string, RegExp]> = [
  ['youtube.com', /youtube|유튜브|유투브|ユーチューブ|油管|यूट्यूब/i],
  ['google.com', /google|구글|グーグル|谷歌|गूगल|gmail|지메일/i],
  ['naver.com', /naver|네이버/i],
  ['github.com', /github|깃허브|깃헙/i],
  ['netflix.com', /netflix|넷플릭스|ネットフリックス|नेटफ्लिक्स|网飞|奈飞/i],
  ['tving.com', /tving|티빙/i],
  ['wavve.com', /wavve|웨이브/i],
  ['watcha.com', /watcha|왓챠|왓차/i],
  ['laftel.net', /laftel|라프텔/i],
  ['disneyplus.com', /disney\s?(?:plus|\+)|디즈니\s?(?:플러스|\+)|ディズニープラス/i],
  ['coupangplay.com', /coupang\s?play|쿠팡\s?플레이/i],
  ['primevideo.com', /prime\s?video|amazon\s?prime|프라임\s?비디오|아마존\s?프라임|プライムビデオ/i],
  ['tv.apple.com', /apple\s?tv|애플\s?(?:tv|티비)/i],
  ['x.com', /twitter|트위터|ツイッター|\bx\.com/i],
  ['twitter.com', /twitter|트위터|ツイッター/i],
  ['facebook.com', /facebook|페이스북|フェイスブック/i],
  ['instagram.com', /instagram|인스타그램|인스타|インスタ/i],
  ['wikipedia.org', /wikipedia|위키백과|위키피디아|ウィキペディア|维基百科/i],
  ['amazon.com', /amazon|아마존|アマゾン|亚马逊/i],
  ['coupang.com', /coupang|쿠팡/i],
  ['reddit.com', /reddit|레딧/i],
  ['chatgpt.com', /chatgpt|챗\s?gpt|챗지피티/i],
  ['claude.ai', /claude|클로드/i],
  ['notion.so', /notion|노션/i],
  ['linear.app', /linear|리니어/i],
  ['figma.com', /figma|피그마/i],
  ['linkedin.com', /linkedin|링크드인/i],
  ['spotify.com', /spotify|스포티파이/i],
  ['daum.net', /\bdaum\b|다음\s?(?:넷|포털)/i],
  ['papago.naver.com', /papago|파파고/i],
  ['11st.co.kr', /\b11st\b|11번가|십일번가/i],
  ['musinsa.com', /musinsa|무신사/i],
  // A carrot too: only as the place something is looked for, or as the market.
  ['daangn.com', /daangn|\bkarrot\b|당근\s?마켓|당근(?:에서|\s?(?:열|켜|들어가))/i],
  ['gmarket.co.kr', /gmarket|지마켓/i],
  ['ohou.se', /\bohouse\b|오늘의\s?집/i],
  ['namu.wiki', /namu\s?wiki|나무\s?위키/i]
]

const APP_NAMES: ReadonlyArray<[string, RegExp]> = [
  ['calculator', /계산기|電卓|计算器|計算機/],
  ['notes', /메모(?!리)|メモ|备忘录|備忘錄/],
  ['calendar', /캘린더|달력|カレンダー|日历|日曆/],
  ['safari', /사파리/],
  ['google chrome', /크롬|chrome/i],
  ['chrome', /크롬/],
  ['arc', /아크/],
  ['brave browser', /브레이브/],
  ['mail', /메일|メール|邮件|郵件/],
  ['finder', /파인더/],
  ['terminal', /터미널|ターミナル|终端/],
  ['music', /음악\s?앱|ミュージック/],
  ['photos', /사진\s?앱|写真アプリ/],
  ['reminders', /미리\s?알림|리마인더|リマインダー|提醒事项/],
  ['system settings', /시스템\s?설정|システム設定|系统设置/],
  ['maps', /지도\s?앱|マップ/],
  ['messages', /메시지\s?앱|メッセージ/],
  ['facetime', /페이스타임/],
  ['shortcuts', /단축어/],
  ['clock', /시계\s?앱/],
  ['weather', /날씨\s?앱/],
  ['kakaotalk', /카카오톡|카톡/],
  ['slack', /슬랙/],
  ['notion', /노션/],
  ['discord', /디스코드/],
  ['zoom.us', /줌|\bzoom\b/i],
  ['obsidian', /옵시디언/],
  ['cursor', /커서/],
  ['figma', /피그마/],
  ['linear', /리니어/],
  ['keynote', /키노트/],
  ['pages', /페이지스/],
  ['numbers', /넘버스/],
  ['activity monitor', /활성\s?상태\s?보기|액티비티\s?모니터/],
  ['microsoft excel', /엑셀|excel/i],
  ['microsoft word', /워드|\bword\b/i],
  ['microsoft powerpoint', /파워포인트|ppt|powerpoint/i],
  ['textedit', /텍스트\s?편집기|テキストエディット/],
  ['preview', /미리보기\s?앱/],
  ['app store', /앱\s?스토어|앱스토어/],
  ['visual studio code', /vs\s?code|브이에스코드|비주얼\s?스튜디오\s?코드/i],
  ['spotify', /스포티파이|spotify/i]
]

/** Non-http(s) URI schemes (file://, shortcuts://, ssh://, javascript:, etc.) always require pinned confirmation. */
const NON_HTTP_URI_SCHEME = /^([a-z][a-z0-9+.-]*):/i
const HTTP_URL_MATCH = /\bhttps?:\/\/[^\s"'<>]+/gi
const IPV4_HOST = /^(?:\d{1,3}\.){3}\d{1,3}$/

/**
 * Flags phishing/exfiltration URL patterns that always require pinned confirmation:
 * - Punycode/IDN homograph labels (`xn--...`)
 * - Embedded URL credentials (`https://user:pass@host`)
 * - Non-loopback raw IP literal hosts (`http://45.33.12.1/...`, allowing localhost/127.0.0.1/[::1])
 */
export function suspiciousUrlReason(raw: string): string | null {
  const candidates = /^https?:\/\//i.test(raw.trim())
    ? [raw.trim()]
    : [...raw.matchAll(HTTP_URL_MATCH)].map((m) => m[0])
  for (const candidate of candidates) {
    try {
      const parsed = new URL(candidate)
      if (parsed.username || parsed.password) {
        return 'URL contains embedded credentials and requires confirmation'
      }
      const host = parsed.hostname.toLowerCase()
      if (host.split('.').some((label) => label.startsWith('xn--'))) {
        return `Punycode/IDN host "${host}" requires confirmation`
      }
      const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]'
      if (!isLoopback && (IPV4_HOST.test(host) || host.startsWith('['))) {
        return `Direct IP address URL "${host}" requires confirmation`
      }
    } catch {
      // ignore unparseable fragments
    }
  }
  return null
}

const BARE_DOMAIN = /\b((?:[a-z0-9-]+\.)+(?:com|net|org|io|co|kr|jp|cn|dev|app|so|me|tv|ai|gov|edu))\b/gi
// Bare domains typed into an address bar/text field (e.g. "evil.com"), excluding email addresses ("alice@example.com").
const BARE_DOMAIN_IN_TYPE =
  /(?<![@\w/.-])((?:[a-z0-9-]+\.)+(?:com|net|org|io|co|kr|jp|cn|dev|app|so|me|tv|ai|gov|edu))(?=$|[\s/:?#])/gi

/** True when a key combination performs clipboard paste (Cmd+V, Ctrl+V, Shift+Insert). */
export function isPasteKeyCombo(keys: readonly string[]): boolean {
  const combo = parseKeyCombo(keys)
  return (
    (combo.hasModifier &&
      combo.key === 'v' &&
      combo.modifiers.some((m) => m === 'cmd' || m === 'ctrl' || m === 'meta')) ||
    (combo.modifiers.includes('shift') && combo.key === 'insert')
  )
}

/** Pastes, by keys or from the menu bar. */
export const pastes = (action: Action): boolean => (action.type === 'key' ? isPasteKeyCombo(action.keys) : isPasteCommand(action))

/** Extract both explicit URL hostnames and bare domains from typed text (ignoring @-prefixed emails). */
export function extractTypedDomains(text: string): string[] {
  const domains = new Set(extractDomains(text))
  for (const match of text.matchAll(BARE_DOMAIN_IN_TYPE)) {
    if (match[1]) domains.add(match[1].toLowerCase())
  }
  return [...domains]
}

/** Sites and apps the user's own request names, by address or everyday name. */
export function scopeFromRequest(text: string): { domains: string[]; apps: string[] } {
  const domains = new Set(extractDomains(text))
  for (const match of text.matchAll(BARE_DOMAIN)) if (match[1]) domains.add(match[1].toLowerCase())
  for (const [domain, name] of SERVICE_NAMES) if (name.test(text)) domains.add(domain)
  for (const host of hostsNamed(text)) domains.add(host)
  // "search for weather", "날씨 검색해줘": a web search asks for the search page Freedive opens for it.
  if (WEB_SEARCH_WORDS.test(text)) domains.add('google.com')
  const apps = APP_NAMES.filter(([, name]) => name.test(text)).map(([app]) => app)
  return { domains: [...domains], apps }
}

/** `www.youtube.com` and `m.youtube.com` are inside `youtube.com`. */
function domainInScope(domain: string, scope: ReadonlySet<string>): boolean {
  const host = domain.replace(/^www\./, '')
  for (const allowed of scope) {
    const base = allowed.replace(/^www\./, '')
    if (host === base || host.endsWith(`.${base}`)) return true
  }
  return false
}

/** An app is in scope once opened, or when the user's own words name it ("open Slack"). */
function appInScope(app: string, ctx: PolicyContext): boolean {
  if (ctx.sessionApps.has(app)) return true
  const text = ctx.requestText ?? ''
  if (app.length < 3) return false
  const escaped = app.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&')
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?:$|[^\\p{L}\\p{N}])`, 'u').test(text)
}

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
const HARMLESS = new Set(['move', 'wait', 'say', 'annotate', 'inspect', 'read', 'ask', 'done'])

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

  if (
    ctx.systemAuthApp &&
    (action.type === 'type' ||
      action.type === 'key' ||
      action.type === 'click' ||
      action.type === 'double-click' ||
      action.type === 'triple-click' ||
      action.type === 'drag' ||
      action.type === 'right-click')
  ) {
    return {
      effect: 'block',
      risk: 'destructive',
      reason: 'Interacting with a system authentication or security dialog is blocked',
      reasonKey: 'hud.reasonSecureFieldBlocked',
      preview,
      previewKeys,
      scopes: ['once'],
      pinned: true,
      scopeChange: false,
      signature
    }
  }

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

  // Close clipboard paste bypass on focused secure password fields.
  if (ctx.secureFieldFocused && pastes(action)) {
    return {
      effect: 'block',
      risk: 'destructive',
      reason: 'Pasting into a secure password field is blocked',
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

  // Closing paste gap on sensitive password/payment windows: pasting clipboard contents
  // into a sensitive window requires pinned confirmation instead of bypassing the type block.
  if (ctx.sensitiveTitle) {
    if (pastes(action)) {
      return {
        effect: 'ask',
        risk: 'destructive',
        reason: 'Pasting into a window that looks like a password or payment form requires confirmation',
        reasonKey: 'hud.reasonSensitiveTitleBlocked',
        preview,
        previewKeys,
        scopes: ['once'],
        pinned: true,
        scopeChange: false,
        signature
      }
    }
  }

  // Non-http(s) URI schemes (shortcuts://, file://, ssh://, vscode://, javascript:, data:)
  // can execute arbitrary local actions or handlers: always require pinned confirmation.
  if (action.type === 'open-app') {
    const schemeMatch = NON_HTTP_URI_SCHEME.exec(action.app.trim())
    const scheme = schemeMatch?.[1]?.toLowerCase()
    if (scheme && scheme !== 'http' && scheme !== 'https') {
      // Allow Windows drive letters like C:\... (single char) to be handled normally.
      if (scheme.length > 1) {
        return {
          effect: 'ask',
          risk: 'destructive',
          reason: `Opening custom URI scheme "${scheme}:" requires confirmation`,
          reasonKey: 'hud.reasonDestructiveGeneric',
          preview,
          previewKeys,
          scopes: ['once'],
          pinned: true,
          scopeChange: true,
          signature
        }
      }
    }
  }

  // Suspicious http(s) URLs (punycode/IDN homographs, embedded credentials, non-loopback IP literals)
  // always require pinned confirmation whether opened directly or typed.
  if (action.type === 'open-app' || action.type === 'type') {
    const suspicious = suspiciousUrlReason(action.type === 'open-app' ? action.app : action.text)
    if (suspicious) {
      return {
        effect: 'ask',
        risk: 'destructive',
        reason: suspicious,
        reasonKey: 'hud.reasonDestructiveGeneric',
        preview,
        previewKeys,
        scopes: ['once'],
        pinned: true,
        scopeChange: true,
        signature
      }
    }
  }

  // Rolling split-command guard: catches destructive shell commands split across
  // consecutive `type` actions ("rm " + "-rf /") or submitted via Enter.
  if (ctx.recentTypedText) {
    const combined =
      action.type === 'type'
        ? `${ctx.recentTypedText}${action.text}`
        : action.type === 'key' && /^(?:enter|return|numpadenter)$/i.test(parseKeyCombo(action.keys).key)
          ? ctx.recentTypedText
          : ''
    if (combined && isDestructiveTypedText(combined)) {
      return {
        effect: 'ask',
        risk: 'destructive',
        reason: 'Combined typed text forms a destructive shell command',
        reasonKey: 'hud.reasonDestructiveTyping',
        preview: [...preview, 'May delete data'],
        previewKeys: [...previewKeys, { key: 'hud.previewMayDelete' }],
        scopes: ['once'],
        pinned: true,
        scopeChange: false,
        signature
      }
    }
  }

  // Emptying a text field, or deleting a word or line in it, is editing: ⌘Z brings it back (2026-12-23: it asked each time).
  const editsText = action.type === 'key' && ctx.approvalMode !== 'ask' && ctx.writingField === true && ctx.appKind !== 'terminal' && deletesText(action.keys)

  // Select All, then Delete: everything selected goes at once (Mail moves every message to the Trash).
  // Skydive slows or refuses bulk deletes; here it is asked every time.
  if (action.type === 'key' && ctx.afterSelectAll && !editsText) {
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
    // An address opened as an "app" (instant "유튜브 열어줘") is a site: the domain scope applies.
    const openedDomains = action.type === 'open-app' ? extractDomains(action.app.trim()) : []
    // A plain page opens without a question; an address with something written into it is shown first.
    const leavesWith = (domain: string, text: string): boolean => ctx.approvalMode === 'ask' || linksTo(domain, text).some(carriesData)
    for (const domain of openedDomains) {
      if (!domainInScope(domain, ctx.sessionDomains) && leavesWith(domain, action.type === 'open-app' ? action.app : '')) {
        scopeReasons.push({
          text: `Opening ${domain} is outside this session's domain scope`,
          key: 'hud.reasonScopeDomain',
          params: { domain }
        })
      }
    }
    if (action.type === 'open-app' && openedDomains.length === 0) {
      const app = action.app.trim().toLowerCase()
      // Opening Calendar for "내일 3시 회의 잡아줘" only shows it; what is done there is still judged step by step.
      // With full access any installed app opens, a terminal too: what is typed there is judged by itself.
      const ordinary =
        (ctx.opensApps === true && ctx.approvalMode !== 'ask' && isOrdinaryApp(action.app)) ||
        (ctx.approvalMode === 'full-access' && isAppName(action.app))
      if (!ordinary && !appInScope(app, ctx)) {
        scopeReasons.push({
          text: `Opening ${action.app} is outside this session's app scope`,
          key: 'hud.reasonScopeOpenApp',
          params: { app: action.app }
        })
      }
    }
    if (action.type === 'type') {
      for (const domain of extractTypedDomains(action.text)) {
        if (!domainInScope(domain, ctx.sessionDomains) && leavesWith(domain, action.text)) {
          scopeReasons.push({
            text: `Typing a link to ${domain} is outside this session's domain scope`,
            key: 'hud.reasonScopeDomain',
            params: { domain }
          })
        }
      }
    }
  }

  const scopeChange = scopeReasons.length > 0
  reasons.push(...scopeReasons.map((item) => item.text))

  // Closing what the user said to close, or anything with full access: an app with unsaved work asks about it itself.
  const closes =
    assessment.reasonKey === 'hud.reasonQuitClose' &&
    (ctx.approvalMode === 'full-access' || (ctx.approvalMode === 'risky-only' && (ctx.ownWords === true || asksToClose(ctx.saidNow ?? ''))))
  if ((editsText || closes) && !scopeChange) {
    return {
      effect: 'allow',
      risk: 'safe',
      reason: editsText ? 'Edits text in a field' : 'Closes what it was told to',
      reasonKey: 'hud.reasonSafe',
      preview,
      previewKeys,
      scopes: [],
      pinned: false,
      scopeChange: false,
      signature
    }
  }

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

  // Freefall `fast_path`: typing short single-line plain text (no newlines, no URLs,
  // not submitting — unless targeting a verified AXSearchField) into an ordinary
  // SearchField/TextField in risky-only mode runs smoothly without a modal pause.
  if (
    action.type === 'type' &&
    ctx.approvalMode === 'risky-only' &&
    (ctx.safeTextField === true || ctx.safeSearchField === true) &&
    (!action.submit || ctx.safeSearchField === true) &&
    action.text.length <= 200 &&
    !/[\r\n]/.test(action.text)
  ) {
    return {
      effect: 'allow',
      risk: 'safe',
      reason: ctx.safeSearchField && action.submit ? 'Safe search field submission' : 'Safe single-line text field input',
      reasonKey: 'hud.reasonSafe',
      preview,
      previewKeys,
      scopes: [],
      pinned: false,
      scopeChange: false,
      signature
    }
  }

  // Freefall Return guard: pressing Enter inside a verified non-terminal/non-messenger
  // AXSearchField executes a search rather than sending a message or shell command.
  if (
    action.type === 'key' &&
    ctx.approvalMode === 'risky-only' &&
    ctx.safeSearchField === true
  ) {
    const combo = parseKeyCombo(action.keys)
    if (!combo.hasModifier && /^(?:enter|return|numpadenter)$/i.test(combo.key)) {
      return {
        effect: 'allow',
        risk: 'safe',
        reason: 'Safe search field Enter',
        reasonKey: 'hud.reasonSafe',
        preview,
        previewKeys,
        scopes: [],
        pinned: false,
        scopeChange: false,
        signature
      }
    }
  }

  if (ctx.approvalMode === 'risky-only' && isEverydayStep(action, ctx)) {
    return {
      effect: 'allow',
      risk: 'safe',
      reason: 'Everyday step',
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
