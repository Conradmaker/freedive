import type { Action } from '@shared/actions'
/**
 * Parameterized multi-step voice workflows (Opensky saved workflows + Skydive routines).
 *
 * Users can save reusable multi-step templates with `{{param}}` placeholders by voice:
 *   "save workflow standup: open Slack then go to #daily then type Good morning {{team}}"
 *   "run workflow standup with team=engineering"
 *   "list workflows"
 *   "delete workflow standup"
 *
 * Workflows always execute through the normal Orchestrator + SafetyPolicy pipeline
 * so approvals, scope checks, and destructive blocks can never be bypassed.
 */

export interface WorkflowDefinition {
  name: string
  params: string[]
  steps: string[]
}

export type WorkflowCommand =
  | { kind: 'save'; name: string; steps: string[]; replySaved: string; replyFull: string }
  | { kind: 'run'; name: string; rawArgs: string; bindings: Record<string, string> }
  | { kind: 'list'; lang: 'en' | 'ko' }
  | { kind: 'delete'; name: string; lang: 'en' | 'ko' }
  | { kind: 'learn'; name: string; lang: 'en' | 'ko' }

export const MAX_WORKFLOWS = 20
export const MAX_WORKFLOW_STEPS = 10
const WORKFLOW_NOTE_PREFIX = 'Workflow “'
const WORKFLOW_NOTE_RE = /^Workflow “([^”]{1,40})”:\s*([\s\S]+)$/
const PARAM_RE = /\{\{\s*([a-zA-Z0-9_-]{1,32})\s*\}\}/g
const STEP_SPLIT_RE = /\s*(?:\bthen\b|->|;|그리고\s*다음|다음에|다음)\s*/i

