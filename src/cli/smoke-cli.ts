import type { ProviderRequest } from '@shared/provider'
import { sanitizeCliError } from '../main/providers/cli/common'
import { createProvider, getProviderDescriptor } from '../main/providers/registry'
import { syntheticUiPngBase64 } from './synthetic'

export interface SmokeCliResult {
  provider: string
  label: string
  ok: boolean
  durationMs: number
  actions?: string[]
  say?: string
  error?: string
}

export const SMOKE_CLI_PROMPT =
  "This is a synthetic UI screenshot used for a provider smoke test. Reply with a short 'say' describing the layout, then a single 'done' action. Do not propose clicks, typing, or any action that changes the screen."

const TARGETS: Record<string, string> = {
  codex: 'cli-codex',
  claude: 'cli-claude',
  antigravity: 'cli-antigravity'
}

export function resolveSmokeTargets(selector: string): string[] {
  const normalized = selector.trim().toLowerCase()
  if (normalized === 'all' || normalized === '') {
    return Object.values(TARGETS)
  }
  const mapped = TARGETS[normalized] ?? normalized
  return [mapped]
}

export interface SmokeCliOptions {
  selector: string
  cliPath?: string
  timeoutMs?: number
}

/**
 * Runs one synthetic-image request per subscription CLI bridge. This is the
 * only path that spends a real subscription request and it is never part of
 * unit tests or CI. Output is reduced to action types and a short summary;
 * raw CLI output is not printed.
 */
export async function runCliSmoke(options: SmokeCliOptions): Promise<SmokeCliResult[]> {
  const providerIds = resolveSmokeTargets(options.selector)
  const frame = {
    mimeType: 'image/png' as const,
    dataBase64: syntheticUiPngBase64(640, 400),
    width: 640,
    height: 400
  }
  const results: SmokeCliResult[] = []
  for (const providerId of providerIds) {
    const descriptor = getProviderDescriptor(providerId)
    const label = descriptor?.label ?? providerId
    if (!descriptor) {
      results.push({
        provider: providerId,
        label,
        ok: false,
        durationMs: 0,
        error: 'Unknown provider id'
      })
      continue
    }
    const started = performance.now()
    try {
      const provider = createProvider({
        config: {
          providerId,
          cliPath: options.cliPath
        }
      })
      const timeoutMs = options.timeoutMs ?? 180_000
      const request: ProviderRequest = {
        sessionId: 'smoke-cli',
        turnId: `smoke-${Date.now()}`,
        prompt: SMOKE_CLI_PROMPT,
        frame,
        display: { width: 640, height: 400, scaleFactor: 1 },
        signal: AbortSignal.timeout(timeoutMs)
      }
      const response = await provider.plan(request)
      await provider.dispose?.()
      const actionTypes = response.actions.map((action) => action.type)
      const valid = response.actions.length > 0 && actionTypes.every((type) => type === 'say' || type === 'done' || type === 'annotate')
      results.push({
        provider: providerId,
        label,
        ok: valid,
        durationMs: Math.round(performance.now() - started),
        actions: actionTypes,
        say: response.say?.slice(0, 160),
        error: valid ? undefined : `Expected only say/done/annotate actions, got [${actionTypes.join(', ')}]`
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      results.push({
        provider: providerId,
        label,
        ok: false,
        durationMs: Math.round(performance.now() - started),
        error: sanitizeCliError(message)
      })
    }
  }
  return results
}
