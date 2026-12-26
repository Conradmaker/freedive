import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { Provider, ProviderRequest } from '@shared/provider'
import { parseLocalCommand, type LocalCommandContext } from '../../src/main/core/local-commands'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { pageFirst, pageSoFar } from '../../src/main/core/page-first'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

const mac: LocalCommandContext = { platform: 'darwin', frontApp: 'Finder', defaultBrowser: 'Google Chrome', hasApp: () => true }
const first = (text: string) => pageFirst(text, mac)
const found = (base: string, query: string) => `${base}${encodeURIComponent(query)}`
const YOUTUBE = 'https://www.youtube.com/results?search_query='

// TASK-73: the page a long request begins on opens at once; the model starts on that page, not one look before it.
describe('the page a long request begins on', () => {
  it('is known without a model, however the parts are joined', () => {
    for (const [text, app, rest] of [
      ['유튜브에서 아이유 검색해서 첫 번째 영상 틀어줘', found(YOUTUBE, '아이유'), '첫 번째 영상 틀어줘'],
      ['네이버에서 강남 맛집 검색하고 첫 번째 글 열어줘', found('https://search.naver.com/search.naver?query=', '강남 맛집'), '첫 번째 글 열어줘'],
      ['네이버 지도에서 강남역 찾아서 길찾기 눌러줘', found('https://map.naver.com/p/search/', '강남역'), '길찾기 눌러줘'],
      ['깃허브 들어가서 이슈 만들어줘', 'https://github.com', '이슈 만들어줘'],
      ['유튜브 가서 구독 탭 눌러줘', 'https://www.youtube.com', '구독 탭 눌러줘'],
      ['search youtube for lofi and play the first one', found(YOUTUBE, 'lofi'), 'play the first one'],
      ['search google for bread and butter pudding and open the first result', found('https://www.google.com/search?q=', 'bread and butter pudding'), 'open the first result'],
      ['YouTubeで猫を検索して最初の動画を再生して', found(YOUTUBE, '猫'), '最初の動画を再生して']
    ] as const) expect(first(text), text).toEqual({ action: { type: 'open-app', app }, rest })
  })

  it('opens in the browser that was named', () => {
    expect(first('크롬 열고 지메일 들어가서 첫 메일 읽어줘')).toEqual({ action: { type: 'open-app', app: 'https://mail.google.com', browser: 'Google Chrome' }, rest: '첫 메일 읽어줘' })
    expect(first('open chrome, go to gmail and read the first email')).toMatchObject({ action: { app: 'https://mail.google.com', browser: 'Google Chrome' } })
  })

  it('is the search page for something to play', () => {
    for (const [text, query] of [['유튜브에서 아이유 노래 틀어줘', '아이유 노래'], ['유튜브 들어가서 아이유 노래 틀어줘', '아이유 노래'], ['play lofi on youtube', 'lofi']] as const) {
      expect(first(text)?.action.app, text).toBe(found(YOUTUBE, query))
    }
    for (const text of ['유튜브에서 첫 번째 영상 틀어줘', '유튜브에서 이거 틀어줘', 'play the next video on youtube']) expect(first(text), text).toBeNull()
    for (const [text, query] of [['在YouTube上播放周杰伦', '周杰伦'], ['打开油管放一首周杰伦的歌', '周杰伦的歌'], ['यूट्यूब पर अरिजीत सिंह चलाओ', 'अरिजीत सिंह'], ['YouTube पर लता मंगेशकर के गाने बजा दो', 'लता मंगेशकर के गाने']] as const) expect(first(text)?.action.app, text).toBe(found(YOUTUBE, query))
    for (const text of ['在YouTube上播放下一个视频', '在YouTube上看这个', 'यूट्यूब पर अगला वीडियो चलाओ', 'यूट्यूब पर यह चलाओ']) expect(first(text), text).toBeNull()
  })

  it('is found in the words as the recogniser writes them', () => {
    expect(first('YouTube 에서 아이유 노래 틀어 줘.')?.action.app).toBe(found(YOUTUBE, '아이유 노래'))
    expect(first('YouTube 에서 아이유 검색해서 첫 번째 영상 틀어 줘.')).toEqual({ action: { type: 'open-app', app: found(YOUTUBE, '아이유') }, rest: '첫 번째 영상 틀어 줘' })
    for (const [text, app] of [['Google 지도 열어줘.', 'https://www.google.com/maps'], ['Google 캘린더 열어줘.', 'https://calendar.google.com'], ['NAVER 뉴스 열어 줘.', 'https://news.naver.com']] as const) {
      expect(parseLocalCommand(text, mac)?.actions, text).toEqual([{ type: 'open-app', app }])
    }
  })

  it('waits for the model where the first part says something else', () => {
    for (const text of [
      '메모 열고 장보기 목록 적어줘', '설정 열고 다크 모드 켜줘', '새 탭 열고 유튜브 들어가줘', '다음 페이지 열고 읽어줘', '이 링크 열고 요약해줘', '메일 찾아서 답장해줘',
      '구글 열고 싶지 않아', '유튜브 열고 있어?', '유튜브에서 아이유 검색해서 재생하는 방법 알려줘', '유튜브 들어가서 구독은 어떻게 해?',
      '구글에서 이 제품 검색해서 가격 알려줘', '구글에서 화면에 있는 회사 검색해서 주소 적어줘', 'search google for that company and note the address', 'search for salt and pepper on google'
    ]) expect(first(text), text).toBeNull()
  })
})

