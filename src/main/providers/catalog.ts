// Adapted from Freefall (MIT) — see THIRD_PARTY_NOTICES.md.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { FetchLike } from './http'
import testedModels from './tested_models.json'

/**
 * Public model catalogs for OpenRouter and Vercel AI Gateway (TASK-26 §6.1
 * P1-5). Requests are unauthenticated: no API keys or cookies are ever
 * attached, redirects are refused, and responses are capped at 16 MiB.
 * Results cache atomically in `<dir>/catalog/<vendor>.json` for 24 hours;
 * network failures fall back to the last good stale file.
 */

export interface CatalogModel {
  id: string
  label?: string
  vision?: boolean
  tools?: boolean
  tested?: boolean
}

export interface CatalogResult {
  models: CatalogModel[]
  fetchedAt: number
  stale: boolean
}

export interface FetchCatalogOptions {
  dir: string
  fetchImpl?: FetchLike
  now?: () => number
  maxBytes?: number
}

export type CatalogVendor = 'openrouter' | 'vercel'

export const CATALOG_TTL_MS = 24 * 60 * 60 * 1000
export const CATALOG_MAX_BYTES = 16 * 1024 * 1024
export const CATALOG_TIMEOUT_MS = 15_000
const MAX_CATALOG_MODELS = 2000

export const CATALOG_URLS: Record<CatalogVendor, string> = {
  openrouter: 'https://openrouter.ai/api/v1/models',
  vercel: 'https://ai-gateway.vercel.sh/v1/models'
}

const TESTED_MODELS: Record<CatalogVendor, Set<string>> = {
  openrouter: new Set(testedModels.openrouter ?? []),
  vercel: new Set(testedModels.vercel ?? [])
}

interface CatalogCacheFile {
  fetchedAt: number
  models: CatalogModel[]
}

function catalogCachePath(dir: string, vendor: CatalogVendor): string {
  return join(dir, 'catalog', `${vendor}.json`)
}

function isValidModel(value: unknown): value is CatalogModel {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return typeof record['id'] === 'string' && record['id'].length > 0
}

function readCache(path: string): CatalogCacheFile | undefined {
  if (!existsSync(path)) return undefined
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<CatalogCacheFile>
    if (typeof parsed.fetchedAt !== 'number' || !Number.isFinite(parsed.fetchedAt)) return undefined
    if (!Array.isArray(parsed.models)) return undefined
    const models = parsed.models.filter(isValidModel).map((model) => ({
      id: model.id,
      ...(model.label ? { label: model.label } : {}),
      ...(model.vision === true ? { vision: true } : {}),
      ...(model.tools === true ? { tools: true } : {}),
      ...(model.tested === true ? { tested: true } : {})
    }))
    return { fetchedAt: parsed.fetchedAt, models }
  } catch {
    return undefined
  }
}

function writeCache(path: string, data: CatalogCacheFile): void {
  try {
    mkdirSync(dirname(path), { recursive: true })
    const tmp = `${path}.tmp-${process.pid}`
    writeFileSync(tmp, `${JSON.stringify(data)}\n`, { encoding: 'utf8', mode: 0o600 })
    renameSync(tmp, path)
  } catch {
    // Cache write failures must not lose a freshly fetched catalogue.
  }
}

/** Whether a model id is in the static `tested_models.json` table for a vendor. */
export function isTestedModel(vendor: CatalogVendor, id: string): boolean {
  return TESTED_MODELS[vendor].has(id)
}

function applyTested(vendor: CatalogVendor, models: CatalogModel[]): CatalogModel[] {
  const tested = TESTED_MODELS[vendor]
  return models.map((model) => (tested.has(model.id) ? { ...model, tested: true } : model))
}

function includesAny(value: unknown, needles: string[]): boolean {
  if (!Array.isArray(value)) return false
  return value.some((entry) => typeof entry === 'string' && needles.includes(entry.toLowerCase()))
}

