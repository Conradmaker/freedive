/**
 * Shared metadata for the subscription CLI providers (main + renderer + studio).
 *
 * Single source of truth for binary names, exact login/status/install commands,
 * docs links, minimum versions and curated catalogs. Kept free of Node imports
 * so the renderer and studio mock can share it with the main process.
 *
 * Command lines and minimum versions follow the TASK-21 audit (§2.2, §5.2-5.5)
 * and Paseo's Antigravity provider (MIN_AGY_VERSION 1.5.1).
 */

export type CliProviderId =
  | 'cli-codex'
  | 'cli-claude'
  | 'cli-antigravity'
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

export interface CliProviderMeta {
  id: CliProviderId
  /** Executable name searched on PATH. */
  binary: string
  /** Short human name used in headlines ("Codex CLI not found"). */
  cliName: string
  loginCommand: string
  statusCommand: string
  /** Exact install command when the vendor publishes one; otherwise docs only. */
  installCommand?: string
  docsUrl: string
  /** Minimum supported version (semver), enforced before the CLI is usable. */
  minVersion?: string
  /** True when the CLI must stay subscription-only (no API-key sign-in). */
  subscriptionOnly: boolean
}

export const CLI_PROVIDER_META: Record<CliProviderId, CliProviderMeta> = {
  'cli-codex': {
    id: 'cli-codex',
    binary: 'codex',
    cliName: 'Codex CLI',
    loginCommand: 'codex login',
    statusCommand: 'codex login status',
    installCommand: 'npm install -g @openai/codex',
    docsUrl: 'https://developers.openai.com/codex/cli',
    subscriptionOnly: true
  },
  'cli-claude': {
    id: 'cli-claude',
    binary: 'claude',
    cliName: 'Claude Code',
    loginCommand: 'claude auth login',
    statusCommand: 'claude auth status',
    installCommand: 'npm install -g @anthropic-ai/claude-code',
    docsUrl: 'https://docs.anthropic.com/en/docs/claude-code',
    subscriptionOnly: true
  },
  'cli-antigravity': {
    id: 'cli-antigravity',
    binary: 'agy',
    cliName: 'Antigravity CLI',
    loginCommand: 'agy login',
    statusCommand: 'agy login --status',
    docsUrl: 'https://antigravity.google/docs/cli',
    minVersion: '1.5.1',
    subscriptionOnly: true
  },
  'cli-gemini': {
    id: 'cli-gemini',
    binary: 'gemini',
    cliName: 'Gemini CLI',
    loginCommand: 'gemini',
    statusCommand: 'gemini',
    installCommand: 'npm install -g @google/gemini-cli',
    docsUrl: 'https://github.com/google-gemini/gemini-cli',
    subscriptionOnly: true
  },
  'cli-copilot': {
    id: 'cli-copilot',
    binary: 'copilot',
    cliName: 'Copilot CLI',
    loginCommand: 'copilot login',
    statusCommand: 'copilot login',
    installCommand: 'npm install -g @github/copilot',
    docsUrl: 'https://docs.github.com/copilot/how-tos/use-copilot-agents/use-copilot-cli',
    subscriptionOnly: true
  },
  'cli-opencode': {
    id: 'cli-opencode',
    binary: 'opencode',
    cliName: 'OpenCode',
    loginCommand: 'opencode auth login',
    statusCommand: 'opencode auth list',
    installCommand: 'npm install -g opencode-ai',
    docsUrl: 'https://opencode.ai/docs/acp/',
    subscriptionOnly: false
  },
  'cli-cursor': {
    id: 'cli-cursor',
    binary: 'cursor-agent',
    cliName: 'Cursor CLI',
    loginCommand: 'cursor-agent login',
    statusCommand: 'cursor-agent status',
    docsUrl: 'https://cursor.com/docs/cli/acp',
    subscriptionOnly: true
  },
  'cli-kimi': {
    id: 'cli-kimi',
    binary: 'kimi',
    cliName: 'Kimi Code',
    loginCommand: 'kimi login',
    statusCommand: 'kimi',
    installCommand: 'npm install -g @moonshot-ai/kimi-code',
    docsUrl: 'https://github.com/MoonshotAI/kimi-code',
    subscriptionOnly: true
  },
  'cli-qwen': {
    id: 'cli-qwen',
    binary: 'qwen',
    cliName: 'Qwen Code',
    loginCommand: 'qwen',
    statusCommand: 'qwen',
    installCommand: 'npm install -g @qwen-code/qwen-code',
    docsUrl: 'https://qwenlm.github.io/qwen-code-docs/en/users/integration-zed',
    subscriptionOnly: false
  },
  // Commands from each vendor's own pages (read 2026-12-24).
  'cli-grok': {
    id: 'cli-grok',
    binary: 'grok',
    cliName: 'Grok Build',
    loginCommand: 'grok login',
    statusCommand: 'grok',
    installCommand: 'npm install -g @xai-official/grok',
    docsUrl: 'https://docs.x.ai/build/cli/headless-scripting',
    subscriptionOnly: false
  },
  'cli-kiro': {
    id: 'cli-kiro',
    binary: 'kiro-cli',
    cliName: 'Kiro CLI',
    loginCommand: 'kiro-cli login',
    statusCommand: 'kiro-cli whoami',
    docsUrl: 'https://kiro.dev/docs/cli/acp/',
    subscriptionOnly: true
  },
  'cli-devin': {
    id: 'cli-devin',
    binary: 'devin',
    cliName: 'Devin CLI',
    loginCommand: 'devin auth login',
    statusCommand: 'devin auth status',
    docsUrl: 'https://docs.devin.ai/cli',
    subscriptionOnly: true
  },
  'cli-muse': {
    id: 'cli-muse',
    binary: 'muse',
    cliName: 'Muse Code',
    loginCommand: 'muse login',
    statusCommand: 'muse',
    docsUrl: 'https://dev.meta.ai/docs/muse-code',
    subscriptionOnly: false
  }
}

