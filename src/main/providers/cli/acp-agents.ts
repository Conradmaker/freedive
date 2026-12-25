// Subscription coding agents that speak the Agent Client Protocol (ACP v1): Gemini CLI,
// GitHub Copilot CLI, OpenCode, Cursor, Kimi Code and Qwen Code. One resident process per agent, the same client as
// Antigravity's: a fresh session per step, the screenshot inline as an image block, every
// tool permission declined. Launch lines follow divemakeup's acpAgentSpecs and DeskDive's
// AcpPreset, checked on this machine 2026-12-20: OpenCode 2.5.1 answered a step in
// 0.95-1.6 s; Copilot 1.0.112 and Gemini CLI 0.4.0 started and opened sessions (their
// accounts then needed a model choice or a Cloud project). Cursor (`agent acp`), Kimi Code
// (`kimi acp`) and Qwen Code (`qwen --acp`) follow their own docs (cursor.com/docs/cli/acp,
// MoonshotAI/kimi-code, qwen-code-docs integration-zed). Kimi Code 2.10.1 and Qwen Code 0.30.8 were
// installed in a scratch folder on 12-20: both answered initialize (0.7 s, 1.1 s) with image input
// and asked for sign-in at session/new. Cursor was not installed, so not run.
// 2026-12-24, from the ACP registry and each vendor's docs: Devin 3000.18 and Muse Code 1.5.5 opened a session here; Kiro CLI 2.37
// answered initialize and asked for a sign-in; Grok Build was not installed, so not run. Cline was left out: its
// accounts and plan end on 2027-01-15 (docs.cline.bot/joining-replit).
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { normalizeCliModel } from '@shared/cli-providers'
import type { Provider, ProviderDescriptor, ProviderRequest, ProviderResponse, ProviderUsage } from '@shared/provider'
import {
  COPILOT_CLI_DESCRIPTOR,
  CURSOR_CLI_DESCRIPTOR,
  DEVIN_CLI_DESCRIPTOR,
  GEMINI_CLI_DESCRIPTOR,
  GROK_CLI_DESCRIPTOR,
  KIMI_CLI_DESCRIPTOR,
  KIRO_CLI_DESCRIPTOR,
  MUSE_CLI_DESCRIPTOR,
  OPENCODE_CLI_DESCRIPTOR,
  QWEN_CLI_DESCRIPTOR
} from '@shared/provider-descriptors'
import { toProviderResponse } from '../plan'
import { AcpUnavailableError, AntigravityAcpClient, type AntigravityAcpOptions, askAcpOnce, childAsAcp } from './antigravity-acp'
import { buildAntigravityAcpPrompt } from './antigravity'
import { checkCliBinary, spawnCliChild } from './cli-runner'
import { dropTempDir } from './common'

export type AcpAgentId =
  | 'cli-gemini'
  | 'cli-copilot'
  | 'cli-opencode'
  | 'cli-cursor'
  | 'cli-kimi'
  | 'cli-qwen'
  | 'cli-grok'
  | 'cli-kiro'
  | 'cli-devin'
  | 'cli-muse'

export interface AcpAgentSpec {
  id: AcpAgentId
  label: string
  binary: string
  /** Launch line; the model goes here, since not every agent answers `session/set_model` (OpenCode 2.5 does not). */
  args: (model?: string) => string[]
  /** Fixed lock-down settings for the agent (never the person's secrets). */
  env?: (model?: string) => Record<string, string>
  /** Models to ask for when none is chosen, best first (the ones the account does not have are skipped). */
  preferredModels?: readonly string[]
  /** Reasoning efforts to ask for when none is chosen, best first (the ones a model does not have are skipped). */
  efforts?: readonly string[]
  /** The sign-in the agent already keeps, when it wants to be told to use it before the first session. */
  authMethod?: string
  /** What to do when the agent answers a session with "Authentication required". */
  signIn: string
  descriptor: ProviderDescriptor
}