describe('a search', () => {
  it('is only for what was named, not for the words around it', () => {
    const opens = (text: string) => parseLocalCommand(text, mac)?.actions
    expect(opens('사파리에서 네이버 열고 날씨 검색해줘')).toEqual([{ type: 'open-app', app: found('https://search.naver.com/search.naver?query=', '날씨'), browser: 'Safari' }])
    expect(opens('go to youtube and search for lofi')).toEqual([{ type: 'open-app', app: found(YOUTUBE, 'lofi') }])
    expect(opens('google the exchange rate')).toEqual([{ type: 'open-app', app: found('https://www.google.com/search?q=', 'the exchange rate') }])
    expect(opens('구글에서 가고 싶은 곳 검색해줘')).toEqual([{ type: 'open-app', app: found('https://www.google.com/search?q=', '가고 싶은 곳') }])
    for (const text of ['search youtube for lofi and play the first one', '구글에서 이 제품 검색해줘', 'search google for this product']) expect(opens(text), text).toBeUndefined()
  })
})

const DISPLAY: DisplaySnapshot = { id: 1, name: 'Main', bounds: { x: 0, y: 0, width: 1280, height: 800 }, workArea: { x: 0, y: 0, width: 1280, height: 800 }, scaleFactor: 1, primary: true }

function run(settings: Partial<FreediveSettings> = {}, earlyStart = false, abortDestructive = false) {
  const order: string[] = []
  const requests: ProviderRequest[] = []
  const provider: Provider = {
    descriptor: {
      id: 'scripted', label: 'Scripted', kind: 'turn', transport: 'offline', description: 'test', ...(abortDestructive ? { abortDestructive } : {}),
      capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false }
    },
    plan: async (request) => {
      requests.push(request)
      order.push('model')
      return { providerId: 'scripted', actions: [{ type: 'click', x: 100, y: 100, label: 'First video' }, { type: 'done', summary: 'ok' }] }
    }
  }
  const all: FreediveSettings = { ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', localCommands: true, ttsEnabled: false, ...settings }
  let looks = 0
  const orchestrator = new Orchestrator({
    platform: {
      driver: {
        id: 'fake',
        execute: async (action: Action) => {
          order.push(action.type === 'open-app' ? action.app : action.type)
          return { ok: true }
        },
        releaseKeys: async () => undefined
      },
      activeApp: () => ({ name: 'Google Chrome', title: 'YouTube' })
    },
    frames: { snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `A${(looks += 1)}`, width: 1280, height: 800, display: DISPLAY, capturedAt: Date.now() }) },
    getProvider: () => provider,
    settings: () => all,
    earlyStart: () => earlyStart,
    emit: () => undefined,
    sleep: async () => undefined,
    maxSteps: 4
  })
  return { orchestrator, order, requests }
}

