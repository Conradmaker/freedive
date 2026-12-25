import type { RunRecord, RunStep } from '@shared/runs'
import type { Action, Annotation } from '@shared/actions'
import type {
  ActivityEntry,
  AppState,
  BridgeCommands,
  BridgeCommandsV2,
  BridgeEvent,
  BridgeCommandName,
  BridgeCommandNameV2,
  DoctorReport,
  DoctorCheckV2,
  DoctorReportV2,
  PermissionStatus,
  PlatformInfo,
  SettingsUpdateInputV2,
  SettingsView,
  SettingsViewV2,
  SettingsUpdateInput
} from '@shared/bridge'
import { DEFAULT_SETTINGS_V2, effectiveMode, type SettingsUpdateResultV2, type SettingsWarning } from '@shared/settings-v2'
import { UNKNOWN_LAYERS, type ProviderStatusV2 } from '@shared/provider-status'
import { PROVIDER_DESCRIPTORS } from '@shared/provider-descriptors'
import { CLI_PROVIDER_META, isCliProviderId } from '@shared/cli-providers'
import type {
  ActionStatus,
  ApprovalDecision,
  ApprovalRequest,
  ApprovalScope,
  EgressSummary,
  EngineEvent,
  RiskLevel,
  SessionPhase
} from '@shared/events'
import type { ProviderDescriptor, ProviderStatusInfo } from '@shared/provider'
import type { LocalizedTextRef, SessionDoneVerification } from '@shared/events'
import type { SupportedLocale } from '@shared/locale'
import { classifyDemoIntent } from '@shared/demo-intent'
import { translate } from '../i18n'

export const STUDIO_PROVIDERS: ProviderDescriptor[] = PROVIDER_DESCRIPTORS

/** `?scenario=connected`: three CLIs and these key plans are ready; the names are what the plans listed on 2026-12-22. */
const STUDIO_CONNECTED_CLIS = new Set(['cli-codex', 'cli-claude', 'cli-antigravity'])
const STUDIO_CONNECTED_PLANS: Record<string, NonNullable<ProviderStatusV2['models']>> = {
  'plan-step': [{ id: 'step-5', vision: true }, { id: 'step-3.7-flash', vision: true }, { id: 'deepseek-v4.1-flash', vision: true }],
  'plan-minimax': [
    { id: 'MiniMax-M3.1-Flash', vision: true },
    { id: 'MiniMax-M3.1-Flash-highspeed', vision: true },
    { id: 'MiniMax-M2.7', vision: false }
  ],
  'plan-ollama': [
    ...['gemma4:31b', 'minimax-m3.1-flash', 'glm-5.3-flash', 'deepseek-v4.1-flash', 'kimi-k3', 'qwen3.7:397b', 'qwen3.5:397b', 'gemini-4-flash-preview', 'mistral-large-4:675b', 'ministral-4:14b', 'devstral-3:24b', 'gemma4:12b', 'llama5:109b'].map((id) => ({ id, vision: true })),
    ...['gpt-oss:20b', 'gpt-oss:120b', 'deepseek-v4', 'deepseek-v4-terminus', 'glm-5.2', 'glm-5.1-air', 'kimi-k2-thinking', 'qwen3-coder:480b', 'qwen3-coder-next', 'cogito-2.1:671b', 'minimax-m2.7', 'nemotron-4-nano:30b', 'rnj-1:8b'].map((id) => ({ id, vision: false }))
  ]
}
const STUDIO_CODEX_MODELS = ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna']
const STUDIO_MODEL_SPEEDS: Record<string, number> = {
  'plan-step/step-5': 1240,
  'plan-minimax/MiniMax-M3.1-Flash': 1430,
  'plan-ollama/gemma4:31b': 910,
  'cli-claude/': 1650,
  'cli-codex/': 1950
}

const STUDIO_READY_CLI: Record<
  string,
  {
    version: string
    resolvedPath: string
    auth: { account: 'chatgpt'; method: string; plan?: string; detail: string }
    models?: ProviderStatusV2['models']
    modelsSource?: ProviderStatusV2['modelsSource']
  }
> = {
  'cli-codex': {
    version: '0.172.0',
    resolvedPath: '/usr/local/bin/codex',
    auth: { account: 'chatgpt', method: 'ChatGPT', detail: 'Logged in using ChatGPT' }
  },
  'cli-claude': {
    version: '2.1.332',
    resolvedPath: '/Users/demo/.local/bin/claude',
    auth: { account: 'chatgpt', method: 'claude.ai', plan: 'Claude Pro', detail: 'Claude Pro · claude.ai' },
    models: [
      { id: 'opus', label: 'Opus 5.6', vision: true, tools: true },
      { id: 'fable', label: 'Fable 5.2', vision: true, tools: true },
      { id: 'sonnet', label: 'Sonnet 5.6', vision: true, tools: true },
      { id: 'haiku', label: 'Haiku 5.5', vision: true, tools: true }
    ],
    modelsSource: 'cli'
  },
  'cli-antigravity': {
    version: '1.5.31',
    resolvedPath: '/Users/demo/.local/bin/agy',
    auth: { account: 'chatgpt', method: 'Google OAuth', detail: 'Google OAuth' },
    models: [
      { id: 'gemini-3-pro-high', label: 'Gemini 3 Pro High', vision: true, tools: true },
      { id: 'gemini-3-flash', label: 'Gemini 3 Flash', vision: true, tools: true }
    ],
    modelsSource: 'cli'
  },
  'cli-gemini': {
    version: '0.4.0',
    resolvedPath: '/usr/local/bin/gemini',
    auth: { account: 'chatgpt', method: 'Google OAuth', detail: 'Google OAuth' }
  },
  'cli-copilot': {
    version: '1.0.112',
    resolvedPath: '/Users/demo/.local/bin/copilot',
    auth: { account: 'chatgpt', method: 'GitHub', detail: 'GitHub Copilot' }
  },
  'cli-opencode': {
    version: '2.5.1',
    resolvedPath: '/Users/demo/.opencode/bin/opencode',
    auth: { account: 'chatgpt', method: 'opencode', detail: 'OpenCode Go' }
  },
  'cli-cursor': {
    version: '2026.12.10',
    resolvedPath: '/Users/demo/.local/bin/cursor-agent',
    auth: { account: 'chatgpt', method: 'Cursor', detail: 'Cursor account' }
  },
  'cli-kimi': {
    version: '2.5.2',
    resolvedPath: '/usr/local/bin/kimi',
    auth: { account: 'chatgpt', method: 'Kimi', detail: 'Kimi account' }
  },
  'cli-qwen': {
    version: '0.28.7',
    resolvedPath: '/usr/local/bin/qwen',
    auth: { account: 'chatgpt', method: 'Qwen OAuth', detail: 'Qwen OAuth' }
  },
  'cli-grok': {
    version: '1.4.0',
    resolvedPath: '/usr/local/bin/grok',
    auth: { account: 'chatgpt', method: 'xAI', detail: 'SuperGrok' }
  },
  'cli-kiro': {
    version: '2.37.0',
    resolvedPath: '/usr/local/bin/kiro-cli',
    auth: { account: 'chatgpt', method: 'Kiro', detail: 'Signed in' }
  },
  'cli-devin': {
    version: '3000.18.0',
    resolvedPath: '/Users/demo/.local/bin/devin',
    auth: { account: 'chatgpt', method: 'Devin', detail: 'Signed in' }
  },
  'cli-muse': {
    version: '1.5.5',
    resolvedPath: '/Users/demo/.local/bin/muse',
    auth: { account: 'chatgpt', method: 'Meta', detail: 'Signed in' }
  }
}

const STUDIO_PLATFORM_INFO: PlatformInfo = {
  os: 'macos',
  arch: 'arm64',
  release: 'macOS (studio preview)',
  inputDriver: 'dry-run-studio',
  captureDriver: 'desktopCapturer',
  displays: [
    {
      id: 1,
      name: 'Studio Display',
      bounds: { x: 0, y: 0, width: 1728, height: 1117 },
      workArea: { x: 0, y: 0, width: 1728, height: 1080 },
      scaleFactor: 2,
      primary: true
    }
  ],
  activeDisplayId: 1,
  capabilities: {
    voice: true,
    localStt: true,
    tts: true,
    accessibility: true,
    passwordFieldDetection: true
  }
}

function defaultStudioSettings(): SettingsView {
  const theme =
    typeof location !== 'undefined'
      ? location.search.includes('theme=dark')
        ? 'dark'
        : 'light'
      : 'light'
  return {
    theme,
    reducedMotion: 'system',
    locale: 'auto',
    providerId: 'demo',
    model: 'scripted-v1',
    baseUrl: undefined,
    mode: 'dry-run',
    approvalMode: 'risky-only',
    actionSpeed: 'balanced',
    hotkey: 'Control+Space',
    pushToTalk: false,
    autoListen: true,
    captureFps: 2,
    captureMaxEdge: 1280,
    approvalCountdownSec: 20,
    ttsEnabled: true,
    onboardingComplete: true,
    localCommands: true,
    learnNames: true,
    promptInjectionGuard: true,
    excludedApps: ['Freedive', '1Password'],
    sessionBudgetMinutes: 30,
    warnAtPercent: 80,
    hasApiKey: false
  }
}

const STUDIO_STORAGE_KEY = 'freedive.studio.v1'
type StudioPermissionSimulation = 'allow-all' | 'deny-all' | 'needed' | 'default'

interface PersistedStudioState {
  v: 1
  settingsV2?: SettingsViewV2
  simulation?: StudioPermissionSimulation
  permissions?: Partial<Record<PermissionStatus['kind'], PermissionStatus['status']>>
}

function freshRequested(): boolean {
  return typeof location !== 'undefined' && new URLSearchParams(location.search).get('fresh') === '1'
}

/**
 * Seed params (`?fresh=1`, `locale`, `theme`) apply once when the bridge
 * boots (TASK-27 A1/A11). Strip them afterwards so completing onboarding or
 * changing settings in the UI survives a reload via persisted state.
 */
function consumeSeedParams(): void {
  if (typeof location === 'undefined' || typeof history === 'undefined') return
  const url = new URL(location.href)
  let changed = false
  for (const key of ['fresh', 'locale', 'theme']) {
    if (url.searchParams.has(key)) {
      url.searchParams.delete(key)
      changed = true
    }
  }
  if (!changed) return
  history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
}

function readPersisted(): PersistedStudioState | undefined {
  if (typeof localStorage === 'undefined') return undefined
  try {
    const raw = localStorage.getItem(STUDIO_STORAGE_KEY)
    if (!raw) return undefined
    const parsed = JSON.parse(raw) as PersistedStudioState
    if (!parsed || parsed.v !== 1) return undefined
    if (freshRequested()) {
      localStorage.removeItem(STUDIO_STORAGE_KEY)
      return undefined
    }
    return parsed
  } catch {
    return undefined
  }
}

function writePersisted(patch: Partial<PersistedStudioState>): void {
  if (typeof localStorage === 'undefined') return
  try {
    const current = readPersisted() ?? { v: 1 as const }
    localStorage.setItem(STUDIO_STORAGE_KEY, JSON.stringify({ ...current, ...patch, v: 1 }))
  } catch {
    // storage may be disabled (private mode); studio still works in memory
  }
}

function clearPersisted(): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.removeItem(STUDIO_STORAGE_KEY)
  } catch {
    // ignore
  }
}