export function isCliProviderId(id: string): id is CliProviderId {
  return Object.prototype.hasOwnProperty.call(CLI_PROVIDER_META, id)
}

export function getCliProviderMeta(id: string): CliProviderMeta | undefined {
  return isCliProviderId(id) ? CLI_PROVIDER_META[id] : undefined
}

/**
 * Legacy placeholder model ids that were shown as if they were real models
 * (TASK-21 C-04). They are migrated to "CLI default" (undefined) and never
 * passed to `--model`.
 */
export const CLI_PLACEHOLDER_MODELS: ReadonlySet<string> = new Set([
  'codex-cli',
  'claude-cli',
  'antigravity-cli',
  'agy-cli'
])

/** Normalize a stored CLI model: empty/placeholder → undefined ("CLI default"). */
export function normalizeCliModel(model: string | null | undefined): string | undefined {
  if (typeof model !== 'string') return undefined
  const trimmed = model.trim()
  if (trimmed.length === 0) return undefined
  if (CLI_PLACEHOLDER_MODELS.has(trimmed)) return undefined
  return trimmed
}

export interface CliModelEntry {
  id: string
  label: string
  description?: string
  minimumVersion?: string
}

/**
 * Curated Claude Code model manifest, adapted from Paseo
 * (`packages/server/src/server/agent/providers/claude/model-manifest.ts`,
 * Apache-2.0). Only current-generation, generally available entries are listed;
 * discovery-gated models (`requiresDiscovery`) are intentionally excluded so
 * Freedive never advertises access the user may not have. The CLI default
 * remains available separately; a custom model can always be typed in.
 */
export const CLAUDE_CLI_CURATED_MODELS: readonly CliModelEntry[] = [
  {
    id: 'claude-opus-5-5',
    label: 'Opus 5.5',
    description: 'Opus 5.5 · Latest release',
    minimumVersion: '2.1.280'
  },
  {
    id: 'claude-fable-5-2',
    label: 'Fable 5.2',
    description: 'Fable 5.2 · Most powerful model',
    minimumVersion: '2.1.321'
  },
  {
    id: 'claude-sonnet-5-5',
    label: 'Sonnet 5.5',
    description: 'Sonnet 5.5 · Best for everyday tasks',
    minimumVersion: '2.1.284'
  },
  {
    id: 'claude-haiku-5-5',
    label: 'Haiku 5.5',
    description: 'Haiku 5.5 · Fast, low-latency actions',
    minimumVersion: '2.1.280'
  }
]

/** Antigravity model catalog cache TTL (24h) — refreshed on demand too. */
export const MODEL_CATALOG_TTL_MS = 24 * 60 * 60 * 1000