export const ACP_AGENT_SPECS: Record<AcpAgentId, AcpAgentSpec> = {
  'cli-gemini': {
    id: 'cli-gemini',
    label: 'Gemini CLI',
    binary: 'gemini',
    // Default approval mode: every tool asks, and Freedive declines every ask.
    args: (model) => ['--experimental-acp', ...(model ? ['--model', model] : [])],
    signIn: 'run `gemini` in a terminal and sign in with Google, then try again.',
    descriptor: GEMINI_CLI_DESCRIPTOR
  },
  'cli-copilot': {
    id: 'cli-copilot',
    label: 'Copilot CLI',
    binary: 'copilot',
    // Copilot otherwise takes the model and effort from ~/.copilot/settings.json, which can name a
    // model the plan no longer offers ("gpt-5.4 is not available", seen 12-20) at effort xhigh. With
    // no model chosen in Freedive: `auto`, which refuses any effort but `none`; with one: effort low.
    args: (model) => [
      '--acp',
      '--disable-builtin-mcps',
      '--deny-tool',
      'shell',
      '--deny-tool',
      'write',
      ...(model ? ['--model', model, '--reasoning-effort', 'low'] : ['--model', 'auto', '--reasoning-effort', 'none'])
    ],
    signIn: 'run `copilot login` in a terminal, then try again.',
    descriptor: COPILOT_CLI_DESCRIPTOR
  },
  'cli-opencode': {
    id: 'cli-opencode',
    label: 'OpenCode',
    binary: 'opencode',
    args: () => ['acp'],
    env: (model) => ({
      OPENCODE_CONFIG_CONTENT: JSON.stringify({ ...(model ? { model } : {}), permission: { '*': 'deny' } })
    }),
    // OpenCode Go, when that subscription is there. Measured 2026-12-22: Haiku starts sooner (ten steps, first action p50
    // 1.10 s, this one 1.65 s) and ends a goal on a real site 0.6-1.2 s sooner, but missed the same two of 16 sites in every
    // try; this one reached both. The other ten took 1.6-6.5 s a step. No `-fast` ids: they use up more of the plan.
    preferredModels: ['opencode-go/gpt-6-luna', 'opencode-go/claude-haiku-5-5'],
    efforts: ['none', 'minimal', 'low'],
    signIn: 'run `opencode auth login` in a terminal, then try again.',
    descriptor: OPENCODE_CLI_DESCRIPTOR
  },
  'cli-cursor': {
    id: 'cli-cursor',
    label: 'Cursor',
    // Cursor installs `cursor-agent` beside the shorter `agent`, a name too common to look up on PATH.
    binary: 'cursor-agent',
    // Options before the subcommand; every tool ask is declined, Cursor's own asks get "not supported".
    args: (model) => [...(model ? ['--model', model] : []), 'acp'],
    signIn: 'run `cursor-agent login` in a terminal, then try again.',
    descriptor: CURSOR_CLI_DESCRIPTOR
  },
  'cli-kimi': {
    id: 'cli-kimi',
    label: 'Kimi Code',
    binary: 'kimi',
    // The model stays the one chosen in Kimi Code itself.
    args: () => ['acp'],
    // Kimi Code 2.10.1 answers session/new with "Authentication required" until `kimi login` (device code).
    signIn: 'run `kimi login` in a terminal (it shows a code to confirm in the browser), then try again.',
    descriptor: KIMI_CLI_DESCRIPTOR
  },
  'cli-qwen': {
    id: 'cli-qwen',
    label: 'Qwen Code',
    binary: 'qwen',
    args: (model) => ['--acp', ...(model ? ['--model', model] : [])],
    // Qwen Code 0.30.8 has no sign-in over ACP: /auth in its own terminal UI (Qwen subscription or an API key).
    signIn: 'run `qwen` in a terminal, type /auth and sign in with your Qwen account (or set up an API key there), then try again.',
    descriptor: QWEN_CLI_DESCRIPTOR
  },
  'cli-grok': {
    id: 'cli-grok',
    label: 'Grok Build',
    binary: 'grok',
    args: (model) => ['--no-auto-update', ...(model ? ['--model', model] : []), 'agent', 'stdio'],
    authMethod: 'cached_token',
    efforts: ['none', 'low'],
    signIn: 'run `grok login` in a terminal, then try again.',
    descriptor: GROK_CLI_DESCRIPTOR
  },
  'cli-kiro': {
    id: 'cli-kiro',
    label: 'Kiro',
    binary: 'kiro-cli',
    // It takes no pictures: the words on the screen and the names of the controls go to it.
    args: (model) => ['acp', ...(model ? ['--model', model] : [])],
    efforts: ['none', 'low'],
    signIn: 'run `kiro-cli login` in a terminal, then try again.',
    descriptor: KIRO_CLI_DESCRIPTOR
  },
  'cli-devin': {
    id: 'cli-devin',
    label: 'Devin',
    binary: 'devin',
    args: (model) => ['acp', ...(model ? ['--model', model] : [])],
    // Its default (SWE-2 Flash) takes no pictures: asked about one it took 12 and 40 s and did not know; this one 4-5 s, right (12-24).
    preferredModels: ['swe-1-6-slow'],
    efforts: ['none', 'low'],
    signIn: 'run `devin auth login` in a terminal, then try again.',
    descriptor: DEVIN_CLI_DESCRIPTOR
  },
  'cli-muse': {
    id: 'cli-muse',
    label: 'Muse Code',
    binary: 'muse',
    // Its own default is a "contributor" model, whose requests Meta may learn from: for a picture of the screen only when the
    // person picks one by name.
    args: (model) => ['acp', '--no-session-log', ...(model?.endsWith('-contributor') ? [] : ['--contributor-mode', 'off']), ...(model ? ['--model', model] : [])],
    env: () => ({ MUSE_EXPERIMENTAL_ACP: 'on' }),
    preferredModels: ['muse-ember-1.1', 'muse-ember-1.0'],
    efforts: ['none', 'minimal', 'low'],
    signIn: 'run `muse login` in a terminal, then try again.',
    descriptor: MUSE_CLI_DESCRIPTOR
  }
}

