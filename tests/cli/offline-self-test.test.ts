import { describe, expect, it } from 'vitest'
import { runOfflineSelfTest } from '../../src/cli/offline-self-test'

// `pnpm cli -- self-test` covers the whole engine offline; keep it in the suite.
describe('offline self-test', () => {
  it('passes every scenario', async () => {
    const report = await runOfflineSelfTest()
    expect(report.scenarios.filter((s) => !s.passed)).toEqual([])
  })
})