describe('a request that begins on a known page', () => {
  const said = '유튜브에서 아이유 검색해서 첫 번째 영상 틀어줘'
  const page = found(YOUTUBE, '아이유')

  it('opens it first and hands the whole request on, with what was done', async () => {
    const h = run()
    await h.orchestrator.sendText(said)
    expect(h.order.slice(0, 3)).toEqual([page, 'model', 'click'])
    expect(h.order.filter((one) => one === page)).toHaveLength(1)
    expect((h.requests[0]!.userPrompt ?? h.requests[0]!.prompt)).toContain(said)
    expect((h.requests[0]!.userPrompt ?? h.requests[0]!.prompt)).toMatch(/open-app/)
  })

  it('makes no plan at the pause that would be thrown away', async () => {
    const h = run({}, true)
    await h.orchestrator.startSession({ mode: 'drive' })
    await h.orchestrator.prefetchPlan(said)
    expect(h.requests).toHaveLength(0)
  })

  it('opens it while the rest is still being said, once, whatever the brain is', async () => {
    for (const abortDestructive of [false, true]) {
      const h = run({}, true, abortDestructive)
      await h.orchestrator.startSession({ mode: 'drive' })
      await h.orchestrator.handlePartialTranscript('유튜브에서 아이유')
      expect(h.order).toEqual([])
      await h.orchestrator.handlePartialTranscript('유튜브에서 아이유 검색해서')
      expect(h.order).toEqual([page])
      await h.orchestrator.handlePartialTranscript('유튜브에서 아이유 검색해서 첫 번째')
      await h.orchestrator.steer(`${said}.`)
      expect(h.order.slice(0, 3)).toEqual([page, 'model', 'click'])
      expect(h.order.filter((one) => one === page)).toHaveLength(1)
      expect((h.requests[0]!.userPrompt ?? h.requests[0]!.prompt)).toMatch(/open-app/)
    }
  })

  it('is known from the words so far only when they can no longer turn into something else', () => {
    for (const text of ['유튜브에서 아이유 검색해서', '유튜브에서 아이유 검색한 다음', '깃허브 들어가서', 'YouTube 에서 아이유 검색해서 첫', 'search youtube for lofi and play']) expect(pageSoFar(text, mac), text).not.toBeNull()
    for (const text of ['유튜브에서 아이유', '유튜브에서 아이유 검색하고', '유튜브 열고', '유튜브에서', 'search youtube for lofi and', '메일 열어서']) expect(pageSoFar(text, mac), text).toBeNull()
  })

  it('does not open it again when the words are then heard a little differently', async () => {
    const h = run({}, true)
    await h.orchestrator.startSession({ mode: 'drive' })
    await h.orchestrator.handlePartialTranscript('유튜브에서 아이유 검색해서')
    await h.orchestrator.handlePartialTranscript('YouTube 에서 아이유 검색해서 첫')
    await h.orchestrator.steer('YouTube 에서 아이유 검색해서 첫 번째 영상 틀어 줘.')
    expect(h.order.filter((one) => one === page)).toHaveLength(1)
  })

  it('asks no model for half a request', async () => {
    const h = run({}, true)
    await h.orchestrator.startSession({ mode: 'drive' })
    for (const half of ['삭제 버튼 눌러서', '설정에서 언어 찾아서', '받은 메일 클릭하고', '구글에서 아이유 검색하고']) await h.orchestrator.handlePartialTranscript(half)
    expect(h.order).toEqual([])
  })

  it('leaves it to the model with instant commands off', async () => {
    const h = run({ localCommands: false })
    await h.orchestrator.sendText(said)
    expect(h.order[0]).toBe('model')
  })
})
