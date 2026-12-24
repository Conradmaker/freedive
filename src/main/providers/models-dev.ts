import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { ProviderModelInfo } from '@shared/provider-status'
import { PLAN_PROVIDERS, planRegion, type PlanProvider } from '@shared/plan-providers'
import { CATALOG_MAX_BYTES, CATALOG_TIMEOUT_MS, CATALOG_TTL_MS, readBoundedText } from './catalog'
import type { FetchLike } from './http'

/**
 * models.dev, the public model list OpenCode is built on: which models each subscription has, which of them see
 * images, and how each is told to think less. One plain GET without key, cookie or anything about the person, at
 * most once a day and only once a subscription is connected; only the plans' own models are kept on disk.
 * What a plan itself lists with the person's key comes first: this adds names and leaves out what cannot be used.
 */
export const MODELS_DEV_URL = 'https://models.dev/api.json'

export interface PlanModel {
  id: string
  name?: string
  /** ISO date; the newest are listed first. */
  released?: string
  sees: boolean
  retired?: boolean
  /** The model only takes its own temperature. */
  fixedTemperature?: boolean
  /** Thinking can be switched off with the plan's switch. */
  thinkingOff?: boolean
  /** Named thinking levels, weakest first (may start with `none`). */
  efforts?: string[]
}

interface CacheFile {
  fetchedAt: number
  plans: Record<string, PlanModel[]>
}

const CATALOGS = new Set(PLAN_PROVIDERS.flatMap((plan) => plan.regions.map((region) => region.catalog)))
const EFFORT_ORDER = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']

const cachePath = (dir: string): string => join(dir, 'catalog', 'models-dev.json')

function readModel(raw: unknown): PlanModel | undefined {
  const model = raw as Record<string, unknown> | null
  const id = typeof model?.['id'] === 'string' ? model['id'].trim() : ''
  if (!id || id.length > 128) return undefined
  const modalities = model!['modalities'] as { input?: unknown; output?: unknown } | undefined
  const has = (list: unknown, kind: string): boolean => Array.isArray(list) && list.includes(kind)
  if (!has(modalities?.output, 'text')) return undefined
  const options = Array.isArray(model!['reasoning_options']) ? (model!['reasoning_options'] as Array<{ type?: unknown; values?: unknown }>) : []
  const values = options.find((option) => option?.type === 'effort')?.values
  const efforts = Array.isArray(values)
    ? values.filter((value): value is string => EFFORT_ORDER.includes(value as string)).sort((a, b) => EFFORT_ORDER.indexOf(a) - EFFORT_ORDER.indexOf(b))
    : []
  const name = typeof model!['name'] === 'string' ? model!['name'].trim().slice(0, 160) : ''
  return {
    id,
    sees: has(modalities?.input, 'image'),
    ...(name && name !== id ? { name } : {}),
    ...(typeof model!['release_date'] === 'string' ? { released: model!['release_date'].slice(0, 10) } : {}),
    ...(model!['status'] === 'deprecated' ? { retired: true } : {}),
    ...(model!['temperature'] === false ? { fixedTemperature: true } : {}),
    ...(options.some((option) => option?.type === 'toggle') ? { thinkingOff: true } : {}),
    ...(efforts.length > 0 ? { efforts } : {})
  }
}

/** Only the plans Freedive connects, out of the 7 MB list. */
export function parseModelsDev(json: unknown): Record<string, PlanModel[]> {
  const plans: Record<string, PlanModel[]> = {}
  for (const catalog of CATALOGS) {
    const models = (json as Record<string, { models?: unknown } | undefined> | null)?.[catalog]?.models
    if (!models || typeof models !== 'object') continue
    const kept = Object.values(models).flatMap((raw) => readModel(raw) ?? [])
    if (kept.length > 0) plans[catalog] = kept
  }
  return plans
}

function readCache(dir: string | undefined): CacheFile | undefined {
  if (!dir || !existsSync(cachePath(dir))) return undefined
  try {
    const parsed = JSON.parse(readFileSync(cachePath(dir), 'utf8')) as Partial<CacheFile>
    if (typeof parsed.fetchedAt !== 'number' || !parsed.plans || typeof parsed.plans !== 'object') return undefined
    return { fetchedAt: parsed.fetchedAt, plans: parsed.plans }
  } catch {
    return undefined
  }
}

/** The plan's models as last fetched, without the network; undefined before the first fetch. */
export function cachedPlanModels(dir: string | undefined, catalog: string): PlanModel[] | undefined {
  const models = readCache(dir)?.plans[catalog]
  return Array.isArray(models) ? models.filter((model) => typeof model?.id === 'string') : undefined
}

let inFlight: Promise<CacheFile | undefined> | undefined