export function isAcpAgentId(id: string): id is AcpAgentId {
  return Object.prototype.hasOwnProperty.call(ACP_AGENT_SPECS, id)
}

const shared = new Map<AcpAgentId, { key: string; client: AntigravityAcpClient; dir: string }>()

const agentOptions = (spec: AcpAgentSpec, config: { cliPath?: string; model?: string; effort?: string }, dir: string): AntigravityAcpOptions => ({
  cwd: dir,
  label: spec.label,
  // Only while none was chosen: a chosen one goes in with the arguments or the environment, and this would replace it.
  preferredModels: config.model ? undefined : spec.preferredModels,
  efforts: config.effort ? [config.effort] : spec.efforts,
  authMethod: spec.authMethod,
  spawn: () =>
    childAsAcp(
      spawnCliChild({
        binary: config.cliPath ?? spec.binary,
        args: spec.args(config.model),
        cwd: dir,
        ...(spec.env ? { extraEnv: spec.env(config.model) } : {})
      }),
      spec.label
    )
})

/** The resident client for this agent, CLI path and model; a different pair replaces it. */
export function acpAgent(id: AcpAgentId, config: { cliPath?: string; model?: string; effort?: string }): AntigravityAcpClient {
  const spec = ACP_AGENT_SPECS[id]
  const binary = config.cliPath ?? spec.binary
  const key = JSON.stringify([binary, config.model ?? '', config.effort ?? ''])
  const current = shared.get(id)
  if (current?.key === key) return current.client
  drainAcpAgent(id)
  // A private, empty workspace: the agent has nothing to read or change.
  const dir = mkdtempSync(join(tmpdir(), `freedive-${spec.binary}-`))
  const client = new AntigravityAcpClient(agentOptions(spec, config, dir))
  shared.set(id, { key, client, dir })
  return client
}

/** Stop one agent's resident process, or all of them. */
export function drainAcpAgent(id?: AcpAgentId): void {
  for (const agentId of id ? [id] : [...shared.keys()]) {
    const current = shared.get(agentId)
    shared.delete(agentId)
    if (!current) continue
    current.client.close()
    try {
      dropTempDir(current.dir)
    } catch {
      // ignore
    }
  }
}

export function prewarmAcpAgent(id: AcpAgentId, config: { cliPath?: string; model?: string }): void {
  acpAgent(id, { ...config, model: normalizeCliModel(config.model) }).warm()
}

export interface AcpCliConfig {
  cliPath?: string
  model?: string
  /** Reasoning effort, when the agent's session offers one; the agent's fast default when absent. */
  effort?: string
  timeoutMs?: number
  /** The resident client (tests). */
  client?: AntigravityAcpClient
}