function cleanWorkflowText(raw: string, maxLen = 160): string {
  return raw
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/```|<<<|>>>/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, maxLen)
}

export function normalizeWorkflowName(name: string): string {
  return cleanWorkflowText(name, 40)
    .toLowerCase()
    .replace(/["“”'‘’「」.,!?。，！？]/g, '')
    .trim()
}

/** Extract unique `{{param}}` placeholder names in order of first appearance. */
export function extractWorkflowParams(steps: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const step of steps) {
    for (const match of step.matchAll(PARAM_RE)) {
      const name = match[1]?.toLowerCase()
      if (name && !seen.has(name)) {
        seen.add(name)
        out.push(name)
      }
    }
  }
  return out
}

/**
 * Compile a workflow with parameter bindings into a structured multi-step goal
 * for Orchestrator. Fails closed if any `{{param}}` is missing a value.
 */
export function compileWorkflow(
  workflow: WorkflowDefinition,
  bindings: Readonly<Record<string, string>>
): { ok: true; steps: string[]; goal: string } | { ok: false; missing: string[] } {
  const normalizedBindings = new Map<string, string>()
  for (const [key, value] of Object.entries(bindings)) {
    const cleaned = cleanWorkflowText(value, 120)
    if (cleaned) normalizedBindings.set(key.trim().toLowerCase(), cleaned)
  }

  const missing = workflow.params.filter((p) => !normalizedBindings.has(p.toLowerCase()))
  if (missing.length > 0) return { ok: false, missing }

  const steps = workflow.steps.map((step) =>
    step.replace(PARAM_RE, (_full, key: string) => normalizedBindings.get(key.toLowerCase()) ?? '')
  )
  const numbered = steps.map((step, i) => `${i + 1}. ${step}`).join(' ')
  return {
    ok: true,
    steps,
    goal: `Run saved workflow "${workflow.name}" in order: ${numbered}`
  }
}

/** Parse `"k1=v1, k2=v2"` or positional argument strings into bindings. */
export function parseWorkflowBindings(
  rawArgs: string,
  params: readonly string[]
): Record<string, string> {
  const trimmed = rawArgs.trim()
  if (!trimmed) return {}
  const out: Record<string, string> = {}
  const kvMatches = [...trimmed.matchAll(/([a-zA-Z0-9_-]{1,32})\s*(?:=|:)\s*([^,;]+)/g)]
  if (kvMatches.length > 0) {
    for (const match of kvMatches) {
      const key = match[1]?.trim().toLowerCase()
      const val = match[2]?.trim()
      if (key && val) out[key] = val
    }
    return out
  }
  // Single positional value binds to the first declared parameter.
  if (params.length === 1 && params[0]) {
    out[params[0]] = trimmed
  } else if (params.length > 1) {
    const parts = trimmed.split(/\s*,\s*/).filter(Boolean)
    for (let i = 0; i < Math.min(parts.length, params.length); i += 1) {
      const key = params[i]
      const val = parts[i]
      if (key && val) out[key] = val
    }
  }
  return out
}

const SAVE_EN =
  /^(?:please\s+)?save\s+workflow\s+["“'‘]?([a-zA-Z0-9 _-]{2,40}?)["”'’]?\s*:\s*([\s\S]+)$/i
const SAVE_KO =
  /^워크플로우\s*["“'‘]?([^"”'’:\n]{1,40}?)["”'’]?\s*저장\s*[:：]\s*([\s\S]+)$/
const RUN_EN =
  /^(?:please\s+)?run\s+workflow\s+["“'‘]?([a-zA-Z0-9_-]{2,40})["”'’]?(?:\s+(?:with\s+)?([\s\S]+))?$/i
const RUN_KO =
  /^["“'‘]?([^\s"”'’]{1,40})["”'’]?\s*워크플로우\s*(?:실행|돌려)(?:해\s*(?:줘요?|주세요)?)?(?:\s+([\s\S]+))?$/
const LIST_EN = /^(?:please\s+)?(?:list|show)\s+(?:my\s+|saved\s+)?workflows[.!?]?$/i
const LIST_KO = /^(?:저장된\s*)?워크플로우\s*(?:목록|리스트|보여\s*(?:줘요?|주세요))[.!?]?$/
const DELETE_EN =
  /^(?:please\s+)?(?:delete|remove|forget)\s+workflow\s+["“'‘]?([a-zA-Z0-9 _-]{2,40}?)["”'’]?[.!?]?$/i
const DELETE_KO =
  /^["“'‘]?([^\s"”'’]{1,40})["”'’]?\s*워크플로우\s*(?:삭제|지워)(?:해\s*(?:줘요?|주세요)?)?[.!?]?$/

const LEARN_EN =
  /^(?:please\s+)?(?:save|remember|learn)\s+(?:what\s+you\s+(?:just\s+)?did|that|this|it|those\s+steps|the\s+last\s+(?:task|steps?))\s+as\s+(?:a\s+)?workflow\s+(?:called\s+|named\s+)?["“'‘]?([a-zA-Z0-9_-]{2,40})["”'’]?[.!?]?$/i
const LEARN_KO = [
  // "방금 한 거 아침 워크플로우로 저장해줘"
  /^(?:방금|아까)\s*(?:한|했던)\s*(?:거|것|일|걸)(?:을|를)?\s*["“'‘]?([^\s"”'’]{1,40}?)["”'’]?\s*워크플로우?(?:로|으로)?\s*저장(?:해\s*(?:줘요?|주세요)?|하기)?[.!?]?$/,
  // "방금 한 거 워크플로우 아침으로 저장해줘"
  /^(?:방금|아까)\s*(?:한|했던)\s*(?:거|것|일|걸)(?:을|를)?\s*워크플로우?\s*["“'‘]?([^\s"”'’]{1,40}?)["”'’]?(?:로|으로)\s*저장(?:해\s*(?:줘요?|주세요)?|하기)?[.!?]?$/
]

export function parseWorkflowCommand(input: string): WorkflowCommand | null {
  const text = input.trim()
  if (!text || text.length > 500) return null

  const learnEn = LEARN_EN.exec(text)
  if (learnEn?.[1]) return { kind: 'learn', name: learnEn[1], lang: 'en' }
  for (const pattern of LEARN_KO) {
    const learnKo = pattern.exec(text)
    if (learnKo?.[1]) return { kind: 'learn', name: learnKo[1], lang: 'ko' }
  }

  if (LIST_EN.test(text)) return { kind: 'list', lang: 'en' }
  if (LIST_KO.test(text)) return { kind: 'list', lang: 'ko' }

  const delEn = DELETE_EN.exec(text)
  if (delEn?.[1]) return { kind: 'delete', name: delEn[1].trim(), lang: 'en' }
  const delKo = DELETE_KO.exec(text)
  if (delKo?.[1]) return { kind: 'delete', name: delKo[1].trim(), lang: 'ko' }

  const saveEn = SAVE_EN.exec(text)
  if (saveEn?.[1] && saveEn[2]) {
    const name = cleanWorkflowText(saveEn[1], 40)
    const steps = saveEn[2]
      .split(STEP_SPLIT_RE)
      .map((s) => cleanWorkflowText(s))
      .filter(Boolean)
      .slice(0, MAX_WORKFLOW_STEPS)
    if (name && steps.length > 0) {
      return {
        kind: 'save',
        name,
        steps,
        replySaved: `Saved workflow “${name}” (${steps.length} step${steps.length === 1 ? '' : 's'}).`,
        replyFull: `Workflow list is full (max ${MAX_WORKFLOWS}). Delete one first.`
      }
    }
  }

  const saveKo = SAVE_KO.exec(text)
  if (saveKo?.[1] && saveKo[2]) {
    const name = cleanWorkflowText(saveKo[1], 40)
    const steps = saveKo[2]
      .split(STEP_SPLIT_RE)
      .map((s) => cleanWorkflowText(s))
      .filter(Boolean)
      .slice(0, MAX_WORKFLOW_STEPS)
    if (name && steps.length > 0) {
      return {
        kind: 'save',
        name,
        steps,
        replySaved: `워크플로우 “${name}”(${steps.length}단계)을 저장했어요.`,
        replyFull: `워크플로우가 가득 찼어요(최대 ${MAX_WORKFLOWS}개). 먼저 하나를 삭제해 주세요.`
      }
    }
  }

  const runEn = RUN_EN.exec(text)
  if (runEn?.[1]) {
    const rawArgs = (runEn[2] ?? '').trim().replace(/[.!?]+$/, '')
    return {
      kind: 'run',
      name: runEn[1].trim(),
      rawArgs,
      bindings: parseWorkflowBindings(rawArgs, [])
    }
  }

  const runKo = RUN_KO.exec(text)
  if (runKo?.[1]) {
    const rawArgs = (runKo[2] ?? '').trim().replace(/[.!?]+$/, '')
    return {
      kind: 'run',
      name: runKo[1].trim(),
      rawArgs,
      bindings: parseWorkflowBindings(rawArgs, [])
    }
  }

  return null
}

const NAMED_KEY = /^(?:enter|return|tab|escape|esc|space|backspace|delete|up|down|left|right|pageup|pagedown|home|end|f\d{1,2})$/i
const MODIFIER = /^(?:cmd|command|ctrl|control|alt|option|shift|meta|win|super)$/i

/**
 * Steps for "save what you just did as workflow X", from the actions that ran (Opensky FLOW-9 `WorkflowLesson`):
 * a click keeps the name of the control it hit, so replay picks it again by name on the screen of that moment
 * (never the old coordinates); what was typed becomes {{text}} and is never stored; a key is kept only as a
 * shortcut or a named key (single letters could spell out what was typed). One action it cannot write as a
 * step, and nothing is learned: leaving it out could change what the next step does.
 */
export function learnWorkflowSteps(
  actions: readonly Action[]
): { ok: true; steps: string[]; params: string[] } | { ok: false; reason: string } {
  const steps: string[] = []
  const params: string[] = []
  for (const action of actions) {
    switch (action.type) {
      case 'done':
      case 'wait':
      case 'inspect':
      case 'read':
      case 'annotate':
      case 'move':
        continue
      case 'open-app':
        steps.push(`open ${action.app}`)
        break
      case 'click':
      case 'double-click': {
        const label = cleanWorkflowText(action.label ?? '', 40)
        if (!label || /^\d+$/.test(label)) return { ok: false, reason: 'a click on something with no name' }
        steps.push(`${action.type === 'double-click' ? 'double-click' : 'click'} ${label}`)
        break
      }
      case 'type': {
        const param = params.length === 0 ? 'text' : `text${params.length + 1}`
        params.push(param)
        steps.push(`type {{${param}}}`)
        if (action.submit === true) steps.push('press enter')
        break
      }
      case 'key': {
        const keys = (Array.isArray(action.keys) ? action.keys : [action.keys]).map((k) => String(k).trim()).filter(Boolean)
        const main = keys.filter((k) => !MODIFIER.test(k))
        const shortcut = keys.some((k) => MODIFIER.test(k) && !/^shift$/i.test(k))
        if (main.length !== 1 || !(shortcut || NAMED_KEY.test(main[0] as string))) {
          return { ok: false, reason: 'a key press that may have been typing' }
        }
        steps.push(`press ${keys.join('+').toLowerCase()}`)
        break
      }
      case 'scroll':
        steps.push(`scroll ${action.direction}`)
        break
      default:
        return { ok: false, reason: `a ${action.type} step` }
    }
    if (steps.length > MAX_WORKFLOW_STEPS) return { ok: false, reason: `more than ${MAX_WORKFLOW_STEPS} steps` }
  }
  return steps.length > 0 ? { ok: true, steps, params } : { ok: false, reason: 'nothing that changed the screen' }
}

/** Serialize a workflow into the memory-note format (`Workflow “name”: step1 -> step2`). */
const WAIT_FOR_EN =
  /^(?:please\s+)?wait\s+(?:for|until)\s+(?:the\s+)?["“']?(.+?)["”']?(?:\s+(?:button|field|tab))?(?:\s+(?:to\s+(?:appear|show(?:\s+up)?|load)|appears|shows\s+up|is\s+(?:shown|there|visible)))?[.!]?$/i
const WAIT_FOR_KO = /^["“']?(.+?)["”']?\s*(?:버튼|칸|탭)?\s*(?:이|가)?\s*(?:나올|뜰|보일|나타날)\s*때까지\s*(?:기다려(?:줘|요|주세요)?|기다리기|대기)[.!]?$/

/**
 * A workflow step that waits for a named control ("wait for Send", "보내기 나올 때까지 기다려"): Opensky
 * `wait for` polls the window's controls every 150 ms for up to 4 s before the next step runs.
 */
export function parseWaitFor(step: string): string | undefined {
  const text = step.trim()
  const match = WAIT_FOR_EN.exec(text) ?? WAIT_FOR_KO.exec(text)
  const label = match?.[1]?.trim()
  return label && label.length <= 60 ? label : undefined
}

export function workflowToNote(def: WorkflowDefinition): string {
  return `${WORKFLOW_NOTE_PREFIX}${def.name}”: ${def.steps.join(' -> ')}`
}

/** Parse a memory note back into a WorkflowDefinition if it matches. */
export function workflowFromNote(note: string): WorkflowDefinition | null {
  const match = WORKFLOW_NOTE_RE.exec(note.trim())
  if (!match?.[1] || !match[2]) return null
  const name = cleanWorkflowText(match[1], 40)
  const steps = match[2]
    .split(/\s*->\s*/)
    .map((s) => cleanWorkflowText(s))
    .filter(Boolean)
    .slice(0, MAX_WORKFLOW_STEPS)
  if (!name || steps.length === 0) return null
  return { name, steps, params: extractWorkflowParams(steps) }
}

export function isWorkflowNote(note: string): boolean {
  return WORKFLOW_NOTE_RE.test(note.trim())
}

/**
 * In-memory registry of named parameterized workflows, optionally hydrated from
 * memory notes so saved workflows survive restarts without new schema files.
 */
export class WorkflowRegistry {
  private readonly items = new Map<string, WorkflowDefinition>()

  constructor(initial: readonly WorkflowDefinition[] = []) {
    for (const def of initial) this.save(def.name, def.steps)
  }

  loadFromNotes(notes: readonly string[] | undefined): void {
    if (!notes) return
    for (const note of notes) {
      const parsed = workflowFromNote(note)
      if (parsed && !this.items.has(normalizeWorkflowName(parsed.name))) {
        this.save(parsed.name, parsed.steps)
      }
    }
  }

  save(name: string, steps: readonly string[]): WorkflowDefinition | null {
    const cleanName = cleanWorkflowText(name, 40)
    const key = normalizeWorkflowName(cleanName)
    const cleanSteps = steps.map((s) => cleanWorkflowText(s)).filter(Boolean).slice(0, MAX_WORKFLOW_STEPS)
    if (!key || cleanSteps.length === 0) return null
    if (!this.items.has(key) && this.items.size >= MAX_WORKFLOWS) return null
    const def: WorkflowDefinition = {
      name: cleanName,
      steps: cleanSteps,
      params: extractWorkflowParams(cleanSteps)
    }
    this.items.set(key, def)
    return def
  }

  get(name: string): WorkflowDefinition | undefined {
    return this.items.get(normalizeWorkflowName(name))
  }

  delete(name: string): boolean {
    return this.items.delete(normalizeWorkflowName(name))
  }

  list(): WorkflowDefinition[] {
    return [...this.items.values()]
  }
}