/** The plan's models, fetched again after a day or on `refresh`; the last good list when the network fails. */
export async function planModels(
  catalog: string,
  opts: { dir?: string; fetchImpl?: FetchLike; now?: () => number; refresh?: boolean }
): Promise<PlanModel[] | undefined> {
  const now = opts.now ?? Date.now
  const cached = readCache(opts.dir)
  const age = cached ? now() - cached.fetchedAt : Infinity
  if (!opts.refresh && age >= 0 && age < CATALOG_TTL_MS) return cached?.plans[catalog]
  // Several plans are checked at once: one download serves them all.
  inFlight ??= download(opts, now()).finally(() => {
    inFlight = undefined
  })
  return ((await inFlight) ?? cached)?.plans[catalog]
}

async function download(opts: { dir?: string; fetchImpl?: FetchLike }, fetchedAt: number): Promise<CacheFile | undefined> {
  try {
    const response = await (opts.fetchImpl ?? fetch)(MODELS_DEV_URL, {
      headers: { accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(CATALOG_TIMEOUT_MS)
    })
    if (!response.ok) return undefined
    const plans = parseModelsDev(JSON.parse(await readBoundedText(response, CATALOG_MAX_BYTES)))
    if (Object.keys(plans).length === 0) return undefined
    const file: CacheFile = { fetchedAt, plans }
    if (opts.dir) {
      try {
        const path = cachePath(opts.dir)
        mkdirSync(dirname(path), { recursive: true })
        writeFileSync(`${path}.tmp-${process.pid}`, JSON.stringify(file), { encoding: 'utf8', mode: 0o600 })
        renameSync(`${path}.tmp-${process.pid}`, path)
      } catch {
        // Not saved: fetched again next time.
      }
    }
    return file
  } catch {
    return undefined
  }
}

/** Models that make pictures, sound or vectors, by name: a plan's own list says nothing about what a model is for. */
const NOT_A_BRAIN = /(?:^|[-_./:])(?:embedding|embeddings|embed|rerank|reranker|tts|asr|stt|audio|stepaudio|speech|voice|realtime|music|image|images|video|t2i|t2v|i2v|r2v|s2v|wan\d*(?:\.\d+)?|hailuo|omni|ocr|mt|livetranslate)(?:$|[-_./:])/i

const sameId = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

/**
 * What to offer: the plan's own list (`live`, asked with the person's key) when it has one, else models.dev's.
 * Left out: retired models, ones that cannot see the screen, and ones that make pictures or sound. A model too new
 * for models.dev stays, so a new one can be used the day the plan adds it. The plan's quick defaults come first,
 * then the newest.
 */
export function offeredModels(plan: PlanProvider, live: readonly ProviderModelInfo[], known: readonly PlanModel[] = []): ProviderModelInfo[] {
  const listed = live.length > 0 ? live.map((model) => ({ model, info: known.find((entry) => sameId(entry.id, model.id)) })) : known.map((info) => ({ model: { id: info.id } as ProviderModelInfo, info }))
  const rank = (id: string): number => {
    const at = plan.preferred.findIndex((entry) => sameId(entry, id))
    return at < 0 ? plan.preferred.length : at
  }
  return listed
    .filter(({ model, info }) => (info ? info.sees && !info.retired : !NOT_A_BRAIN.test(model.id)))
    .sort((a, b) => rank(a.model.id) - rank(b.model.id) || (b.info?.released ?? '9').localeCompare(a.info?.released ?? '9') || a.model.id.localeCompare(b.model.id))
    .map(({ model, info }) => ({
      ...model,
      ...(info?.name && !model.label ? { label: info.name } : {}),
      ...(info ? { vision: true } : {})
    }))
}

/** The model for a plan with none chosen: the quickest known one the plan still has, else its newest (never one that costs extra to be faster). */
export function defaultPlanModel(plan: PlanProvider, offered: readonly ProviderModelInfo[]): string {
  return offered.find((model) => !/(?:high|ultra)-?speed|[-_]fast$/i.test(model.id))?.id ?? plan.preferred[0]
}

/**
 * Request parameters for as little thinking as the model takes, best first: off, then its weakest level, then nothing.
 * The first is right when models.dev knows the model; a plan that refuses one gets the next.
 */
export function leastThinking(off: PlanProvider['thinkingOff'], info?: PlanModel): Array<Record<string, unknown>> | undefined {
  if (off === 'openrouter') return undefined
  const none = { reasoning_effort: 'none' }
  const stop = off === 'enable_thinking' ? { enable_thinking: false } : off === 'thinking' ? { thinking: { type: 'disabled' } } : none
  if (!info) return [stop, { reasoning_effort: 'low' }, {}]
  const weakest = info.efforts?.find((effort) => effort !== 'none')
  return [
    ...(info.thinkingOff ? [stop] : info.efforts?.includes('none') ? [none] : []),
    ...(weakest ? [{ reasoning_effort: weakest }] : []),
    {}
  ]
}

/** How to ask this plan's model: from the list on disk, so a request never waits for the network. */
export function planModelInfo(plan: PlanProvider, baseUrl: string | undefined, model: string, dir?: string): PlanModel | undefined {
  return cachedPlanModels(dir, planRegion(plan, baseUrl).catalog)?.find((entry) => sameId(entry.id, model))
}