/**
 * An account the agent will not serve at all: no retry helps, so after the first answer Freedive says what to
 * do at once instead of starting the agent and waiting 2.5–5.7 s for the same refusal (measured 12-21).
 */
const ACCOUNT_REFUSALS: ReadonlyArray<{ id: AcpAgentId; pattern: RegExp; advice: string }> = [
  {
    // Google retired the Gemini CLI for personal Google accounts (Gemini Code Assist for individuals), 12-21.
    id: 'cli-gemini',
    pattern: /no longer supported for Gemini Code Assist for individuals/i,
    advice:
      'Google no longer serves the Gemini CLI to personal Google accounts. Choose Antigravity, which uses the same Google sign-in, or a Gemini API key.'
  }
]
const refusedAccounts = new Map<AcpAgentId, string>()

/** Forget refusals (the person signed in another way, or chose the agent again in Settings). */
export function clearAcpAccountRefusals(): void {
  refusedAccounts.clear()
}

export class AcpCliProvider implements Provider {
  readonly descriptor: ProviderDescriptor
  private readonly spec: AcpAgentSpec
  private readonly timeoutMs: number

  constructor(
    id: AcpAgentId,
    private readonly config: AcpCliConfig = {}
  ) {
    this.spec = ACP_AGENT_SPECS[id]
    this.descriptor = this.spec.descriptor
    this.timeoutMs = config.timeoutMs ?? 90_000
  }

  static async check(id: AcpAgentId, cliPath?: string) {
    const result = await checkCliBinary(cliPath ?? ACP_AGENT_SPECS[id].binary, ['--version'])
    return { ...result, providerId: id }
  }

  warm(): void {
    this.client().warm()
  }

  async jot(prompt: string, signal: AbortSignal, model = this.config.model): Promise<{ text: string; usage?: ProviderUsage }> {
    if (refusedAccounts.has(this.spec.id)) throw new Error(`${this.spec.label} does not serve this account`)
    const config = { cliPath: this.config.cliPath, model: normalizeCliModel(model) }
    return askAcpOnce(`freedive-${this.spec.binary}-`, (dir) => agentOptions(this.spec, config, dir), { prompt, signal, timeoutMs: this.timeoutMs })
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const known = refusedAccounts.get(this.spec.id)
    if (known) throw new Error(`${this.spec.label}: ${known}`)
    const started = Date.now()
    let result
    try {
      result = await this.client().prompt({
        text: buildAntigravityAcpPrompt(request.prompt, Boolean(request.frame)),
        frame: request.frame,
        signal: request.signal,
        timeoutMs: this.timeoutMs,
        onText: request.onText
      })
    } catch (error) {
      if (error instanceof AcpUnavailableError) {
        throw new Error(`${this.spec.label} could not start in ACP mode: ${error.message}`)
      }
      // A known setup hint (antigravity-acp.ts) already says what to do; otherwise a bare
      // "Authentication required" gets this agent's own way to sign in.
      if (error instanceof Error && /^Authentication required/i.test(error.message)) {
        throw new Error(`${this.spec.label} is not signed in: ${this.spec.signIn}`)
      }
      const refusal = error instanceof Error ? ACCOUNT_REFUSALS.find((known) => known.id === this.spec.id && known.pattern.test(error.message)) : undefined
      if (refusal) {
        refusedAccounts.set(this.spec.id, refusal.advice)
        throw new Error(`${this.spec.label}: ${refusal.advice}`)
      }
      throw error
    }
    if (!result.text.trim()) throw new Error(`${this.spec.label} returned no action plan`)
    // Copilot reports a failed step as the reply itself ("Error: Execution failed: Model … is not available.").
    const failed = /^\s*Error: Execution failed: ([^\n]{1,300})/.exec(result.text)
    if (failed && !result.text.includes('{')) throw new Error(`${this.spec.label}: ${failed[1]}`)
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: normalizeCliModel(this.config.model),
      rawText: result.text,
      latency: { inferenceMs: Date.now() - started },
      usage: result.usage
    })
  }

  private client(): AntigravityAcpClient {
    return this.config.client ?? acpAgent(this.spec.id, { cliPath: this.config.cliPath, model: normalizeCliModel(this.config.model), ...(this.config.effort ? { effort: this.config.effort } : {}) })
  }
}
