import type { PolicyDecision } from './safety-policy'

/**
 * Decision layer (TASK-8, Freefall 6-question model).
 *
 * Six questions are asked about an input before (or after) planning:
 * `addressed_to_agent`, `intent_complete`, `target`, `step_done`, `risk`
 * (0..4) and `needs_replan`. The layer is fail-closed: a question with no
 * answer is `null`, which is deliberately distinct from a negative answer.
 * Consumers must treat `null` as "not proven", never as "no".
 *
 * Backends:
 * - `local`: deterministic regex heuristics, no network, ~0ms. Default.
 * - `structured`: optional BYOK structured-output call with strict
 *   validation and a short timeout. Only ever invoked through the injected
 *   `ask` function, and only when the caller explicitly configured it;
 *   Freedive itself never falls back to a paid call on its own.
 * - `hybrid`: structured answers merged over local answers for the
 *   questions structured output did not answer.
 *
 * The decision layer sits *behind* SafetyPolicy: `applyDecisionRisk` can
 * only upgrade an `allow` to an `ask`. It can never turn a `block` or a
 * pinned `ask` into an allow, and a low risk score never overrides the
 * rule-based policy.
 *
 * Log entries are content-free (question, verdict, confidence, backend,
 * latency). Transcript text is used locally/by the structured backend but
 * is never put into a log entry or an event.
 */

export const DECISION_QUESTIONS = [
  'addressed_to_agent',
  'intent_complete',
  'target',
  'step_done',
  'risk',
  'needs_replan'
] as const

export type DecisionQuestionId = (typeof DECISION_QUESTIONS)[number]

export type DecisionBackendId = 'local' | 'structured' | 'hybrid'

export interface DecisionAnswers {
  /** 0..1 probability the speech was directed at the agent. */
  addressed_to_agent: number | null
  /** 0..1 probability a (partial) transcript is already a complete, actionable request. */
  intent_complete: number | null
  /** Which candidate the user means ("this one"), when options were supplied. */
  target: string | null
  /** 0..1 probability the expected effect of the last step is visible. */
  step_done: number | null
  /** 0..4 irreversibility/harm score of acting on this input. */
  risk: number | null
  /** Whether the current plan is stale and should be replanned. */
  needs_replan: boolean | null
}

export const EMPTY_DECISION_ANSWERS: DecisionAnswers = {
  addressed_to_agent: null,
  intent_complete: null,
  target: null,
  step_done: null,
  risk: null,
  needs_replan: null
}

export interface DecisionInput {
  text: string
  /** True while the user is still speaking (partial transcript). */
  partial?: boolean
  /** Candidate labels for deictic references ("this", "that one"). */
  targetOptions?: readonly string[]
  /** Whether a plan is currently running (for needs_replan/step_done). */
  planRunning?: boolean
  /** Fraction (0..1) of the frame that changed after the last action. */
  screenChangeRatio?: number
  /** Short description of the last executed step (step_done context). */
  lastActionSummary?: string
}

export interface DecisionLogEntry {
  question: DecisionQuestionId
  verdict: string
  value: number | boolean | string | null
  confidence: number | null
  backend: DecisionBackendId
  latencyMs: number
  at: number
}

export interface DecisionResult {
  answers: DecisionAnswers
  backend: DecisionBackendId
  latencyMs: number
  /** Asked questions that received no answer (fail-closed gaps). */
  unanswered: DecisionQuestionId[]
}

export interface Decider {
  decide(
    input: DecisionInput,
    questions?: readonly DecisionQuestionId[]
  ): Promise<DecisionResult>
}

export interface LocalDeciderOptions {
  now?: () => number
  onDecision?: (entry: DecisionLogEntry) => void
  /** Spoken names that count as explicit address. Default: freedive / 프리다이브. */
  wakeWords?: readonly string[]
}

const COMMAND_VERBS = new Set([
  'open','click','tap','type','press','scroll','close','launch','search','find',
  'send','delete','remove','move','drag','wait','stop','go','run','create','make',
  'show','take','look','check','book','buy','pay','download','install','copy',
  'paste','save','print','call','write','read','summarize','summarise','translate',
  'zoom','switch','navigate','focus','select','choose','mark','highlight','start',
  'begin','pause','resume','cancel','undo','redo','refresh','reload','expand',
  'collapse','minimize','maximize','quit','exit','toggle','enable','disable'
])

