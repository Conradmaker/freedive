// Opt-in, live: today's models of every plan from models.dev (public, no key, no model request).
//   FREEDIVE_LIVE_PLAN_LISTS=1 npx vitest run tests/live/plan-lists-live.test.ts
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PLAN_PROVIDERS } from '../../src/shared/plan-providers'
import { defaultPlanModel, offeredModels, planModels } from '../../src/main/providers/models-dev'

describe.skipIf(!process.env['FREEDIVE_LIVE_PLAN_LISTS'])('plan model lists (live)', () => {
  it('has models that see the screen for every region of every plan', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'freedive-plan-lists-'))
    try {
      for (const plan of PLAN_PROVIDERS) {
        for (const region of plan.regions) {
          const started = Date.now()
          const known = await planModels(region.catalog, { dir })
          const offered = offeredModels(plan, [], known ?? [])
          console.log(`${plan.id}/${region.id}: ${offered.length} in ${Date.now() - started} ms, default ${defaultPlanModel(plan, offered)}: ${offered.map((model) => model.id).join(', ')}`)
          expect(offered.length).toBeGreaterThan(0)
        }
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }, 60_000)
})
