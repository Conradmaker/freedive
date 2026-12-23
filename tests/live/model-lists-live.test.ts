// Opt-in, live: what each signed-in CLI lists for this account, without a model request.
//   FREEDIVE_LIVE_LISTS='cli-codex,cli-claude,cli-opencode' npx vitest run tests/live/model-lists-live.test.ts
import { describe, expect, it } from 'vitest'
import type { CliProviderId } from '../../src/shared/cli-providers'
import { getCliProviderMeta } from '../../src/shared/cli-providers'
import { listCliModels } from '../../src/main/providers/cli/live-models'

const ids = (process.env['FREEDIVE_LIVE_LISTS'] ?? '').split(',').filter(Boolean) as CliProviderId[]

describe.skipIf(ids.length === 0)('model lists from the CLIs (live)', () => {
  it.each(ids)('%s', async (id) => {
    const started = Date.now()
    const models = await listCliModels(id, getCliProviderMeta(id)!.binary)
    console.log(`${id}: ${models.length} models in ${Date.now() - started} ms: ${models.slice(0, 14).map((model) => `${model.id} (${model.label})`).join(', ')}`)
    expect(models.length).toBeGreaterThan(0)
  }, 30_000)
})