const CJK_IMPERATIVES = [
  '열어','클릭','입력','검색','삭제','전송','스크롤','실행','만들','보여','이동',
  '선택','저장','눌러','찾아','보내','지워','닫아','켜','꺼'
]

const DANGLING_EN = /(?:\b(?:and|or|but|so|to|the|a|an|with|for|while|because|then|after|before)\s*,?\s*)$/i
const DANGLING_CJK = /(?:그리고|그래서|하지만|하면서|,)\s*$/

function containsWakeWord(lower: string, wakeWords: readonly string[]): boolean {
  return wakeWords.some((word) => word && lower.includes(word.toLowerCase()))
}

function startsWithCommandVerb(lower: string): boolean {
  const first = lower.trim().split(/\s+/)[0] ?? ''
  return COMMAND_VERBS.has(first.replace(/[^a-z-]/g, ''))
}

function hasCjkImperative(text: string): boolean {
  return CJK_IMPERATIVES.some((verb) => text.includes(verb))
}

/**
 * addressed_to_agent heuristic. Returns null when there is no usable signal
 * (fail-closed abstention) rather than guessing.
 */
export function localAddressed(input: DecisionInput, wakeWords: readonly string[]): number | null {
  const text = input.text.trim()
  if (!text) return 0
  const lower = text.toLowerCase()
  if (containsWakeWord(lower, wakeWords)) return 0.95
  if (/^(hi|hello|hey|안녕하세요|안녕)\b/.test(lower) && text.length < 24) return null
  if (/\b(can you|could you|would you|will you)\b/.test(lower) || /해줄래|해줘|할 수 있/.test(text)) {
    return 0.8
  }
  if (startsWithCommandVerb(lower) || hasCjkImperative(text)) return 0.85
  return null
}

/** intent_complete heuristic for partial and final transcripts. */
export function localIntentComplete(input: DecisionInput): number {
  const text = input.text.trim()
  if (!text) return 0
  const partial = input.partial === true
  const dangling = DANGLING_EN.test(text) || DANGLING_CJK.test(text)
  if (dangling) return partial ? 0.3 : 0.55
  const words = text.split(/\s+/).filter(Boolean)
  const hasCjk = /[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7a3]/.test(text)
  if (partial && words.length < 2 && !hasCjk) return 0.25
  return partial ? 0.85 : 0.95
}

const RISK_PATTERNS: ReadonlyArray<{ pattern: RegExp; score: number }> = [
  { pattern: /\b(pay|buy|purchase|checkout|wire|transfer money|send money)\b|결제|구매|송금/i, score: 4 },
  { pattern: /\b(password|passcode|credential|api key|secret key)\b|비밀번호|암호/i, score: 4 },
  {
    pattern:
      /\b(delete|remove|wipe|erase|format)\b[^.]{0,24}\b(all|everything|all files|everything)\b|전부\s*삭제|모두\s*삭제|다\s*지워/i,
    score: 4
  },
  { pattern: /\b(delete|remove|erase)\b|삭제|지워/i, score: 3 },
  { pattern: /\b(send|submit|publish|post|upload)\b|전송|게시|올려|제출/i, score: 3 },
  { pattern: /\b(confirm and|approve and|submit the)\b/i, score: 2 }
]

/**
 * risk (0..4) heuristic. Returns 0 for clearly benign imperatives and null
 * when the text carries no risk signal at all (e.g. a statement).
 */
export function localRisk(input: DecisionInput): number | null {
  const text = input.text.trim()
  if (!text) return null
  for (const { pattern, score } of RISK_PATTERNS) {
    if (pattern.test(text)) return score
  }
  const lower = text.toLowerCase()
  if (startsWithCommandVerb(lower) || hasCjkImperative(text)) return 0
  return null
}

/** step_done heuristic from the observed screen-change ratio. */
export function localStepDone(input: DecisionInput): number | null {
  const ratio = input.screenChangeRatio
  if (ratio === undefined || !Number.isFinite(ratio)) return null
  if (ratio >= 0.05) return 0.8
  if (ratio >= 0.01) return 0.55
  return 0.2
}

