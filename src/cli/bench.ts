import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DisplaySnapshot } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import { msToSamples, VadDetector } from '../main/audio/vad'
import { FrameGate, hashFrame, targetSize } from '../main/capture/frame-pipeline'
import { validateActionPlan } from '../main/core/action-validation'
import { SessionBudget } from '../main/core/budget'
import { DemoProvider } from '../main/core/demo-provider'
import { EgressTracker } from '../main/core/egress'
import { EventLog, parseJsonl } from '../main/core/event-log'
import { hitAt, rankElementsForPrompt } from '../main/core/element-table'
import { diffGrayThumbs, type GrayThumb } from '../main/core/frame-compare'
import { parseLocalCommand } from '../main/core/local-commands'
import { buildSystemPrompt, buildTurnUserPrompt } from '../main/core/prompt'
import { compileWorkflow, parseWorkflowCommand } from '../main/core/workflows'
import {
  Orchestrator,
  type DispatchResult,
  type FrameSource,
  type InputDriver
} from '../main/core/orchestrator'
import { evaluateAction, type PolicyContext } from '../main/core/safety-policy'
import { DEFAULT_SETTINGS, normalizeSettings, type FreediveSettings } from '../main/core/settings'
import type { Action } from '@shared/actions'
import { syntheticUiPng } from './synthetic'

export interface NativeImageLike {
  resize(options: { width?: number; height?: number; quality?: 'good' | 'better' | 'best' }): NativeImageLike
  toJPEG(quality: number): Buffer
  getSize(): { width: number; height: number }
}

export interface NativeImageModuleLike {
  createFromBuffer(buffer: Buffer): NativeImageLike
}

export interface BenchMetric {
  name: string
  iterations: number
  unit: string
  p50: number
  p95: number
  max: number
  min: number
  mean: number
}

export interface BenchReport {
  ranAt: string
  platform: string
  arch: string
  iterations: number
  metrics: BenchMetric[]
  notes: string[]
}

export interface BenchOptions {
  iterations?: number
  nativeImage?: NativeImageModuleLike
  platform?: string
  arch?: string
}

/** Linear-interpolation percentile over an already sorted array. */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0
  if (sorted.length === 1) return sorted[0]!
  const index = (sorted.length - 1) * Math.min(1, Math.max(0, p))
  const lower = Math.floor(index)
  const upper = Math.ceil(index)
  if (lower === upper) return sorted[lower]!
  return sorted[lower]! + (sorted[upper]! - sorted[lower]!) * (index - lower)
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000
}

export function summarizeSamples(
  name: string,
  samples: readonly number[],
  unit = 'ms'
): BenchMetric {
  const sorted = [...samples].sort((a, b) => a - b)
  const sum = sorted.reduce((acc, value) => acc + value, 0)
  return {
    name,
    iterations: sorted.length,
    unit,
    p50: round(percentile(sorted, 0.5)),
    p95: round(percentile(sorted, 0.95)),
    max: round(sorted[sorted.length - 1] ?? 0),
    min: round(sorted[0] ?? 0),
    mean: round(sorted.length > 0 ? sum / sorted.length : 0)
  }
}

function sampleSync(iterations: number, fn: () => void): number[] {
  for (let i = 0; i < 2; i += 1) fn()
  const samples: number[] = []
  for (let i = 0; i < iterations; i += 1) {
    const started = performance.now()
    fn()
    samples.push(performance.now() - started)
  }
  return samples
}

async function sampleAsync(iterations: number, fn: () => Promise<void>): Promise<number[]> {
  for (let i = 0; i < 2; i += 1) await fn()
  const samples: number[] = []
  for (let i = 0; i < iterations; i += 1) {
    const started = performance.now()
    await fn()
    samples.push(performance.now() - started)
  }
  return samples
}

const benchDisplay: DisplaySnapshot = {
  id: 1,
  name: 'Bench display',
  bounds: { x: 0, y: 0, width: 1440, height: 900 },
  workArea: { x: 0, y: 0, width: 1440, height: 900 },
  scaleFactor: 2,
  primary: true
}

class ImmediateDriver implements InputDriver {
  readonly id = 'bench-immediate'
  async execute(_action: Action): Promise<DispatchResult> {
    return { ok: true }
  }
  async releaseKeys(): Promise<void> {
    // no-op
  }
}

function makeOrchestrator(): Orchestrator {
  const settings: FreediveSettings = {
    ...DEFAULT_SETTINGS,
    providerId: 'demo',
    localCommands: true,
    ttsEnabled: false,
    actionSpeed: 'fast'
  }
  const frames: FrameSource = {
    snapshot: async () => ({
      mimeType: 'image/jpeg',
      dataBase64: 'AAAA',
      width: 640,
      height: 400,
      display: benchDisplay,
      capturedAt: Date.now()
    })
  }
  const events: EngineEvent[] = []
  return new Orchestrator({
    platform: {
      driver: new ImmediateDriver(),
      activeApp: () => ({ name: 'Bench', title: 'Bench' })
    },
    frames,
    getProvider: () => new DemoProvider(),
    settings: () => settings,
    emit: (event) => {
      if (events.length > 100) events.length = 0
      events.push(event)
    },
    sleep: async () => undefined
  })
}

