import type { Action } from '@shared/actions'
import type {
  ActivityEntry,
  AppState,
  BridgeCommands,
  BridgeCommandsV2,
  BridgeEvent,
  BridgeCommandName,
  BridgeCommandNameV2,
  DoctorReport,
  DoctorReportV2,
  PermissionStatus,
  PlatformInfo,
  SettingsUpdateInputV2,
  SettingsView,
  SettingsViewV2,
  SettingsUpdateInput
} from '@shared/bridge'
import { DEFAULT_SETTINGS_V2 } from '@shared/settings-v2'
import { deriveProviderHealth, type ProviderLayers, type ProviderStatusV2 } from '@shared/provider-status'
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
import type {
  ProviderCapabilities,
  ProviderDescriptor,
  ProviderStatusInfo
} from '@shared/provider'

function capabilities(overrides: Partial<ProviderCapabilities> = {}): ProviderCapabilities {
  return {
    vision: true,
    streaming: false,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: false,
    requiresCli: false,
    ...overrides
  }
}

export const STUDIO_PROVIDERS: ProviderDescriptor[] = [
  {
    id: 'demo',
    label: 'Demo (offline)',
    kind: 'demo',
    transport: 'offline',
    description: 'Deterministic scripted provider for offline demos and tests. No network or keys.',
    defaultModel: 'scripted-v1',
    models: ['scripted-v1'],
    capabilities: capabilities({ vision: false })
  },
  {
    id: 'openai',
    label: 'OpenAI',
    kind: 'turn',
    transport: 'http',
    description: 'Responses API with JSON schema output and screenshot input.',
    defaultModel: 'gpt-5.4',
    models: ['gpt-5.4', 'gpt-5.4-mini', 'gpt-5.2'],
    capabilities: capabilities({ requiresApiKey: true })
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    kind: 'turn',
    transport: 'http',
    description: 'Messages API with structured JSON output and image input.',
    defaultModel: 'claude-sonnet-4-6',
    models: ['claude-sonnet-4-6', 'claude-opus-4-6'],
    capabilities: capabilities({ requiresApiKey: true })
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    kind: 'turn',
    transport: 'http',
    description: 'generateContent with responseMimeType JSON and image input.',
    defaultModel: 'gemini-3-flash',
    models: ['gemini-3-flash', 'gemini-3-pro'],
    capabilities: capabilities({ requiresApiKey: true })
  },
  {
    id: 'openai-compatible',
    label: 'OpenAI-compatible',
    kind: 'turn',
    transport: 'http',
    description: 'Any /chat/completions endpoint such as Ollama, vLLM or LM Studio.',
    defaultModel: 'local-model',
    capabilities: capabilities({ requiresApiKey: false })
  },
  {
    id: 'openai-realtime',
    label: 'OpenAI Realtime',
    kind: 'realtime',
    transport: 'websocket',
    description: 'Low-latency speech and visual streaming over WebSocket.',
    defaultModel: 'gpt-realtime',
    models: ['gpt-realtime'],
    capabilities: capabilities({
      streaming: true,
      voiceInput: true,
      voiceOutput: true,
      requiresApiKey: true
    })
  },
  {
    id: 'cli-codex',
    label: 'Codex CLI (ChatGPT subscription)',
    kind: 'cli',
    transport: 'cli',
    description: 'Uses the installed codex CLI with your ChatGPT plan; read-only sandbox, ephemeral.',
    defaultModel: 'codex-cli',
    models: ['codex-cli'],
    capabilities: capabilities({ requiresCli: true })
  },
  {
    id: 'cli-claude',
    label: 'Claude CLI (Claude subscription)',
    kind: 'cli',
    transport: 'cli',
    description: 'Uses the installed claude CLI with your Claude plan; tools disabled, JSON schema.',
    defaultModel: 'claude-cli',
    models: ['claude-cli'],
    capabilities: capabilities({ requiresCli: true })
  },
  {
    id: 'cli-antigravity',
    label: 'Antigravity CLI (Google AI Pro/Ultra)',
    kind: 'cli',
    transport: 'cli',
    description: 'Uses the installed agy CLI in plan mode with slash commands disabled.',
    defaultModel: 'agy-cli',
    models: ['agy-cli'],
    capabilities: capabilities({ requiresCli: true })
  }
]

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
    providerId: 'demo',
    model: 'scripted-v1',
    baseUrl: undefined,
    mode: 'dry-run',
    approvalMode: 'risky-only',
    actionSpeed: 'balanced',
    hotkey: 'Control+Space',
    pushToTalk: true,
    autoListen: false,
    captureFps: 2,
    captureMaxEdge: 1280,
    approvalCountdownSec: 20,
    ttsEnabled: true,
    onboardingComplete: true,
    localCommands: true,
    promptInjectionGuard: true,
    excludedApps: ['Freedive', '1Password'],
    sessionBudgetMinutes: 30,
    warnAtPercent: 80,
    hasApiKey: false
  }
}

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
export class StudioBridge {
  readonly kind = 'studio' as const
  private settings: SettingsView = defaultStudioSettings()
  private listeners = new Set<(event: BridgeEvent) => void>()
  private phase: SessionPhase = 'idle'
  private sessionId: string | undefined
  private pendingApproval: ApprovalRequest | undefined
  private approvalWaiter:
    | { id: string; resolve: (decision: ApprovalDecision) => void; timer: ReturnType<typeof setTimeout> }
    | undefined
  private generation = 0
  private timers = new Set<ReturnType<typeof setTimeout>>()
  private activity: StudioActivitySeed[] = []
  private statuses = new Map<string, ProviderStatusInfo>()
  private actionCounter = 0
  private egress: EgressSummary | undefined
  private approvalCount = 0
  private sessionApproved = new Set<string>()
  private latencyAverage = 0