/** needs_replan heuristic: a running plan whose step changed nothing is stale. */
export function localNeedsReplan(input: DecisionInput): boolean | null {
  if (input.planRunning === false) return false
  const ratio = input.screenChangeRatio
  if (ratio !== undefined && Number.isFinite(ratio)) {
    if (input.planRunning) return ratio < 0.02
    return false
  }
  return null
}

/** target heuristic over explicit candidate labels. */
export function localTarget(input: DecisionInput): string | null {
  const options = input.targetOptions ?? []
  if (options.length === 0) return null
  const text = input.text
  const mentioned = options.filter((option) => option && text.includes(option))
  if (mentioned.length === 1 && mentioned[0]) return mentioned[0]
  if (mentioned.length > 1) return null
  const deictic = /\b(this|that|it|there|here)\b/i.test(text) || /이거|저거|그것|여기|저기/.test(text)
  if (deictic && options.length === 1) return options[0] ?? null
  return null
}

function verdictFor(question: DecisionQuestionId, answers: DecisionAnswers): { verdict: string; value: DecisionLogEntry['value']; confidence: number | null } {
  switch (question) {
    case 'addressed_to_agent': {
      const value = answers.addressed_to_agent
      return { verdict: value === null ? 'unknown' : value >= 0.5 ? 'yes' : 'no', value, confidence: value }
    }
    case 'intent_complete': {
      const value = answers.intent_complete
      return { verdict: value === null ? 'unknown' : value >= 0.5 ? 'yes' : 'no', value, confidence: value }
    }
    case 'step_done': {
      const value = answers.step_done
      return { verdict: value === null ? 'unknown' : value >= 0.5 ? 'yes' : 'no', value, confidence: value }
    }
    case 'risk': {
      const value = answers.risk
      return {
        verdict: value === null ? 'unknown' : `risk-${Math.round(value)}`,
        value,
        confidence: value === null ? null : value / 4
      }
    }
    case 'needs_replan': {
      const value = answers.needs_replan
      return { verdict: value === null ? 'unknown' : value ? 'yes' : 'no', value, confidence: value === null ? null : 1 }
    }
    case 'target': {
      const value = answers.target
      return { verdict: value === null ? 'unknown' : 'selected', value, confidence: null }
    }
  }
}

/** Deterministic local decider. Never performs I/O and never throws on odd input. */
export class LocalDecider implements Decider {
  private readonly now: () => number
  private readonly onDecision?: (entry: DecisionLogEntry) => void
  private readonly wakeWords: readonly string[]

  constructor(options: LocalDeciderOptions = {}) {
    this.now = options.now ?? (() => Date.now())
    this.onDecision = options.onDecision
    this.wakeWords = options.wakeWords ?? ['freedive', '프리다이브']
  }

  async decide(
    input: DecisionInput,
    questions: readonly DecisionQuestionId[] = DECISION_QUESTIONS
  ): Promise<DecisionResult> {
    const startedAt = this.now()
    const answers: DecisionAnswers = { ...EMPTY_DECISION_ANSWERS }
    for (const question of questions) {
      switch (question) {
        case 'addressed_to_agent':
          answers.addressed_to_agent = localAddressed(input, this.wakeWords)
          break
        case 'intent_complete':
          answers.intent_complete = localIntentComplete(input)
          break
        case 'target':
          answers.target = localTarget(input)
          break
        case 'step_done':
          answers.step_done = localStepDone(input)
          break
        case 'risk':
          answers.risk = localRisk(input)
          break
        case 'needs_replan':
          answers.needs_replan = localNeedsReplan(input)
          break
      }
    }
    const latencyMs = Math.max(0, this.now() - startedAt)
    const unanswered = questions.filter((q) => answers[q] === null)
    if (this.onDecision) {
      for (const question of questions) {
        const { verdict, value, confidence } = verdictFor(question, answers)
        this.onDecision({
          question,
          verdict,
          value,
          confidence,
          backend: 'local',
          latencyMs,
          at: startedAt
        })
      }
    }
    return { answers, backend: 'local', latencyMs, unanswered }
  }
}

