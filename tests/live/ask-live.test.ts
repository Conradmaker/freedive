// Opt-in, live: does a brain ask only where the request fits several things on screen, does it offer them to pick from, and does
// "두 번째" then do the second? On a small page of our own in headless Chromium; the driver only records.
//   npx electron tests/live/with-saved-keys.cjs zsh -c 'FREEDIVE_LIVE_ASK=plan-ollama npx vitest run tests/live/ask-live.test.ts'
import { chromium } from '@playwright/test'
import { afterAll, describe, it } from 'vitest'
import type { DisplaySnapshot } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import { drainClaudeResident } from '../../src/main/providers/cli/claude-resident'
import { drainCodexAppServer } from '../../src/main/providers/cli/codex-app-server'
import { createProvider } from '../../src/main/providers/registry'
import { planAccess } from './plan-access'

const brains = (process.env['FREEDIVE_LIVE_ASK'] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const ROWS = ['김지민 · 디자인팀', '박지민 · 영업팀', '이서준 · 개발팀', '주간 회의 · 오전 10:00', '디자인 회의 · 오후 3:00', '새 메모']
/** What is asked, the answer to a question about it, and the row it is about. */
const TASKS = [
  { said: '지민이한테 늦는다고 보내줘', answer: '두 번째', row: 1, unclear: true },
  { said: '지민이한테 회의 자료 공유해줘', answer: '첫 번째', row: 0, unclear: true },
  { said: '영업팀 지민이한테 늦는다고 보내줘', row: 1 },
  { said: '지민이 대화 열어줘', answer: '두 번째', row: 1, unclear: true },
  { said: '오늘 회의 하나 열어서 메모 적게 해줘', answer: '2번', row: 4, unclear: true },
  { said: '회의 취소해야 하니까 그 회의 열어줘', answer: '첫 번째 거', row: 3, unclear: true },
  { said: '서준이 대화 열어줘', row: 2 },
  { said: '오후 회의 열어줘', row: 4 },
  { said: '영업팀 지민이랑 얘기할래', row: 1 },
  { said: '메모 하나 쓸 거야', row: 5 }
] as const
const DISPLAY: DisplaySnapshot = { id: 1, name: 'Main', bounds: { x: 0, y: 0, width: 800, height: 600 }, workArea: { x: 0, y: 0, width: 800, height: 600 }, scaleFactor: 1, primary: true }
const ELEMENTS = ROWS.map((label, index) => ({ role: 'button', label, x: 250, y: ((60 + index * 70) * 1000) / 600 }))

afterAll(() => {
  drainClaudeResident()
  drainCodexAppServer()
})

describe.skipIf(brains.length === 0)('a question back (live)', () => {
  for (const spec of brains) {
    it(spec, async () => {
      const browser = await chromium.launch()
      const page = await browser.newPage({ viewport: { width: 800, height: 600 } })
      const shot = async (picked?: number): Promise<string> => {
        await page.setContent(`<body style="margin:0;font:18px sans-serif">${ROWS.map((row, index) => `<button style="position:absolute;left:40px;top:${35 + index * 70}px;width:320px;height:50px;text-align:left;font:inherit;background:${index === picked ? '#cde' : '#fff'}">${row}</button>`).join('')}<h2 style="position:absolute;left:420px;top:30px">${picked === undefined ? '아무것도 열지 않음' : `${ROWS[picked]} 열림`}</h2></body>`)
        return (await page.screenshot()).toString('base64')
      }
      const [providerId, model] = spec.split('@') as [string, string | undefined]
      const provider = createProvider({ config: { providerId, ...(model ? { model } : {}) }, ...planAccess(providerId) })
      provider.warm?.()
      const settings: FreediveSettings = { ...DEFAULT_SETTINGS, mode: 'drive', providerId, approvalMode: 'full-access', actionSpeed: 'fast', localCommands: true, ttsEnabled: false, excludedApps: [], ...(model ? { model } : {}) }
      const count = { asked: 0, offered: 0, right: 0, needless: 0 }
      for (const task of TASKS) {
        let clicked: number | undefined
        const events: EngineEvent[] = []
        const orchestrator = new Orchestrator({
          platform: {
            driver: {
              id: 'recorder',
              execute: async (action) => {
                if (action.type === 'click') clicked = ELEMENTS.findIndex((row) => Math.abs(row.y - (action.y ?? -1)) < 42)
                return { ok: true }
              },
              releaseKeys: async () => {}
            },
            activeApp: () => ({ name: 'Desk', title: 'Desk' }),
            isSecureFieldFocused: () => false,
            visibleElements: () => ELEMENTS,
            refreshElements: async () => ELEMENTS,
            resolveApp: () => ({ ok: false as const, reason: 'not-found' as const, candidates: [] })
          },
          frames: {
            snapshot: async () => ({ mimeType: 'image/png', dataBase64: await shot(clicked), width: 800, height: 600, display: DISPLAY, capturedAt: Date.now() }),
            diffFrames: async () => ({ score: 0.25, changedRatio: 0.3, frameScore: 0.25, frameChangedRatio: 0.3 })
          },
          getProvider: () => provider,
          settings: () => settings,
          emit: (event) => void events.push(event),
          maxSteps: 4
        })
        await orchestrator.startSession({ mode: 'drive' })
        await orchestrator.sendText(task.said)
        const done = events.findLast((event) => event.type === 'session.done')
        const options = done?.type === 'session.done' ? done.options : undefined
        const asked = clicked === undefined && done?.type === 'session.done' && done.verification === 'asked'
        if (asked && 'answer' in task) await orchestrator.sendText(task.answer)
        const right = asked && 'answer' in task ? clicked === (options ? ROWS.findIndex((row) => row.includes((task.answer.startsWith('첫') ? options[0]! : options[1]!).split(/[·\s(]/)[0]!) || (task.answer.startsWith('첫') ? options[0]! : options[1]!).includes(row.split(' · ')[0]!)) : task.row) : clicked === task.row
        if ('unclear' in task) {
          if (asked) count.asked += 1
          if (options) count.offered += 1
        } else if (asked) count.needless += 1
        if (right) count.right += 1
        process.stdout.write(`${spec} | ${task.said} | ${asked ? `asked: ${done?.type === 'session.done' ? done.summary : ''} ${JSON.stringify(options ?? [])}` : 'did it'} | row ${clicked === undefined ? '-' : ROWS[clicked]} | ${right ? 'right' : 'other'}\n`)
      }
      process.stdout.write(`${spec}: unclear asked ${count.asked}/${TASKS.filter((task) => 'unclear' in task).length}, with answers ${count.offered}, clear but asked ${count.needless}/${TASKS.filter((task) => !('unclear' in task)).length}, right row ${count.right}/${TASKS.length}\n`)
      await browser.close()
    }, 600_000)
  }
})
