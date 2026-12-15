/**
 * Provider readiness in three layers (ux-gap §5.2-2/3, TASK-7 draft).
 *
 * v0.1 collapsed everything into a single `ready` flag, mostly "an API key
 * exists". v0.2 checks real evidence per layer:
 *  - configured:   the user supplied what this provider needs (key / baseUrl / CLI path)
 *  - connected:    the endpoint or binary actually answered (models list, --version, WS handshake)
 *  - authenticated: credentials are accepted (lightweight models call / a real CLI login probe)
 *
 * Each layer is `true` (proven), `false` (disproven) or `null` (not checked yet).
 * A layer may only be `true` when the previous one is. `unauthenticated` is a
 * first-class outcome: connected but rejected credentials.
 */

export type ProviderLayerState = boolean | null

export interface ProviderLayers {
  configured: ProviderLayerState
  connected: ProviderLayerState
  authenticated: ProviderLayerState
}

export type ProviderHealth =
  | 'unknown' // never checked
  | 'not-configured' // layer 1 failed
  | 'unreachable' // layer 2 failed (network/DNS/binary missing at connect time)
  | 'unauthenticated' // layer 2 passed, layer 3 failed
  | 'unverified' // connected, but auth could not be determined (never claim ready or signed-out)
  | 'ready' // all three layers proven
  | 'error' // check itself crashed / provider bug

export type CliAccountKind = 'chatgpt' | 'api-key' | 'signed-out' | 'unknown'

export interface ProviderAuthInfo {
  state: 'authenticated' | 'unauthenticated' | 'unknown'
  /** CLI subscription kind; never raw provider output. */
  account?: CliAccountKind
  method?: string
  plan?: string
  expiresAt?: string
  /** Sanitized, UI-safe summary (e.g. "Claude Pro · claude.ai"). */
  detail?: string
}

export interface ProviderModelInfo {
  id: string
  label?: string
  vision?: boolean
  tools?: boolean
  tested?: boolean
}

export interface ProviderCandidateInfo {
  path: string
  ok: boolean
  version?: string
  error?: string
}

/** Sanitized discovery evidence for the details panel / Copy report. */
export interface ProviderDiagnostics {
  source?: 'config' | 'candidate' | 'login-shell' | 'path'
  command?: string
  resolvedPath?: string
  searchedDirs?: string[]
  candidates?: ProviderCandidateInfo[]
  loginShellPathDirs?: string[]
  loginShellFoundPath?: string
  loginShellEnvOk?: boolean
  /** One-click suggestion when the CLI exists on the captured login-shell PATH. */
  suggestedPath?: string
  suggestedVersion?: string
  authCommand?: string
  authState?: 'authenticated' | 'unauthenticated' | 'unknown'
  httpStatus?: number
  baseUrl?: string
  errorCode?: string
  minVersion?: string
  detectedVersion?: string
  docsUrl?: string
}

export interface ProviderStatusV2 {
  providerId: string
  health: ProviderHealth
  layers: ProviderLayers
  /** Human-readable, localizable *key* (never a raw message). See i18n errors namespace. */
  detailKey?: string
  /** Interpolation values for detailKey, plus the raw upstream detail for Doctor/logs. */
  detailParams?: Record<string, string | number>
  detail?: string
  /** Checked-at timestamp (ms epoch). */
  checkedAt: number
  /** Provider/binary version when known (CLI `--version`, normalized semver). */
  version?: string
  /** CLI: resolved executable path (absolute, trusted resolution result). */
  resolvedPath?: string
  /** Auth source when configured via environment instead of the key store. */
  authSource?: 'stored' | 'env' | 'cli-login' | 'none'
  /** Structured CLI auth evidence (allowlisted fields only; never raw output). */
  auth?: ProviderAuthInfo
  /** False for keyless openai-compatible servers: reachable and usable without a key. */
  authRequired?: boolean
  models?: ProviderModelInfo[]
  modelsSource?: 'cli' | 'curated' | 'probe' | 'catalog'
  modelsFetchedAt?: number
  modelsIncomplete?: boolean
  diagnostics?: ProviderDiagnostics
}

/** Derive the headline health from layer evidence. */
export function deriveProviderHealth(layers: ProviderLayers, crashed = false): ProviderHealth {
  if (crashed) return 'error'
  if (layers.configured === false) return 'not-configured'
  if (layers.connected === false) return 'unreachable'
  if (layers.authenticated === false) return 'unauthenticated'
  if (layers.configured && layers.connected && layers.authenticated) return 'ready'
  if (layers.configured === true && layers.connected === true && layers.authenticated === null) {
    return 'unverified'
  }
  return 'unknown'
}

export const UNKNOWN_LAYERS: ProviderLayers = {
  configured: null,
  connected: null,
  authenticated: null
}