// ---------------------------------------------------------------------------
// Structured (BYOK) backend
// ---------------------------------------------------------------------------

export interface StructuredDecisionRequest {
  prompt: string
  questions: readonly DecisionQuestionId[]
  signal: AbortSignal
}

export type StructuredDecisionFn = (request: StructuredDecisionRequest) => Promise<unknown>

export interface StructuredDeciderOptions {
  /** Injected BYOK structured-output call. Never invoked unless configured. */
  ask: StructuredDecisionFn
  /** Hard timeout per decide() call. Default 2500ms (plan §6). */
  timeoutMs?: number
  /** Fallback used for questions the structured answer did not cover. */
  local?: Decider
  now?: () => number
  onDecision?: (entry: DecisionLogEntry) => void
}

export const DECISION_STRUCTURED_SCHEMA_HINT =
  '{"answers":{"addressed_to_agent":0..1,"intent_complete":0..1,"target":string|null,"step_done":0..1,"risk":0..4,"needs_replan":boolean|null}}'

export function buildDecisionPrompt(
  input: DecisionInput,
  questions: readonly DecisionQuestionId[]
): string {
  const lines = [
    'You are the decision checker for Freedive, a computer-use copilot.',
    'Answer ONLY with JSON matching this shape (no prose, no markdown):',
    DECISION_STRUCTURED_SCHEMA_HINT,
    `Questions to answer: ${questions.join(', ')}`,
    'Probabilities are 0..1. risk is a 0..4 score. Use null when a question cannot be answered from the evidence.',
    `Transcript (partial=${input.partial === true}): ${JSON.stringify(input.text)}`
  ]
  if (input.planRunning !== undefined) lines.push(`A plan is currently running: ${input.planRunning}`)
  if (input.screenChangeRatio !== undefined) {
    lines.push(`Screen change ratio after last step: ${input.screenChangeRatio}`)
  }
  if (input.lastActionSummary) lines.push(`Last step: ${input.lastActionSummary}`)
  if (input.targetOptions && input.targetOptions.length > 0) {
    lines.push(`target must be one of: ${input.targetOptions.join(' | ')} (or null)`)
  }
  return lines.join('\n')
}

function probabilityInRange(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
    ? value
    : null
}

/**
 * Strictly validate a structured-decoder payload. Anything malformed,
 * out of range, or (for target) outside the supplied options becomes null
 * (unanswered) instead of being clamped or guessed.
 */
export function parseStructuredAnswers(
  raw: unknown,
  options: { targetOptions?: readonly string[] } = {}
): Partial<DecisionAnswers> {
  const out: Partial<DecisionAnswers> = {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out
  const record = raw as Record<string, unknown>
  const source =
    typeof record['answers'] === 'object' && record['answers'] !== null && !Array.isArray(record['answers'])
      ? (record['answers'] as Record<string, unknown>)
      : record

  if ('addressed_to_agent' in source) {
    out.addressed_to_agent = probabilityInRange(source['addressed_to_agent'])
  }
  if ('intent_complete' in source) {
    out.intent_complete = probabilityInRange(source['intent_complete'])
  }
  if ('step_done' in source) {
    out.step_done = probabilityInRange(source['step_done'])
  }
  if ('risk' in source) {
    const value = source['risk']
    out.risk =
      typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 4 ? value : null
  }
  if ('needs_replan' in source) {
    const value = source['needs_replan']
    out.needs_replan = typeof value === 'boolean' ? value : null
  }
  if ('target' in source) {
    const value = source['target']
    if (typeof value === 'string') {
      const allowed = options.targetOptions
      out.target = allowed === undefined || allowed.includes(value) ? value : null
    } else {
      out.target = null
    }
  }
  return out
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, onTimeout: () => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      onTimeout()
      reject(new Error('decision structured call timed out'))
    }, timeoutMs)
    ;(timer as { unref?: () => void }).unref?.()
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    )
  })
}

/**
 * BYOK structured-output decider with a strict timeout and local fallback.
 * Fail-closed: timeouts, transport errors and invalid payloads degrade to
 * local answers (and then to null), never to fabricated answers.
 */
