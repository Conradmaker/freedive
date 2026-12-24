// Opt-in, live: whole goals, not first clicks. The real Orchestrator and a real brain work a synthetic app in
// a real (headless) Chromium page: the driver clicks and types in the page, the frames are its screenshots,
// the control list is what macOS accessibility would give for it (controls only, no plain text), and the page
// itself says whether the goal was reached. The other live benches time the first action; this one counts
// finished goals, brain calls and the time to the end.
//   FREEDIVE_LIVE_GOALS=cli-claude,cli-codex,cli-antigravity pnpm vitest run tests/live/goal-bench-live.test.ts
//   A brain can name its model, effort and tier: cli-codex@gpt-6-luna@low@priority (empty parts: Freedive's defaults).
//   FREEDIVE_LIVE_GOALS_APPROVAL=risky-only counts the approval cards the default mode would stop for (TASK-57).
//   FREEDIVE_LIVE_GOALS_SET=sites (or fresh-sites) works on public web pages as they are (Wikipedia, GitHub, Naver, vscode.dev, …), listed by the
//   helper's own Swift walk; with FREEDIVE_LIVE_GOALS_LIST=before by the walk before TASK-57 wave 7.
//   FREEDIVE_LIVE_GOALS_REAL=1 (sites only): in a real Google Chrome window with a throwaway profile, read by the real helper and
//   worked with the real mouse and keyboard. It takes over the pointer; input stops when another app is in front. The model sees
//   the page's own picture, never the screen.
//   FREEDIVE_LIVE_GOALS_REAL=electron does the same with any set in a window of a small Electron app, as Slack or VS Code are.
//   FREEDIVE_LIVE_GOALS_REAL=webkit (sites only) does it in a small window on WebKit, Safari's engine.
//   FREEDIVE_LIVE_GOALS_SET=lab is seven tasks in a native Mac window of our own, of the kinds for which times of OpenAI's own Skydive are
//   published (TASK-62): the same request each round with other values.
//   FREEDIVE_LIVE_GOALS_SET=desk is three long requests over two such apps, one window partly over the other.
//   FREEDIVE_LIVE_GOALS_SET=review is the five errands a published review timed OpenAI's Skydive at (TASK-72). Its clock ends at the last saved
//   change, so each line also says when the goal was met, before Freedive's own last look.
//   FREEDIVE_LIVE_GOALS_SEED=5 begins with other values than the first round had.
//   FREEDIVE_LIVE_GOALS_VOICE=1 says each request aloud into the app's voice path (the Mac's voice, end of speech, Apple's recognizer,
//   planning at the pause) instead of typing it; times then count from the last voiced 20 ms.
//   FREEDIVE_LIVE_GOALS_LOOP=plain leaves Freedive out: a screenshot, one action by coordinates, the next screenshot, as computer use worked
//   before Skydive. Same window, goals, mouse and brain connection: what Freedive itself adds.
//   FREEDIVE_LIVE_GOALS=replay@/path/to/an/earlier/run.txt plays that run's replies again, 0.9 s after each question: no
//   subscription is used. With FREEDIVE_LIVE_GOALS_TRACE=1 it prints where Freedive's own time between the replies goes.
//   FREEDIVE_LIVE_GOALS_SET=control-sites FREEDIVE_LIVE_GOALS=script presses 26 kinds of web control on a page of our own with a script in the
//   brain's place: what fails there is Freedive's own hand, and no subscription is used.
//   FREEDIVE_LIVE_GOALS_DECIDER=claude, clef-2 (Ollama Cloud key) or jev-1.16 (OpenCode's own sign-in) puts that decision model
//   beside the brain, as the app does. With FREEDIVE_LIVE_GOALS_PAIRED=1 each goal is worked twice in a row, without it and with it, the
//   order changing each time, and the totals say what it was worth.
//   FREEDIVE_LIVE_GOALS_ROUNDS=3  FREEDIVE_LIVE_GOALS_ONLY=mail,form  FREEDIVE_LIVE_GOALS_DEBUG=1
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { afterAll, describe, expect, it } from 'vitest'
import { chromium, type Page } from '@playwright/test'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { Provider } from '@shared/provider'
import { bitmapToGray, detailChanged, diffGrayThumbs, type GrayThumb } from '../../src/main/core/frame-compare'
import { cleanAxLabel, type ScreenElement } from '../../src/main/core/element-table'
import { scrollMotion, type MotionBitmap } from '../../src/main/core/scroll-motion'
import { Orchestrator, type DispatchResult, type InputDriver, type ObservedFrame } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import { createProvider } from '../../src/main/providers/registry'
import type { ControlPicker } from '../../src/main/core/quick-pick'
import { ClaudeControlPicker } from '../../src/main/providers/cli/claude-picker'
import { OpenCodeDecisions } from '../../src/main/providers/cli/opencode-decisions'
import { SystemOnePicker, systemOneHttp } from '../../src/main/providers/turn/system-one-picker'
import { DECISION_SERVICES } from '../../src/shared/decision-models'
import { planAccess } from './plan-access'
import { toProviderResponse } from '../../src/main/providers/plan'
import { drainAcpAgent } from '../../src/main/providers/cli/acp-agents'
import { drainAntigravityAcp } from '../../src/main/providers/cli/antigravity-acp'
import { drainClaudeResident } from '../../src/main/providers/cli/claude-resident'
import { drainCodexAppServer } from '../../src/main/providers/cli/codex-app-server'
import { drainCliPool } from '../../src/main/providers/cli/cli-pool'
import { canBuildSwift, startWalk } from '../native/walk'
import { CHAIN_SITE_TASKS, FRESH_SITE_TASKS, HELD_OUT_SITE_TASKS, SITE_TASKS, type SiteTask } from '../fixtures/site-tasks'
import { CONTROL_TASKS, serveControls, withNumbers } from '../fixtures/control-page'
import { longPage } from '../fixtures/long-sites'
import { LONG_TASKS } from '../fixtures/long-tasks'
import { blindPage } from '../fixtures/blind-sites'
import { BLIND_TASKS } from '../fixtures/blind-tasks'
import { unseenPage } from '../fixtures/unseen-sites'
import { UNSEEN_TASKS as NEW_TASKS } from '../fixtures/unseen-tasks'
import type { Outcome } from '../fixtures/complex-tasks'
import { MAIN_TEXT, type PageText } from '../../src/main/browser/page-text'
import { pageNames } from '../../src/main/core/page-names'
import { AudioController } from '../../src/main/audio/audio-controller'
import { AppleSpeech, appleSpeechBinary } from '../../src/main/audio/apple-speech'
import { LocalStt } from '../../src/main/audio/stt'
import { endsEarly, parseLocalCommand } from '../../src/main/core/local-commands'
import { DESKS, REVIEW, untilMacIsFree, openLabDesk, openLabWindow, openRealChrome, openRealElectron, realPlatform } from './real-chrome'
import { clip, speak } from './spoken'
import { pageTree, placesOf, pressCovered, revealIn, walkBefore } from './page-tree'
import { type GoalTask, FRESH_TASKS, GOAL_TASKS, HELD_OUT_TASKS, PART_TASKS, REPEATED_TASKS, UNSEEN_TASKS, goalHtml } from '../fixtures/goal-screens'