function seedStudioSettingsV2(persisted: PersistedStudioState | undefined): SettingsViewV2 {
  const fresh = freshRequested()
  let seeded: SettingsViewV2
  if (persisted?.settingsV2) {
    seeded = { ...structuredClone(DEFAULT_SETTINGS_V2), ...structuredClone(persisted.settingsV2) }
  } else {
    // Two notes and three learned facts so the Memory panel has something to show.
    seeded = {
      ...structuredClone(DEFAULT_SETTINGS_V2),
      onboardingComplete: !fresh,
      memory: ['I use Apple Mail for email', 'Open links in Safari'],
      facts: [
        { id: 'studio-1', text: 'I subscribe to Netflix', cues: ['movie', 'watch'], does: { what: 'watch', where: 'netflix' }, from: 'said', at: Date.now() - 172_800_000 },
        { id: 'studio-2', text: "I'm 32", cues: [], from: 'said', at: Date.now() - 86_400_000 },
        { id: 'studio-3', text: 'Looks up places in Naver Map', cues: ['map', 'route'], does: { what: 'maps', where: 'navermap' }, from: 'habit', at: Date.now() - 3_600_000 }
      ]
    }
  }
  if (fresh) {
    seeded.onboardingComplete = false
    seeded.mode = 'dry-run'
  }
  if (typeof location !== 'undefined') {
    const params = new URLSearchParams(location.search)
    const locale = params.get('locale')
    if (locale === 'en' || locale === 'ko' || locale === 'zh' || locale === 'ja' || locale === 'hi') {
      seeded.locale = locale
    }
    // A real run, not a rehearsal: the demo brain only rehearses, so a CLI brain stands in.
    if (params.get('mode') === 'drive') Object.assign(seeded, { mode: 'drive', providerId: 'cli-codex' })
    if (params.get('theme') === 'dark') seeded.theme = 'dark'
    if (params.get('theme') === 'light') seeded.theme = 'light'
    const scenario = params.get('scenario')
    if (scenario === 'connected') {
      // Several subscriptions at once, as someone who set them all up has them.
      seeded.apiKeyStored = { ...seeded.apiKeyStored, ...Object.fromEntries(Object.keys(STUDIO_CONNECTED_PLANS).map((id) => [id, true])) }
      if (!persisted?.settingsV2) seeded.providerId = 'plan-step'
    }
    if (scenario === 'provider-byok-401') {
      seeded.apiKeyStored = { ...seeded.apiKeyStored, openai: true }
      seeded.providerId = 'openai'
    }
    if (scenario === 'provider-byok-keyless') {
      seeded.providers = {
        ...seeded.providers,
        'openai-compatible': {
          baseUrl: 'http://localhost:11434/v1',
          model: 'llama3.2-vision'
        }
      }
      seeded.providerId = 'openai-compatible'
      seeded.model = 'llama3.2-vision'
    }
  }
  return seeded
}

function v1SettingsFromV2(v2: SettingsViewV2, base: SettingsView): SettingsView {
  const active = v2.providers[v2.providerId]
  return {
    ...base,
    theme: v2.theme === 'dark' ? 'dark' : v2.theme === 'light' ? 'light' : base.theme,
    reducedMotion: v2.reducedMotion,
    locale: v2.locale,
    providerId: v2.providerId,
    model: active?.model ?? v2.model,
    baseUrl: active?.baseUrl ?? v2.baseUrl,
    mode: v2.mode,
    approvalMode: v2.approvalMode,
    actionSpeed: v2.actionSpeed,
    hotkey: v2.hotkey,
    pushToTalk: v2.pushToTalk,
    autoListen: v2.autoListen,
    approvalCountdownSec: v2.approvalCountdownSec,
    ttsEnabled: v2.tts.enabled,
    onboardingComplete: v2.onboardingComplete,
    localCommands: v2.localCommands,
    learnNames: v2.learnNames,
    promptInjectionGuard: v2.promptInjectionGuard,
    excludedApps: [...v2.excludedApps],
    sessionBudgetMinutes: v2.sessionBudgetMinutes,
    warnAtPercent: v2.warnAtPercent,
    hasApiKey: v2.apiKeyStored[v2.providerId] ?? false
  }
}

/** Steps that do nothing on screen, so there is nothing to check after them (the engine's list). */
const NOT_ON_SCREEN = new Set<Action['type']>(['say', 'annotate', 'done', 'ask', 'wait'])

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function now(): number {
  return Date.now()
}

interface StudioActivitySeed extends Omit<ActivityEntry, 'id' | 'at'> {
  at?: number
}

/**
 * Browser-only mock of the Freedive bridge for design previews, studio
 * screenshots and UI tests. It mirrors the engine's event sequence so the
 * renderer code paths are the same as in Electron.
 */
function hostOf(raw: string): string {
  try {
    return new URL(raw).host
  } catch {
    return raw
  }
}

export class StudioBridge {
  readonly kind = 'studio' as const
  private settings!: SettingsView
  private listeners = new Set<(event: BridgeEvent) => void>()
  private phase: SessionPhase = 'idle'
  private openAtLogin = false
  private sessionId: string | undefined
  private pendingApproval: ApprovalRequest | undefined
  private approvalWaiter:
    | { id: string; resolve: (decision: ApprovalDecision) => void; timer: ReturnType<typeof setTimeout> }
    | undefined
  private generation = 0
  private heard = ''
  private heardTimer: ReturnType<typeof setInterval> | undefined
  private speechTimer: ReturnType<typeof setTimeout> | undefined
  private timers = new Set<ReturnType<typeof setTimeout>>()
  private activity: StudioActivitySeed[] = []
  private statuses = new Map<string, ProviderStatusInfo>()
  private actionCounter = 0
  private egress: EgressSummary | undefined
  private approvalCount = 0
  private sessionApproved = new Set<string>()
  /** Apps this session has opened: like the engine's app scope, a new one asks once. */
  private sessionApps = new Set<string>()
  private latencyAverage = 0
  private scenario: string | undefined
  private checkedProviders = new Set<string>()
  private simulation: StudioPermissionSimulation | undefined
  private permissionOverrides: Partial<Record<PermissionStatus['kind'], PermissionStatus['status']>> = {}
  private currentPlan: Array<{ id: string; action: Action; risk?: RiskLevel; done?: boolean }> = []

  constructor() {
    const persisted = readPersisted()
    this.simulation = persisted?.simulation
    this.permissionOverrides = { ...persisted?.permissions }
    this.settingsV2 = seedStudioSettingsV2(persisted)
    this.settings = v1SettingsFromV2(this.settingsV2, defaultStudioSettings())
    if (typeof location !== 'undefined') {
      this.scenario = new URLSearchParams(location.search).get('scenario') ?? undefined
    }
    consumeSeedParams()
    for (const descriptor of STUDIO_PROVIDERS) {
      this.statuses.set(descriptor.id, this.defaultStatus(descriptor))
    }
    if (typeof location !== 'undefined' && location.hash === '#overlay') {
      setTimeout(() => this.scriptOverlayScene(), 700)
    }
    // TASK-12 screenshot scenarios: ?scenario=partial|error|approval|complete|steer|mic-idle
    // Provider mock scenarios (C-11): ready, provider-missing, provider-signed-out,
    // provider-auth-unknown, provider-version-old, provider-gui-path,
    // provider-checking, provider-byok-401, provider-byok-keyless; `connected` has several ready at once.
    const sessionScenarios = new Set([
      'stt-download',
      'partial',
      'error',
      'approval',
      'complete',
      'steer',
      'done-verified',
      'done-unverified',
      'done-asked',
      'done-stopped',
      'done-rehearsed',
      'mic-idle',
      'long',
      'long-done', 'glide'])
    if (this.scenario && sessionScenarios.has(this.scenario)) {
      setTimeout(() => this.scriptScenario(this.scenario!), 500)
    }
  }

  private scriptScenario(scenario: string): void {
    const sessionId = this.ensureSession()
    if (scenario === 'mic-idle') {
      // The mic closed itself after 2 quiet minutes (IDLE_MIC_OFF_MS).
      this.emit({ type: 'mic', listening: false, idle: true, at: now() })
      return
    }
    if (scenario === 'glide') {
      // A quick run of steps across the screen, with a pause to think in the middle: the pointer's way (#overlay).
      this.emitEngine({ type: 'transcript', sessionId, role: 'user', text: this.text('demoLongRequest'), final: true, at: now() })
      this.setPhase(sessionId, 'acting')
      const spots = [[220, 640, 'demoLongRow'], [470, 420, 'demoLongNew'], [520, 560, 'demoLongNew'], [800, 760, 'demoLongRow']] as const
      spots.forEach(([x, y, key], index) => {
        const at = index * 260 + (index === 3 ? 2400 : 0)
        const action: Action = { type: 'click', x, y, label: this.text(key) }
        setTimeout(() => {
          this.setPhase(sessionId, 'acting')
          const id = this.planAction(sessionId, action)
          this.emitAction(sessionId, id, action, 'executing')
          setTimeout(() => {
            this.emitAction(sessionId, id, action, 'done')
            if (index === 2) this.setPhase(sessionId, 'thinking')
            if (index === 3) setTimeout(() => this.finishTurn(sessionId, this.text('demoLongDone')), 900)
          }, 160)
        }, at)
      })
      return
    }
    if (scenario === 'long' || scenario === 'long-done') {
      // A request over two apps, partway: what is done, what is being done, and what the model says is left.
      this.emitEngine({ type: 'transcript', sessionId, role: 'user', text: this.text('demoLongRequest'), final: true, at: now() })
      this.setPhase(sessionId, 'acting')
      const click = (key: string): Action => ({ type: 'click', x: 300, y: 300, label: this.text(key) })
      const steps: Action[] = [click('demoLongRow'), { type: 'open-app', app: this.text('demoLongApp') }, click('demoLongNew')]
      if (scenario === 'long-done') {
        steps.push({ type: 'open-app', app: this.text('demoLongBack') })
        for (const action of steps) this.emitAction(sessionId, this.planAction(sessionId, action), action, 'done')
        const text = this.text('demoLongDone')
        this.emitEngine({ type: 'transcript', sessionId, role: 'assistant', text, final: true, at: now() })
        this.finishTurn(sessionId, text)
        return
      }
      for (const [index, action] of steps.entries()) this.emitAction(sessionId, this.planAction(sessionId, action), action, index < 2 ? 'done' : 'executing')
      this.emitEngine({ type: 'progress', sessionId, left: this.text('demoLongLeft'), at: now() })
      return
    }
    if (scenario === 'stt-download') {
      // The first voice request's speech model, file by file as transformers.js reports it.
      this.setPhase(sessionId, 'listening')
      const sizes: Array<[string, number]> = [
        ['config.json', 2_100],
        ['tokenizer.json', 2_480_000],
        ['preprocessor_config.json', 340],
        ['onnx/encoder_model.onnx', 82_600_000],
        ['onnx/decoder_model_merged.onnx', 96_200_000]
      ]
      const ticks = 24
      for (let tick = 1; tick <= ticks + 6; tick += 1) {
        setTimeout(() => {
          const done = tick > ticks
          const files = sizes.map(([name, total], index) => {
            const share = Math.min(1, (tick / ticks) * (1.6 - index * 0.15))
            return { name, total, loaded: Math.round(total * share), done: done || share >= 1 }
          })
          this.emit({ type: 'stt.download', files: tick === ticks + 6 ? null : files, at: now() })
        }, 300 * tick)
      }
      return
    }
    if (scenario === 'partial') {
      this.setPhase(sessionId, 'listening')
      const words = ['Send', 'the', 'email', 'to', 'Mia']
      words.forEach((_, index) => {
        setTimeout(() => {
          this.emitEngine({
            type: 'transcript.delta',
            sessionId,
            role: 'user',
            text: words.slice(0, index + 1).join(' ') + '…',
            at: now()
          })
          this.emitEngine({ type: 'audio.level', sessionId, level: 0.3 + index * 0.08, at: now() })
        }, 400 * (index + 1))
      })
      setTimeout(() => {
        this.emitEngine({
          type: 'decision',
          sessionId,
          verdict: 'act',
          reason: 'Addressed to Freedive, intent complete',
          score: 0.86,
          at: now()
        })
        this.emitEngine({
          type: 'streaming.frame',
          sessionId,
          frameId: 'frame-demo-1',
          width: 1728,
          height: 1117,
          at: now()
        })
      }, 400 * words.length + 300)
      return
    }
    if (scenario === 'error') {
      // An error follows an instruction, so Retry has something to send again.
      this.emitEngine({ type: 'transcript', sessionId, role: 'user', text: 'Send the email', final: true, at: now() })
      this.setPhase(sessionId, 'error')
      this.emitEngine({
        type: 'error',
        sessionId,
        code: 'provider-timeout',
        message: 'Claude CLI timed out · Claude Code CLI (Claude subscription) · sonnet',
        recoverable: true,
        at: now()
      })
      this.recordActivity({ sessionId, type: 'error', summary: 'Provider timed out (recoverable)' })
      return
    }
    if (scenario === 'approval') {
      void this.scriptTurn(sessionId, 'Send the email', this.generation + 1)
      this.generation += 1
      return
    }
    if (scenario === 'complete') {
      void this.scriptTurn(sessionId, 'scroll down', this.generation + 1)
      this.generation += 1
      return
    }
    if (scenario === 'steer') {
      this.generation += 1
      const gen = this.generation
      void this.scriptTurn(sessionId, 'Send the email', gen)
      setTimeout(() => {
        if (this.sessionId && gen === this.generation) {
          this.applySteerScenario(this.sessionId, 'Actually, just draft it')
        }
      }, 1800)
      return
    }
    if (scenario.startsWith('done-')) {
      const verification = scenario.slice('done-'.length) as SessionDoneVerification
      // A run that asks ends on its question, as the engine does.
      const text = this.text(verification === 'asked' ? 'demoQuestion' : 'demoFinished')
      this.emitEngine({ type: 'transcript', sessionId, role: 'assistant', text, final: true, at: now() })
      this.recordActivity({ sessionId, type: 'transcript', summary: text })
      this.finishTurn(sessionId, text, verification, verification === 'asked' ? [this.text('demoAnswerWork'), this.text('demoAnswerPersonal')] : undefined)
      return
    }
  }

