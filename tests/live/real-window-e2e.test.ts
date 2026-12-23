// Opt-in, live: the product path on real windows. Controls are read from real apps through Freedive's own AX
// helper, the request goes through the real Orchestrator to the real brain, and a recorder stands in for the
// mouse: nothing is clicked. The requests need the model (no control is named word for word), so this checks
// the text-first step (`core/blind-step.ts`) where it matters: right target, no screenshot sent, time to the
// first action from the end of transcription.
//   FREEDIVE_LIVE_REAL=cli-antigravity pnpm vitest run tests/live/real-window-e2e.test.ts
// Only windows with no personal data: System Settings › Appearance, Calculator, Font Book. An app this test
// opened is quit at the end; one already open is left as it was.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { Provider } from '@shared/provider'
import { Orchestrator, type InputDriver } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import { createProvider } from '../../src/main/providers/registry'
import { drainAntigravityAcp } from '../../src/main/providers/cli/antigravity-acp'
import { drainCodexAppServer } from '../../src/main/providers/cli/codex-app-server'
import { drainClaudeResident } from '../../src/main/providers/cli/claude-resident'
import { axHelperBinary, MacOsAxClient } from '../../src/main/platform/macos-ax'

const brain = process.env['FREEDIVE_LIVE_REAL'] ?? ''
const live = brain !== '' && process.platform === 'darwin'
const binary = axHelperBinary()
const ax = binary ? new MacOsAxClient(binary) : undefined
const BOUNDS = { x: -20000, y: -20000, width: 40000, height: 40000 }
const models: Record<string, string | undefined> = { 'cli-antigravity': 'gemini-helium-low' }
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
const pidOf = (name: string): number | undefined => {
  try {
    return Number(execFileSync('/usr/bin/pgrep', ['-x', name]).toString().trim().split('\n')[0])
  } catch {
    return undefined
  }
}
const opened = new Set<string>()
afterAll(() => {
  drainAntigravityAcp()
  drainCodexAppServer()
  drainClaudeResident()
  for (const name of opened) {
    try {
      execFileSync('/usr/bin/pkill', ['-x', name])
    } catch {
      // already gone
    }
  }
})

type Element = { role: string; label: string; x: number; y: number; on?: boolean }
type Case = { said: string; want: string }
const SCREENS: Array<{ app: string; open: string[]; cases: Case[] }> = [
  {
    app: 'System Settings',
    open: ['x-apple.systempreferences:com.apple.Appearance-Settings.extension'],
    cases: [
      // Two "다크" buttons: the look of the system (first) and the icon and widget style below it.
      { said: '다크 모드로 바꿔줘', want: '다크' },
      { said: '외관을 시간에 따라 자동으로 바꾸게 해줘', want: '자동' },
      { said: '스크롤 막대 항상 나오게 해줘', want: '항상' },
      { said: '스크롤 막대 누르면 누른 데로 바로 가게 해줘', want: '클릭 지점으로 이동' }
    ]
  },
  {
    app: 'Calculator',
    open: ['-a', 'Calculator'],
    cases: [
      { said: '곱셈 버튼 눌러줘', want: '곱하기' },
      { said: '입력한 거 전부 지워줘', want: '모두 지우기' },
      { said: '이퀄 눌러줘', want: '등호' },
      { said: '마이너스 눌러줘', want: '빼기' }
    ]
  },
  {
    app: 'Font Book',
    open: ['-a', 'Font Book'],
    cases: [
      { said: '폰트를 리스트 형태로 바꿔줘', want: '목록으로 보기' },
      { said: '글꼴 정보 패널 켜줘', want: '정보 패널 보기' },
      { said: '필터 바 켜줘', want: '필터 막대 보기' },
      { said: '견본 형태로 바꿔줘', want: '샘플로 보기' }
    ]
  }
]

async function readWindow(app: string, open: string[]): Promise<Element[]> {
  if (pidOf(app) === undefined) opened.add(app)
  execFileSync('/usr/bin/open', open)
  let elements: Element[] = []
  let previous = -1
  for (let i = 0; i < 25; i++) {
    await pause(400)
    const pid = pidOf(app)
    elements = pid ? ((await ax!.query(BOUNDS, { pid }))?.elements ?? []) : []
    if (elements.length > 0 && elements.length === previous) break
    previous = elements.length
  }
  // The account row carries a person's name.
  return elements.filter((e) => !/계정|Account/i.test(e.label))
}

