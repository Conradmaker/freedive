import { describe, expect, it } from 'vitest'
import type { EngineEvent } from '@shared/events'
import type { Provider } from '@shared/provider'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import type { ScreenElement } from '../../src/main/core/element-table'
import { livingDesk, type LivingDesk } from '../fixtures/living-desk'
import { sceneFor } from '../fixtures/scenes'

// TASK-93: "고양이 영상 검색해서 첫 번째 거 틀어 줘" is two things known how to do. They are done one after the other, each on the screen
// the one before it left, with the brain only for what nobody knows without it.
const APPS = ['Google Chrome', 'Notes', '메모', '음악', 'Slack', 'Finder', 'Maps', '지도']

async function say(said: string, front: string, options: Parameters<typeof livingDesk>[2] & { lang?: string; maxSteps?: number; meanwhile?: (desk: LivingDesk, orchestrator: Orchestrator) => void } = {}) {
  const desk = livingDesk(front, options.lang ?? 'ko', { apps: APPS, ...options })
  const prompts: string[] = []
  const events: EngineEvent[] = []
  const provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false } },
    plan: async (request: { turnId: string; prompt: string }) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      prompts.push(request.prompt)
      return { providerId: 'scripted', actions: [{ type: 'done' }] }
    }
  } as unknown as Provider
  const orchestrator: Orchestrator = new Orchestrator({
    platform: desk.platform as never,
    frames: desk.frames as never,
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'risky-only', ttsEnabled: false, learnNames: false, localCommands: true }),
    emit: (event: EngineEvent) => {
      events.push(event)
      if (event.type === 'approval.request') setTimeout(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: false, scope: 'once' }), 0)
    },
    now: desk.now,
    sleep: async (ms: number) => { await desk.sleep(ms); options.meanwhile?.(desk, orchestrator) },
    maxSteps: options.maxSteps ?? 6
  } as never)
  await orchestrator.sendText(said)
  // The clearing of the box is not what this is about.
  const did = desk.did.map((one, at) => ({ one, at: desk.at[at]! - 1_000_000 })).filter(({ one }, at) => !/^(?:focus|key backspace)/.test(one) && !(one === 'key cmd+a' && desk.did[at + 1] === 'key backspace'))
  if (process.env.SHOW) (await import('node:fs')).writeFileSync(process.env.SHOW, events.map((one) => JSON.stringify(one).slice(0, 260)).join('\n'))
  return { did: did.map(({ one }) => one), at: did.map(({ at }) => at), prompts, events }
}