  constructor() {
    for (const descriptor of STUDIO_PROVIDERS) {
      this.statuses.set(descriptor.id, this.defaultStatus(descriptor))
    }
    if (typeof location !== 'undefined' && location.hash === '#overlay') {
      setTimeout(() => this.scriptOverlayScene(), 700)
    }
    // TASK-12 screenshot scenarios: ?scenario=partial|error|approval|complete|steer
    if (typeof location !== 'undefined') {
      const scenario = new URLSearchParams(location.search).get('scenario')
      if (scenario) {
        setTimeout(() => this.scriptScenario(scenario), 500)
      }
    }
  }

  private scriptScenario(scenario: string): void {
    const sessionId = this.ensureSession()
    if (scenario === 'partial') {
      this.setPhase(sessionId, 'listening')
      const words = ['Send', 'the', 'email', 'to', 'Mia']
      words.forEach((word, index) => {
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
      this.setPhase(sessionId, 'error')
      this.emitEngine({
        type: 'error',
        sessionId,
        code: 'provider-timeout',
        message: 'The provider did not respond within 30 seconds. Your screen was not captured again.',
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
      void this.scriptTurn(sessionId, 'Send the email', this.generation + 1)
      this.generation += 1
      setTimeout(() => {
        if (this.sessionId) {
          this.emitEngine({
            type: 'session.steer',
            sessionId: this.sessionId,
            text: 'Actually, just draft it',
            at: now()
          })
          this.emit({ type: 'tts', sessionId: this.sessionId, action: 'stop' })
          this.emitEngine({ type: 'tts.state', sessionId: this.sessionId, state: 'stopped', backend: 'studio', generation: 2, at: now() })
        }
      }, 1800)
    }
  }

  private defaultStatus(descriptor: ProviderDescriptor): ProviderStatusInfo {
    if (descriptor.id === 'demo') {
      return { providerId: 'demo', status: 'ready', detail: 'Offline demo provider is always available' }
    }
    if (descriptor.id === 'cli-codex') {
      return { providerId: descriptor.id, status: 'ready', detail: 'codex-cli 0.172.0', version: 'codex-cli 0.172.0' }
    }
    if (descriptor.id === 'cli-claude') {
      return { providerId: descriptor.id, status: 'ready', detail: '2.1.332 (Claude Code)', version: '2.1.332' }
    }
    if (descriptor.id === 'cli-antigravity') {
      return { providerId: descriptor.id, status: 'ready', detail: '1.5.31', version: '1.5.31' }
    }
    if (descriptor.id === 'openai-compatible') {
      return {
        providerId: descriptor.id,
        status: 'not-configured',
        detail: 'Set a base URL for the compatible endpoint.'
      }
    }
    if (descriptor.id === this.settings.providerId && this.settings.hasApiKey) {
      return { providerId: descriptor.id, status: 'ready', detail: 'API key configured' }
    }
    return {
      providerId: descriptor.id,
      status: 'not-configured',
      detail: 'Add an API key in Settings or set the matching environment variable.'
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
      version: '0.2.0',
      platform: STUDIO_PLATFORM_INFO,
      phase: this.phase,
      sessionId: this.sessionId,
      mode: this.settings.mode,
      approvalMode: this.settings.approvalMode,
      providerId: this.settings.providerId,
      model: this.settings.model,
      onboardingComplete: this.settings.onboardingComplete,
      settings: { ...this.settings },
      activeProvider: provider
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
    return this.view()
  }

  private ensureSession(): string {
    if (!this.sessionId) {
      this.sessionId = `session-${now()}`
      this.egress = undefined
      this.sessionApproved = new Set()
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
      at: now()
    })
  }

  private planAction(sessionId: string, action: Action, risk?: RiskLevel): string {
    this.actionCounter += 1
    const actionId = `a${this.actionCounter}`
    this.emitAction(sessionId, actionId, action, 'planned', risk)
    return actionId
  }

  private emitEgress(sessionId: string, frames: number, textTurns: number, audioSeconds = 0): void {
    const providerId = this.settings.providerId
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
    scopes: ApprovalScope[]
  ): Promise<ApprovalDecision> {
    this.approvalCount += 1
    const requestId = `approval-${this.approvalCount}`
    const countdownMs = Math.max(1000, this.settings.approvalCountdownSec * 1000)
    const createdAt = now()
    const request: ApprovalRequest = {
      id: requestId,
      sessionId,
      action,
      risk,
      reason,
      preview,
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
    // Destructive actions can never be remembered for the session or always.
    const safeScope = request.risk === 'destructive' ? 'once' : scope
    if (
      allowed &&
      request.risk !== 'destructive' &&
      (safeScope === 'session' || safeScope === 'always')
    ) {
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

    const lower = text.toLowerCase()
    if (lower.includes('scroll') && this.settings.localCommands) {
      const action: Action = { type: 'scroll', direction: 'down', amount: 4 }
      this.emitEngine({
        type: 'transcript',
        sessionId,
        role: 'assistant',
        text: 'Scrolling down (local command, zero provider cost).',
        final: true,
        at: now()
      })
      const scrollId = this.planAction(sessionId, action)
      this.setPhase(sessionId, 'acting')
      this.emitAction(sessionId, scrollId, action, 'executing')
      await sleep(190)
      if (gen !== this.generation) return
      this.emitAction(sessionId, scrollId, action, 'done')
      this.emitEngine({
        type: 'latency',
        sessionId,
        clocks: { observeMs: 6, transportMs: 0, inferenceMs: 0, dispatchMs: 2, appResponseMs: 18, feedbackMs: 2 },
        at: now()
      })
      this.finishTurn(sessionId, 'Scrolled down.')
      return
    }

    if (lower.includes('annotate') || lower.includes('circle') || lower.includes('point')) {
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
        text: 'Here is the control you asked about.',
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
      this.finishTurn(sessionId, 'Marked the control on screen.')
      return
    }

    const approvalScenario =
      lower.includes('send') ||
      lower.includes('email') ||
      lower.includes('submit') ||
      lower.includes('delete') ||
      lower.includes('remove')

    if (approvalScenario) {
      const destructive = lower.includes('delete') || lower.includes('remove')
      const plan: Array<{ action: Action; risk: RiskLevel; reason?: string; preview?: string[] }> = destructive
        ? [
            {
              action: { type: 'key', keys: ['cmd', 'backspace'] },
              risk: 'destructive',
              reason: 'Deleting content cannot be undone',
              preview: ['Presses ⌘⌫ on the focused field', 'This clears the selected content']
            }
          ]
        : [
            { action: { type: 'click', x: 420, y: 610 }, risk: 'safe' },
            {
              action: { type: 'type', text: 'Thanks, I will take a look today.' },
              risk: 'risky',
              reason: 'Typing changes the content of the focused field',
              preview: [
                'Types 33 characters in Mail',
                '“Thanks, I will take a look today.”'
              ]
            },
            {
              action: { type: 'key', keys: ['cmd', 'enter'] },
              risk: 'risky',
              reason: 'Sending the message is a risky action',
              preview: ['Presses ⌘↵ in Mail', 'This sends the composed reply']
            }
          ]
      this.emitEngine({
        type: 'transcript',
        sessionId,
        role: 'assistant',
        text: destructive
          ? 'I will clear the selected text after you confirm.'
          : 'Drafting a short reply and submitting it.',
        final: true,
        at: now()
      })
      const actions = plan.map((item) => ({
        ...item,
        id: this.planAction(sessionId, item.action, item.risk)
      }))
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
            item.risk === 'destructive' ? ['once'] : ['once', 'session', 'always']
          )
          if (gen !== this.generation) return
          if (!decision.allow) {
            this.emitAction(sessionId, item.id, item.action, 'skipped', item.risk, 'Denied by user')
            for (const rest of actions.slice(index + 1)) {
              this.emitAction(sessionId, rest.id, rest.action, 'skipped', rest.risk, 'Cancelled')
            }
            this.emitLatency(sessionId)
            this.finishTurn(sessionId, 'Stopped after approval was denied.')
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
          this.settings.mode === 'dry-run' ? 'Dry run: input not injected' : undefined
        )
      }
      this.emitLatency(sessionId)
      this.emitEgress(sessionId, 3, 1)
      this.finishTurn(
        sessionId,
        destructive ? 'Cleared the selected text.' : 'Reply drafted and sent.'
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
      text: 'Clicking the main area and checking the result.',
      final: true,
      at: now()
    })
    const planned = actions.map((action) => ({
      action,
      id: this.planAction(sessionId, action, 'safe')
    }))
    this.setPhase(sessionId, 'acting')
    for (const item of planned) {
      if (gen !== this.generation) return
      this.emitAction(sessionId, item.id, item.action, 'executing', 'safe')
      await sleep(260)
      if (gen !== this.generation) return
      this.emitAction(sessionId, item.id, item.action, 'done', 'safe', 'Dry run: input not injected')
    }
    this.emitLatency(sessionId)
    this.emitEgress(sessionId, 2, 1)
    this.finishTurn(sessionId, 'Finished the demo task.')
  }

  private finishTurn(sessionId: string, summary: string): void {
    this.phase = 'done'
    this.recordActivity({ sessionId, type: 'session', summary })
    this.emitEngine({ type: 'session.done', sessionId, summary, at: now() })
  }

  private scriptOverlayScene(): void {
    const sessionId = 'session-overlay-demo'
    this.sessionId = sessionId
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
      ['Types 33 characters in Mail', '“Thanks, I will take a look today.”'],
      ['once', 'session']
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
        this.emitEngine({ type: 'session.done', sessionId, summary, at: now() })
        this.recordActivity({ sessionId, type: 'session', summary })
      }
    }
    this.phase = 'idle'
    this.sessionId = undefined
  }

  // ---- v0.2 studio surface (TASK-7) ----
  // Match the v1 studio seed (onboardingComplete: true): the studio preview
  // starts already onboarded, and App gates the wizard on the v2 flag, so a
  // false here mounted the wizard seconds after load over Settings (TASK-17).
  // ?locale=<supported> pins the preview language for screenshots and tests
  // regardless of the host OS locale (mirrors the ?theme= seed above).
  private settingsV2: SettingsViewV2 = (() => {
    const seeded: SettingsViewV2 = { ...structuredClone(DEFAULT_SETTINGS_V2), onboardingComplete: true }
    if (typeof location !== 'undefined') {
      const locale = new URLSearchParams(location.search).get('locale')
      if (locale === 'en' || locale === 'ko' || locale === 'zh' || locale === 'ja' || locale === 'hi') {
        seeded.locale = locale
      }
    }
    return seeded
  })()

  private viewV2(): SettingsViewV2 {
    const active = this.settingsV2.providers[this.settingsV2.providerId]
    return {
      ...this.settingsV2,
      providers: structuredClone(this.settingsV2.providers),
      apiKeyStored: { ...this.settingsV2.apiKeyStored },
      streamingIntent: { ...this.settingsV2.streamingIntent },
      stt: { ...this.settingsV2.stt },
      tts: { ...this.settingsV2.tts },
      model: active?.model ?? this.settingsV2.model,
      baseUrl: active?.baseUrl ?? this.settingsV2.baseUrl,
      cliPath: active?.cliPath ?? this.settingsV2.cliPath,
      hasApiKey: this.settingsV2.apiKeyStored[this.settingsV2.providerId] ?? false
    }
  }

  private applySettingsV2(input: SettingsUpdateInputV2): SettingsViewV2 {
    const next: SettingsViewV2 = this.viewV2()
    const {
      theme,
      locale,
      providerId,
      provider,
      apiKey,
      mode,
      approvalMode,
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
      promptInjectionGuard,
      excludedApps,
      sessionBudgetMinutes,
      warnAtPercent
    } = input
    if (theme !== undefined) next.theme = theme
    if (locale !== undefined) next.locale = locale
    if (providerId !== undefined) next.providerId = providerId
    if (mode !== undefined) next.mode = mode
    if (approvalMode !== undefined) next.approvalMode = approvalMode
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
    if (promptInjectionGuard !== undefined) next.promptInjectionGuard = promptInjectionGuard
    if (excludedApps !== undefined) next.excludedApps = [...excludedApps]
    if (sessionBudgetMinutes !== undefined) next.sessionBudgetMinutes = sessionBudgetMinutes
    if (warnAtPercent !== undefined) next.warnAtPercent = warnAtPercent
    if (provider !== undefined) {
      const { providerId: pid, ...entry } = provider
      const current = next.providers[pid] ?? {}
      next.providers[pid] = {
        ...current,
        ...(entry.model !== undefined ? { model: entry.model ?? undefined } : {}),
        ...(entry.baseUrl !== undefined ? { baseUrl: entry.baseUrl ?? undefined } : {}),
        ...(entry.cliPath !== undefined ? { cliPath: entry.cliPath ?? undefined } : {})
      }
    }
    if (apiKey !== undefined) {
      const pid = provider?.providerId ?? next.providerId
      next.apiKeyStored[pid] = typeof apiKey === 'string' && apiKey.trim().length > 0
    }
    this.settingsV2 = next
    // Keep the v1 mirror in sync so existing screens keep working during the transition.
    this.settings = {
      ...this.settings,
      theme: next.theme,
      providerId: next.providerId,
      model: next.model,
      baseUrl: next.baseUrl,
      mode: next.mode,
      approvalMode: next.approvalMode,
      actionSpeed: next.actionSpeed,
      hotkey: next.hotkey,
      pushToTalk: next.pushToTalk,
      autoListen: next.autoListen,
      approvalCountdownSec: next.approvalCountdownSec,
      ttsEnabled: next.tts.enabled,
      onboardingComplete: next.onboardingComplete,
      localCommands: next.localCommands,
      promptInjectionGuard: next.promptInjectionGuard,
      excludedApps: [...next.excludedApps],
      sessionBudgetMinutes: next.sessionBudgetMinutes,
      warnAtPercent: next.warnAtPercent,
      hasApiKey: next.apiKeyStored[next.providerId] ?? false
    }
    return this.viewV2()
  }

  private statusV2For(descriptor: ProviderDescriptor): ProviderStatusV2 {
    const v1 = this.defaultStatus(descriptor)
    const stored = this.settingsV2.apiKeyStored[descriptor.id] ?? false
    const entry = this.settingsV2.providers[descriptor.id]
    let layers: ProviderLayers
    if (descriptor.id === 'demo') {
      layers = { configured: true, connected: true, authenticated: true }
    } else if (descriptor.kind === 'cli') {
      layers = { configured: true, connected: v1.status === 'ready', authenticated: v1.status === 'ready' }
    } else if (descriptor.id === 'openai-compatible') {
      const hasBase = Boolean(entry?.baseUrl)
      layers = { configured: hasBase, connected: hasBase ? false : null, authenticated: null }
    } else {
      layers = { configured: stored, connected: stored ? null : null, authenticated: null }
    }
    return {
      providerId: descriptor.id,
      health: deriveProviderHealth(layers),
      layers,
      detail: v1.detail,
      checkedAt: now(),
      version: v1.version,
      authSource: stored ? 'stored' : descriptor.kind === 'cli' ? 'cli-login' : 'none'
    }
  }

  private doctorV2(): DoctorReportV2 {
    const checks = this.doctor().checks.map((check) => {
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
      return {
        id: check.id,
        group,
        labelKey: `doctor.${check.id}`,
        status: check.status,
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
      case 'audio.startListening': {
        const sessionId = this.ensureSession()
        this.setPhase(sessionId, 'listening')
        return undefined
      }
      case 'audio.stopListening': {
        if (this.phase === 'listening' && this.sessionId) {
          this.setPhase(this.sessionId, 'idle')
        }
        return undefined
      }
      case 'audio.chunk':
      case 'audio.level':
        return undefined
      case 'audio.interrupt':
        await this.stopSession('interrupted')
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
        const kind = String(args[0] ?? 'screen')
        const status = this.permissions().find((permission) => permission.kind === kind)
        return (status ?? { kind, status: 'granted', canRequest: false })
      }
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
      case 'doctor.run':
        return this.doctor()
      case 'settings.getV2':
        return this.viewV2()
      case 'settings.updateV2':
        return this.applySettingsV2((args[0] ?? {}) as SettingsUpdateInputV2)
      case 'providers.statusV2':
        return STUDIO_PROVIDERS.map((descriptor) => this.statusV2For(descriptor))
      case 'providers.checkV2': {
        const providerId = String(args[0] ?? '')
        const descriptor = STUDIO_PROVIDERS.find((candidate) => candidate.id === providerId)
        const status: ProviderStatusV2 = descriptor
          ? this.statusV2For(descriptor)
          : { providerId, health: 'error', layers: { configured: null, connected: null, authenticated: null }, detail: 'Unknown provider', checkedAt: now() }
        this.emitEngine({
          type: 'provider.status',
          providerId,
          status: status.health === 'ready' ? 'ready' : status.health === 'error' ? 'error' : status.health === 'unauthenticated' ? 'unauthenticated' : status.health === 'unreachable' ? 'error' : 'not-configured',
          detail: status.detail,
          at: now()
        })
        return status
      }
      case 'providers.checkAllV2':
        return STUDIO_PROVIDERS.map((descriptor) => this.statusV2For(descriptor))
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
      case 'window.setTheme':
        return undefined
      case 'doctor.runV2':
        return this.doctorV2()
      default:
        throw new Error(`Unknown bridge command: ${String(channel)}`)
    }
  }

  private permissions(): PermissionStatus[] {
    // TASK-19 screenshot hook: ?permissions=needed shows the not-yet-granted
    // onboarding state (denied screen, not-determined accessibility, granted
    // microphone) so before/after captures can reproduce the reported screen.
    const needed =
      typeof location !== 'undefined' &&
      new URLSearchParams(location.search).get('permissions') === 'needed'
    return [
      {
        kind: 'screen',
        status: needed ? 'denied' : 'granted',
        canRequest: needed,
        detail: 'Used to observe the screen and send changed frames to the selected provider.',
        settingsHint: 'System Settings → Privacy & Security → Screen Recording'
      },
      {
        kind: 'accessibility',
        status: needed ? 'not-determined' : 'granted',
        canRequest: needed,
        detail: 'Required to inject clicks and keystrokes in Drive mode.',
        settingsHint: 'System Settings → Privacy & Security → Accessibility'
      },
      {
        kind: 'microphone',
        status: 'granted',
        canRequest: false,
        detail: 'Used for push-to-talk voice input and local transcription.',
        settingsHint: 'System Settings → Privacy & Security → Microphone'
      }
    ]
  }

  private doctor(): DoctorReport {
    return {
      ok: true,
      platform: STUDIO_PLATFORM_INFO,
      checks: [
        { id: 'input-driver', label: 'Input driver', status: 'ok', detail: 'dry-run-studio (studio preview). Dry-run mode never injects input.' },
        { id: 'screen-capture', label: 'Screen capture', status: 'ok', detail: 'Studio preview uses synthetic frames.' },
        { id: 'permission-screen', label: 'Permission: screen', status: 'ok', detail: 'granted' },
        { id: 'permission-accessibility', label: 'Permission: accessibility', status: 'ok', detail: 'granted' },
        { id: 'permission-microphone', label: 'Permission: microphone', status: 'ok', detail: 'granted' },
        { id: 'settings-directory', label: 'Settings directory permissions', status: 'ok', detail: '~/.freedive has mode 700' },
        { id: 'secure-storage', label: 'Secure key storage', status: 'ok', detail: 'Electron safeStorage encrypts API keys at rest.' },
        { id: 'tts', label: 'Text-to-speech', status: 'ok', detail: 'Backend: /usr/bin/say' },
        { id: 'stt', label: 'Local speech-to-text', status: 'ok', detail: 'Transformers.js Whisper (Xenova/whisper-tiny); audio stays local.' },
        { id: 'provider-demo', label: 'Provider: demo', status: 'ok', detail: 'ready · Offline demo provider is always available' },
        { id: 'provider-cli-codex', label: 'Provider: cli-codex', status: 'ok', detail: 'ready · codex-cli 0.172.0' },
        { id: 'provider-cli-claude', label: 'Provider: cli-claude', status: 'ok', detail: 'ready · 2.1.332 (Claude Code)' },
        { id: 'provider-cli-antigravity', label: 'Provider: cli-antigravity', status: 'ok', detail: 'ready · 1.5.31' },
        { id: 'provider-openai', label: 'Provider: openai', status: 'warn', detail: 'not-configured · Add an API key in Settings.' }
      ]
    }
  }
}

export function createStudioBridge(): StudioBridge {
  return new StudioBridge()
}

// Keep the unused import used for the bridge command map typing.
export type StudioCommandName = keyof BridgeCommands
