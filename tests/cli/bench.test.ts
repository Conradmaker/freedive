import { describe, expect, it } from 'vitest'
import {
  formatBenchReport,
  percentile,
  runBenchmarks,
  summarizeSamples,
  type BenchReport
} from '../../src/cli/bench'

describe('percentile', () => {
  it('handles empty and single-element input', () => {
    expect(percentile([], 0.5)).toBe(0)
    expect(percentile([4.2], 0.95)).toBe(4.2)
  })

  it('interpolates between neighbours and clamps p', () => {
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2.5)
    expect(percentile([10, 20, 30], 0)).toBe(10)
    expect(percentile([10, 20, 30], 1)).toBe(30)
    expect(percentile([10, 20, 30], 5)).toBe(30)
  })
})

describe('summarizeSamples', () => {
  it('reports rounded order statistics without sorting the caller array', () => {
    const samples = [5, 1, 3, 2, 4]
    const metric = summarizeSamples('unit', samples, 'ms')
    expect(samples).toEqual([5, 1, 3, 2, 4])
    expect(metric).toEqual({
      name: 'unit',
      iterations: 5,
      unit: 'ms',
      p50: 3,
      p95: 4.8,
      max: 5,
      min: 1,
      mean: 3
    })
  })

  it('returns zeros for an empty sample set', () => {
    expect(summarizeSamples('empty', [])).toMatchObject({ iterations: 0, p50: 0, max: 0, mean: 0 })
  })
})

describe('formatBenchReport', () => {
  it('renders aligned rows with units and notes', () => {
    const report: BenchReport = {
      ranAt: '2026-12-15T00:00:00.000Z',
      platform: 'darwin',
      arch: 'arm64',
      iterations: 3,
      metrics: [
        { name: 'frame.hash', iterations: 3, unit: 'ms', p50: 1.5, p95: 1.9, max: 2, min: 1, mean: 1.6 },
        { name: 'policy.evaluate-a-plan-with-a-very-long-name', iterations: 3, unit: 'ms', p50: 0.01, p95: 0.02, max: 0.03, min: 0.005, mean: 0.011 }
      ],
      notes: ['Synthetic data in-process.']
    }
    const text = formatBenchReport(report)
    expect(text).toContain('Freedive bench · darwin/arm64 · 2026-12-15T00:00:00.000Z')
    expect(text).toContain('frame.hash')
    expect(text).toContain('1.500')
    expect(text.split('\n').some((line) => line.includes('policy.evaluate-a-plan-with-a-very-long-name'))).toBe(true)
    expect(text).toContain('note: Synthetic data in-process.')
  })
})

describe('runBenchmarks', () => {
  it('runs a small in-process benchmark and returns named metrics', async () => {
    const report = await runBenchmarks({ iterations: 1, platform: 'test-os', arch: 'test-arch' })
    expect(report.platform).toBe('test-os')
    expect(report.arch).toBe('test-arch')
    expect(report.iterations).toBe(1)
    expect(report.ranAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    const names = report.metrics.map((metric) => metric.name)
    expect(names).toEqual(
      expect.arrayContaining([
        'frame.hash-1280x800-rgba',
        'frame.gate-consider',
        'plan.validate-6-actions',
        'policy.evaluate-risky-type',
        'settings.normalize',
        'budget.evaluate',
        'egress.record-and-summary',
        'local-command.parse',
        'vad.1s-audio-16k',
        'eventlog.append-and-read',
        'orchestrator.local-scroll-dispatch',
        'orchestrator.demo-turn-dry-run'
      ])
    )
    for (const metric of report.metrics) {
      expect(Number.isFinite(metric.p50)).toBe(true)
      expect(metric.p50).toBeGreaterThanOrEqual(0)
      expect(metric.iterations).toBeGreaterThanOrEqual(1)
    }
    expect(report.notes.some((note) => note.includes('nativeImage not provided'))).toBe(true)
  }, 20000)
})