  private applySteerScenario(sessionId: string, steerText: string): void {
    if (this.approvalWaiter) {
      const waiter = this.approvalWaiter
      const request = this.pendingApproval
      clearTimeout(waiter.timer)
      this.approvalWaiter = undefined
      this.pendingApproval = undefined
      if (request) {
        this.emitEngine({
          type: 'approval.resolved',
          requestId: request.id,
          decision: 'deny',
          at: now()
        })
      }
      waiter.resolve({ requestId: waiter.id, allow: false })
    }
    this.generation += 1
    for (const item of this.currentPlan) {
      if (!item.done) {
        this.emitAction(sessionId, item.id, item.action, 'skipped', item.risk, 'cut-short')
      }
    }
    this.currentPlan = []
    this.emitEngine({ type: 'session.steer', sessionId, text: steerText, at: now() })
    this.emit({ type: 'tts', sessionId, action: 'stop' })
    this.emitEngine({
      type: 'tts.state',
      sessionId,
      state: 'stopped',
      backend: 'studio',
      generation: this.generation,
      at: now()
    })
    this.emitEngine({
      type: 'transcript',
      sessionId,
      role: 'user',
      text: steerText,
      final: true,
      at: now()
    })
    this.emitEngine({
      type: 'transcript',
      sessionId,
      role: 'assistant',
      text: 'Understood — I will hold the draft and not send it.',
      final: true,
      at: now()
    })
    this.recordActivity({ sessionId, type: 'transcript', summary: steerText })
    this.finishTurn(sessionId, 'Held the draft after your steer.', 'unverified')
  }

  private readonly forgotten = new Set<string>()

  /** Two days of finished requests for ?scenario=activity: what went ahead by itself, what was allowed, what failed. */
  private demoRuns(): RunRecord[] {
    if (this.scenario !== 'activity') return []
    const [ledger, mail] = [this.text('demoLongApp'), this.text('demoLongBack')]
    const click = (key: string, app: string): RunStep => ({ action: { type: 'click', x: 0, y: 0, label: this.text(key) }, app })
    const open = (app: string): RunStep => ({ action: { type: 'open-app', app }, app })
    const type = (chars: number, app: string): RunStep => ({ action: { type: 'type', text: '' }, chars, app })
    const minute = 60_000
    const run = (ago: number, ms: number, request: string, rest: Partial<RunRecord>): RunRecord => ({
      id: `demo-${ago}`, at: now() - ago * minute, ms, request: this.text(request), end: 'verified', allowed: 0, refused: 0, apps: [], ...rest,
      // Strides to the end; opening an app takes longest, a click least.
      steps: (rest.steps ?? []).map((step, index, all) => {
        const to = Math.round(((index + 1 + (index % 2 ? 0.28 : -0.12)) / (all.length + 0.6)) * ms)
        return { ...step, from: to - (step.action.type === 'open-app' ? 620 : step.chars ? 90 + step.chars * 4 : 140), to }
      })
    })
    // Counted back from last midnight: a day and 40 minutes ago is the day before yesterday until 0:40 (CI, 2026-12-25 0:06 UTC).
    const today = Math.ceil((now() - new Date(now()).setHours(0, 0, 0, 0)) / minute)
    return [
      run(1, 12_400, 'demoLongRequest', { apps: [mail, ledger], steps: [click('demoLongRow', mail), open(ledger), click('demoLongNew', ledger), type(34, ledger), open(mail)] }),
      run(3, 1_900, 'suggestionCalculator', { apps: ['Calculator'], steps: [open('Calculator')], result: 'Opened Calculator.' }),
      run(6, 18_200, 'suggestionEmail', { allowed: 1, waited: 2_900, apps: [mail, 'Calendar'], steps: [click('demoLongRow', mail), open('Calendar'), type(21, 'Calendar'), open(mail), type(64, mail)], result: 'Reply drafted and sent.' }),
      run(today + 40, 2_600, 'suggestionCircle', { result: 'Marked the control on screen.' }),
      run(today + 55, 24_000, 'demoLongRequest', { end: 'failed', error: 'provider-timeout', apps: [mail], steps: [click('demoLongRow', mail)] }),
      run(today + 90, 700, 'suggestionScroll', { apps: ['Safari'], steps: [{ action: { type: 'scroll', direction: 'down', amount: 4 }, app: 'Safari' }], result: 'Scrolled down.' })
    ].filter((one) => !this.forgotten.has(one.id))
  }

  private text(key: string): string {
    const locale = this.locale()
    return translate(locale, 'session', key)
  }

  private locale(): SupportedLocale {
    const locale = this.settingsV2?.locale
    if (locale === 'ko' || locale === 'zh' || locale === 'ja' || locale === 'hi' || locale === 'en') {
      return locale
    }
    return 'en'
  }

  private defaultStatus(descriptor: ProviderDescriptor): ProviderStatusInfo {
    const status = this.statusV2For(descriptor)
    return {
      providerId: descriptor.id,
      status:
        status.health === 'ready'
          ? 'ready'
          : status.health === 'not-configured'
            ? 'not-configured'
            : status.health === 'unauthenticated'
              ? 'unauthenticated'
              : status.health === 'unreachable'
                ? 'missing-cli'
                : status.health === 'unknown'
                  ? 'unknown'
                  : 'error',
      detail: status.detail,
      version: status.version
    }
  }

