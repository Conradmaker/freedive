import type { FetchLike } from './http'

export interface DetectedLocalServer {
  id: 'ollama' | 'lm-studio' | 'llama-cpp' | 'vllm'
  label: string
  baseUrl: string
  models: string[]
}

const LOCAL_PROBES: ReadonlyArray<{
  id: DetectedLocalServer['id']
  label: string
  baseUrl: string
  modelsUrl: string
}> = [
  { id: 'ollama', label: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', modelsUrl: 'http://127.0.0.1:11434/v1/models' },
  { id: 'lm-studio', label: 'LM Studio', baseUrl: 'http://127.0.0.1:1234/v1', modelsUrl: 'http://127.0.0.1:1234/v1/models' },
  { id: 'llama-cpp', label: 'llama.cpp', baseUrl: 'http://127.0.0.1:8080/v1', modelsUrl: 'http://127.0.0.1:8080/v1/models' },
  { id: 'vllm', label: 'vLLM', baseUrl: 'http://127.0.0.1:8000/v1', modelsUrl: 'http://127.0.0.1:8000/v1/models' }
]

// Names of local models that read screenshots (opensky docs/local.md, localdive docs/models.md by RAM).
// Only used to list them first so the default pick can see the screen; nothing is hidden.
const VISION_NAME =
  /vl\b|vl[:-]|vision|llava|minicpm-v|pixtral|moondream|gemma-?[34]|qwen3\.[5-9]|qwen4|internvl|ministral-3|mistral-small3|molmo|holo-|deixis|bonsai|mimo-v|glimmer/i

export function visionFirst<T extends string | { id: string }>(models: T[]): T[] {
  const sees = (model: T): boolean => VISION_NAME.test(typeof model === 'string' ? model : model.id)
  return [...models.filter(sees), ...models.filter((model) => !sees(model))]
}

/**
 * Probe loopback-only local OpenAI-compatible servers (Ollama, LM Studio,
 * llama.cpp, vLLM) in parallel with a short timeout so setup can surface
 * already-running local vision endpoints without leaving the machine.
 */
export async function detectLocalServers(
  options: { fetchImpl?: FetchLike; timeoutMs?: number } = {}
): Promise<DetectedLocalServer[]> {
  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = Math.max(100, options.timeoutMs ?? 400)
  const checks = await Promise.all(
    LOCAL_PROBES.map(async (probe): Promise<DetectedLocalServer | null> => {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      try {
        const res = await fetchImpl(probe.modelsUrl, {
          method: 'GET',
          signal: controller.signal,
          redirect: 'error'
        })
        if (!res.ok) return null
        const json = (await res.json().catch(() => null)) as Record<string, unknown> | null
        const raw = Array.isArray(json?.['data']) ? (json['data'] as Array<Record<string, unknown>>) : []
        const models = raw
          .map((item) => (typeof item?.['id'] === 'string' ? item['id'].trim() : ''))
          .filter(Boolean)
          .slice(0, 50)
        return {
          id: probe.id,
          label: probe.label,
          baseUrl: probe.baseUrl,
          models: visionFirst(models)
        }
      } catch {
        return null
      } finally {
        clearTimeout(timer)
      }
    })
  )
  return checks.filter((item): item is DetectedLocalServer => item !== null)
}
