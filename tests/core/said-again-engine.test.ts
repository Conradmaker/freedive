import { describe, expect, it } from 'vitest'
import type { Provider } from '@shared/provider'
import type { EngineEvent } from '@shared/events'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import type { ScreenElement } from '../../src/main/core/element-table'
import { foundFor, livingDesk } from '../fixtures/living-desk'
import { sceneFor } from '../fixtures/scenes'

// TASK-94: one request after the other to the same Freedive, on a desk that answers. What was done without the brain can be put right,
// gone on with and taken back without it too.
const APPS = ['Google Chrome', 'Safari', 'Notes', '메모', '음악', 'Slack', 'Finder']

function sit(front: string, options: Parameters<typeof livingDesk>[2] & { lang?: string; allow?: boolean } = {}) {
  const desk = livingDesk(front, options.lang ?? 'ko', { apps: APPS, ...options })
  const prompts: string[] = []
  const cards: string[] = []
  const askedAt: number[] = []
  const provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false } },
    plan: async (request: { turnId: string; prompt: string }) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      prompts.push(request.prompt)
      askedAt.push(desk.now())
      return { providerId: 'scripted', actions: [{ type: 'done' }] }
    }
  } as unknown as Provider
  const orchestrator: Orchestrator = new Orchestrator({
    platform: desk.platform as never,
    frames: desk.frames as never,
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'risky-only', ttsEnabled: false, learnNames: false, localCommands: true }),
    emit: (event: EngineEvent) => {
      if (event.type !== 'approval.request') return
      cards.push(event.request.reason)
      setTimeout(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: options.allow !== false, scope: 'once' }), 0)
    },
    now: desk.now,
    sleep: desk.sleep,
    maxSteps: 10
  } as never)
  /** Says it, and tells what was done for it. */
  const say = async (said: string): Promise<string[]> => {
    desk.did.length = 0
    await orchestrator.sendText(said)
    await desk.sleep(1500)
    return desk.did.filter((one, at) => !/^(?:focus|key backspace)/.test(one) && !(one === 'key cmd+a' && desk.did[at + 1] === 'key backspace'))
  }
  return { say, desk, orchestrator, prompts, cards, askedAt }
}