describe.skipIf(!live || !ax)('product path on real windows (live)', () => {
  it(`${brain}: model-needed requests`, async () => {
    const real = createProvider({ config: { providerId: brain, model: models[brain] } })
    real.warm?.()
    // Two different real pictures: before the first click and after it, so the post-click check sees a change the
    // way the real screen would. Only steps after a text-first one send them (the window's own picture is not
    // taken here: that needs screen recording).
    const before = readFileSync(new URL('../../docs/screenshots/settings-dark-1440.png', import.meta.url)).toString('base64')
    const after = readFileSync(new URL('../../docs/screenshots/doctor-light-1440.png', import.meta.url)).toString('base64')
    const rows: string[] = []
    const times: number[] = []
    let right = 0
    let wrong = 0
    let unseen = 0
    let warmed = false
    for (const screen of SCREENS) {
      const elements = await readWindow(screen.app, screen.open)
      expect(elements.length, `${screen.app}: no controls (is the screen locked?)`).toBeGreaterThan(3)
      const xs = elements.map((e) => e.x)
      const ys = elements.map((e) => e.y)
      const display: DisplaySnapshot = {
        id: 1,
        name: 'Main',
        bounds: { x: Math.min(...xs) - 40, y: Math.min(...ys) - 40, width: Math.max(...xs) - Math.min(...xs) + 80, height: Math.max(...ys) - Math.min(...ys) + 80 },
        workArea: { x: 0, y: 0, width: 1, height: 1 },
        scaleFactor: 2,
        primary: true
      }
      const settings: FreediveSettings = {
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        providerId: brain,
        approvalMode: 'full-access',
        actionSpeed: 'fast',
        localCommands: true,
        ttsEnabled: false,
        excludedApps: [],
        ...(models[brain] ? { model: models[brain] } : {})
      }
      const only = process.env['FREEDIVE_LIVE_REAL_ONLY']
      const cases = only ? screen.cases.filter((c) => c.said.includes(only)) : screen.cases
      if (cases.length === 0) continue
      for (const { said, want } of warmed ? cases : [cases[0]!, ...cases]) {
        const executed: Array<{ action: Action; at: number }> = []
        // A click the safety check holds for approval ("may delete data") is planned, not run: nobody answers here.
        let held: { action: Action; at: number } | undefined
        let sentFrame: boolean | undefined
        let calls = 0
        const provider: Provider = {
          descriptor: real.descriptor,
          warm: real.warm?.bind(real),
          plan: (request) => {
            calls += 1
            if (!request.turnId.endsWith('-pick')) sentFrame ??= Boolean(request.frame)
            return real.plan(request)
          }
        }
        const driver: InputDriver = {
          id: 'recorder',
          async execute(action) {
            executed.push({ action, at: Date.now() })
            return { ok: true, detail: 'recorded' }
          },
          async releaseKeys() {}
        }
        const orchestrator = new Orchestrator({
          platform: {
            driver,
            activeApp: () => ({ name: screen.app }),
            isSecureFieldFocused: () => false,
            visibleElements: () => elements,
            refreshElements: async () => elements,
            resolveApp: () => ({ ok: false as const, reason: 'not-found' as const, candidates: [] })
          },
          frames: {
            snapshot: async () => ({ mimeType: 'image/png', dataBase64: executed.length === 0 ? before : after, width: 2880, height: 1800, display, capturedAt: Date.now() }),
            diffFrames: async () => ({ score: 0.25, changedRatio: 0.3, frameScore: 0.25, frameChangedRatio: 0.3 })
          },
          getProvider: () => provider,
          settings: () => settings,
          emit: (event) => {
            if (event.type === 'action' && event.status === 'awaiting-approval' && !held) held = { action: event.action, at: Date.now() }
            if (process.env['FREEDIVE_LIVE_REAL_DEBUG'] !== '1') return
            if (event.type === 'error' || event.type === 'approval.request' || event.type === 'session.done' || event.type === 'action') {
              const e = event as { type: string; code?: string; summary?: string; status?: string; detail?: string; action?: { type: string } }
              console.log(`  ${said}: ${e.type} ${e.code ?? ''}${e.status ?? ''} ${e.action?.type ?? ''} ${e.detail ?? ''} ${e.summary ?? ''}`)
            }
          },
          maxSteps: 2
        })
        const started = Date.now()
        await orchestrator.sendText(said)
        if (!warmed) {
          warmed = true
          continue
        }
        const first = executed.find((e) => e.action.type !== 'done') ?? held
        const action = first?.action as { x?: number; y?: number } | undefined
        const target = elements.find((e) => e.label === want)
        const hit = action?.x !== undefined && action.y !== undefined && target !== undefined && Math.abs(action.x - target.x) < 20 && Math.abs(action.y - target.y) < 15
        const pickedNear = action?.x !== undefined && action.y !== undefined
          ? elements.reduce((best, e) => (Math.hypot(e.x - action.x!, e.y - action.y!) < Math.hypot(best.x - action.x!, best.y - action.y!) ? e : best))
          : undefined
        const ms = first ? first.at - started : undefined
        if (ms !== undefined && calls > 0) times.push(ms)
        if (hit) right += 1
        else if (first) wrong += 1
        if (sentFrame === false) unseen += 1
        const asked = first !== undefined && first === held ? ' (asked first)' : ''
        rows.push(`${screen.app} | ${said} | ${hit ? `right${asked}` : first ? `WRONG -> ${pickedNear?.label ?? '?'}${asked}` : 'no action'} | ${ms ?? '-'} ms | brain calls ${calls} | first step ${sentFrame === false ? 'no screenshot' : sentFrame ? 'screenshot' : 'no brain'}`)
      }
    }
    times.sort((a, b) => a - b)
    console.log(`${rows.join('\n')}\n${brain}: ${right} right, ${wrong} wrong of ${rows.length}; first step without screenshot ${unseen}/${rows.length}; first action p50 ${times[times.length >> 1] ?? '-'} ms (${times.join(', ')})`)
    expect(wrong).toBe(0)
  }, 600_000)
})