function parseVendorModels(vendor: CatalogVendor, json: unknown): CatalogModel[] {
  if (!json || typeof json !== 'object') return []
  const record = json as Record<string, unknown>
  const rawList = Array.isArray(record['data'])
    ? record['data']
    : Array.isArray(record['models'])
      ? record['models']
      : []
  const models: CatalogModel[] = []
  const seen = new Set<string>()
  for (const rawEntry of rawList) {
    if (!rawEntry || typeof rawEntry !== 'object') continue
    const entry = rawEntry as Record<string, unknown>
    const rawId = typeof entry['id'] === 'string' ? entry['id'] : entry['name']
    if (typeof rawId !== 'string') continue
    const id = rawId.trim()
    if (!id || id.length > 200 || seen.has(id)) continue
    seen.add(id)
    const rawName = typeof entry['name'] === 'string' ? entry['name'].trim() : ''
    const label = rawName && rawName !== id ? rawName.slice(0, 160) : undefined
    let vision: boolean | undefined
    let tools: boolean | undefined
    if (vendor === 'openrouter') {
      const architecture = entry['architecture']
      if (architecture && typeof architecture === 'object') {
        const arch = architecture as Record<string, unknown>
        if (includesAny(arch['input_modalities'], ['image'])) vision = true
        if (
          typeof arch['modality'] === 'string' &&
          arch['modality'].toLowerCase().includes('image')
        ) {
          vision = true
        }
      }
      if (includesAny(entry['supported_parameters'], ['tools', 'tool_choice'])) tools = true
    } else {
      if (includesAny(entry['tags'], ['vision', 'image-input'])) vision = true
      if (includesAny(entry['tags'], ['tools', 'tool-use', 'function-calling'])) tools = true
    }
    models.push({
      id,
      ...(label ? { label } : {}),
      ...(vision ? { vision: true } : {}),
      ...(tools ? { tools: true } : {})
    })
    if (models.length >= MAX_CATALOG_MODELS) break
  }
  return applyTested(vendor, models)
}

export async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  const lengthHeader = response.headers.get('content-length')
  if (lengthHeader) {
    const declared = Number(lengthHeader)
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new Error('CATALOG_TOO_LARGE')
    }
  }
  const body = response.body
  if (body && typeof body.getReader === 'function') {
    const reader = body.getReader()
    const chunks: Uint8Array[] = []
    let total = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > maxBytes) {
        try {
          await reader.cancel()
        } catch {
          // ignore cancel failures
        }
        throw new Error('CATALOG_TOO_LARGE')
      }
      chunks.push(value)
    }
    const merged = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) {
      merged.set(chunk, offset)
      offset += chunk.byteLength
    }
    return new TextDecoder().decode(merged)
  }
  const buffer = await response.arrayBuffer()
  if (buffer.byteLength > maxBytes) throw new Error('CATALOG_TOO_LARGE')
  return new TextDecoder().decode(buffer)
}

/**
 * Fetch a public vendor catalogue. Never sends credentials, never follows
 * redirects, rejects oversized responses, and falls back to the last cached
 * catalogue (marked `stale`) when the network or payload fails.
 */
export async function fetchCatalog(
  vendor: CatalogVendor,
  opts: FetchCatalogOptions
): Promise<CatalogResult> {
  const now = opts.now ?? Date.now
  const maxBytes = opts.maxBytes ?? CATALOG_MAX_BYTES
  const fetchImpl = opts.fetchImpl ?? fetch
  const path = catalogCachePath(opts.dir, vendor)
  const cached = readCache(path)
  const timestamp = now()
  if (cached && timestamp - cached.fetchedAt >= 0 && timestamp - cached.fetchedAt < CATALOG_TTL_MS) {
    return { models: applyTested(vendor, cached.models), fetchedAt: cached.fetchedAt, stale: false }
  }
  const staleFallback = (): CatalogResult =>
    cached
      ? { models: applyTested(vendor, cached.models), fetchedAt: cached.fetchedAt, stale: true }
      : { models: [], fetchedAt: 0, stale: true }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), CATALOG_TIMEOUT_MS)
  try {
    const response = await fetchImpl(CATALOG_URLS[vendor], {
      method: 'GET',
      headers: { accept: 'application/json' },
      redirect: 'error',
      signal: controller.signal
    })
    if (!response.ok) return staleFallback()
    const text = await readBoundedText(response, maxBytes)
    const json = JSON.parse(text) as unknown
    const models = parseVendorModels(vendor, json)
    if (models.length === 0) return staleFallback()
    writeCache(path, { fetchedAt: timestamp, models })
    return { models, fetchedAt: timestamp, stale: false }
  } catch {
    return staleFallback()
  } finally {
    clearTimeout(timer)
  }
}
