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
  | 'ready' // all three layers proven
  | 'error' // check itself crashed / provider bug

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
  /** Provider/binary version when known (CLI `--version`, models endpoint). */
  version?: string
  /** CLI: resolved executable path (PATH lookup result). */
  resolvedPath?: string
  /** Auth source when configured via environment instead of the key store. */
  authSource?: 'stored' | 'env' | 'cli-login' | 'none'
}

/** Derive the headline health from layer evidence. */
export function deriveProviderHealth(layers: ProviderLayers, crashed = false): ProviderHealth {
  if (crashed) return 'error'
  if (layers.configured === false) return 'not-configured'
  if (layers.connected === false) return 'unreachable'
  if (layers.authenticated === false) return 'unauthenticated'
  if (layers.configured && layers.connected && layers.authenticated) return 'ready'
  return 'unknown'
}

export const UNKNOWN_LAYERS: ProviderLayers = {
  configured: null,
  connected: null,
  authenticated: null
}
