import { describe, expect, it } from 'vitest'
import type { EngineEvent } from '@shared/events'
import type { Provider } from '@shared/provider'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import type { ScreenElement } from '../../src/main/core/element-table'
import { foundFor, livingDesk, type LivingDesk } from '../fixtures/living-desk'
import { sceneFor } from '../fixtures/scenes'

// TASK-93: "고양이 영상 검색해서 첫 번째 거 틀어 줘" is two things known how to do. They are done one after the other, each on the screen
// the one before it left, with the brain only for what nobody knows without it.
const APPS = ['Google Chrome', 'Notes', '메모', '음악', 'Slack', 'Finder', 'Maps', '지도']

async function say(said: string, front: string, options: Parameters<typeof livingDesk>[2] & { lang?: string; maxSteps?: number; meanwhile?: (desk: LivingDesk, orchestrator: Orchestrator) => void } = {}) {
  const desk = livingDesk(front, options.lang ?? 'ko', { apps: APPS, ...options })
  const prompts: string[] = []
  const asked: number[] = []
  const events: EngineEvent[] = []
  const provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false } },
    plan: async (request: { turnId: string; prompt: string }) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      prompts.push(request.prompt)
      asked.push(desk.now() - 1_000_000)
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
  return { did: did.map(({ one }) => one), at: did.map(({ at }) => at), prompts, asked, events }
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
  /** Results on YouTube with these names, whatever was looked for. */
  const results = (...names: string[]) => (words: string) => ({ ...sceneFor('chrome-youtube-results', 'ko'), title: `${words} - YouTube - Chrome`, elements: ['Shorts', '구독', '내 페이지', '필터', ...names].map((label, at) => ({ role: 'Link', label, x: 600, y: 60 + at * 110, width: 400, height: 40 }) as ScreenElement) })
  it('"콜드플레이" is "Coldplay" there: the whole page tells it, and one below the window is brought up', async () => {
    const YT = 'https://www.youtube.com'
    const names = ['Arctic Monkeys - 505 4분 14초', 'KING - Tu Mil Jaaye 3분 1초', 'Coldplay - Yellow 4분 33초', 'Coldplay - Clocks 5분 7초', '콜드플레이 노래 모음 58분 1초', 'Coldplay - Fix You 4분 55초']
    const address = (label: string): string => (names.includes(label) ? `${YT}/watch?v=video${names.indexOf(label)}00000${foundFor('x')}` : /믹스|Coldplay\(/.test(label) ? `${YT}/watch?v=mixmixmix00&list=RDEM1` : `${YT}/feed`)
    const all = (more: readonly string[]) => () => [...more, ...names].map((label, at) => ({ handle: `page:${at}`, to: address(label), label }))
    const leads = (more: readonly string[]) => ({ page: `${YT}/results?search_query=x`, to: ({ label }: { label: string }) => address(label), size: () => [400, 40] as const, all: all(more), up: (handle: string) => results(...(handle === 'page:0' ? ['믹스', ...names.slice(0, 2)] : names.slice(2, 4)))('콜드플레이') })
    const below = await say('콜드플레이 검색해서 틀어 줘', 'chrome-youtube-results', { onFound: results(...names.slice(0, 2)), leads: leads([]) })
    expect(below.did).toEqual(['type "콜드플레이"', 'key enter', 'up page:2', 'click “Coldplay - Yellow 4분 33초”'])
    // What is called "Mix" in view is that of Coldplay by its other link.
    const mix = await say('콜드플레이 검색해서 틀어 줘', 'chrome-youtube-results', { onFound: results('믹스', ...names.slice(0, 2)), leads: leads(['믹스', '관련 재생목록 - Coldplay(콜드플레이)']) })
    expect(mix.did.filter((one) => one !== 'up page:0')).toEqual(['type "콜드플레이"', 'key enter', 'click “믹스”'])
    // And nothing but it in view: what is below says that it belongs to these results.
    const alone = await say('콜드플레이 검색해서 첫 번째 거 틀어 줘', 'chrome-youtube-results', { onFound: results('믹스'), leads: { ...leads(['믹스', '관련 재생목록 - Coldplay(콜드플레이)']), up: () => results('믹스')('콜드플레이') } })
    expect(alone.did.filter((one) => one !== 'up page:0')).toEqual(['type "콜드플레이"', 'key enter', 'click “믹스”'])
    expect([...below.prompts, ...mix.prompts]).toEqual([])
    // Where the page does not tell, by the words that were said.
    const plain = await say('콜드플레이 검색해서 틀어 줘', 'chrome-youtube-results', { onFound: results('무선 청소기 추천 5분 2초', names[2]!, names[4]!) })
    expect(plain.did.at(-1)).toBe('click “콜드플레이 노래 모음 58분 1초”')
  })
  it('the list of the page before stays for most of a second under the new name: none of it is counted', async () => {
    const YT = 'https://www.youtube.com'
    const names = ['가', '나', '다', '라', '마', '바'].map((name, at) => `고양이 ${name} ${at + 3}분 1초`)
    const address = (label: string): string => (names.includes(label) ? `${YT}/watch?v=new${names.indexOf(label)}0000000${foundFor('고양이')}` : /\d초$/.test(label) ? `${YT}/watch?v=old${[...label].reduce((sum, one) => (sum * 31 + one.codePointAt(0)!) % 1e8, 7)}${foundFor('강아지')}` : `${YT}/feed`)
    const up = (handle: string) => results(...names.slice(Number(handle.slice(5)), Number(handle.slice(5)) + 2))('고양이')
    const leads = {
      page: `${YT}/results?search_query=${encodeURIComponent('고양이')}`, to: ({ label }: { label: string }) => address(label), size: () => [400, 40] as const, up,
      all: (now: { elements: readonly { label: string }[] }) => (now.elements.some(({ label }) => names.includes(label)) ? names : now.elements.map(({ label }) => label)).map((label, at) => ({ handle: `page:${at}`, to: address(label), label }))
    }
    const fifth = await say('고양이 검색해서 다섯 번째 거 틀어 줘', 'chrome-youtube-results', { onFound: results(...names.slice(0, 2)), leads })
    expect(fifth.did).toEqual(['type "고양이"', 'key enter', 'up page:4', `click “${names[4]}”`])
    const first = await say('고양이 검색해서 첫 번째 거 틀어 줘', 'chrome-youtube-results', { onFound: results(...names.slice(0, 2)), leads })
    expect(first.did).toEqual(['type "고양이"', 'key enter', `click “${names[0]}”`])
    // It is known at the first look for what it is: nothing is looked at twice.
    expect(first.at[2]! - first.at[1]!).toBeLessThan(1100)
    expect(fifth.at[2]! - fifth.at[1]!).toBeLessThan(940)
    expect([...fifth.prompts, ...first.prompts]).toEqual([])
  })
  it('none of them is about it: the brain is asked soon, and the page is not moved', async () => {
    const { did, at, prompts, asked } = await say('콜드플레이 검색해서 틀어 줘', 'chrome-youtube-results', { onFound: results('무선 청소기 추천 5분 2초', '집에서 만드는 볶음밥 8분 12초', '서울 야경 12분 3초') })
    expect(did).toEqual(['type "콜드플레이"', 'key enter'])
    expect(prompts[0]).toContain('Still to do, in the user\'s words: "틀어 줘"')
    expect(asked[0]! - at[1]!).toBeLessThan(1800)
    // And the song that was paused before is not what is meant.
    const paused = (words: string) => ({ ...results('무선 청소기 추천 5분 2초', '서울 야경 12분 3초')(words), sound: { playing: false, paused: true, volume: 40 } })
    expect((await say('콜드플레이 검색해서 재생해 줘', 'chrome-youtube-results', { onFound: paused })).did).toEqual(['type "콜드플레이"', 'key enter'])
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
      leads: { page: 'https://www.youtube.com/results?search_query=x', to: ({ label }) => (/광고주/.test(label) ? 'https://www.googleadservices.com/pagead/aclk?sa=L' : /쇼츠/.test(label) ? `https://www.youtube.com/shorts/${encodeURIComponent(label)}` : `https://www.youtube.com/watch?v=${encodeURIComponent(label).slice(-11)}${foundFor('x')}`) }
    })
    expect(did).toEqual(['type "고양이 영상"', 'key enter', 'scroll 0', 'click “아기 고양이 24시간 생중계”'])
    expect(prompts).toEqual([])
  })
  it('a page that is busy takes keys before it takes the cursor: they wait for it', async () => {
    const { did, prompts } = await say('고양이 영상 검색해서 첫 번째 거 틀어 줘', 'chrome-youtube-results', { busy: 300 })
    expect(did.slice(0, 2)).toEqual(['type "고양이 영상"', 'key enter'])
    expect(did[2]).toMatch(/^click “고양이 영상 /)
    expect(prompts).toEqual([])
  })
  it('a page that puts another box in place of its first one as the cursor comes: the words go into that', async () => {
    const { did, at, prompts } = await say('고양이 영상 검색해서 첫 번째 거 틀어 줘', 'chrome-youtube-results', { swaps: true })
    expect(did.slice(0, 2)).toEqual(['type "고양이 영상"', 'key enter'])
    expect(did[2]).toMatch(/^click “고양이 영상 /)
    expect(at[0]).toBeLessThan(400)
    expect(prompts).toEqual([])
  })
  it('the controls of a video are gone for a moment as it fills the screen', async () => {
    const { did, prompts } = await say('전체 화면으로 하고 자막 켜 줘', 'chrome-youtube-video', { blinks: 250 })
    expect(did).toEqual(['key f', 'key c'])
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