function policyContext(): PolicyContext {
  return {
    approvalMode: 'risky-only',
    executionMode: 'drive',
    approved: new Set<string>(),
    sessionApps: new Set<string>(),
    sessionDomains: new Set<string>(),
    secureFieldFocused: false,
    promptInjectionGuard: true
  }
}

/**
 * Measures the hot paths that decide how responsive Freedive feels: frame
 * scale/encode, frame gating, plan validation, safety policy, local command
 * fast path, session budget, egress accounting, VAD and the orchestrator's
 * local dispatch loop. No network or model calls are made.
 */
export async function runBenchmarks(options: BenchOptions = {}): Promise<BenchReport> {
  const iterations = Math.max(1, Math.floor(options.iterations ?? 30))
  const metrics: BenchMetric[] = []
  const notes: string[] = ['Synthetic data in-process; no provider calls and no network.']

  if (options.nativeImage) {
    const png = syntheticUiPng(2560, 1440)
    const image = options.nativeImage.createFromBuffer(png)
    metrics.push(
      summarizeSamples(
        'frame.resize-1440p-to-1280-jpeg72',
        sampleSync(Math.min(iterations, 20), () => {
          image.resize({ width: 1280, height: 720, quality: 'good' }).toJPEG(72)
        })
      )
    )
    const size = targetSize(image.getSize().width, image.getSize().height, 1280)
    notes.push(`Bench frame source: 2560x1440 synthetic UI PNG, resized to ${size.width}x${size.height}.`)
  } else {
    notes.push('nativeImage not provided: frame scale/encode benchmark skipped.')
  }

  const pixels = new Uint8Array(1280 * 800 * 4)
  for (let i = 0; i < pixels.length; i += 1) pixels[i] = (i * 31) % 251
  metrics.push(
    summarizeSamples(
      'frame.hash-1280x800-rgba',
      sampleSync(iterations, () => {
        hashFrame(pixels)
      })
    )
  )

  {
    const gate = new FrameGate({ minIntervalMs: 0 })
    let counter = 0
    metrics.push(
      summarizeSamples(
        'frame.gate-consider',
        sampleSync(iterations, () => {
          counter += 1
          gate.consider(`hash-${counter}`, counter)
        })
      )
    )
  }

  metrics.push(
    summarizeSamples(
      'plan.validate-6-actions',
      sampleSync(iterations, () => {
        validateActionPlan({
          say: 'Open the settings card and click Save.',
          actions: [
            { type: 'click', x: 420, y: 510 },
            { type: 'type', text: 'hello freedive' },
            { type: 'key', keys: ['cmd', 's'] },
            { type: 'scroll', direction: 'down', amount: 3 },
            { type: 'annotate', annotation: { kind: 'point', x: 420, y: 510, label: 'Save' } },
            { type: 'done', summary: 'Saved' }
          ]
        })
      })
    )
  )

  {
    const context = policyContext()
    metrics.push(
      summarizeSamples(
        'policy.evaluate-risky-type',
        sampleSync(iterations, () => {
          evaluateAction({ type: 'type', text: 'hello freedive' }, context)
        })
      )
    )
  }

  metrics.push(
    summarizeSamples(
      'local-command.parse',
      sampleSync(iterations, () => {
        parseLocalCommand('scroll down 5')
      })
    )
  )

  {
    const raw = {
      providerId: 'openai',
      approvalMode: 'risky-only',
      captureFps: 2,
      hotkey: 'Control+Space',
      excludedApps: ['Freedive', '1Password']
    }
    metrics.push(
      summarizeSamples(
        'settings.normalize',
        sampleSync(iterations, () => {
          normalizeSettings(raw)
        })
      )
    )
  }

  {
    const budget = new SessionBudget(
      { maxSessionMs: 30 * 60_000, warnAtPercent: 80 },
      0,
      () => 60_000
    )
    metrics.push(
      summarizeSamples(
        'budget.evaluate',
        sampleSync(iterations, () => {
          budget.recordFrame()
          budget.evaluate()
        })
      )
    )
  }

  {
    const tracker = new EgressTracker(0)
    metrics.push(
      summarizeSamples(
        'egress.record-and-summary',
        sampleSync(iterations, () => {
          tracker.recordFrame('demo')
          tracker.recordAudio('demo', 0.1)
          tracker.recordText('demo', 'open https://example.com')
          tracker.summary('bench')
        })
      )
    )
  }

  metrics.push(
    summarizeSamples(
      'vad.1s-audio-16k',
      sampleSync(Math.min(iterations, 20), () => {
        const rate = 16_000
        const vad = new VadDetector(rate)
        const speech = new Int16Array(rate)
        for (let i = 0; i < speech.length; i += 1) speech[i] = i % 2 === 0 ? 8000 : -8000
        const frameSamples = Math.max(160, msToSamples(20, rate))
        for (let offset = 0; offset < speech.length; offset += frameSamples) {
          vad.push(speech.slice(offset, offset + frameSamples))
        }
      })
    )
  )

  {
    const dir = mkdtempSync(join(tmpdir(), 'freedive-bench-'))
    try {
      const log = new EventLog(join(dir, 'events.jsonl'))
      let counter = 0
      metrics.push(
        summarizeSamples(
          'eventlog.append-and-read',
          sampleSync(Math.min(iterations, 20), () => {
            counter += 1
            log.append({
              type: 'session.state',
              sessionId: 'bench',
              state: 'thinking',
              at: counter
            })
            parseJsonl(readFileSync(log.filePath, 'utf8'))
          })
        )
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }

  {
    const a: GrayThumb = { width: 96, height: 64, data: new Uint8Array(96 * 64).fill(90) }
    const bData = new Uint8Array(a.data)
    for (let y = 16; y < 32; y += 1) {
      for (let x = 24; x < 56; x += 1) bData[y * 96 + x] = 210
    }
    const b: GrayThumb = { width: 96, height: 64, data: bData }
    metrics.push(
      summarizeSamples(
        'frame.changed-bbox',
        sampleSync(iterations, () => {
          diffGrayThumbs(a, b)
        })
      )
    )
  }

  {
    const dense = Array.from({ length: 150 }, (_, i) => ({
      id: i + 1,
      role: i % 5 === 0 ? 'Button' : 'StaticText',
      label: `Control ${i + 1}`,
      x: (i * 37) % 980,
      y: (i * 53) % 980,
      width: 80,
      height: 28
    }))
    metrics.push(
      summarizeSamples(
        'element.hit-and-rank-150',
        sampleSync(iterations, () => {
          hitAt(500, 500, dense)
          rankElementsForPrompt(dense, { x: 500, y: 500 }, 80)
        })
      )
    )
  }

  metrics.push(
    summarizeSamples(
      'prompt.split-and-sanitize',
      sampleSync(iterations, () => {
        const input = {
          userText: 'Click Save',
          activeApp: { name: 'Google Chrome', title: 'Doc \u202Etitle' },
          guard: true,
          excludedApps: ['1Password'],
          mode: 'drive' as const,
          approvalMode: 'risky-only' as const
        }
        buildSystemPrompt(input)
        buildTurnUserPrompt(input)
      })
    )
  )

  metrics.push(
    summarizeSamples(
      'workflow.parse-and-compile',
      sampleSync(iterations, () => {
        const cmd = parseWorkflowCommand('save workflow deploy: open Terminal then run {{cmd}}')
        if (cmd?.kind === 'save') {
          compileWorkflow({ name: cmd.name, params: ['cmd'], steps: cmd.steps }, { cmd: 'pnpm test' })
        }
      })
    )
  )

  {
    const orchestrator = makeOrchestrator()
    metrics.push(
      summarizeSamples(
        'orchestrator.local-scroll-dispatch',
        await sampleAsync(Math.min(iterations, 20), async () => {
          await orchestrator.sendText('scroll down')
        })
      )
    )
    metrics.push(
      summarizeSamples(
        'orchestrator.demo-turn-dry-run',
        await sampleAsync(Math.min(iterations, 10), async () => {
          await orchestrator.sendText('summarize this page')
        })
      )
    )
  }

  return {
    ranAt: new Date().toISOString(),
    platform: options.platform ?? process.platform,
    arch: options.arch ?? process.arch,
    iterations,
    metrics,
    notes
  }
}

export function formatBenchReport(report: BenchReport): string {
  const nameWidth = Math.max(
    12,
    ...report.metrics.map((metric) => metric.name.length)
  )
  const header = `${'metric'.padEnd(nameWidth)}  ${'p50'.padStart(8)}  ${'p95'.padStart(8)}  ${'max'.padStart(8)}  ${'n'.padStart(4)}`
  const lines = [
    `Freedive bench · ${report.platform}/${report.arch} · ${report.ranAt}`,
    '',
    header,
    '-'.repeat(header.length)
  ]
  for (const metric of report.metrics) {
    lines.push(
      `${metric.name.padEnd(nameWidth)}  ${metric.p50.toFixed(3).padStart(8)}  ${metric.p95.toFixed(3).padStart(8)}  ${metric.max.toFixed(3).padStart(8)}  ${String(metric.iterations).padStart(4)}  ${metric.unit}`
    )
  }
  if (report.notes.length > 0) {
    lines.push('')
    for (const note of report.notes) lines.push(`note: ${note}`)
  }
  return lines.join('\n')
}