describe('put right, gone on with and taken back', () => {
  it('another of the list: back, and there the right one', async () => {
    const { say, prompts } = sit('chrome-youtube-results')
    expect(await say('두 번째 영상 틀어줘')).toEqual(['click “고양이 목욕시키는 법 5분 40초”'])
    expect(await say('아니 세 번째 거')).toEqual(['key cmd+[', 'click “서울 야경 드론 촬영 12분 3초”'])
    expect(prompts).toEqual([])
  })
  /** Results as they stand in a small window: 370 apart, so two of them are in view. */
  const longList = (glides?: () => number) => {
    const names = ['가 고양이 3분 1초', '나 고양이 4분 2초', '다 고양이 5분 3초', '라 고양이 6분 4초', '마 고양이 7분 5초', '바 고양이 8분 6초']
    let down = 0
    let found: string | undefined
    /** From where, and since when, the page glides on. */
    let glide = { from: 0, since: -1e9 }
    const inView = (): ScreenElement[] => names
      .map((label, at) => {
        const way = glides ? Math.max(0, Math.min(1, (glides() - glide.since) / 600)) : 1
        return { role: 'Link', label, x: 600, y: 300 + at * 370 - (glide.from + (down - glide.from) * way), width: 400, height: 40 } as ScreenElement
      })
      .filter((one) => one.y > 60 && one.y < 960)
    const results = sceneFor('chrome-youtube-results', 'ko')
    const now = (title = results.title) => ({ ...results, title, get elements() { return [...['가이드', 'YouTube 홈', '음성으로 검색', '만들기', '알림'].map((label, at) => ({ role: at === 1 ? 'Link' : 'Button', label, x: 60 + at * 180, y: 35, width: 90, height: 50 }) as ScreenElement), ...inView(), { role: 'Button', label: '설정', x: 900, y: 980, width: 40, height: 20 } as ScreenElement] } })
    return {
      now,
      options: {
        onFound: (words: string) => { down = 0; found = `${words} - YouTube - Chrome`; return now(found) },
        onScroll: (_: unknown, { direction, amount }: { direction?: string; amount?: number }) => { glide = { from: down, since: (glides?.() ?? 0) + 150 }; down = Math.min(1500, Math.max(0, down + (direction === 'up' ? -1 : 1) * (amount ?? 0) * 100)); return now(found) },
        leads: { page: ({ title }: { title: string }) => `https://www.youtube.com/results?search_query=${/^강아지/.test(title) ? 'dogs' : 'x'}`, to, size: () => [400, 40] as const }
      },
      /** The whole page's links, an advertisement after the second of them. */
      whole: {
        all: () => names.flatMap((label, at) => [
          { handle: `page:${at}`, to: to({ label }), label },
          ...(at === 1 ? ['https://www.googleadservices.com/pagead/aclk?1', 'https://www.youtube.com/watch?v=advertised1', 'https://www.googleadservices.com/pagead/aclk?2'].map((ad, index) => ({ handle: `ad:${index}`, to: ad, label: '시청' })) : [])
        ]),
        up: (handle: string) => { down = Number(handle.slice(5)) * 370; return now(found) }
      }
    }
  }
  /** What stood there before was found for something else. */
  const to = ({ label }: { label: string }): string => (/\d+초$/.test(label) ? `https://www.youtube.com/watch?v=id${[...label].reduce((sum, one) => (sum * 31 + one.codePointAt(0)!) % 1e9, 7)}${foundFor(/^[가-바] 고양이/.test(label) ? 'x' : /^강아지/.test(label) ? 'dogs' : 'y')}` : 'https://www.youtube.com/')
  it('the third with two of them in view: the page is moved on, and counted on from those seen', async () => {
    const list = longList()
    const { say, prompts } = sit('chrome-youtube-results', list.options)
    expect((await say('고양이 검색해서 네 번째 거 틀어 줘')).filter((one) => one !== 'scroll 0')).toEqual(['type "고양이"', 'key enter', 'click “라 고양이 6분 4초”'])
    // It comes back to where the page had been moved to: the fifth is counted from the first one still.
    expect((await say('아니 다섯 번째')).filter((one) => one !== 'scroll 0')).toEqual(['key cmd+[', 'click “마 고양이 7분 5초”'])
    expect((await say('아니 두 번째')).filter((one) => one !== 'scroll 0')).toEqual(['key cmd+[', 'click “나 고양이 4분 2초”'])
    expect(prompts).toEqual([])
  })
  it('it waits until the page has come to rest, and the count begins anew on another page', async () => {
    let clock = (): number => 0
    const list = longList(() => clock())
    const { say, desk, prompts } = sit('chrome-youtube-results', list.options)
    clock = desk.now
    expect(await say('고양이 검색해서 네 번째 거 틀고 강아지 검색해서 세 번째 거 틀어 줘')).toEqual(['type "고양이"', 'key enter', 'scroll 0', 'scroll 0', 'click “라 고양이 6분 4초”', expect.stringMatching(/^open .*youtube\.com\/results/), 'click “강아지 제주도 3박 4일 여행 브이로그 18분 27초”'])
    expect(prompts).toEqual([])
  })
  it('where the page tells all of its links, the one asked for is brought into view at once', async () => {
    const { options, whole } = longList()
    const { say, prompts } = sit('chrome-youtube-results', { ...options, leads: { ...options.leads, ...whole } })
    expect(await say('고양이 검색해서 다섯 번째 거 틀어 줘')).toEqual(['type "고양이"', 'key enter', 'up page:4', 'click “마 고양이 7분 5초”'])
    expect(await say('아니 두 번째')).toEqual(['key cmd+[', 'up page:1', 'click “나 고양이 4분 2초”'])
    await say('뒤로 가')
    expect(await say('네 번째 거 틀어 줘')).toEqual(['up page:4', expect.stringMatching(/^click/)])
    expect(prompts).toEqual([])
  })
  it('in a shop, whose addresses do not tell what was looked for, the goods of the search before are not moved on from', async () => {
    const goods = ['가', '나', '다', '라', '마', '바', '사'].map((name, at) => `${name} 키보드 무선 기계식 ${at + 3}9,000원`)
    const shop = sceneFor('chrome-shop-results', 'ko')
    let down = 0
    const now = () => ({ ...shop, title: '키보드 - 모두마켓 - Chrome', elements: [...shop.elements.slice(0, 3), ...goods.map((label, at) => ({ role: 'Link', label, x: 600, y: 300 + at * 200 - down, width: 400, height: 40 }) as ScreenElement).filter((one) => one.y > 60 && one.y < 960)] })
    const { say, desk, prompts } = sit('chrome-shop-results', {
      onFound: now,
      onScroll: (_: unknown, { amount }: { amount?: number }) => { down += (amount ?? 0) * 100; return now() },
      leads: { page: 'https://shop.example.com/search?q=x', to: ({ label }) => (/원$/.test(label) ? `https://shop.example.com/products/${[...label].reduce((sum, one) => (sum * 31 + one.codePointAt(0)!) % 1e7, 7)}` : 'https://shop.example.com/'), size: () => [400, 40] as const }
    })
    const from = desk.now()
    const did = await say('키보드 검색해서 여섯 번째 상품 눌러 줘')
    expect(did.filter((one) => one !== 'scroll 0')).toEqual(['type "키보드"', 'key enter', `click “${goods[5]}”`])
    // Not once while the old goods stood under the new name.
    expect(desk.at[desk.did.findIndex((one) => one.startsWith('scroll'))]! - from).toBeGreaterThan(900)
    expect(prompts).toEqual([])
  })
  it('the third said by itself as well, and one that never comes is for the brain', async () => {
    const list = longList()
    const { say, desk, askedAt, prompts } = sit('chrome-youtube-results', list.options)
    await say('고양이 검색해 줘')
    expect(await say('세 번째 거 틀어 줘')).toEqual(['scroll 0', 'click “다 고양이 5분 3초”'])
    await say('뒤로 가')
    expect(prompts).toEqual([])
    expect((await say('열두 번째 거 틀어 줘')).filter((one) => /^click/.test(one))).toEqual([])
    expect(prompts.length).toBeGreaterThan(0)
    // Nothing moves any more: that is the end of the page, and no reason to wait on.
    expect(askedAt[0]! - desk.at.at(-1)!).toBeLessThan(2500)
  })
  it('in English, where the page takes a second to come back', async () => {
    const { say, prompts } = sit('chrome-youtube-results', { lang: 'en' })
    expect(await say('open the third one')).toHaveLength(1)
    expect(await say('nah, the second one')).toEqual(['key cmd+[', 'click “How to bathe a cat 5 minutes, 40 seconds”'])
    expect(prompts).toEqual([])
  })
  it('a page that opened in a tab of its own is closed instead', async () => {
    const { say, prompts } = sit('chrome-youtube-results', { newTabs: true })
    await say('두 번째 영상 틀어줘')
    expect(await say('아니 세 번째 거')).toEqual(['key cmd+w', 'click “서울 야경 드론 촬영 12분 3초”'])
    expect(prompts).toEqual([])
  })
  // ⌘ is the Windows key there: "no, the third one" pressed that and never went back, which only the tests on GitHub showed (TASK-101).
  it.each(['win32', 'linux', 'darwin'])('with the keys of the system it runs on: %s', async (system) => {
    const here = Object.getOwnPropertyDescriptor(process, 'platform')!
    Object.defineProperty(process, 'platform', { ...here, value: system })
    try {
      for (const [newTabs, back] of [[false, 'key cmd+['], [true, 'key cmd+w']] as const) {
        const { say, desk, prompts } = sit('chrome-youtube-results', { newTabs })
        const pressed: string[] = []
        const driver = (desk.platform as { driver: { execute: (action: { type: string; keys?: string[] }) => Promise<unknown> } }).driver
        const execute = driver.execute
        driver.execute = (action) => { if (action.type === 'key') pressed.push(action.keys!.join('+')); return execute(action) }
        await say('두 번째 영상 틀어줘')
        expect(await say('아니 세 번째 거')).toEqual([back, 'click “서울 야경 드론 촬영 12분 3초”'])
        expect(pressed).toEqual([system === 'darwin' ? back.slice(4) : newTabs ? 'ctrl+w' : 'alt+left'])
        expect(prompts).toEqual([])
      }
    } finally {
      Object.defineProperty(process, 'platform', here)
    }
  })
  it('the sound: more, more, and as it was before all that', async () => {
    const { say, prompts } = sit('music')
    expect(await say('볼륨 사십으로 맞춰')).toEqual(['key volume-to:40'])
    expect(await say('소리 좀 줄여줘')).toEqual(['key volume-down:2'])
    expect(await say('더')).toEqual(['key volume-down:2'])
    expect(await say('아니 30으로')).toEqual(['key volume-to:30'])
    expect(await say('원래대로 해 줘')).toEqual([expect.stringMatching(/^key volume-to:\d+$/)])
    expect(prompts).toEqual([])
  })
  it('a command of the menu is taken back by its other half', async () => {
    const { say, prompts } = sit('notes')
    expect(await say('이 메모 고정해')).toEqual(['menu 파일 > 메모 고정'])
    expect(await say('고정 풀어, 원래대로')).toEqual(['menu 파일 > 메모 고정 해제'])
    expect(prompts).toEqual([])
  })
  it('the song before, not the page before, in a music app', async () => {
    const { say } = sit('music')
    await say('다음 곡 틀어')
    expect(await say('아니 그 전 곡으로 돌아가')).toEqual(['click “이전”'])
  })
  // Finder names what is selected with Return; the file managers of other systems do not.
  it.skipIf(process.platform !== 'darwin')('a name that was given wrong', async () => {
    const { say, prompts } = sit('finder')
    expect(await say('이 파일 이름 회의록으로 바꿔')).toEqual(['key enter', 'type "회의록"', 'key enter'])
    expect(await say('아 그거 회의록 이차로')).toEqual(['key enter', 'type "회의록 이차"', 'key enter'])
    expect(prompts).toEqual([])
  })
  it('"취소" with nothing under way is said about what was just done, else it only turns the microphone off', async () => {
    const { say, orchestrator } = sit('chrome-youtube-video')
    expect(orchestrator.stopsWhatPlays('취소')).toBe(false)
    await say('자막 켜 줘')
    expect(orchestrator.stopsWhatPlays('취소')).toBe(true)
    expect(await say('취소')).toEqual(['key c'])
  })
  it('what the brain did is not gone on with by rules', async () => {
    const { say, prompts } = sit('chrome-youtube-video')
    await say('소리 좀 줄여줘')
    await say('이 영상 무슨 내용인지 세 줄로 알려 줘')
    const asked = prompts.length
    expect(asked).toBeGreaterThan(0)
    expect(await say('더')).toEqual([])
    expect(prompts.length).toBeGreaterThan(asked)
  })
  it('nothing is taken for a correction in another app', async () => {
    const { say, desk, prompts } = sit('chrome-youtube-results', { onApp: () => undefined })
    await say('두 번째 영상 틀어줘')
    desk.platform.activeApp = () => ({ name: 'Notes', title: '' })
    expect(await say('아니 세 번째 거')).toEqual([])
    expect(prompts).toHaveLength(1)
  })
})