const brains = (process.env['FREEDIVE_LIVE_GOALS'] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const realWindow = process.env['FREEDIVE_LIVE_GOALS_REAL'] === '1'
const realElectron = process.env['FREEDIVE_LIVE_GOALS_REAL'] === 'electron'
const realWebKit = process.env['FREEDIVE_LIVE_GOALS_REAL'] === 'webkit'
// `longname` came later (TASK-66) and runs only when named, so the seven stay comparable.
const LAB_TASKS: readonly GoalTask[] = ['form', 'banner', 'notes', 'signup', 'order', 'hover', 'tooltip', ...((process.env['FREEDIVE_LIVE_GOALS_ONLY'] ?? '').includes('longname') ? ['longname'] : [])].map((name) => ({ name, said: '', script: '', check: 'passed' }))
// Long requests over two apps, asked for in a few words of Korean (lab-desk.swift).
const DESK_TASKS: readonly GoalTask[] = Object.keys(DESKS).map((name) => ({ name, said: '', script: '', check: 'passed' }))
// The errands a review timed Skydive at (lab-review.swift).
const REVIEW_TASKS: readonly GoalTask[] = Object.keys(REVIEW).map((name) => ({ name, said: '', script: '', check: 'passed' }))
const ROUNDS = Number(process.env['FREEDIVE_LIVE_GOALS_ROUNDS'] ?? 2)
const SEED = Number(process.env['FREEDIVE_LIVE_GOALS_SEED'] ?? 1)
const only = (process.env['FREEDIVE_LIVE_GOALS_ONLY'] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
// `new`: tasks written after the first tuning, two rules came from them. `fresh`: five more rules came from it. `unseen`: written after the tuning, and
// unseen only in its first run: later rules (see the whole list first, look around before giving up, a menu left open) came from it. `again`: the same words said again in one session.
// `parts`: two things in one sentence, the first often one listed control.
// Eight requests for one place on a page, four of them with its very name: what a decision model is for (TASK-72).
const ONE_PLACE = ['python docs section', 'bbc sport', 'github releases', 'hugging face filter', 'gutenberg top', 'vue guide', 'postgres index', 'rust install']
const PLACE_SITES = [...FRESH_SITE_TASKS, ...HELD_OUT_SITE_TASKS].filter((task) => ONE_PLACE.includes(task.name))
/** The long requests of `complex-bench-live` that need no second app (TASK-88), for a real window: FREEDIVE_LIVE_GOALS_SET=long-sites with REAL=1. */
interface LongSite extends SiteTask { missing(end: Outcome): string | undefined }
const longSites = (tasks: typeof LONG_TASKS): LongSite[] => tasks.flatMap((task): LongSite[] => (task.start && !task.apps ? [{ name: task.name, url: task.start, said: task.said, script: '', check: 'false', missing: task.missing }] : []))
const LONG_SITES = longSites(LONG_TASKS)
const SETS: Record<string, readonly (typeof GOAL_TASKS)[number][]> = { 'long-sites': LONG_SITES, 'unseen-sites': longSites(NEW_TASKS), 'blind-sites': longSites(BLIND_TASKS), 'place-sites': PLACE_SITES, sites: SITE_TASKS, 'control-sites': CONTROL_TASKS, 'fresh-sites': FRESH_SITE_TASKS, 'chain-sites': CHAIN_SITE_TASKS, 'held-out-sites': HELD_OUT_SITE_TASKS, lab: LAB_TASKS, desk: DESK_TASKS, review: REVIEW_TASKS, new: HELD_OUT_TASKS, fresh: FRESH_TASKS, unseen: UNSEEN_TASKS, again: REPEATED_TASKS, parts: PART_TASKS }
const TASKS = SETS[process.env['FREEDIVE_LIVE_GOALS_SET'] ?? ''] ?? GOAL_TASKS
const listBefore = process.env['FREEDIVE_LIVE_GOALS_LIST'] === 'before'
const onDesk = ['desk', 'review'].includes(process.env['FREEDIVE_LIVE_GOALS_SET'] ?? '')
const inLab = onDesk || process.env['FREEDIVE_LIVE_GOALS_SET'] === 'lab'
const onSites = (process.env['FREEDIVE_LIVE_GOALS_SET'] ?? '').endsWith('sites')
// One recognizer for the whole run, warmed once, as the app has.
const speechBinary = process.env['FREEDIVE_LIVE_GOALS_VOICE'] === '1' ? appleSpeechBinary() : undefined
const apple = speechBinary ? new AppleSpeech(speechBinary) : undefined
const stt = apple ? new LocalStt({ language: 'ko', engine: 'auto', consent: false, onDevice: apple }) : undefined
const plainLoop = process.env['FREEDIVE_LIVE_GOALS_LOOP'] === 'plain'
const PLAIN_RULES = `You operate a computer for the user. Each time you get a screenshot of the window. Reply with JSON only and exactly one action:
{"actions":[{"type":"click","x":500,"y":300}]}
x and y go from 0 to 1000 across and down the screenshot. Other actions: {"type":"double-click","x":0,"y":0}, {"type":"type","text":"…"} into the focused field, {"type":"key","keys":["enter"]}, {"type":"scroll","direction":"down","amount":5,"x":500,"y":500}, {"type":"drag","from":{"x":0,"y":0},"to":{"x":0,"y":0}}, {"type":"wait","ms":500}.
When the screenshot shows that the task is finished: {"actions":[{"type":"done","summary":"what was done"}]}.`
const debug = Boolean(process.env['FREEDIVE_LIVE_GOALS_DEBUG'])
/** One decision model, or with PAIRED several, comma separated: each request without one and with each in turn. */
const deciderNames = (process.env['FREEDIVE_LIVE_GOALS_DECIDER'] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const paired = deciderNames.length > 0 && process.env['FREEDIVE_LIVE_GOALS_PAIRED'] === '1'
/** Whether the goal at hand has the decision model beside the brain, and what it chose. */
const besideBrain = { name: deciderNames[0] ?? '', picked: [] as string[] }
const deciderModels = new Map<string, ControlPicker>()
/** The decision model beside the brain, telling what it chose and how long it took. */
const decider = (deciderName: string): ControlPicker | undefined => {
  if (!deciderName) return undefined
  const ready = deciderModels.get(deciderName)
  if (ready) return ready
  const service = DECISION_SERVICES.find((candidate) => candidate.models.some((one) => one.id === deciderName))
  const named = service?.models.find((one) => one.id === deciderName)
  if (deciderName !== 'claude' && !named) throw new Error(`No decision service has ${deciderName}`)
  const model: ControlPicker =
    !service || !named
      ? new ClaudeControlPicker()
      : new SystemOnePicker({ id: service.id, model: named.id, sureAt: named.sureAt, asker: service.id === 'opencode' ? new OpenCodeDecisions({ prefer: [named] }) : systemOneHttp({ url: service.url, ...planAccess('plan-ollama') }) })
  const pick = model.pick.bind(model)
  model.pick = async (text, elements, signal) => {
    const started = performance.now()
    const picked = await pick(text, elements, signal).catch((error: unknown) => {
      if (debug) console.log(`  decider: ${signal.aborted ? 'called off' : 'failed'} after ${Math.round(performance.now() - started)} ms`)
      throw error
    })
    if (picked) besideBrain.picked.push(elements.find((element) => element.id === picked.element)?.label.slice(0, 40) ?? '')
    if (debug) console.log(`  decider: ${picked ? `"${elements.find((element) => element.id === picked.element)?.label.slice(0, 40)}" ${picked.confidence}` : 'none'} in ${Math.round(performance.now() - started)} ms`)
    return picked
  }
  deciderModels.set(deciderName, model)
  return model
}
// Ready before the first goal, as the app has it from the start of a session.
for (const name of deciderNames) decider(name)?.warm?.()
const approvalMode: FreediveSettings['approvalMode'] = process.env['FREEDIVE_LIVE_GOALS_APPROVAL'] === 'risky-only' ? 'risky-only' : 'full-access'
const models: Record<string, string | undefined> = {
  'cli-antigravity': process.env['FREEDIVE_LIVE_AGY_MODEL'] ?? 'gemini-helium-low',
  'cli-claude': process.env['FREEDIVE_LIVE_CLAUDE_MODEL'],
  'cli-codex': process.env['FREEDIVE_LIVE_CODEX_MODEL']
}
const tracing = process.env['FREEDIVE_LIVE_GOALS_TRACE'] === '1'
type Span = { name: string; from: number; to: number }
/** Notes when each function of `target` starts and ends. */
function traced<T extends object>(target: T, spans: Span[]): T {
  if (!tracing) return target
  return new Proxy(target, {
    get(object, key) {
      const value = Reflect.get(object, key, object) as unknown
      if (typeof value !== 'function') return value
      return (...args: unknown[]) => {
        const from = Date.now()
        const got = (value as (...a: unknown[]) => unknown).apply(object, args)
        if (!(got instanceof Promise)) return got
        return got.finally(() => spans.push({ name: String(key), from, to: Date.now() }))
      }
    }
  })
}

/** The replies an earlier run wrote for each goal, in order. */
function recordedReplies(file: string): Map<string, string[]> {
  const replies = new Map<string, string[]>()
  let name = ''
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const goal = /^=== (.+?): /.exec(line)
    if (goal) name = goal[1]!
    const wrote = /^\s+wrote \([\d.]+ s\) (.+)$/.exec(line)
    if (wrote) replies.set(name, [...(replies.get(name) ?? []), wrote[1]!])
  }
  return replies
}

const W = 1280
const H = 800
const DISPLAY: DisplaySnapshot = {
  id: 1,
  name: 'Main',
  bounds: { x: 0, y: 0, width: W, height: H },
  workArea: { x: 0, y: 0, width: W, height: H },
  scaleFactor: 1,
  primary: true
}

type SharpImage = {
  resize(w: number, h: number): SharpImage
  ensureAlpha(): SharpImage
  raw(): SharpImage
  extract(r: { left: number; top: number; width: number; height: number }): SharpImage
  jpeg(o: { quality: number }): SharpImage
  toBuffer(): Promise<Buffer>
}
// sharp comes with @huggingface/transformers; the app itself decodes frames with Electron's nativeImage.
const sharp = (): ((input: Buffer) => SharpImage) => {
  const here = createRequire(import.meta.url)
  return createRequire(here.resolve('@huggingface/transformers'))('sharp') as (input: Buffer) => SharpImage
}

// What the macOS accessibility helper lists: controls with a role and a name, never plain text.
const LIST_CONTROLS = `(() => {
  const role = (e) => { const r = e.getAttribute('role'); const t = e.tagName;
    return r === 'switch' ? 'Switch' : r === 'checkbox' ? 'CheckBox' : r === 'radio' ? 'RadioButton' : r === 'combobox' ? 'PopUpButton' : r === 'option' ? 'MenuItem' : t === 'INPUT' ? 'TextField' : t === 'TEXTAREA' ? 'TextArea' : t === 'A' ? 'Link' : 'Button' };
  return [...document.querySelectorAll('button,a,input,textarea,select')].map((e) => {
    const b = e.getBoundingClientRect(); const x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (b.width < 5 || b.height < 5 || x < 0 || y < 0 || x > ${W} || y > ${H}) return null;
    const top = document.elementFromPoint(x, y); if (!top || !(top === e || e.contains(top))) return null;
    const checked = e.getAttribute('aria-checked');
    return { role: role(e), label: e.getAttribute('aria-label') || e.innerText || e.placeholder || '', x: x / ${W} * 1000, y: y / ${H} * 1000, width: b.width / ${W} * 1000, height: b.height / ${H} * 1000,
      ...(checked ? { on: checked === 'true' } : {}), ...(e.disabled ? { disabled: true } : {}), ...(e.dataset.value ? { value: e.dataset.value } : {}) };
  }).filter(Boolean)
})()`

const KEYS: Record<string, string> = { cmd: 'Meta', ctrl: 'Control', alt: 'Alt', option: 'Alt', shift: 'Shift', enter: 'Enter', return: 'Enter', tab: 'Tab', esc: 'Escape', escape: 'Escape', space: 'Space', backspace: 'Backspace', delete: 'Backspace', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', pageup: 'PageUp', pagedown: 'PageDown', home: 'Home', end: 'End' }

// The field with the cursor, as the helper reports it.
const FOCUSED = `(() => { const e = document.activeElement; const t = e && e.tagName; if (t !== 'INPUT' && t !== 'TEXTAREA') return null;
  return { role: t === 'TEXTAREA' ? 'TextArea' : e.type === 'search' ? 'SearchField' : 'TextField', label: e.getAttribute('aria-label') || e.placeholder || '', editable: !e.readOnly, secure: e.type === 'password' }; })()`
type Focused = { role: string; label?: string; editable: boolean; secure: boolean } | null

function pageDriver(page: Page, log: Array<{ action: Action; at: number }>): InputDriver {
  const px = (p: { x: number; y: number }): [number, number] => [(p.x / 1000) * W, (p.y / 1000) * H]
  return {
    id: 'goal-bench-page',
    async execute(action): Promise<DispatchResult> {
      log.push({ action, at: Date.now() })
      switch (action.type) {
        case 'click':
          await page.mouse.click(...px(action))
          return { ok: true }
        case 'double-click':
          await page.mouse.dblclick(...px(action))
          return { ok: true }
        case 'triple-click':
          await page.mouse.click(...px(action), { clickCount: 3 })
          return { ok: true }
        case 'move':
          await page.mouse.move(...px(action))
          return { ok: true }
        case 'drag': {
          await page.mouse.move(...px(action.from))
          await page.mouse.down()
          await page.mouse.move(...px(action.to), { steps: 10 })
          await page.mouse.up()
          return { ok: true }
        }
        case 'scroll': {
          if (action.x !== undefined && action.y !== undefined) await page.mouse.move(...px({ x: action.x, y: action.y }))
          const by = action.amount * 100
          await page.mouse.wheel(action.direction === 'left' ? -by : action.direction === 'right' ? by : 0, action.direction === 'up' ? -by : action.direction === 'down' ? by : 0)
          return { ok: true }
        }
        case 'type':
          await page.keyboard.type(action.text)
          return { ok: true }
        case 'key':
          await page.keyboard.press(action.keys.map((k) => KEYS[k.toLowerCase()] ?? (k.length === 1 ? k.toLowerCase() : k)).join('+'))
          return { ok: true }
        case 'open-app':
          if (onSites && /^https:\/\//.test(action.app)) {
            await page.goto(action.app, { waitUntil: 'domcontentloaded' })
            return { ok: true }
          }
          return { ok: false, detail: 'not installed' }
        // Nothing to do with the hand, as in the app's own driver.
        case 'done':
        case 'say':
        case 'ask':
        case 'annotate':
          return { ok: true, detail: 'Handled by the engine' }
        default:
          return { ok: false, detail: `the bench cannot ${action.type}` }
      }
    },
    async releaseKeys() {}
  }
}

const pct = (xs: number[], p: number): number | undefined => {
  if (xs.length === 0) return undefined
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]
}

afterAll(() => {
  apple?.close()
  drainAntigravityAcp()
  drainClaudeResident()
  drainCodexAppServer()
  drainCliPool()
  drainAcpAgent()
})

describe.skipIf(brains.length === 0)('whole goals in a closed loop, real brain (live)', () => {
  for (const brain of brains) {
    const [providerId, chosen, effort, serviceTier] = brain.split('@') as [string, string?, string?, string?]
    const model = chosen || models[providerId]
    it(`${brain}`, async () => {
      const image = sharp()
      if (onSites && !canBuildSwift()) throw new Error('the sites set needs macOS with swiftc')
      const swift = onSites && !listBefore ? startWalk() : undefined
      const browser = await chromium.launch()
      const recorded = providerId === 'replay' ? recordedReplies(chosen!) : providerId === 'script' ? new Map(CONTROL_TASKS.map((one) => [one.name, one.replies])) : undefined
      const shop = TASKS === CONTROL_TASKS ? await serveControls() : undefined
      const real = createProvider({ config: recorded ? { providerId: 'cli-claude' } : { providerId, model, ...(effort ? { effort } : {}), ...(serviceTier ? { serviceTier } : {}), ...planAccess(providerId) } })
      if (!recorded) real.warm?.()
      const settings: FreediveSettings = {
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        providerId: recorded ? 'cli-claude' : providerId,
        approvalMode,
        actionSpeed: onSites ? 'balanced' : 'fast',
        ttsEnabled: false,
        excludedApps: [],
        ...(model ? { model } : {})
      }
      const tasks = only.length > 0 ? TASKS.filter((t) => only.some((o) => t.name.includes(o))) : TASKS
      const reactions: number[] = []
      const rows: Array<{ name: string; ok: boolean; said: boolean; calls: number; ms: number; metMs?: number; firstMs?: number; think: number; cards: string[]; beside: string; picked: number }> = []
      let notInFront = 0
      for (let round = 0; round < ROUNDS; round++) {
        // A task that somebody's own work on the Mac cut short is done again at the end, and not counted.
        const ways = paired ? ['', ...deciderNames] : [deciderNames[0] ?? '']
        const queue = tasks.flatMap((task, at) => ways.map((_, turn) => ({ task, beside: ways[(turn + at + round) % ways.length]! })))
        for (const next of queue) {
          const { task: listed, beside } = next
          Object.assign(besideBrain, { name: beside, picked: [] })
          if (inLab || realElectron || realWebKit || realWindow) await untilMacIsFree()
          const site = 'url' in listed ? (listed as SiteTask) : undefined
          const window = inLab
            ? await (onDesk ? openLabDesk : openLabWindow)(W, H, listed.name, round + SEED)
            : realElectron
              ? await openRealElectron(W, H)
              : realWebKit && site
                ? await openLabWindow(W, H, 'web')
                : realWindow && site
                  ? await openRealChrome(W, H)
                  : undefined
          const task = inLab ? { ...listed, said: window!.brief! } : listed
          const page = window?.page ?? (await browser.newPage({ viewport: { width: W, height: H }, ...(site ? { locale: 'ko-KR' } : {}) }))
          const mac = window?.driver
          const display = window ? { ...DISPLAY, bounds: window.content, scaleFactor: 1 } : DISPLAY
          const long = site && 'missing' in site ? (site as LongSite) : undefined
          const kept: Record<string, unknown> = {}
          const serve = (to: Page): Promise<unknown> =>
            to.route('**/*', (route) => {
              const { hostname, pathname, searchParams } = new URL(route.request().url())
              if (pathname === '/__keep') {
                kept[searchParams.get('key')!] = JSON.parse(searchParams.get('value')!)
                return route.fulfill({ status: 204 })
              }
              const body = hostname.endsWith('.practice.kr') && route.request().resourceType() === 'document' ? (longPage(route.request().url()) ?? unseenPage(route.request().url()) ?? blindPage(route.request().url())) : undefined
              return body === undefined ? route.abort() : route.fulfill({ contentType: 'text/html; charset=utf-8', body })
            })
          if (long) await serve(page)
          if (site) {
            await page.goto(site.url, { waitUntil: 'domcontentloaded', timeout: 30_000 })
            await page.waitForTimeout(long ? 1000 : 5000)
            if (site.scroll) {
              await page.mouse.move(W / 2, H / 2)
              await page.mouse.wheel(0, site.scroll)
              await page.waitForTimeout(1200)
            }
          } else if (!inLab) await page.setContent(goalHtml(task))
          const cdp = site && !realWebKit ? await page.context().newCDPSession(page) : undefined
          if (cdp) {
            await cdp.send('DOM.enable')
            await cdp.send('Accessibility.enable')
          }
          let elements: ScreenElement[] = []
          let focused: Focused = null
          let title = site?.name ?? ''
          const cards: string[] = []
          const log: Array<{ action: Action; at: number }> = []
          let interrupted = false
          let shots = 0
          const onScreen = window
            ? realPlatform(window, log, () => {
                interrupted = true
                void orchestrator.stop()
              })
            : undefined
          const read = async (): Promise<ScreenElement[]> => {
            if (onScreen) return (elements = (await onScreen.read(display.bounds)) as ScreenElement[])
            if (cdp) {
              // Between two pages there is nothing to list: the helper reads an empty window then, too.
              try {
                const { tree, elements: named } = await pageTree(page, cdp, W, H)
                const walked = swift ? await swift.walk(tree) : { listed: walkBefore(tree), dialogs: {} }
                elements = named(walked.listed, walked.dialogs)
                focused = (await page.evaluate(FOCUSED)) as Focused
                title = await page.title()
              } catch {
                elements = []
              }
              return elements
            }
            const raw = (await page.evaluate(LIST_CONTROLS)) as ScreenElement[]
            focused = (await page.evaluate(FOCUSED)) as Focused
            elements = raw.map((e) => ({ ...e, label: cleanAxLabel(e.label) })).filter((e) => e.label !== '')
            return elements
          }
          await read()
          // Chrome fills its accessibility tree 2-3 s after it is first asked. The app asks as soon as a window comes to the front.
          for (let waited = 0; onScreen && elements.length < 5 && waited < 6000; waited += 250) {
            await page.waitForTimeout(250)
            await read()
          }
          if (onScreen) console.log(`  listed ${elements.length} controls before the request`)
          // The window never came to the front (somebody works with another app): the brain would only be paid to look at nothing.
          if (window && onScreen && !(await window.inFront()) && (notInFront += 1) <= 20) {
            console.log(`  ${task.name}: another app is in front, no call made; again in 20 s`)
            queue.push(next)
            await page.close()
            mac?.dispose?.()
            await window.close()
            await new Promise((resolve) => setTimeout(resolve, 20_000))
            continue
          }
          const thumbs = new WeakMap<ObservedFrame, GrayThumb>()
          const bitmaps = new WeakMap<ObservedFrame, MotionBitmap>()
          const snapshot = async (): Promise<ObservedFrame> => {
            const at = Date.now()
            // Between two pages Playwright can wait its whole 30 s for a picture: the app's own capture never does.
            const shoot = (timeout: number): Promise<Buffer> => page.screenshot({ type: 'jpeg', quality: 72, scale: 'css', timeout })
            const jpeg = await shoot(1500).catch(() => shoot(3000))
            if (onScreen && Date.now() - at > 400) console.log(`  slow: page picture ${Date.now() - at} ms`)
            const frame: ObservedFrame = { mimeType: 'image/jpeg', dataBase64: jpeg.toString('base64'), width: W, height: H, display, capturedAt: at }
            // Only ever a picture of the bench's own windows.
            if (inLab && process.env['FREEDIVE_LIVE_GOALS_SHOTS']) writeFileSync(join(process.env['FREEDIVE_LIVE_GOALS_SHOTS'], `${task.name}-${round + SEED}-${String((shots += 1)).padStart(3, '0')}.jpg`), jpeg)
            thumbs.set(frame, bitmapToGray(await image(jpeg).resize(64, 40).ensureAlpha().raw().toBuffer(), 64, 40))
            bitmaps.set(frame, { width: W, height: H, bytes: await image(jpeg).ensureAlpha().raw().toBuffer() })
            return frame
          }
          const patch = (frame: ObservedFrame, point: { x: number; y: number }): GrayThumb => {
            const { bytes } = bitmaps.get(frame)!
            const size = 17
            const left = Math.max(0, Math.min(W - size, Math.round((point.x / 1000) * W - size / 2)))
            const top = Math.max(0, Math.min(H - size, Math.round((point.y / 1000) * H - size / 2)))
            const out = Buffer.alloc(size * size * 4)
            for (let y = 0; y < size; y++) Buffer.from(bytes.buffer, bytes.byteOffset + ((top + y) * W + left) * 4, size * 4).copy(out, y * size * 4)
            return bitmapToGray(out, size, size)
          }
          let started = Date.now()
          const clock = (): string => `${((Date.now() - started) / 1000).toFixed(1)} s`
          let calls = 0
          let think = 0
          const provider: Provider = {
            descriptor: real.descriptor,
            ...(recorded ? {} : { warm: real.warm?.bind(real) }),
            plan: async (request) => {
              calls += 1
              const from = Date.now()
              if (process.env['FREEDIVE_LIVE_GOALS_DEBUG'] === '2') console.log(`  PROMPT ${request.userPrompt ?? ''}\n  END PROMPT`)
              if (debug) console.log(`  --- call ${calls} at ${clock()}\n${(request.userPrompt ?? '').split('USER REQUEST:')[1]?.trim()}\n${/Feedback from the previous turn[\s\S]{0,600}/i.exec(request.userPrompt ?? '')?.[0] ?? ''}`)
              let written = ''
              try {
                const replay = recorded && withNumbers(recorded.get(task.name)?.[calls - 1] ?? '{"actions":[{"type":"done","summary":"end of the recording"}]}', request.userPrompt ?? '')
                if (replay) {
                  await new Promise((resolve) => setTimeout(resolve, 900))
                  request.onText?.(replay)
                }
                const reply = replay ? toProviderResponse({ providerId: 'replay', rawText: replay }) : await real.plan({ ...request, onText: (delta) => { written += delta; request.onText?.(delta) } })
                if (debug) console.log(`  wrote (${clock()}) ${written.trim() || JSON.stringify(reply)}`)
                return reply
              } catch (error) {
                if (debug) console.log(`  unusable (${clock()}) ${written.trim().replace(/\s+/g, ' ').slice(0, 600)}`)
                throw error
              } finally {
                think += Date.now() - from
                thinking.push({ name: 'model', from, to: Date.now() })
              }
            }
          }
          let verification: string | undefined
          let over = false
          const said: string[] = []
          const spans: Span[] = []
          const thinking: Span[] = []
          const orchestrator: Orchestrator = new Orchestrator({
            ...(long
              ? {
                  // The app's hidden windows (`page-read.ts`): here pages of the headless browser.
                  readPages: async (urls: readonly string[]) =>
                    Promise.all(urls.map(async (url): Promise<PageText | null> => {
                      const hidden = await browser.newPage()
                      try {
                        await serve(hidden)
                        await hidden.goto(url, { waitUntil: 'domcontentloaded' })
                        await hidden.waitForTimeout(150)
                        return (await hidden.evaluate(MAIN_TEXT)) as PageText
                      } catch {
                        return null
                      } finally {
                        await hidden.close()
                      }
                    }))
                }
              : {}),
            ...(deciderNames.length > 0 ? { controlPicker: () => decider(besideBrain.name) } : {}),
            platform: onScreen ? traced(onScreen, spans) : {
              driver: (() => {
                const driver = pageDriver(page, log)
                return { ...driver, execute: async (action, context) => {
                  const result = await driver.execute(action, context)
                  if (site) await page.waitForLoadState('domcontentloaded').catch(() => undefined)
                  focused = (await page.evaluate(FOCUSED).catch(() => null)) as Focused
                  return result
                } }
              })(),
              focusedField: () => focused,
              activeApp: () => (site ? { name: site.app ?? 'Google Chrome', title } : { name: 'Pocket Office', title: 'Pocket Office' }),
              isSecureFieldFocused: () => false,
              visibleElements: () => elements,
              refreshElements: read,
              // As the helper does both on a Mac; not with the walk before wave 7, which had neither.
              ...(cdp && swift
                ? {
                    pressIfCovered: async (handle: string) => {
                      const node = (await pageTree(page, cdp, W, H)).node(handle)
                      return node !== undefined && (await pressCovered(cdp, node))
                    },
                    readPageNames: async () => {
                      const { tree, node } = await pageTree(page, cdp, W, H)
                      const { listed } = await swift.walk({ ...tree, all: true })
                      return pageNames(await placesOf(cdp, listed.map((id) => ({ label: tree.nodes[id]!.label!, role: tree.nodes[id]!.role.slice(2), node: node(id) }))))
                    },
                    revealNamed: async (label: string) => {
                      const { tree, node } = await pageTree(page, cdp, W, H)
                      const { listed } = await swift.walk({ ...tree, find: label })
                      const shown = await revealIn(cdp, listed.map(node).filter((id) => id !== undefined))
                      if (debug) console.log(`  reveal "${label}": ${listed.length} found, ${shown ? 'shown' : 'not shown'}`)
                      return shown
                    }
                  }
                : {}),
              resolveApp: () => ({ ok: false as const, reason: 'not-found' as const, candidates: [] })
            },
            ...(tracing
              ? { sleep: async (ms: number, signal: AbortSignal) => {
                  const from = Date.now()
                  const line = new Error().stack?.split('\n').find((l) => l.includes('orchestrator.ts') && !l.includes('.sleep '))
                  await new Promise<void>((resolve) => { const t = setTimeout(resolve, ms); signal.addEventListener('abort', () => { clearTimeout(t); resolve() }, { once: true }) })
                  spans.push({ name: `sleep ${ms} :${/orchestrator\.ts:(\d+)/.exec(line ?? '')?.[1] ?? '?'}`, from, to: Date.now() })
                } }
              : {}),
            frames: traced({
              snapshot,
              diffFrames: async (before, after, point) => {
                const full = diffGrayThumbs(thumbs.get(before)!, thumbs.get(after)!)
                if (!point) return full
                return {
                  ...diffGrayThumbs(patch(before, point), patch(after, point)),
                  frameScore: full.score,
                  frameChangedRatio: full.changedRatio,
                  ...(full.changedBox ? { changedBox: full.changedBox } : {})
                }
              },
              detailChange: async (before, after, includeTop, within) => detailChanged(bitmaps.get(before)!, bitmaps.get(after)!, includeTop, within),
              scrollMotion: async (before, after, at) => scrollMotion(bitmaps.get(before) ?? null, bitmaps.get(after) ?? null, at),
              cropRegion: async (frame, rect) => {
                const left = Math.max(0, Math.min(W - 16, Math.round((rect.x / 1000) * W)))
                const top = Math.max(0, Math.min(H - 16, Math.round((rect.y / 1000) * H)))
                const width = Math.max(16, Math.min(W - left, Math.round((rect.width / 1000) * W)))
                const height = Math.max(16, Math.min(H - top, Math.round((rect.height / 1000) * H)))
                // The app cuts it from the capture at full resolution, so the lab window draws itself twice as fine for it.
                const fine = 'fineShot' in page ? await (page as unknown as { fineShot(): Promise<Buffer> }).fineShot().catch(() => undefined) : undefined
                const k = fine ? 2 : 1
                // Enlarged as `CaptureController.cropRegion` does it.
                const longest = Math.max(width, height) * k
                const up = longest > 1568 ? 1568 / longest : Math.max(1, Math.min(4, 960 / longest))
                const size = { width: Math.round(width * k * up), height: Math.round(height * k * up) }
                const jpeg = await image(fine ?? Buffer.from(frame.dataBase64, 'base64')).extract({ left: left * k, top: top * k, width: width * k, height: height * k }).resize(size.width, size.height).jpeg({ quality: 82 }).toBuffer()
                if (debug) console.log(`  magnified ${size.width}x${size.height}`)
                return { ...frame, dataBase64: jpeg.toString('base64'), ...size }
              }
            }, spans),
            getProvider: () => provider,
            settings: () => settings,
            emit: (event) => {
              // The person at the keyboard says yes to every card: this bench is about reaching the goal.
              if (event.type === 'approval.request') {
                const { action } = event.request
                cards.push(action.type === 'key' ? action.keys.join('+') : 'label' in action && action.label ? action.label : action.type)
              }
              if (event.type === 'approval.request') setTimeout(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: true, scope: 'once' }), 0)
              // Closing the voice session ends with a "stopped" of its own.
              if (event.type === 'session.done' && !over) {
                verification = event.verification
                said.push(event.summary ?? '')
              }
              if (event.type === 'transcript' && event.role === 'assistant') said.push(event.text)
              if (debug && event.type === 'error') console.log(`  error ${event.code}: ${event.message}`)
              if (debug && event.type === 'action' && event.status !== 'planned' && event.status !== 'executing') console.log(`  ${event.status} (${clock()}) ${JSON.stringify(event.action)} ${event.detail ?? ''}`)
              if (debug && event.type === 'session.done') console.log(`  done (${event.verification}): ${event.summary ?? ''}`)
            },
            ...(stt ? { earlyStart: () => true } : {}),
            maxSteps: inLab ? 20 : 10
          })
          if (debug) console.log(`\n=== ${task.name}: ${task.said}`)
          // It stops by itself after a while with nothing to hear.
          if (apple) {
            apple.warm('ko')
            await page.waitForTimeout(1500)
          }
          started = Date.now()
          // When the windows first stood as asked, and still do.
          let metAt: number | undefined
          let watching = inLab
          const watched = (async () => {
            while (watching) {
              const met = await page.evaluate(task.check).catch(() => undefined)
              if (met === true) metAt ??= Date.now()
              else if (met === false) metAt = undefined
              await new Promise((resolve) => setTimeout(resolve, 100))
            }
          })()
          if (plainLoop) {
            const driver = onScreen?.driver ?? pageDriver(page, log)
            const ran: string[] = []
            for (let step = 0; step < 15 && verification === undefined; step++) {
              const seenAt = Date.now()
              const frame = await snapshot()
              const signal = new AbortController().signal
              const userPrompt = `Task: ${task.said}\nActions so far:\n${ran.join('\n') || '(none)'}\nWhat is the next action?`
              const reply = await provider.plan({
                sessionId: 'plain', turnId: `plain-${step}`, systemPrompt: PLAIN_RULES, userPrompt, prompt: `${PLAIN_RULES}\n\n${userPrompt}`,
                frame: { mimeType: frame.mimeType, dataBase64: frame.dataBase64, width: W, height: H },
                display: { width: display.bounds.width, height: display.bounds.height, scaleFactor: display.scaleFactor },
                history: [], signal
              })
              const action = reply.actions[0]
              if (!action || action.type === 'done') {
                verification = action ? 'verified' : 'stopped'
                break
              }
              if (action.type === 'wait') await page.waitForTimeout(action.ms)
              else {
                const result = await driver.execute(action, { dryRun: false, display, signal, onAnchor: () => undefined })
                if (result.ok && action.type === 'type' && action.submit) await driver.execute({ type: 'key', keys: ['enter'] }, { dryRun: false, display, signal, onAnchor: () => undefined })
                if (!result.ok) ran.push(`(failed: ${result.detail ?? ''})`)
                reactions.push(Date.now() - seenAt)
              }
              ran.push(`${step + 1}. ${JSON.stringify(action)}`)
              if (debug) console.log(`  did (${clock()}) ${JSON.stringify(action)}`)
              // Half a second for the page: less than such loops usually wait.
              await page.waitForTimeout(500)
            }
          } else if (stt) {
            const work = mkdtempSync(join(tmpdir(), 'freedive-goal-voice-'))
            const pcm = clip(work, task.said, 'Yuna', 'said')
            rmSync(work, { recursive: true, force: true })
            await orchestrator.startSession({ mode: 'drive' })
            let turn: Promise<void> | undefined
            let heard: { text: string; at: number } | undefined
            // Wired as the app wires it (src/main/app/controller.ts).
            const audio = new AudioController({
              stt,
              getSettings: () => settings,
              onSpeechStart: () => orchestrator.speechStarted(),
              onPausedTranscript: (text) => void orchestrator.prefetchPlan(text).catch(() => undefined),
              onPartialTranscript: (text) => void orchestrator.handlePartialTranscript(text),
              onPauseResumed: () => orchestrator.cancelPrefetch(),
              isInstant: (text) => {
                const command = parseLocalCommand(text)
                return command ? endsEarly(command) : orchestrator.wordPickReady(text) || orchestrator.partsReady(text)
              },
              onTranscript: (text) => {
                heard = { text, at: Date.now() }
                turn = orchestrator.steer(text)
              }
            })
            audio.startListening()
            started = await speak(audio, pcm, () => heard !== undefined)
            for (let waited = 0; !turn && waited < 5000; waited += 20) await new Promise((r) => setTimeout(r, 20))
            await turn
            audio.stopListening(true)
            over = true
            await orchestrator.stop()
            console.log(`  heard ${heard ? `"${heard.text}" ${heard.at - started} ms after the last voiced block` : 'nothing'}`)
          } else await orchestrator.sendText(task.said)
          for (const again of task.saidAgain ?? []) {
            if (task.meanwhile) await page.evaluate(task.meanwhile)
            await read()
            await orchestrator.sendText(again)
          }
          const ms = Date.now() - started
          watching = false
          await watched
          if (interrupted && queue.length < tasks.length * (paired ? 2 * (deciderNames.length + 1) : 3)) {
            console.log(`  ${task.name}: cut short by another app in front, once more later (brain calls ${calls})`)
            queue.push(next)
            await page.close()
            mac?.dispose?.()
            await window?.close()
            continue
          }
          if (tracing) {
            // Only what the user waits for: the time no question to the model is open.
            for (const span of [...spans, ...log.map((e) => ({ name: `* ${e.action.type}`, from: e.at, to: e.at })), ...thinking].sort((a, b) => a.from - b.from))
              if (span.name === 'model' || span.name.startsWith('*') || (!thinking.some((t) => span.from >= t.from && span.to <= t.to) && span.to - span.from >= 5))
                console.log(`  trace ${((span.from - started) / 1000).toFixed(2).padStart(6)} ${String(span.to - span.from).padStart(5)} ms ${span.name}`)
          }
          if (site) await page.waitForTimeout(long ? 500 : 2500)
          const missing = long?.missing({ kept, said: said.join('\n'), answer: said.at(-1) ?? '', cells: {} } as unknown as Outcome)
          if (missing) console.log(`  missing: ${missing}`)
          const ok = long ? missing === undefined : Boolean(await page.evaluate(task.check)) && (!task.answer || task.answer.test(said.join('\n')))
          const first = log.find((e) => e.action.type !== 'done')
          rows.push({ name: task.name, ok, said: verification === 'verified', calls, ms, think, cards, beside, picked: besideBrain.picked.length, ...(ok && metAt ? { metMs: metAt - started } : {}), ...(first ? { firstMs: first.at - started } : {}) })
          console.log(`${brain}${paired ? (beside ? ` + ${beside}` : ' alone') : ''} | ${task.name.padEnd(26)} | ${ok ? 'reached' : 'MISSED '} | Freedive said ${verification ?? '-'} | brain calls ${calls} | ${(ms / 1000).toFixed(1)} s (brain ${(think / 1000).toFixed(1)} s)${ok && metAt ? `, met at ${((metAt - started) / 1000).toFixed(1)} s` : ''} | ${log.length} actions${cards.length > 0 ? ` | cards ${cards.length}: ${cards.join(', ')}` : ''}`)
          await page.close()
          mac?.dispose?.()
          await window?.close()
        }
      }
      await browser.close()
      shop?.close()
      swift?.close()
      const reached = rows.filter((r) => r.ok)
      const falseDone = rows.filter((r) => !r.ok && r.said).length
      console.log(
        `${brain}: reached ${reached.length}/${rows.length}, said done but was not ${falseDone}, to the end p50 ${pct(reached.map((r) => r.ms), 0.5) ?? '-'} ms, ` +
          `sum ${(rows.reduce((s, r) => s + r.ms, 0) / 1000).toFixed(1)} s, brain ${(rows.reduce((s, r) => s + r.think, 0) / 1000).toFixed(1)} s, calls ${rows.reduce((s, r) => s + r.calls, 0)}, first action p50 ${pct(rows.flatMap((r) => (r.firstMs === undefined ? [] : [r.firstMs])), 0.5) ?? '-'} ms, ${plainLoop ? `screenshot to action p50 ${pct(reactions, 0.5) ?? '-'} ms, ` : ''}approval cards ${rows.reduce((s, r) => s + r.cards.length, 0)} (${approvalMode})`
      )
      if (paired) {
        const sum = (some: typeof rows, of: (row: (typeof rows)[number]) => number): string => (some.reduce((total, row) => total + of(row), 0) / 1000).toFixed(1)
        for (const name of deciderNames) {
          // Where it chose nothing it cannot have helped: a difference there is the brain's own luck.
          const helped = new Set(rows.filter((row) => row.beside === name && row.picked > 0).map((row) => row.name))
          for (const [which, some] of [['all', rows], ['where it chose', rows.filter((row) => helped.has(row.name))]] as const)
            for (const beside of ['', name]) {
              const of = some.filter((row) => row.beside === beside)
              console.log(`${brain} PAIRED ${which}, ${beside ? `with ${name}` : `alone (for ${name})`}: reached ${of.filter((row) => row.ok).length}/${of.length}, first action p50 ${pct(of.flatMap((row) => row.firstMs ?? []), 0.5) ?? '-'} ms, to the end p50 ${pct(of.map((row) => row.ms), 0.5) ?? '-'} ms, sum ${sum(of, (row) => row.ms)} s, calls ${of.reduce((total, row) => total + row.calls, 0)}`)
            }
        }
      }
      expect(rows.length).toBe(tasks.length * ROUNDS * (paired ? deciderNames.length + 1 : 1))
    }, 1_800_000)
  }
})