  onEvent(listener: (event: BridgeEvent) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit(event: BridgeEvent): void {
    for (const listener of this.listeners) listener(event)
  }

  private emitEngine(event: EngineEvent): void {
    this.emit(event)
  }

  private clearTimers(): void {
    for (const timer of this.timers) clearTimeout(timer)
    this.timers.clear()
  }

  private recordActivity(entry: StudioActivitySeed): void {
    this.activity.push({ ...entry, at: entry.at ?? now() })
    if (this.activity.length > 200) this.activity = this.activity.slice(-200)
  }

  private state(): AppState {
    const provider = STUDIO_PROVIDERS.find((candidate) => candidate.id === this.settings.providerId)
    const state: AppState = {
      version: '0.3.0',
      platform: STUDIO_PLATFORM_INFO,
      phase: this.phase,
      sessionId: this.sessionId,
      mode: this.settings.mode,
      approvalMode: this.settings.approvalMode,
      providerId: this.settings.providerId,
      model: this.settings.model,
      onboardingComplete: this.settings.onboardingComplete,
      settings: { ...this.settings },
      activeProvider: provider,
      ...(this.scenario === 'connected' ? { modelSpeeds: STUDIO_MODEL_SPEEDS } : {})
    }
    if (this.pendingApproval) state.pendingApproval = this.pendingApproval
    return state
  }

  private view(): SettingsView {
    return { ...this.settings }
  }

  private applySettings(input: SettingsUpdateInput): SettingsView {
    const { apiKey, cliPath, ...viewPatch } = input
    const next: SettingsView = { ...this.settings }
    for (const [key, value] of Object.entries(viewPatch)) {
      if (value === undefined) continue
      ;(next as unknown as Record<string, unknown>)[key] = value
    }
    if (apiKey !== undefined) {
      next.hasApiKey = typeof apiKey === 'string' && apiKey.trim().length > 0
    }
    if (cliPath !== undefined) {
      ;(next as unknown as Record<string, unknown>)['cliPath'] = cliPath
    }
    if (next.providerId !== this.settings.providerId) {
      const descriptor = STUDIO_PROVIDERS.find((candidate) => candidate.id === next.providerId)
      next.model = descriptor?.defaultModel
    }
    this.settings = next
    // Keep the v2 mirror in sync (v1 -> v2 direction): App gates the
    // onboarding wizard on the v2 flag, so a v1-only write must not leave
    // settingsV2 stale (e.g. "Show onboarding again" via settings.update).
    if (typeof next.onboardingComplete === 'boolean') {
      this.settingsV2 = { ...this.settingsV2, onboardingComplete: next.onboardingComplete }
    }
    this.settingsV2 = {
      ...this.settingsV2,
      mode: next.mode,
      providerId: next.providerId,
      approvalMode: next.approvalMode,
      ...(next.bargeInMode !== undefined ? { bargeInMode: next.bargeInMode } : {}),
      ...(next.sttConsent !== undefined ? { sttConsent: next.sttConsent } : {}),
      theme: next.theme === 'dark' ? 'dark' : next.theme === 'light' ? 'light' : this.settingsV2.theme
    }
    writePersisted({ settingsV2: this.settingsV2 })
    return this.view()
  }

  private ensureSession(): string {
    if (!this.sessionId) {
      this.sessionId = `session-${now()}`
      this.egress = undefined
      this.sessionApproved = new Set()
      this.sessionApps = new Set()
      this.emitEngine({
        type: 'session.state',
        sessionId: this.sessionId,
        state: 'idle',
        at: now()
      })
    }
    return this.sessionId
  }

  private setPhase(sessionId: string, phase: SessionPhase): void {
    this.phase = phase
    this.emitEngine({ type: 'session.state', sessionId, state: phase, at: now() })
  }

  private emitAction(
    sessionId: string,
    actionId: string,
    action: Action,
    status: ActionStatus,
    risk?: RiskLevel,
    detail?: string
  ): void {
    this.emitEngine({
      type: 'action',
      sessionId,
      actionId,
      action,
      status,
      mode: this.settings.mode,
      risk,
      detail,
      // Like the engine: a step that really ran is checked on screen after it (here the screen always moves).
      ...(status === 'done' && effectiveMode(this.settings) === 'drive' && !NOT_ON_SCREEN.has(action.type) ? { postCheck: 'verified' as const } : {}),
      at: now()
    })
    // Like the engine: show where it acts; a rehearsal labels the pointer and moves nothing.
    if (status === 'executing' && (action.type === 'click' || action.type === 'move')) {
      this.emitEngine({
        type: 'pointer',
        sessionId,
        actionId,
        x: action.x,
        y: action.y,
        kind: action.type,
        ...(action.type === 'click' ? { click: true } : {}),
        ...(effectiveMode(this.settings) === 'dry-run' ? { rehearsal: true } : {}),
        at: now()
      })
    }
  }

  private planAction(sessionId: string, action: Action, risk?: RiskLevel): string {
    this.actionCounter += 1
    const actionId = `a${this.actionCounter}`
    this.emitAction(sessionId, actionId, action, 'planned', risk)
    return actionId
  }

  private emitEgress(sessionId: string, frames: number, textTurns: number, audioSeconds = 0): void {
    const providerId = this.settings.providerId
    // Like the real ledger: the offline Demo sends nothing anywhere.
    if (providerId === 'demo') return
    const previous = this.egress
    const summary: EgressSummary = {
      sessionId,
      framesByProvider: {
        ...previous?.framesByProvider,
        [providerId]: (previous?.framesByProvider[providerId] ?? 0) + frames
      },
      audioSecondsByProvider: {
        ...previous?.audioSecondsByProvider,
        [providerId]: (previous?.audioSecondsByProvider[providerId] ?? 0) + audioSeconds
      },
      textTurnsByProvider: {
        ...previous?.textTurnsByProvider,
        [providerId]: (previous?.textTurnsByProvider[providerId] ?? 0) + textTurns
      },
      domains: previous?.domains ?? [],
      totalFrames: (previous?.totalFrames ?? 0) + frames,
      totalAudioSeconds: (previous?.totalAudioSeconds ?? 0) + audioSeconds,
      totalTextTurns: (previous?.totalTextTurns ?? 0) + textTurns,
      // Studio mimics an API provider that reports ~1.2k tokens per request.
      totalTokens: (previous?.totalTokens ?? 0) + textTurns * 1200,
      startedAt: previous?.startedAt ?? now()
    }
    this.egress = summary
    this.emitEngine({ type: 'egress', sessionId, summary, at: now() })
  }

  private emitLatency(sessionId: string): void {
    this.latencyAverage = this.latencyAverage === 0 ? 42 : Math.round(this.latencyAverage * 0.7 + 42 * 0.3)
    this.emitEngine({
      type: 'latency',
      sessionId,
      turnId: `turn-${this.actionCounter}`,
      clocks: {
        observeMs: 16 + Math.round(Math.random() * 6),
        transportMs: 6 + Math.round(Math.random() * 8),
        inferenceMs: this.latencyAverage + Math.round(Math.random() * 18),
        dispatchMs: 4 + Math.round(Math.random() * 3),
        appResponseMs: 24 + Math.round(Math.random() * 24),
        feedbackMs: 3
      },
      at: now()
    })
  }

  private needsApproval(action: Action, risk: RiskLevel): boolean {
    if (risk === 'destructive') return true
    if (this.sessionApproved.has(action.type)) return false
    if (this.settings.approvalMode === 'ask') return true
    if (this.settings.approvalMode === 'full-access') return false
    return risk !== 'safe'
  }

  private requestApproval(
    sessionId: string,
    action: Action,
    risk: RiskLevel,
    reason: string,
    preview: string[],
    scopes: ApprovalScope[],
    reasonKey?: string,
    previewKeys?: LocalizedTextRef[],
    reasonParams?: Record<string, string>
  ): Promise<ApprovalDecision> {
    this.approvalCount += 1
    const requestId = `approval-${this.approvalCount}`
    const countdownMs = Math.max(1000, this.settings.approvalCountdownSec * 1000)
    const createdAt = now()
    const targetCrop =
      this.scenario === 'approval'
        ? {
            dataUrl:
              'data:image/svg+xml;utf8,' +
              encodeURIComponent(
                '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="264" font-family="Inter,system-ui,sans-serif"><rect width="960" height="264" fill="#fff"/><rect width="150" height="264" fill="#f6f6f6"/><g fill="#e6e6e6"><rect x="28" y="40" width="96" height="14" rx="7"/><rect x="28" y="84" width="72" height="14" rx="7"/><rect x="28" y="128" width="88" height="14" rx="7"/><rect x="28" y="172" width="60" height="14" rx="7"/></g><g font-size="24"><text x="190" y="62" fill="#3a3a3a" font-weight="500">Mia Chen</text><text x="190" y="102" fill="#7a7a7a">Can you check the draft before noon?</text><text x="190" y="190" fill="#a8a8a8">Reply to Mia</text></g><rect x="150" y="136" width="810" height="2" fill="#ececec"/><rect x="790" y="156" width="96" height="52" rx="12" fill="#1f1f1f"/><text x="811" y="190" font-size="24" fill="#fff">Send</text></svg>'
              ),
            width: 960,
            height: 264,
            at: { x: 0.27, y: 0.69 }
          }
        : undefined
    const request: ApprovalRequest = {
      id: requestId,
      sessionId,
      action,
      risk,
      reason,
      ...(reasonKey ? { reasonKey } : {}),
      ...(reasonParams ? { reasonParams } : {}),
      preview,
      ...(previewKeys ? { previewKeys } : {}),
      ...(targetCrop ? { targetCrop } : {}),
      scopes,
      createdAt,
      expiresAt: createdAt + countdownMs,
      countdownMs
    }
    this.pendingApproval = request
    this.setPhase(sessionId, 'awaiting_approval')
    this.emitEngine({ type: 'approval.request', request, at: createdAt })
    return new Promise<ApprovalDecision>((resolve) => {
      const timer = setTimeout(() => {
        if (this.approvalWaiter?.id === requestId) {
          const waiter = this.approvalWaiter
          this.approvalWaiter = undefined
          this.pendingApproval = undefined
          this.emitEngine({
            type: 'approval.resolved',
            requestId,
            decision: 'expired',
            at: now()
          })
          this.recordActivity({ sessionId, type: 'approval', summary: 'Approval expired' })
          waiter.resolve({ requestId, allow: false })
        }
      }, countdownMs)
      this.approvalWaiter = { id: requestId, resolve, timer }
    })
  }

  private respondToApproval(decision: ApprovalDecision): void {
    const waiter = this.approvalWaiter
    const request = this.pendingApproval
    if (!waiter || !request || waiter.id !== decision.requestId) return
    clearTimeout(waiter.timer)
    this.approvalWaiter = undefined
    this.pendingApproval = undefined
    const allowed = decision.allow === true
    const scope: ApprovalScope | undefined = allowed ? decision.scope ?? 'once' : undefined
    // Destructive actions are never remembered for the session.
    const safeScope = request.risk === 'destructive' ? 'once' : scope
    if (allowed && safeScope === 'session') {
      this.sessionApproved.add(request.action.type)
    }
    this.emitEngine({
      type: 'approval.resolved',
      requestId: request.id,
      decision: allowed ? 'allow' : 'deny',
      scope: safeScope,
      at: now()
    })
    this.recordActivity({
      sessionId: request.sessionId,
      type: 'approval',
      summary: `Approval ${allowed ? 'allow' : 'deny'}${allowed && safeScope ? ` (${safeScope})` : ''}`
    })
    waiter.resolve({ requestId: request.id, allow: allowed, scope: safeScope })
  }

  private async scriptTurn(sessionId: string, text: string, gen: number): Promise<void> {
    this.emitEngine({
      type: 'transcript',
      sessionId,
      role: 'user',
      text,
      final: true,
      at: now()
    })
    this.recordActivity({ sessionId, type: 'transcript', summary: text.slice(0, 160) })
    this.setPhase(sessionId, 'thinking')
    this.emitEngine({
      type: 'thinking',
      sessionId,
      phase: 'Planning the next action',
      active: true,
      at: now()
    })
    await sleep(480)
    if (gen !== this.generation) return
    this.emitEngine({
      type: 'thinking',
      sessionId,
      phase: 'Planning the next action',
      active: false,
      at: now()
    })

    this.currentPlan = []
    const intent = classifyDemoIntent(text)
    // Like the engine's instant commands: the words pick the action, and the step says it; no model, no narration.
    const up = /\bup\b|위로|올려|上に|上へ|向上|往上|ऊपर/i.test(text)
    // Any "open" in any language, as the Demo brain plans it: the named app (up to four words, as the
    // engine takes it), else Calculator.
    const app =
      intent === 'open'
        ? (/^(?:open|launch)\s+(?:the\s+|my\s+)?(\S+(?:\s+\S+){0,3}?)(?:\s+app)?$/i.exec(text.trim())?.[1] ?? 'Calculator')
        : undefined
    const action: Action | undefined =
      intent === 'scroll' ? { type: 'scroll', direction: up ? 'up' : 'down', amount: 4 } : app ? { type: 'open-app', app } : undefined
    if (action && this.settings.localCommands) {
      const id = this.planAction(sessionId, action)
      this.currentPlan.push({ id, action })
      // The engine's app scope: an app this session has not opened asks once, whatever the approval mode.
      if (action.type === 'open-app' && !this.sessionApps.has(action.app.toLowerCase())) {
        this.emitAction(sessionId, id, action, 'awaiting-approval', 'safe')
        const reason = `Opening ${action.app} is outside this session's app scope`
        const decision = await this.requestApproval(sessionId, action, 'safe', reason, [], ['once', 'session'], 'hud.reasonScopeOpenApp', undefined, { app: action.app })
        if (gen !== this.generation) return
        if (!decision.allow) {
          this.emitAction(sessionId, id, action, 'skipped', 'safe', 'Denied by user')
          this.finishTurn(sessionId, this.text('demoStoppedDenied'), 'stopped')
          return
        }
        this.sessionApps.add(action.app.toLowerCase())
      }
      this.setPhase(sessionId, 'acting')
      this.emitAction(sessionId, id, action, 'executing')
      await sleep(190)
      if (gen !== this.generation) return
      this.emitAction(sessionId, id, action, 'done', undefined, this.rehearsalNote())
      this.currentPlan = this.currentPlan.map((item) => (item.id === id ? { ...item, done: true } : item))
      this.emitEngine({
        type: 'latency',
        sessionId,
        clocks: { observeMs: 6, transportMs: 0, inferenceMs: 0, dispatchMs: 2, appResponseMs: 18, feedbackMs: 2 },
        at: now()
      })
      this.finishTurn(sessionId, '', this.changeVerdict())
      return
    }

    if (intent === 'annotate') {
      const annotation: Action = {
        type: 'annotate',
        annotation: { kind: 'circle', x: 500, y: 420, radius: 48 }
      }
      const label: Action = {
        type: 'annotate',
        annotation: { kind: 'label', x: 520, y: 380, text: 'Right here' }
      }
      this.emitEngine({
        type: 'transcript',
        sessionId,
        role: 'assistant',
        text: this.text('demoControl'),
        final: true,
        at: now()
      })
      for (const action of [annotation, label]) {
        const annotationId = this.planAction(sessionId, action)
        this.emitAction(sessionId, annotationId, action, 'done')
        if (action.type === 'annotate') {
          this.emitEngine({
            type: 'annotation',
            sessionId,
            annotation: action.annotation,
            at: now()
          })
        }
      }
      this.emitLatency(sessionId)
      this.emitEgress(sessionId, 2, 1)
      this.finishTurn(sessionId, this.text('demoMarkedControl'))
      return
    }

    const approvalScenario = intent === 'send' || intent === 'delete'

    if (approvalScenario) {
      const destructive = intent === 'delete'
      const draftText = 'Thanks, I will take a look today.'
      const plan: Array<{
        action: Action
        risk: RiskLevel
        reason?: string
        reasonKey?: string
        preview?: string[]
        previewKeys?: LocalizedTextRef[]
      }> = destructive
        ? [
            {
              action: { type: 'key', keys: ['cmd', 'backspace'] },
              risk: 'destructive',
              reason: 'Deleting content cannot be undone',
              reasonKey: 'hud.reasonDeleteCannotUndo',
              preview: ['May delete data'],
              previewKeys: [{ key: 'hud.previewMayDelete' }]
            }
          ]
        : [
            { action: { type: 'click', x: 420, y: 610, label: 'Reply' }, risk: 'safe' },
            {
              action: { type: 'type', text: draftText },
              risk: 'risky',
              reason: 'Typing changes the content of the focused field',
              reasonKey: 'hud.reasonTypingChangesField',
              preview: [],
              previewKeys: []
            },
            {
              action: { type: 'key', keys: ['cmd', 'enter'] },
              risk: 'risky',
              reason: 'Sending the message is a risky action',
              reasonKey: 'hud.reasonSendingRisky',
              preview: ['This sends the composed reply'],
              previewKeys: [{ key: 'hud.previewSendsMessage' }]
            }
          ]
      this.emitEngine({
        type: 'transcript',
        sessionId,
        role: 'assistant',
        text: destructive
          ? this.text('demoClearSelected')
          : this.text('demoDraftReply'),
        final: true,
        at: now()
      })
      const actions = plan.map((item) => ({
        ...item,
        id: this.planAction(sessionId, item.action, item.risk)
      }))
      this.currentPlan = actions.map((item) => ({ id: item.id, action: item.action, risk: item.risk }))
      for (let index = 0; index < actions.length; index += 1) {
        const item = actions[index]!
        if (gen !== this.generation) return
        if (this.needsApproval(item.action, item.risk)) {
          this.emitAction(sessionId, item.id, item.action, 'awaiting-approval', item.risk)
          const decision = await this.requestApproval(
            sessionId,
            item.action,
            item.risk,
            item.reason ?? 'This action needs your approval',
            item.preview ?? [],
            item.risk === 'destructive' ? ['once'] : ['once', 'session'],
            item.reasonKey,
            item.previewKeys
          )
          if (gen !== this.generation) return
          if (!decision.allow) {
            this.emitAction(sessionId, item.id, item.action, 'skipped', item.risk, 'Denied by user')
            for (const rest of actions.slice(index + 1)) {
              this.emitAction(sessionId, rest.id, rest.action, 'skipped', rest.risk, 'cut-short')
            }
            this.emitLatency(sessionId)
            this.finishTurn(sessionId, this.text('demoStoppedDenied'), 'stopped')
            return
          }
        }
        this.setPhase(sessionId, 'acting')
        this.emitAction(sessionId, item.id, item.action, 'executing', item.risk)
        await sleep(item.risk === 'safe' ? 240 : 320)
        if (gen !== this.generation) return
        this.emitAction(
          sessionId,
          item.id,
          item.action,
          'done',
          item.risk,
          this.rehearsalNote()
        )
        this.currentPlan = this.currentPlan.map((planItem) =>
          planItem.id === item.id ? { ...planItem, done: true } : planItem
        )
      }
      this.emitLatency(sessionId)
      this.emitEgress(sessionId, 3, 1)
      this.finishTurn(
        sessionId,
        destructive ? this.text('demoClearedSelected') : this.text('demoReplySent'),
        this.changeVerdict()
      )
      return
    }

    // Generic safe plan: move, click, done.
    const actions: Action[] = [
      { type: 'move', x: 500, y: 500 },
      { type: 'click', x: 500, y: 500 }
    ]
    this.emitEngine({
      type: 'transcript',
      sessionId,
      role: 'assistant',
      text: this.text('demoClicking'),
      final: true,
      at: now()
    })
    const planned = actions.map((action) => ({
      action,
      id: this.planAction(sessionId, action, 'safe')
    }))
    this.currentPlan = planned.map((item) => ({ id: item.id, action: item.action, risk: 'safe' }))
    if (this.phase !== 'paused') this.setPhase(sessionId, 'acting')
    for (const item of planned) {
      // Like the engine: a paused run waits for Hand back before the next step.
      while (this.phase === 'paused' && gen === this.generation) await sleep(100)
      if (gen !== this.generation) return
      this.emitAction(sessionId, item.id, item.action, 'executing', 'safe')
      await sleep(260)
      if (gen !== this.generation) return
      this.emitAction(sessionId, item.id, item.action, 'done', 'safe', this.rehearsalNote())
      this.currentPlan = this.currentPlan.map((planItem) =>
        planItem.id === item.id ? { ...planItem, done: true } : planItem
      )
    }
    this.emitLatency(sessionId)
    this.emitEgress(sessionId, 2, 1)
    this.finishTurn(sessionId, this.text('demoFinished'), this.changeVerdict())
  }

  /** Like the engine: a rehearsed step says no input was sent; a real one says nothing. */
  private rehearsalNote(): string | undefined {
    return effectiveMode(this.settings) === 'dry-run' ? 'Dry run: input not injected' : undefined
  }

  /** Like the engine: a run that changed something, in rehearsal, only rehearsed it. */
  private changeVerdict(): SessionDoneVerification {
    return effectiveMode(this.settings) === 'dry-run' ? 'rehearsed' : 'verified'
  }

  private finishTurn(sessionId: string, summary: string, verification: SessionDoneVerification = 'verified', options?: string[]): void {
    this.phase = 'done'
    // As the engine logs it: a turn with no words of its own (an instant command) still ends a line.
    this.recordActivity({ sessionId, type: 'session', summary: summary || 'Session ended' })
    // Always emit the done state before session.done so the reducer/renderer
    // transitions out of Acting (TASK-27 D-02).
    this.setPhase(sessionId, 'done')
    this.emitEngine({ type: 'session.done', sessionId, ...(summary ? { summary } : {}), ...(options ? { options } : {}), verification, at: now() })
  }

  private scriptOverlayScene(): void {
    const sessionId = 'session-overlay-demo'
    this.sessionId = sessionId
    if (this.scenario === 'draw') {
      // ?scenario=draw#overlay: a freehand check mark in red, an underline, a label on a chosen background.
      const marks: Annotation[] = [
        { kind: 'path', points: [{ x: 420, y: 430 }, { x: 460, y: 480 }, { x: 560, y: 360 }], color: '#e5484d' },
        { kind: 'path', points: [{ x: 380, y: 560 }, { x: 500, y: 566 }, { x: 640, y: 558 }] },
        { kind: 'label', x: 600, y: 380, text: 'Done', background: '#1f6f43' },
        { kind: 'circle', x: 300, y: 300, radius: 40, color: '#e5484d' }
      ]
      for (const annotation of marks) this.emitEngine({ type: 'annotation', sessionId, annotation, at: now() })
      return
    }
    this.emitEngine({
      type: 'annotation',
      sessionId,
      annotation: { kind: 'circle', x: 500, y: 420, radius: 48 },
      at: now()
    })
    this.emitEngine({
      type: 'annotation',
      sessionId,
      annotation: { kind: 'label', x: 560, y: 380, text: 'Confirm' },
      at: now()
    })
    this.setPhase(sessionId, 'awaiting_approval')
    void this.requestApproval(
      sessionId,
      { type: 'type', text: 'Thanks, I will take a look today.' },
      'risky',
      'Typing changes the content of the focused field',
      [],
      ['once', 'session'],
      'hud.reasonTypingChangesField',
      []
    ).then((decision) => {
      if (decision.allow) {
        this.phase = 'idle'
        this.emitEngine({ type: 'session.state', sessionId, state: 'idle', at: now() })
      }
    })
  }

  private async stopSession(reason: string): Promise<void> {
    this.generation += 1
    this.clearTimers()
    if (this.approvalWaiter) {
      clearTimeout(this.approvalWaiter.timer)
      const waiter = this.approvalWaiter
      const request = this.pendingApproval
      this.approvalWaiter = undefined
      if (request) {
        this.emitEngine({
          type: 'approval.resolved',
          requestId: request.id,
          decision: 'deny',
          at: now()
        })
      }
      waiter.resolve({ requestId: waiter.id, allow: false })
    }
    this.pendingApproval = undefined
    const sessionId = this.sessionId
    if (sessionId) {
      this.emitEngine({
        type: 'session.state',
        sessionId,
        state: 'idle',
        at: now()
      })
      if (reason !== 'clear') {
        const summary = `Stopped (${reason})`
        this.emitEngine({ type: 'session.done', sessionId, summary, verification: 'stopped', at: now() })
        this.recordActivity({ sessionId, type: 'session', summary })
      }
    }
    this.phase = 'idle'
    this.sessionId = undefined
  }

  // ---- v0.2 studio surface (TASK-7) ----
  // Settings v2 is the canonical studio state (TASK-27 D-11). It starts
  // onboarded by default, can be seeded with ?fresh=1 (onboarding visible),
  // and persists locale/theme/mode/onboarding across reloads in localStorage.
  private settingsV2!: SettingsViewV2

  private viewV2(): SettingsViewV2 {
    const active = this.settingsV2.providers[this.settingsV2.providerId]
    const providerKeySource = Object.fromEntries(
      // The keys that are no brain's too: speech and decision services.
      [...new Set([...STUDIO_PROVIDERS.map((descriptor) => descriptor.id), ...Object.keys(this.settingsV2.apiKeyStored)])].map((id) => {
        const stored = this.settingsV2.apiKeyStored[id] ?? false
        return [
          id,
          { stored, active: stored ? ('stored' as const) : ('none' as const) }
        ]
      })
    )
    return {
      ...this.settingsV2,
      providers: structuredClone(this.settingsV2.providers),
      apiKeyStored: { ...this.settingsV2.apiKeyStored },
      providerKeySource,
      streamingIntent: { ...this.settingsV2.streamingIntent },
      stt: { ...this.settingsV2.stt },
      tts: { ...this.settingsV2.tts },
      model: active?.model ?? this.settingsV2.model,
      baseUrl: active?.baseUrl ?? this.settingsV2.baseUrl,
      cliPath: active?.cliPath ?? this.settingsV2.cliPath,
      hasApiKey: this.settingsV2.apiKeyStored[this.settingsV2.providerId] ?? false
    }
  }

  private applySettingsV2(input: SettingsUpdateInputV2): SettingsUpdateResultV2 {
    const next: SettingsViewV2 = this.viewV2()
    const warnings: SettingsWarning[] = []
    let apiKeyResult: SettingsUpdateResultV2['apiKey']
    const {
      theme,
      locale,
      providerId,
      provider,
      apiKey,
      mode,
      approvalMode,
      bargeInMode,
      sttConsent,
      actionSpeed,
      hotkey,
      pushToTalk,
      autoListen,
      streamingIntent,
      stt,
      tts,
      reducedMotion,
      approvalCountdownSec,
      onboardingComplete,
      localCommands,
      learnNames,
      promptInjectionGuard,
      excludedApps,
      sessionBudgetMinutes,
      warnAtPercent,
      maxStepsPerTurn,
      customInstructions,
      memory,
      facts,
      learnFacts,
      keepFocus,
      updateCheckDaily,
      updateInstall,
      allowControl,
      slowSpeech,
      brainRouting,
      decider,
      deciderServices,
      sideModel
    } = input
    if (theme !== undefined) next.theme = theme
    if (locale !== undefined) next.locale = locale
    if (providerId !== undefined) next.providerId = providerId
    if (mode !== undefined) next.mode = mode
    if (approvalMode !== undefined) next.approvalMode = approvalMode
    if (bargeInMode !== undefined) next.bargeInMode = bargeInMode
    if (sttConsent !== undefined) next.sttConsent = sttConsent
    if (actionSpeed !== undefined) next.actionSpeed = actionSpeed
    if (hotkey !== undefined) next.hotkey = hotkey
    if (pushToTalk !== undefined) next.pushToTalk = pushToTalk
    if (autoListen !== undefined) next.autoListen = autoListen
    if (streamingIntent !== undefined) next.streamingIntent = { ...next.streamingIntent, ...streamingIntent }
    if (stt !== undefined) next.stt = { ...next.stt, ...stt }
    if (tts !== undefined) next.tts = { ...next.tts, ...tts }
    if (reducedMotion !== undefined) next.reducedMotion = reducedMotion
    if (approvalCountdownSec !== undefined) next.approvalCountdownSec = approvalCountdownSec
    if (onboardingComplete !== undefined) next.onboardingComplete = onboardingComplete
    if (localCommands !== undefined) next.localCommands = localCommands
    if (learnNames !== undefined) next.learnNames = learnNames
    if (promptInjectionGuard !== undefined) next.promptInjectionGuard = promptInjectionGuard
    if (excludedApps !== undefined) next.excludedApps = [...excludedApps]
    if (sessionBudgetMinutes !== undefined) next.sessionBudgetMinutes = sessionBudgetMinutes
    if (warnAtPercent !== undefined) next.warnAtPercent = warnAtPercent
    if (maxStepsPerTurn !== undefined) next.maxStepsPerTurn = maxStepsPerTurn
    if (customInstructions !== undefined) next.customInstructions = customInstructions
    if (memory !== undefined) next.memory = [...memory]
    if (facts !== undefined) next.facts = [...facts]
    if (learnFacts !== undefined) next.learnFacts = learnFacts
    if (keepFocus !== undefined) next.keepFocus = keepFocus
    if (updateCheckDaily !== undefined) next.updateCheckDaily = updateCheckDaily
    if (updateInstall !== undefined) next.updateInstall = updateInstall
    if (allowControl !== undefined) next.allowControl = allowControl
    if (slowSpeech !== undefined) next.slowSpeech = slowSpeech
    if (brainRouting !== undefined) next.brainRouting = brainRouting
    if (decider !== undefined) next.decider = decider
    if (sideModel !== undefined) next.sideModel = sideModel
    if (deciderServices !== undefined) next.deciderServices = { ...next.deciderServices, ...deciderServices }
    if (provider !== undefined) {
      const { providerId: pid, ...entry } = provider
      const current = next.providers[pid] ?? {}
      const previousBaseUrl = current.baseUrl?.trim()
      const nextBaseUrl = entry.baseUrl === null ? undefined : entry.baseUrl?.trim()
      if (
        entry.baseUrl !== undefined &&
        previousBaseUrl &&
        nextBaseUrl &&
        hostOf(previousBaseUrl) !== hostOf(nextBaseUrl) &&
        (next.apiKeyStored[pid] ?? false)
      ) {
        next.apiKeyStored[pid] = false
        warnings.push({
          code: 'base-url-changed-key-cleared',
          messageKey: 'providers.baseUrlChangedKeyCleared',
          providerId: pid
        })
      }
      next.providers[pid] = {
        ...current,
        ...(entry.model !== undefined ? { model: entry.model ?? undefined } : {}),
        ...(entry.baseUrl !== undefined ? { baseUrl: nextBaseUrl } : {}),
        ...(entry.cliPath !== undefined ? { cliPath: entry.cliPath ?? undefined } : {})
      }
    }
    if (apiKey !== undefined) {
      const pid = provider?.providerId ?? next.providerId
      if (apiKey === null) {
        next.apiKeyStored[pid] = false
      } else if (typeof apiKey === 'string' && apiKey.trim().length > 0) {
        next.apiKeyStored[pid] = true
        apiKeyResult = { saved: true }
      }
    }
    this.settingsV2 = next
    writePersisted({ settingsV2: next })
    // Keep the v1 mirror in sync so existing screens keep working during the transition.
    this.settings = {
      ...this.settings,
      theme: next.theme,
      reducedMotion: next.reducedMotion,
      locale: next.locale,
      providerId: next.providerId,
      model: next.model,
      baseUrl: next.baseUrl,
      mode: next.mode,
      approvalMode: next.approvalMode,
      ...(next.bargeInMode !== undefined ? { bargeInMode: next.bargeInMode } : {}),
      ...(next.sttConsent !== undefined ? { sttConsent: next.sttConsent } : {}),
      actionSpeed: next.actionSpeed,
      hotkey: next.hotkey,
      pushToTalk: next.pushToTalk,
      autoListen: next.autoListen,
      approvalCountdownSec: next.approvalCountdownSec,
      ttsEnabled: next.tts.enabled,
      onboardingComplete: next.onboardingComplete,
      localCommands: next.localCommands,
      learnNames: next.learnNames,
      promptInjectionGuard: next.promptInjectionGuard,
      excludedApps: [...next.excludedApps],
      sessionBudgetMinutes: next.sessionBudgetMinutes,
      warnAtPercent: next.warnAtPercent,
      hasApiKey: next.apiKeyStored[next.providerId] ?? false
    }
    return { view: this.viewV2(), warnings, ...(apiKeyResult ? { apiKey: apiKeyResult } : {}) }
  }

  private readyCliStatus(descriptor: ProviderDescriptor, base: { providerId: string; checkedAt: number }): ProviderStatusV2 {
    const fixture = STUDIO_READY_CLI[descriptor.id]!
    const meta = isCliProviderId(descriptor.id) ? CLI_PROVIDER_META[descriptor.id] : undefined
    const diagnostics = {
      source: 'path' as const,
      command: fixture.resolvedPath,
      resolvedPath: fixture.resolvedPath,
      searchedDirs: ['/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/Users/demo/.local/bin'],
      candidates: [{ path: fixture.resolvedPath, ok: true, version: fixture.version }],
      loginShellPathDirs: ['/Users/demo/.local/bin'],
      loginShellEnvOk: true,
      ...(meta?.statusCommand ? { authCommand: meta.statusCommand } : {}),
      authState: 'authenticated' as const,
      ...(meta?.docsUrl ? { docsUrl: meta.docsUrl } : {}),
      ...(meta?.minVersion ? { minVersion: meta.minVersion } : {}),
      detectedVersion: fixture.version
    }
    return {
      ...base,
      health: 'ready',
      layers: { configured: true, connected: true, authenticated: true },
      detailKey: 'errors.cliLoggedInChatgpt',
      detailParams: {
        provider: descriptor.label,
        method: fixture.auth.method,
        plan: fixture.auth.plan ?? ''
      },
      detail: fixture.auth.detail,
      version: fixture.version,
      resolvedPath: fixture.resolvedPath,
      authSource: 'cli-login',
      auth: {
        state: 'authenticated',
        account: fixture.auth.account,
        method: fixture.auth.method,
        ...(fixture.auth.plan ? { plan: fixture.auth.plan } : {}),
        detail: fixture.auth.detail
      },
      ...(fixture.models ? { models: fixture.models } : {}),
      ...(fixture.modelsSource ? { modelsSource: fixture.modelsSource } : {}),
      ...(descriptor.id === 'cli-antigravity' ? { modelsFetchedAt: now() - 120_000 } : {}),
      diagnostics
    }
  }

  private statusV2For(descriptor: ProviderDescriptor): ProviderStatusV2 {
    const id = descriptor.id
    const stored = this.settingsV2.apiKeyStored[id] ?? false
    const entry = this.settingsV2.providers[id] ?? {}
    const scenario = this.scenario
    const base = { providerId: id, checkedAt: now() }

    if (id === 'demo') {
      return {
        ...base,
        health: 'ready',
        layers: { configured: true, connected: true, authenticated: true },
        detailKey: 'errors.providerDemoReady',
        detail: 'Offline demo provider is always available',
        authSource: 'none'
      }
    }

    if (descriptor.kind === 'cli' && isCliProviderId(id)) {
      const meta = CLI_PROVIDER_META[id]
      const targetScenario =
        (scenario === 'provider-missing' && id === 'cli-claude') ||
        (scenario === 'provider-signed-out' && id === 'cli-claude') ||
        (scenario === 'provider-gui-path' && id === 'cli-claude') ||
        (scenario === 'provider-auth-unknown' && id === 'cli-antigravity') ||
        (scenario === 'provider-version-old' && id === 'cli-antigravity')
      if (
        scenario === 'ready' ||
        (scenario === 'connected' && STUDIO_CONNECTED_CLIS.has(id)) ||
        (scenario === 'provider-checking' && this.checkedProviders.has(id))
      ) {
        const status = this.readyCliStatus(descriptor, base)
        return scenario === 'connected' && id === 'cli-codex'
          ? { ...status, models: STUDIO_CODEX_MODELS.map((model) => ({ id: model, vision: true })), modelsSource: 'cli', modelsFetchedAt: now() - 60_000 }
          : status
      }
      if (scenario === 'provider-checking') {
        return {
          providerId: id,
          health: 'unknown',
          layers: UNKNOWN_LAYERS,
          checkedAt: 0
        }
      }
      if (scenario === 'provider-missing' && id === 'cli-claude') {
        return {
          ...base,
          health: 'unreachable',
          layers: { configured: true, connected: false, authenticated: null },
          detailKey: 'errors.cliMissing',
          detailParams: { provider: descriptor.label, docsUrl: meta.docsUrl },
          detail: 'CLI not found',
          authSource: 'none',
          diagnostics: {
            searchedDirs: ['/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/Users/demo/.local/bin'],
            candidates: [
              { path: '/usr/bin/claude', ok: false, error: 'ENOENT' },
              { path: '/Users/demo/.local/bin/claude', ok: false, error: 'ENOENT' }
            ],
            loginShellPathDirs: ['/Users/demo/.local/bin'],
            loginShellEnvOk: true,
            authCommand: meta.statusCommand,
            docsUrl: meta.docsUrl,
            errorCode: 'CLI_MISSING'
          }
        }
      }
      if (scenario === 'provider-signed-out' && id === 'cli-claude') {
        return {
          ...base,
          health: 'unauthenticated',
          layers: { configured: true, connected: true, authenticated: false },
          detailKey: 'errors.cliSignedOut',
          detailParams: {
            provider: descriptor.label,
            version: '2.1.332',
            loginCommand: meta.loginCommand
          },
          detail: 'Not signed in',
          version: '2.1.332',
          resolvedPath: '/Users/demo/.local/bin/claude',
          authSource: 'cli-login',
          auth: { state: 'unauthenticated', account: 'signed-out', detail: 'Not signed in' },
          diagnostics: {
            source: 'path',
            command: '/Users/demo/.local/bin/claude',
            resolvedPath: '/Users/demo/.local/bin/claude',
            searchedDirs: ['/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/Users/demo/.local/bin'],
            candidates: [{ path: '/Users/demo/.local/bin/claude', ok: true, version: '2.1.332' }],
            loginShellPathDirs: ['/Users/demo/.local/bin'],
            loginShellEnvOk: true,
            authCommand: meta.statusCommand,
            authState: 'unauthenticated',
            docsUrl: meta.docsUrl,
            detectedVersion: '2.1.332'
          }
        }
      }
      if (scenario === 'provider-auth-unknown' && id === 'cli-antigravity') {
        return {
          ...base,
          health: 'unverified',
          layers: { configured: true, connected: true, authenticated: null },
          detailKey: 'errors.cliAuthUnverified',
          detailParams: { provider: descriptor.label },
          detail: 'status probe timed out',
          version: '1.5.31',
          resolvedPath: '/Users/demo/.local/bin/agy',
          authSource: 'cli-login',
          auth: { state: 'unknown', account: 'unknown', detail: 'CLI_AUTH_TIMEOUT' },
          diagnostics: {
            source: 'path',
            command: '/Users/demo/.local/bin/agy',
            resolvedPath: '/Users/demo/.local/bin/agy',
            searchedDirs: ['/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/Users/demo/.local/bin'],
            candidates: [{ path: '/Users/demo/.local/bin/agy', ok: true, version: '1.5.31' }],
            loginShellPathDirs: ['/Users/demo/.local/bin'],
            loginShellEnvOk: true,
            authCommand: meta.statusCommand,
            authState: 'unknown',
            docsUrl: meta.docsUrl,
            minVersion: meta.minVersion,
            detectedVersion: '1.5.31',
            errorCode: 'CLI_AUTH_TIMEOUT'
          }
        }
      }
      if (scenario === 'provider-version-old' && id === 'cli-antigravity') {
        return {
          ...base,
          health: 'error',
          layers: { configured: true, connected: true, authenticated: null },
          detailKey: 'errors.cliUnsupportedVersion',
          detailParams: {
            provider: descriptor.label,
            foundVersion: '1.5.0',
            minVersion: meta.minVersion ?? '1.5.1'
          },
          detail: 'Unsupported CLI version',
          version: '1.5.0',
          resolvedPath: '/Users/demo/.local/bin/agy',
          authSource: 'none',
          diagnostics: {
            source: 'path',
            command: '/Users/demo/.local/bin/agy',
            resolvedPath: '/Users/demo/.local/bin/agy',
            searchedDirs: ['/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/Users/demo/.local/bin'],
            candidates: [{ path: '/Users/demo/.local/bin/agy', ok: true, version: '1.5.0' }],
            loginShellPathDirs: ['/Users/demo/.local/bin'],
            loginShellEnvOk: true,
            authCommand: meta.statusCommand,
            docsUrl: meta.docsUrl,
            minVersion: meta.minVersion,
            detectedVersion: '1.5.0',
            errorCode: 'unsupported-version'
          }
        }
      }
      if (scenario === 'provider-gui-path' && id === 'cli-claude') {
        if (entry.cliPath === '/Users/demo/.local/bin/claude') {
          const ready = this.readyCliStatus(descriptor, base)
          return {
            ...ready,
            diagnostics: { ...ready.diagnostics, source: 'config' }
          }
        }
        return {
          ...base,
          health: 'unreachable',
          layers: { configured: true, connected: false, authenticated: null },
          detailKey: 'errors.cliMissing',
          detailParams: { provider: descriptor.label, docsUrl: meta.docsUrl },
          detail: 'CLI not found on the app PATH',
          authSource: 'none',
          diagnostics: {
            source: 'login-shell',
            searchedDirs: ['/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/Users/demo/.local/bin'],
            candidates: [
              { path: '/usr/bin/claude', ok: false, error: 'ENOENT' },
              { path: '/Users/demo/.local/bin/claude', ok: false, error: 'ENOENT' }
            ],
            loginShellPathDirs: ['/Users/demo/.local/bin'],
            loginShellEnvOk: true,
            loginShellFoundPath: '/Users/demo/.local/bin/claude',
            suggestedPath: '/Users/demo/.local/bin/claude',
            suggestedVersion: '2.1.332',
            authCommand: meta.statusCommand,
            docsUrl: meta.docsUrl,
            errorCode: 'CLI_MISSING'
          }
        }
      }
      if (targetScenario) {
        return {
          providerId: id,
          health: 'unknown',
          layers: UNKNOWN_LAYERS,
          detailKey: 'providers.layerUnknown',
          checkedAt: 0
        }
      }
      // Default studio page: never claim a CLI is ready without a scenario.
      return {
        providerId: id,
        health: 'unknown',
        layers: UNKNOWN_LAYERS,
        detailKey: 'providers.layerUnknown',
        checkedAt: 0
      }
    }

    if (id === 'openai-compatible') {
      const baseUrl = entry.baseUrl?.trim()
      if (scenario === 'provider-byok-keyless' || baseUrl || (scenario === 'provider-checking' && this.checkedProviders.has(id))) {
        const url = baseUrl || 'http://localhost:11434/v1'
        return {
          ...base,
          health: 'ready',
          layers: { configured: true, connected: true, authenticated: null },
          authRequired: false,
          detailKey: 'errors.compatibleReady',
          detailParams: { provider: descriptor.label, count: 3 },
          detail: 'Endpoint responded · 3 models',
          models: [
            { id: 'llama3.2-vision', label: 'llama3.2-vision', vision: true, tools: false },
            { id: 'qwen2.5-vl', label: 'qwen2.5-vl', vision: true, tools: false },
            { id: 'llava', label: 'llava', vision: true, tools: false }
          ],
          modelsSource: 'probe',
          authSource: 'none',
          diagnostics: { baseUrl: url, httpStatus: 200 }
        }
      }
      if (scenario === 'provider-checking') {
        return { providerId: id, health: 'unknown', layers: UNKNOWN_LAYERS, checkedAt: 0 }
      }
      return {
        ...base,
        health: 'not-configured',
        layers: { configured: false, connected: null, authenticated: null },
        detailKey: 'errors.compatibleBaseUrlMissing',
        detail: 'Set a base URL for the compatible endpoint.',
        authSource: 'none'
      }
    }

    if (scenario === 'provider-byok-401' && id === 'openai') {
      return {
        ...base,
        health: 'unauthenticated',
        layers: { configured: true, connected: true, authenticated: false },
        detailKey: 'errors.keyRejected',
        detailParams: { provider: descriptor.label, status: 401 },
        detail: 'HTTP 401: invalid api key',
        authSource: 'stored',
        diagnostics: { httpStatus: 401, errorCode: 'HTTP_401' }
      }
    }
    if (scenario === 'provider-checking' && !this.checkedProviders.has(id)) {
      return { providerId: id, health: 'unknown', layers: UNKNOWN_LAYERS, checkedAt: 0 }
    }
    if (stored || scenario === 'ready' || (scenario === 'provider-checking' && this.checkedProviders.has(id))) {
      if (!stored && scenario === 'ready') {
        return {
          ...base,
          health: 'not-configured',
          layers: { configured: false, connected: null, authenticated: null },
          detailKey: 'errors.keyMissing',
          detail: 'Add an API key in Settings or set the matching environment variable.',
          authSource: 'none'
        }
      }
      const probeModels =
        (scenario === 'connected' ? STUDIO_CONNECTED_PLANS[id] : undefined) ??
        (descriptor.models ?? []).map((modelId) => ({
          id: modelId,
          label: modelId,
          vision: descriptor.capabilities.vision,
          tools: descriptor.capabilities.tools
        }))
      const count = probeModels.length
      return {
        ...base,
        health: 'ready',
        layers: { configured: true, connected: true, authenticated: true },
        authRequired: true,
        detailKey: count > 0 ? 'errors.providerReadyModels' : 'errors.providerReady',
        detailParams: { provider: descriptor.label, count },
        detail: count > 0 ? `Key verified · ${count} models` : 'Key verified',
        models: probeModels,
        modelsSource: 'probe',
        authSource: 'stored',
        diagnostics: { httpStatus: 200, errorCode: undefined, ...(descriptor.docsUrl ? { docsUrl: descriptor.docsUrl } : {}) }
      }
    }
    return {
      ...base,
      health: 'not-configured',
      layers: { configured: false, connected: null, authenticated: null },
      detailKey: 'errors.keyMissing',
      detail: 'Add an API key in Settings or set the matching environment variable.',
      authSource: 'none'
    }
  }

  private legacyStatusFor(status: ProviderStatusV2): ProviderStatusInfo['status'] {
    if (status.health === 'ready') return 'ready'
    if (status.health === 'not-configured') return 'not-configured'
    if (status.health === 'unauthenticated') return 'unauthenticated'
    if (status.health === 'unreachable') return 'missing-cli'
    if (status.health === 'unknown') return 'unknown'
    return 'error'
  }

  private studioCheckV2(providerId: string): ProviderStatusV2 {
    if (this.scenario === 'provider-checking') this.checkedProviders.add(providerId)
    const descriptor = STUDIO_PROVIDERS.find((candidate) => candidate.id === providerId)
    const status: ProviderStatusV2 = descriptor
      ? this.statusV2For(descriptor)
      : {
          providerId,
          health: 'error',
          layers: { configured: null, connected: null, authenticated: null },
          detail: 'Unknown provider',
          checkedAt: now()
        }
    this.statuses.set(providerId, {
      providerId,
      status: this.legacyStatusFor(status),
      detail: status.detail,
      version: status.version
    })
    this.emitEngine({
      type: 'provider.status',
      providerId,
      status: this.legacyStatusFor(status),
      detail: status.detail,
      at: now(),
      statusV2: status
    })
    return status
  }

  private async studioCheckAllV2(): Promise<ProviderStatusV2[]> {
    const total = STUDIO_PROVIDERS.length
    const results: ProviderStatusV2[] = []
    let completed = 0
    for (const descriptor of STUDIO_PROVIDERS) {
      if (this.scenario === 'provider-checking') this.checkedProviders.add(descriptor.id)
      const status = this.statusV2For(descriptor)
      this.statuses.set(descriptor.id, {
        providerId: descriptor.id,
        status: this.legacyStatusFor(status),
        detail: status.detail,
        version: status.version
      })
      results.push(status)
      completed += 1
      this.emitEngine({
        type: 'provider.status',
        providerId: descriptor.id,
        status: this.legacyStatusFor(status),
        detail: status.detail,
        at: now(),
        statusV2: status,
        progress: { completed, total }
      })
      await new Promise<void>((resolve) => setTimeout(resolve, 1))
    }
    return results
  }

  private doctorV2(): DoctorReportV2 {
    const checks: DoctorCheckV2[] = this.doctor().checks.map((check) => {
      const group: DoctorReportV2['checks'][number]['group'] = check.id.startsWith('provider-')
        ? 'provider'
        : check.id.startsWith('permission-')
          ? 'permission'
          : check.id.startsWith('stt') || check.id.startsWith('tts')
            ? 'audio'
            : check.id.includes('settings') || check.id.includes('secure')
              ? 'storage'
              : check.id.includes('capture')
                ? 'capture'
                : check.id.includes('input')
                  ? 'input'
                  : 'platform'
      if (check.id.startsWith('provider-')) {
        const providerId = check.id.slice('provider-'.length)
        const descriptor = STUDIO_PROVIDERS.find((candidate) => candidate.id === providerId)
        const status = descriptor ? this.statusV2For(descriptor) : undefined
        const fallbackDetailKey =
          status?.health === 'unknown'
            ? 'providers.layerUnknown'
            : status?.health === 'error' || status?.health === 'unreachable'
              ? 'errors.cliError'
              : undefined
        return {
          id: check.id,
          group: 'provider',
          labelKey: 'doctor.providerCheck',
          ...(status?.detailKey
            ? { detailKey: status.detailKey }
            : fallbackDetailKey
              ? { detailKey: fallbackDetailKey }
              : {}),
          detailParams: { ...status?.detailParams, provider: status?.detailParams?.provider ?? providerId },
          status: check.status,
          detail: check.detail,
          blocking: check.status === 'error' && providerId === this.settings.providerId,
          ...(providerId !== this.settings.providerId &&
          (status?.health === 'not-configured' || status?.health === 'unknown')
            ? { unconfigured: true }
            : {})
        }
      }
      const detailMeta = ((): { detailKey?: string; detailParams?: Record<string, string | number> } => {
        if (check.id === 'input-driver') {
          return { detailKey: 'doctor.inputDriverOk', detailParams: { driver: 'dry-run-studio' } }
        }
        if (check.id === 'screen-capture') return { detailKey: 'doctor.studioCapture' }
        if (check.id === 'settings-directory') return { detailKey: 'doctor.storageOk' }
        if (check.id === 'secure-storage') return { detailKey: 'doctor.secureStorageOk' }
        if (check.id === 'tts') return { detailKey: 'doctor.ttsOk', detailParams: { backend: '/usr/bin/say' } }
        if (check.id === 'stt') {
          return {
            detailKey:
              this.settingsV2?.sttConsent === true
                ? 'doctor.sttNotDownloadedConsented'
                : 'doctor.sttNotDownloaded',
            detailParams: { model: this.settingsV2?.stt?.model ?? 'Xenova/whisper-tiny' }
          }
        }
        if (check.id.startsWith('permission-')) {
          const kind = check.id.slice('permission-'.length) as PermissionStatus['kind']
          const status = this.permissions().find((permission) => permission.kind === kind)?.status ?? 'granted'
          const key =
            status === 'granted'
              ? 'doctor.permissionGranted'
              : status === 'denied'
                ? 'doctor.permissionDenied'
                : status === 'restricted'
                  ? 'doctor.permissionRestricted'
                  : 'doctor.permissionNotDetermined'
          return { detailKey: key, detailParams: { hint: '' } }
        }
        return {}
      })()
      return {
        id: check.id,
        group,
        labelKey: `doctor.${check.id}`,
        status: check.status,
        ...(detailMeta.detailKey ? { detailKey: detailMeta.detailKey } : {}),
        ...(detailMeta.detailParams ? { detailParams: detailMeta.detailParams } : {}),
        detail: check.detail,
        blocking: check.status === 'error'
      }
    })
    return {
      summary: {
        ok: checks.filter((c) => c.status === 'ok').length,
        warn: checks.filter((c) => c.status === 'warn').length,
        error: checks.filter((c) => c.status === 'error').length,
        blocking: checks.filter((c) => c.blocking).length
      },
      checks,
      platform: STUDIO_PLATFORM_INFO
    }
  }

  async invoke<K extends BridgeCommandName>(
    channel: K,
    ...args: BridgeCommands[K]['args']
  ): Promise<BridgeCommands[K]['result']>
  async invoke<K extends BridgeCommandNameV2>(
    channel: K,
    ...args: BridgeCommandsV2[K]['args']
  ): Promise<BridgeCommandsV2[K]['result']>
  async invoke(
    channel: BridgeCommandName | BridgeCommandNameV2,
    ...args: unknown[]
  ): Promise<unknown> {
    switch (channel) {
      case 'app.getState':
        return this.state()
      case 'settings.get':
        return this.view()
      case 'settings.update':
        return this.applySettings(
          (args[0] ?? {}) as SettingsUpdateInput
        )
      case 'session.start': {
        const input = (args[0] ?? {}) as {
          text?: string
          voice?: boolean
          mode?: 'dry-run' | 'drive'
          providerId?: string
        }
        if (input.mode || input.providerId) {
          this.applySettings({
            ...(input.mode ? { mode: input.mode } : {}),
            ...(input.providerId ? { providerId: input.providerId } : {})
          })
        }
        await this.stopSession('restart')
        const sessionId = this.ensureSession()
        this.generation += 1
        const gen = this.generation
        if (input.voice) {
          this.setPhase(sessionId, 'listening')
        }
        if (input.text && input.text.trim()) {
          void this.scriptTurn(sessionId, input.text.trim(), gen)
        }
        return { sessionId }
      }
      case 'session.stop': {
        const input = (args[0] ?? {}) as { reason?: string }
        await this.stopSession(input.reason ?? 'user')
        return undefined
      }
      case 'session.sendText': {
        const input = (args[0] ?? {}) as { text: string }
        if (!input.text || !input.text.trim()) return undefined
        if (!this.sessionId) {
          this.ensureSession()
          this.generation += 1
          void this.scriptTurn(this.sessionId!, input.text.trim(), this.generation)
        } else {
          this.generation += 1
          void this.scriptTurn(this.sessionId, input.text.trim(), this.generation)
        }
        return undefined
      }
      case 'session.pause': {
        if (this.sessionId) this.setPhase(this.sessionId, 'paused')
        return undefined
      }
      case 'session.resume': {
        if (this.sessionId && this.phase === 'paused') this.setPhase(this.sessionId, 'acting')
        return undefined
      }
      case 'session.warm':
        return undefined
      case 'session.setMode': {
        const input = (args[0] ?? {}) as { mode: 'dry-run' | 'drive' }
        this.applySettings({ mode: input.mode })
        return undefined
      }
      case 'session.setApprovalMode': {
        const input = (args[0] ?? {}) as { mode: 'ask' | 'risky-only' | 'full-access' }
        this.applySettings({ approvalMode: input.mode })
        return undefined
      }
      case 'approval.respond':
        this.respondToApproval((args[0] ?? {}) as ApprovalDecision)
        return undefined
      // Like the engine: the mic can open mid-task; only a resting session shows "listening".
      case 'audio.startListening': {
        const sessionId = this.ensureSession()
        if (['idle', 'done', 'error'].includes(this.phase)) this.setPhase(sessionId, 'listening')
        this.emit({ type: 'mic', listening: true, at: now() })
        // No speech-to-text here: "hear" a sample request word by word.
        const words = 'scroll down to the revenue chart'.split(' ')
        let count = 0
        clearInterval(this.heardTimer)
        this.heardTimer = setInterval(() => {
          count += 1
          this.heard = words.slice(0, count).join(' ')
          this.emit({ type: 'transcript.partial', sessionId, text: this.heard, at: now() })
          if (count === words.length) clearInterval(this.heardTimer)
        }, 280)
        return undefined
      }
      case 'audio.stopListening': {
        if (this.phase === 'listening' && this.sessionId) {
          this.setPhase(this.sessionId, 'idle')
        }
        const input = args[0] as { blocked?: boolean; discard?: boolean } | undefined
        this.emit({ type: 'mic', listening: false, ...(input?.blocked ? { blocked: true } : {}), at: now() })
        clearInterval(this.heardTimer)
        const heard = this.heard
        this.heard = ''
        if (heard && !input?.discard && !input?.blocked) {
          this.generation += 1
          void this.scriptTurn(this.ensureSession(), heard, this.generation)
        }
        return undefined
      }
      case 'audio.chunk':
      case 'audio.level':
        return undefined
      case 'audio.interrupt':
        await this.stopSession('interrupted')
        return undefined
      case 'speech.read': {
        // No voice in the studio: the reply "speaks" about as long as a voice would take.
        const text = String(args[0] ?? '')
        clearTimeout(this.speechTimer)
        this.emit({ type: 'tts', action: 'play', text })
        this.speechTimer = setTimeout(() => this.emit({ type: 'tts', action: 'stop' }), Math.max(2600, text.split(/\s+/).length * 380))
        return undefined
      }
      case 'speech.stop':
        clearTimeout(this.speechTimer)
        this.emit({ type: 'tts', action: 'stop' })
        return undefined
      case 'providers.list':
        return STUDIO_PROVIDERS
      case 'providers.status':
        return [...this.statuses.values()]
      case 'providers.check': {
        const providerId = String(args[0] ?? '')
        const descriptor = STUDIO_PROVIDERS.find((candidate) => candidate.id === providerId)
        const status: ProviderStatusInfo = descriptor
          ? this.defaultStatus(descriptor)
          : { providerId, status: 'error', detail: 'Unknown provider' }
        this.statuses.set(providerId, status)
        this.emitEngine({
          type: 'provider.status',
          providerId,
          status: status.status,
          detail: status.detail,
          at: now()
        })
        return status
      }
      case 'permissions.get':
        return this.permissions()
      case 'permissions.request': {
        const kind = String(args[0] ?? 'screen') as PermissionStatus['kind']
        const current = this.permissions().find((permission) => permission.kind === kind)
        if (!current) return { kind, status: 'granted', canRequest: false }
        if (current.status === 'granted') return current
        this.permissionOverrides = { ...this.permissionOverrides, [kind]: 'granted' }
        writePersisted({ permissions: this.permissionOverrides })
        return { ...current, status: 'granted', canRequest: false }
      }
      case 'history.clear':
        return undefined
      case 'runs.list':
        return this.demoRuns()
      case 'runs.forget':
        this.forgotten.add(String(args[0]))
        return undefined
      case 'apps.icon':
        return null
      case 'activity.list':
        return [...this.activity].reverse().map((entry, index) => ({
          ...entry,
          id: `entry-${this.activity.length - index}`,
          at: entry.at ?? now()
        }))
      case 'overlay.setInteractive':
      case 'overlay.setVisible':
      case 'window.showMain':
        return undefined
      case 'updates.state':
        return { canInstall: false }
      case 'updates.check':
      case 'updates.download':
        return { status: 'current' }
      case 'updates.restart':
        return undefined
      case 'login.get':
        return { available: true, enabled: this.openAtLogin }
      case 'login.set':
        this.openAtLogin = args[0] === true
        return { available: true, enabled: this.openAtLogin }
      case 'doctor.run':
        return this.doctor()
      case 'settings.getV2':
        return this.viewV2()
      case 'settings.updateV2':
        return this.applySettingsV2((args[0] ?? {}) as SettingsUpdateInputV2)
      case 'providers.statusV2':
        return STUDIO_PROVIDERS.map((descriptor) => this.statusV2For(descriptor))
      case 'providers.checkV2':
        return this.studioCheckV2(String(args[0] ?? ''))
      case 'providers.refreshModelsV2':
        return this.studioCheckV2(String(args[0] ?? ''))
      case 'providers.checkAllV2':
        return this.studioCheckAllV2()
      case 'session.steer': {
        const input = (args[0] ?? {}) as { sessionId?: string; text: string }
        const text = input.text?.trim()
        if (text && this.sessionId) {
          this.emitEngine({ type: 'session.steer', sessionId: input.sessionId ?? this.sessionId, text, at: now() })
          this.emitEngine({
            type: 'transcript',
            sessionId: input.sessionId ?? this.sessionId,
            role: 'user',
            text,
            final: true,
            at: now()
          })
        }
        return undefined
      }
      case 'session.skipStep': {
        const input = (args[0] ?? {}) as { sessionId?: string }
        if (this.sessionId) {
          this.emitEngine({ type: 'session.skipStep', sessionId: input.sessionId ?? this.sessionId, at: now() })
        }
        return undefined
      }
      case 'panel.show':
      case 'panel.hide':
      case 'panel.resize':
      case 'window.setTheme':
        return undefined
      case 'doctor.runV2':
        return this.doctorV2()
      default:
        throw new Error(`Unknown bridge command: ${String(channel)}`)
    }
  }

  setPermissionSimulation(mode: StudioPermissionSimulation): void {
    this.simulation = mode === 'default' ? undefined : mode
    this.permissionOverrides = {}
    writePersisted({ simulation: this.simulation, permissions: {} })
  }

  resetStudioState(): void {
    clearPersisted()
    this.permissionOverrides = {}
    this.simulation = undefined
    this.settingsV2 = { ...structuredClone(DEFAULT_SETTINGS_V2), onboardingComplete: false }
    this.settings = v1SettingsFromV2(this.settingsV2, defaultStudioSettings())
  }

  private permissionStatus(kind: PermissionStatus['kind']): PermissionStatus['status'] {
    const override = this.permissionOverrides[kind]
    if (override) return override
    const sim = this.simulation
    if (sim === 'allow-all') return 'granted'
    if (sim === 'deny-all') return 'denied'
    if (sim === 'needed') {
      return kind === 'screen' ? 'denied' : kind === 'accessibility' ? 'not-determined' : 'granted'
    }
    const needed =
      typeof location !== 'undefined' &&
      new URLSearchParams(location.search).get('permissions') === 'needed'
    if (needed) {
      return kind === 'screen' ? 'denied' : kind === 'accessibility' ? 'not-determined' : 'granted'
    }
    return 'granted'
  }

  private permissions(): PermissionStatus[] {
    // TASK-19 screenshot hook: ?permissions=needed shows the not-yet-granted
    // onboarding state (denied screen, not-determined accessibility, granted
    // microphone). TASK-27 adds persisted simulation/overrides + a fake
    // permissions.request transition so first-run flows are testable.
    const base: Array<Omit<PermissionStatus, 'status' | 'canRequest'>> = [
      {
        kind: 'screen',
        detail: 'Used to observe the screen and send changed frames to the selected provider.',
        settingsHint: 'System Settings → Privacy & Security → Screen Recording'
      },
      {
        kind: 'accessibility',
        detail: 'Required to inject clicks and keystrokes in Drive mode.',
        settingsHint: 'System Settings → Privacy & Security → Accessibility'
      },
      {
        kind: 'microphone',
        detail: 'Used for push-to-talk voice input and local transcription.',
        settingsHint: 'System Settings → Privacy & Security → Microphone'
      }
    ]
    return base.map((permission) => {
      const status = this.permissionStatus(permission.kind)
      return { ...permission, status, canRequest: status !== 'granted' }
    })
  }

  private doctor(): DoctorReport {
    const permStatus = (kind: PermissionStatus['kind']): PermissionStatus['status'] =>
      this.permissions().find((permission) => permission.kind === kind)?.status ?? 'granted'
    const permCheck = (kind: PermissionStatus['kind']) => {
      const status = permStatus(kind)
      return { status: status === 'granted' ? ('ok' as const) : ('warn' as const), detail: status }
    }
    const baseChecks: DoctorReport['checks'] = [
      { id: 'input-driver', label: 'Input driver', status: 'ok', detail: 'dry-run-studio (studio preview). Rehearsal never sends input.' },
      { id: 'screen-capture', label: 'Screen capture', status: 'ok', detail: 'Studio preview uses synthetic frames.' },
      { id: 'permission-screen', label: 'Permission: screen', ...permCheck('screen') },
      { id: 'permission-accessibility', label: 'Permission: accessibility', ...permCheck('accessibility') },
      { id: 'permission-microphone', label: 'Permission: microphone', ...permCheck('microphone') },
      { id: 'settings-directory', label: 'Settings directory permissions', status: 'ok', detail: '~/.freedive has mode 700' },
      { id: 'secure-storage', label: 'Secure key storage', status: 'ok', detail: 'Electron safeStorage encrypts API keys at rest (mock: studio preview).' },
      { id: 'tts', label: 'Text-to-speech', status: 'ok', detail: 'Backend: /usr/bin/say' },
      { id: 'stt', label: 'Local speech-to-text', status: 'warn', detail: 'Transformers.js Whisper is not downloaded yet.' }
    ]
    const providerChecks: DoctorReport['checks'] = STUDIO_PROVIDERS.map((descriptor) => {
      const status = this.statusV2For(descriptor)
      const isActive = descriptor.id === this.settings.providerId
      const isOptionalUnconfigured =
        !isActive && (status.health === 'unknown' || status.health === 'not-configured')
      return {
        id: `provider-${descriptor.id}`,
        label: `Provider: ${descriptor.id}`,
        status:
          status.health === 'ready' || isOptionalUnconfigured
            ? 'ok'
            : status.health === 'unknown' || status.health === 'not-configured'
              ? 'warn'
              : 'error',
        detail: `${status.health}${status.detail ? ` · ${status.detail}` : ''}`
      }
    })
    const checks = [...baseChecks, ...providerChecks]
    return {
      ok: checks.every((check) => check.status !== 'error'),
      platform: STUDIO_PLATFORM_INFO,
      checks
    }
  }
}

export function createStudioBridge(): StudioBridge {
  return new StudioBridge()
}
