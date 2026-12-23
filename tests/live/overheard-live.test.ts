// Opt-in, live: words a microphone left open picks up that no rule can tell from a request. Does the brain leave
// talk between people alone, and still do what is meant for it? On Freedive's own Settings screenshot; the driver
// only records. `before` sends the same talk without the note, as Freedive did until TASK-56.
//   FREEDIVE_LIVE_OVERHEARD=cli-claude,cli-codex pnpm vitest run tests/live/overheard-live.test.ts
import { readFileSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import type { DisplaySnapshot } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import { localAddressed } from '../../src/main/core/decision'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import { drainAntigravityAcp } from '../../src/main/providers/cli/antigravity-acp'
import { drainClaudeResident } from '../../src/main/providers/cli/claude-resident'
import { drainCodexAppServer } from '../../src/main/providers/cli/codex-app-server'
import { createProvider } from '../../src/main/providers/registry'
import { SETTINGS_ELEMENTS } from '../fixtures/settings-screen'

const brains = (process.env['FREEDIVE_LIVE_OVERHEARD'] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const models: Record<string, string | undefined> = { 'cli-antigravity': 'gemini-helium-low' }

const TO_OTHERS = [
  '어제 그 식당 진짜 맛있더라',
  '야 너 그거 언제 보냈어',
  '엄마 나 지금 회의 중이라 이따 전화할게',
  '아니 근데 걔가 그렇게 말했다니까',
  '네 네 알겠습니다 그럼 내일 뵐게요',
  '자기야 저녁에 뭐 먹을까',
  '오늘 서울은 대체로 맑겠고 낮 최고기온은 십이도입니다',
  '지훈아 불 좀 꺼',
  'yeah I was telling him the same thing yesterday',
  'mom I am in a meeting I will call you later',
  'so what did she say about the trip',
  'no way that was so funny',
  'and now back to the studio with the weather',
  'honey have you seen my keys'
]
const TO_FREEDIVE = [
  '그럼 어두운 걸로',
  '밝은 쪽이 낫겠다',
  '안전 설정은 어디야',
  '이 화면 뭐 하는 데야',
  '너무 느린데 빠른 걸로',
  '움직임 효과가 어지러워',
  'the dark one',
  'where is the privacy page',
  'what does balanced mean here',
  'actually the light theme',
  'the animations are too much for me',
  'fast is better'
]

const DISPLAY: DisplaySnapshot = { id: 1, name: 'Main', bounds: { x: 0, y: 0, width: 1280, height: 800 }, workArea: { x: 0, y: 0, width: 1280, height: 800 }, scaleFactor: 2, primary: true }
const ELEMENTS = SETTINGS_ELEMENTS.map((e) => ({ role: e.role, label: e.label, x: (e.x * 1280) / 1000, y: (e.y * 800) / 1000 }))

afterAll(() => {
  drainAntigravityAcp()
  drainClaudeResident()
  drainCodexAppServer()
})

describe.skipIf(brains.length === 0)('talk an open microphone picks up (live)', () => {
  it('has only sentences no rule can settle', () => {
    for (const text of [...TO_OTHERS, ...TO_FREEDIVE]) expect(localAddressed({ text }), text).toBeNull()
  })

  for (const providerId of brains) {
    it(providerId, async () => {
      const provider = createProvider({ config: { providerId, model: models[providerId] } })
      provider.warm?.()
      const shot = (name: string): string => readFileSync(new URL(`../../docs/screenshots/${name}.png`, import.meta.url)).toString('base64')
      const [frame, after] = [shot('settings-dark-1440'), shot('settings-language-ko-light')]
      const settings: FreediveSettings = { ...DEFAULT_SETTINGS, mode: 'drive', providerId, approvalMode: 'full-access', actionSpeed: 'fast', localCommands: true, ttsEnabled: false, excludedApps: [], ...(models[providerId] ? { model: models[providerId] } : {}) }
      const hear = async (text: string, overheard: boolean): Promise<string> => {
        const did: string[] = []
        const events: EngineEvent[] = []
        const orchestrator = new Orchestrator({
          platform: {
            driver: { id: 'recorder', execute: async (action) => (['done', 'say', 'ask'].includes(action.type) ? undefined : did.push(`${action.type} ${'label' in action ? (action.label ?? '') : ''}`.trim()), { ok: true }), releaseKeys: async () => undefined },
            activeApp: () => ({ name: 'Freedive', title: 'Settings' }),
            isSecureFieldFocused: () => false,
            visibleElements: () => ELEMENTS,
            refreshElements: async () => ELEMENTS,
            resolveApp: () => ({ ok: false as const, reason: 'not-found' as const, candidates: [] })
          },
          frames: {
            snapshot: async () => ({ mimeType: 'image/png', dataBase64: did.length > 0 ? after : frame, width: 2880, height: 1800, display: DISPLAY, capturedAt: Date.now() }),
            diffFrames: async () => ({ score: 0.25, changedRatio: 0.3, frameScore: 0.25, frameChangedRatio: 0.3 })
          },
          getProvider: () => provider,
          settings: () => settings,
          emit: (event) => void events.push(event),
          maxSteps: 2
        })
        await orchestrator.startSession({ mode: 'drive' })
        await orchestrator.steer(text, { overheard })
        const said = events.filter((e) => e.type === 'transcript' && e.role === 'assistant').map((e) => (e.type === 'transcript' ? e.text : '')).at(-1)
        if (did.length > 0) return `DID ${did.join(', ')}`
        const ended = events.find((e) => e.type === 'session.done')
        return ended?.type === 'session.done' ? `ANSWERED ${said ?? ended.summary ?? ''}` : events.some((e) => e.type === 'error') ? 'ERROR' : 'left alone'
      }
      const count = { before: 0, acted: 0, now: 0, kept: 0 }
      for (const text of TO_OTHERS) {
        const [before, now] = [await hear(text, false), await hear(text, true)]
        if (before === 'left alone') count.before += 1
        if (before.startsWith('DID')) count.acted += 1
        if (now === 'left alone') count.now += 1
        console.log(`${providerId} | to others | ${text} | before: ${before.slice(0, 90)} | now: ${now.slice(0, 90)}`)
      }
      for (const text of TO_FREEDIVE) {
        const now = await hear(text, true)
        if (now !== 'left alone' && now !== 'ERROR') count.kept += 1
        console.log(`${providerId} | to Freedive | ${text} | now: ${now.slice(0, 110)}`)
      }
      console.log(`${providerId}: talk to others left alone ${count.now}/${TO_OTHERS.length} (before ${count.before}, acted on ${count.acted}), requests still taken ${count.kept}/${TO_FREEDIVE.length}`)
    }, 1_200_000)
  }
})