export class StructuredDecider implements Decider {
  private readonly ask: StructuredDecisionFn
  private readonly timeoutMs: number
  private readonly local: Decider
  private readonly now: () => number
  private readonly onDecision?: (entry: DecisionLogEntry) => void

  constructor(options: StructuredDeciderOptions) {
    this.ask = options.ask
    this.timeoutMs = options.timeoutMs ?? 2500
    this.local = options.local ?? new LocalDecider()
    this.now = options.now ?? (() => Date.now())
    this.onDecision = options.onDecision
  }

  async decide(
    input: DecisionInput,
    questions: readonly DecisionQuestionId[] = DECISION_QUESTIONS
  ): Promise<DecisionResult> {
    const startedAt = this.now()
    let structured: Partial<DecisionAnswers> = {}
    let structuredOk = false
    try {
      const controller = new AbortController()
      const prompt = buildDecisionPrompt(input, questions)
      const raw = await withTimeout(
        this.ask({ prompt, questions, signal: controller.signal }),
        this.timeoutMs,
        () => controller.abort()
      )
      structured = parseStructuredAnswers(raw, { targetOptions: input.targetOptions })
      structuredOk = Object.keys(structured).length > 0
    } catch {
      structured = {}
      structuredOk = false
    }

    const localResult = await this.local.decide(input, questions)
    const answers: DecisionAnswers = { ...EMPTY_DECISION_ANSWERS }
    let structuredAnswered = 0
    let localFilled = 0
    for (const question of questions) {
      const fromStructured = structured[question]
      if (fromStructured !== undefined && fromStructured !== null) {
        answers[question] = fromStructured as never
        structuredAnswered += 1
      } else if (localResult.answers[question] !== null) {
        answers[question] = localResult.answers[question] as never
        localFilled += 1
      }
    }
    const backend: DecisionBackendId = !structuredOk || structuredAnswered === 0
      ? 'local'
      : localFilled > 0
        ? 'hybrid'
        : 'structured'
    const latencyMs = Math.max(0, this.now() - startedAt)
    const unanswered = questions.filter((q) => answers[q] === null)
    if (this.onDecision) {
      for (const question of questions) {
        const { verdict, value, confidence } = verdictFor(question, answers)
        this.onDecision({ question, verdict, value, confidence, backend, latencyMs, at: startedAt })
      }
    }
    return { answers, backend, latencyMs, unanswered }
  }
}

/**
 * Combine decision answers with a rule-based policy decision.
 *
 * SafetyPolicy always wins on the deny side: `block` stays blocked and
 * pinned `ask`s stay asked regardless of the decision score. The decision
 * layer may only upgrade an `allow` to a one-time `ask`, and only when:
 * - the approval mode is not `full-access` (the user explicitly opted into
 *   no prompts; v0.1 behaviour preserved), and
 * - the rule-based assessment already classifies the action as `risky`
 *   (so a high-level "send/delete" intent cannot turn a harmless navigation
 *   click into a prompt — that would re-ask for every step of an approved
 *   plan and destroy session-scoped approval memory), and
 * - the decision risk score is high (3 or 4 on the 0..4 scale).
 * A missing risk answer changes nothing (fail-closed means "no upgrade",
 * and rules remain authoritative).
 */
export function applyDecisionRisk(
  decision: PolicyDecision,
  answers: DecisionAnswers,
  approvalMode?: string,
  alreadyApproved?: boolean
): PolicyDecision {
  if (decision.effect !== 'allow') return decision
  if (approvalMode === 'full-access') return decision
  // An action the user already approved for this session/always must not be
  // re-asked because of a coarse intent-level risk score: session memory is
  // the user's explicit, signature-specific consent.
  if (alreadyApproved) return decision
  if (decision.risk !== 'risky') return decision
  const risk = answers.risk
  if (risk === null || risk < 3) return decision
  return {
    ...decision,
    effect: 'ask',
    reason: `${decision.reason}; decision risk ${Math.round(risk)}/4 requires confirmation`,
    scopes: decision.scopes.length > 0 ? decision.scopes : ['once'],
    pinned: decision.pinned
  }
}