describe('a request in parts, without the brain', () => {
  it('looks up, waits for the list and takes the first of the new one', async () => {
    const { did, at, prompts } = await say('고양이 영상 검색해서 첫 번째 거 틀어 줘', 'chrome-youtube-results')
    expect(did).toEqual(['type "고양이 영상"', 'key enter', expect.stringMatching(/^click “.*분.*초”$/)])
    expect(prompts).toEqual([])
    // The old list stood there for two thirds of a second more; its first video was not taken, and nothing was waited for after that.
    expect(did[2]).toBe('click “고양이 영상 서울 야경 드론 촬영 12분 3초”')
    expect(at[2]! - at[1]!).toBeGreaterThanOrEqual(650)
    expect(at[2]! - at[1]!).toBeLessThan(1000)
  })
  it.each([
    ['이 페이지 즐겨찾기 해놓고 탭 닫아', 'chrome-article', ['key cmd+d', 'key cmd+w']],
    // Said by the user, whatever the word for it: that asks nothing.
    ['북마크하고 이 탭 없애 줘', 'chrome-article', ['key cmd+d', 'key cmd+w']],
    ['두 번째 거 틀고 화면 꽉 채워줘', 'chrome-youtube-results', [expect.stringContaining('click'), 'key f']],
    // The captions are off already: nothing to do for that.
    ['자막 끄고 전체 화면으로 해 줘', 'chrome-youtube-video', ['key f']],
    ['전체 화면으로 하고 자막 끄고 소리 꺼 줘', 'chrome-youtube-video', ['key f', 'key mute']],
    ['다 선택해서 복사해 줘', 'notes', ['key cmd+a', 'key cmd+c']],
    ['저장하고 터미널 열어 줘', 'vscode', ['key cmd+s', 'key ctrl+`']],
    ['무선 마우스로 다시 검색해서 리뷰 많은 순으로 보여줘', 'chrome-shop-results', ['type "무선 마우스"', 'key enter', 'click “리뷰많은순”']]
  ])('%s', async (said, front, all) => {
    const { did, prompts } = await say(said, front)
    expect(did).toEqual(all)
    expect(prompts).toEqual([])
  })
  it('"유튜브에서 고양이 영상 틀어 줘" opens the results and plays the first that is about it', async () => {
    const { did, prompts } = await say('유튜브에서 고양이 영상 틀어 줘', 'chrome-article')
    expect(did).toEqual([expect.stringContaining('youtube.com/results?search_query='), expect.stringMatching(/^click “.*고양이.*”$/)])
    expect(prompts).toEqual([])
  })
  it('which one was said: that is for the brain to choose, on the results', async () => {
    const { did, prompts } = await say('요가 검색해서 20분짜리 아무거나 틀어 줘', 'chrome-youtube-results')
    expect(did).toEqual(['type "요가"', 'key enter'])
    expect(prompts).toHaveLength(2)
    expect(prompts[0]).toContain('Still to do, in the user\'s words: "20분짜리 아무거나 틀어 줘"')
    expect(prompts[0]).toContain('요가 검색해서 20분짜리 아무거나 틀어 줘')
  })
  it('on a slow page the old list is not taken for the new one', async () => {
    const slow = await say('고양이 영상 검색해서 첫 번째 거 틀어 줘', 'chrome-youtube-results', { loads: 4000 })
    expect(slow.did[2]).toBe('click “고양이 영상 서울 야경 드론 촬영 12분 3초”')
    expect(slow.prompts).toEqual([])
    // It never comes: the brain is asked to look, and nothing of the old list was pressed.
    const never = await say('고양이 영상 검색해서 첫 번째 거 틀어 줘', 'chrome-youtube-results', { never: true })
    expect(never.did).toEqual(['type "고양이 영상"', 'key enter'])
    expect(never.prompts.length).toBeGreaterThan(0)
    expect(never.prompts[0]).toContain('Still to do, in the user\'s words: "첫 번째 거 틀어 줘"')
  })
  it('put right in the same breath, it is not taken apart', async () => {
    const { did, prompts } = await say('소리 줄이고 두 번째 거 아니 세 번째 거 틀어 줘', 'chrome-youtube-results')
    expect(did).toEqual([])
    expect(prompts.length).toBeGreaterThan(0)
  })
  it('an advertisement and a row of Shorts fill the window: it goes on to the first video, and plays that', async () => {
    const link = (label: string, y: number, x = 600): ScreenElement => ({ role: 'Link', label, x, y, width: 120, height: 40 }) as ScreenElement
    const { did, prompts } = await say('고양이 영상 검색해서 첫 번째 거 틀어 줘', 'chrome-youtube-results', {
      onFound: (words) => ({ ...sceneFor('chrome-youtube-results', 'ko'), title: `${words} - YouTube - Chrome`, elements: [link('시청', 300), link('광고주 사이트 방문', 300, 750), ...['가', '나', '다', '라', '마'].map((name, at) => link(`${name} 쇼츠`, 500 + at * 60))] }),
      onScroll: (scene) => ({ ...scene, elements: [link('라 쇼츠', 100), link('마 쇼츠', 160), ...['아기 고양이 24시간 생중계', '고양이 목욕 5분 40초', '고양이 산책 3분 2초'].map((name, at) => link(name, 400 + at * 200))] }),
      leads: { page: 'https://www.youtube.com/results?search_query=x', to: ({ label }) => (/광고주/.test(label) ? 'https://www.googleadservices.com/pagead/aclk?sa=L' : /쇼츠/.test(label) ? `https://www.youtube.com/shorts/${encodeURIComponent(label)}` : `https://www.youtube.com/watch?v=${encodeURIComponent(label).slice(-11)}`) }
    })
    expect(did).toEqual(['type "고양이 영상"', 'key enter', 'scroll 0', 'click “아기 고양이 24시간 생중계”'])
    expect(prompts).toEqual([])
  })
  it('a search box that was put in place of the first one heard nothing: the search is made once more, and no key goes to the old page', async () => {
    const { did, prompts } = await say('세종대왕 검색해서 맨 아래로 내려 줘', 'chrome-youtube-results', { onFound: (words, times) => (times === 1 ? 'lost' : { ...sceneFor('chrome-article', 'ko'), title: `${words} - 백과사전 - Chrome` }) })
    expect(did).toEqual(['type "세종대왕"', 'key enter', 'type "세종대왕"', 'key enter', 'key cmd+down'])
    expect(prompts).toEqual([])
    // Slow is not lost: the box is still there, and a second search would only begin the waiting anew.
    const never = await say('세종대왕 검색해서 맨 아래로 내려 줘', 'chrome-youtube-results', { never: true })
    expect(never.did).toEqual(['type "세종대왕"', 'key enter'])
    expect(never.prompts.length).toBeGreaterThan(0)
  })
  it('one of the list of any page: told by where the links lead, and only then', async () => {
    const shop = { page: 'https://shop.example.com/search?q=mouse', to: (one: ScreenElement) => (/[₩원]/.test(one.label) ? `https://shop.example.com/products/${encodeURIComponent(one.label).replace(/\W/g, '')}` : `https://shop.example.com/search?q=mouse&by=${one.x}`), size: (one: ScreenElement): readonly [number, number] => (/[₩원]/.test(one.label) ? [200, 260] : [70, 24]) }
    const goods = sceneFor('chrome-shop-results', 'ko').elements.filter((one) => /[₩원]/.test(one.label))
    const { did, prompts } = await say('두 번째 상품 눌러 줘', 'chrome-shop-results', { leads: shop })
    expect(did).toEqual([`click “${goods[1]!.label}”`])
    expect(prompts).toEqual([])
    const blind = await say('두 번째 상품 눌러 줘', 'chrome-shop-results')
    expect(blind.did).toEqual([])
    expect(blind.prompts.length).toBeGreaterThan(0)
    // Its last is further down than anybody sees.
    expect((await say('맨 아래 상품 눌러 줘', 'chrome-shop-results', { leads: shop })).did).toEqual([])
  })
})