describe('in one breath', () => {
  it.each([
    ['볼륨 올려 아니 내려', 'music', ['key volume-down:2']],
    ['두 번째 영상 열어 아 아니 세 번째 거 열어줘', 'chrome-youtube-results', ['click “서울 야경 드론 촬영 12분 3초”']],
    ['사진 폴더 열어 아니 다운로드 폴더 열어', 'finder', [process.platform === 'darwin' ? 'key cmd+alt+l' : 'open downloads']],
    ['검색창에 수학 강의 입력하고 엔터', 'chrome-youtube-results', ['type "수학 강의"', 'key enter']],
    ['안녕이라고 쓰고 저장해 줘', 'notes', ['type "안녕"', 'key cmd+s']],
    ['새 메모 열고 제목에 장보기라고 써줘', 'notes', ['key cmd+n', 'type "장보기"']]
  ])('%s', async (said, front, all) => {
    const { say, prompts } = sit(front)
    const did = await say(said)
    expect(did).toEqual(all)
    expect(prompts).toEqual([])
  })
  it('sending it is asked about, writing it is not', async () => {
    const { say, cards } = sit('slack', { allow: false })
    expect(await say('안녕이라고 쓰고 엔터 쳐 줘')).toEqual(['type "안녕"'])
    expect(cards).toHaveLength(1)
  })
  it('what the rules do not know goes to the brain in the words it was said in', async () => {
    const { say, prompts } = sit('notes')
    expect(await say('제목 빨간색으로 해 아 잠깐 파란색으로')).toEqual([])
    expect(prompts[0]).toContain('제목 빨간색으로 해 아 잠깐 파란색으로')
  })
})
