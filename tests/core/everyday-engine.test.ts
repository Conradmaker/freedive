import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import type { Provider } from '@shared/provider'
import type { SoundNow } from '@shared/system-keys'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { sceneFor, type Scene } from '../fixtures/scenes'

// TASK-92: everyday requests from the words to the last key, in front of screens as the helper reads them.

const MOD = process.platform === 'darwin' ? 'cmd' : 'ctrl'
const display = { id: 1, name: 'd', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }

interface Options {
  lang?: string
  /** What the model on this Mac makes of a sentence, and after how long. */
  short?: Record<string, string>
  shortAfter?: number
  /** Known before the sentence ends. */
  heardAhead?: boolean
  brainAfter?: number
  approval?: 'risky-only' | 'full-access'
  excluded?: string[]
  /** Nothing that is done shows in the picture. */
  still?: boolean
  scene?: (scene: Scene) => Scene
}

function open(front: string, options: Options = {}) {
  const scene = (options.scene ?? ((one: Scene) => one))(sceneFor(front, options.lang ?? 'ko'))
  const elements = scene.elements.map((one, i) => ({ ...one, axHandle: `h${i}`, pressable: true }))
  const did: string[] = []
  const cards: string[] = []
  const events: EngineEvent[] = []
  let looks = 0
  let seen = 0
  let asked = 0
  let acts = 0
  let sound: SoundNow = scene.sound
  let excluded = options.excluded ?? []
  const wait = (ms: number, signal?: AbortSignal): Promise<void> =>
    new Promise((resolve) => {
      const timer = setTimeout(resolve, ms)
      signal?.addEventListener('abort', () => { clearTimeout(timer); resolve() })
    })
  const provider: Provider = {
    descriptor: {
      id: 'scripted', label: 'scripted', kind: 'turn', transport: 'offline', description: 'test',
      capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false }
    },
    plan: async (request) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      asked += 1
      await wait(options.brainAfter ?? 0, request.signal)
      if (request.signal?.aborted) throw new Error('aborted')
      did.push('brain')
      return { providerId: 'scripted', actions: [{ type: 'done' }] }
    }
  }
  const known = new Map<string, string>(options.heardAhead ? Object.entries(options.short ?? {}) : [])
  const orchestrator: Orchestrator = new Orchestrator({
    platform: {
      driver: {
        id: 'fake',
        execute: async (action: Action) => {
          if (action.type === 'done') return { ok: true }
          acts += 1
          did.push(action.type === 'key' ? action.keys.join('+') : action.type === 'click' ? `click ${action.label}` : action.type === 'open-app' ? `open ${action.app}` : action.type)
          return { ok: true }
        },
        releaseKeys: async () => undefined
      },
      activeApp: () => ({ name: scene.app, title: scene.title }),
      refreshActiveApp: async () => ({ name: scene.app, title: scene.title }),
      frontWindowBounds: () => display.bounds,
      visibleElements: () => { seen += 1; return elements },
      refreshElements: async () => { looks += 1; return elements },
      focusedField: () => scene.field ?? null,
      isSecureFieldFocused: () => false,
      menuCommands: () => scene.menu,
      refreshMenu: async () => scene.menu,
      pressMenu: async (path) => { acts += 1; did.push(path.join(' > ')); return { ok: true } },
      pressElement: async (handle) => { acts += 1; did.push(`press ${elements[Number(handle.slice(1))]!.label}`); return true },
      soundNow: async () => sound,
      reachesElement: async () => true,
      pressIfCovered: async () => false
    },
    frames: {
      snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `f${options.still ? 0 : acts}`, width: 640, height: 640, display, capturedAt: Date.now() }),
      diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 9, changedRatio: 0.2, frameScore: 9, frameChangedRatio: 0.2 })
    },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: options.approval ?? 'full-access', ttsEnabled: false, learnNames: false, excludedApps: excluded }),
    inShort: {
      ask: async (text) => { await wait(options.shortAfter ?? 5); const short = options.short?.[text] ?? ''; if (short) known.set(text, short); return short },
      ready: (text) => known.get(text)
    },
    emit: (event) => {
      events.push(event)
      if (event.type === 'approval.request') { cards.push(event.request.action.type === 'click' ? (event.request.action.label ?? '') : event.request.action.type); setTimeout(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: false, scope: 'once' }), 0) }
    },
    sleep: async () => undefined,
    maxSteps: 3
  })
  return {
    orchestrator, did, cards, events,
    asked: () => asked,
    exclude: (...apps: string[]) => void (excluded = apps),
    looks: () => looks,
    /** How often the controls of the window were read, however old. */
    seen: () => looks + seen,
    plays: (now: Partial<SoundNow>) => void (sound = { ...sound, ...now }),
    say: async (text: string): Promise<string[]> => { await orchestrator.sendText(text); return did }
  }
}

describe('everyday requests with no brain', () => {
  it.each([
    ['chrome-youtube-video', 'ko', '이거 좀 멈춰봐', ['k']],
    ['chrome-youtube-video', 'en', 'pause that for a sec', ['k']],
    ['chrome-youtube-video', 'ja', 'ちょっと止めて', ['k']],
    ['chrome-youtube-video', 'zh', '先暂停一下', ['k']],
    ['chrome-youtube-video', 'hi', 'इसे रोको', ['k']],
    ['chrome-shop-results', 'ko', '낮은 가격순으로 보여줘', ['click 낮은가격순']],
    ['finder', 'ko', '새 폴더 하나 만들어줘', ['cmd+shift+n']],
    ['settings', 'ko', '사운드 들어가 줘', ['click 사운드']]
  ])('%s, %s: %s', async (front, lang, said, want) => {
    const turn = open(front, { lang })
    expect(await turn.say(said)).toEqual(want)
    expect(turn.asked()).toBe(0)
  })

  it('does two things said in one breath, also when the first is a key of the Mac itself', async () => {
    const turn = open('chrome-youtube-video')
    expect(await turn.say('볼륨 줄이고 자막 켜 줘')).toEqual(['volume-down:2', 'c'])
    expect(turn.asked()).toBe(0)
  })

  it('presses the same key as often as it takes, also when the picture stands still', async () => {
    for (const [said, want] of [['30초 앞으로 가 줘', ['l', 'l', 'l']], ['20초 뒤로 가 줘', ['j', 'j']]] as const) {
      const turn = open('chrome-youtube-video', { still: true })
      expect(await turn.say(said)).toEqual(want)
      expect(turn.asked()).toBe(0)
    }
    const page = open('chrome-article', { still: true, lang: 'en' })
    expect(await page.say('zoom in a lot')).toEqual(Array(4).fill(`${MOD}+=`))
  })

  it('turns something on or off in System Settings with the brain: its menus only open the pages', async () => {
    const turn = open('settings')
    await turn.say('블루투스 켜')
    expect(turn.did).toEqual(['brain'])
  })

  it('moves to the trash only after a yes, also with full access', async () => {
    const turn = open('finder')
    await turn.say('이거 휴지통에 버려')
    expect(turn.cards).toHaveLength(1)
    expect(turn.did.filter((one) => one !== 'brain')).toEqual([])
  })

  it('says it is so already, in the language of the request, and presses nothing', async () => {
    const turn = open('chrome-youtube-video', { scene: (scene) => ({ ...scene, sound: { ...scene.sound, playing: false }, elements: scene.elements.map((one) => ({ ...one, label: one.label.replace('일시중지(k)', '재생(k)') })) }) })
    expect(await turn.say('이거 좀 멈춰봐')).toEqual([])
    expect(turn.asked()).toBe(0)
    expect(turn.events.some((event) => event.type === 'action' && event.action.type === 'done' && /[가-힣]/.test(event.action.summary ?? ''))).toBe(true)
  })

  it('shows where a thing is when that is the question, and presses nothing', async () => {
    const turn = open('settings')
    await turn.say('소리 설정 어디서 해?')
    expect(new Set(turn.did)).toEqual(new Set(['brain']))
  })
})

describe('an app that Freedive is told never to look at', () => {
  const kept = { lang: 'ko', excluded: ['Google Chrome'] }
  it.each([['첫 번째 거 틀어 줘'], ['김치볶음밥 틀어 줘'], ['구독 눌러 줘'], ['낮은 가격순으로 보여줘']])('is not read to find what was meant: %s', async (said) => {
    const turn = open('chrome-youtube-results', kept)
    expect(await turn.say(said)).toEqual([])
    expect([turn.asked(), turn.seen()]).toEqual([0, 0])
    expect(turn.events.some((event) => event.type === 'error' && event.code === 'excluded-app')).toBe(true)
  })

  it('nor what was read of it before', async () => {
    for (const said of ['첫 번째 거 틀어 줘', '구독 눌러 줘', '낮은 가격순으로 보여줘']) {
      const turn = open('chrome-youtube-results', { lang: 'ko' })
      await turn.say('소리 좀 줄여 줘')
      turn.did.length = 0
      turn.exclude('Google Chrome')
      const seen = turn.seen()
      expect([said, await turn.say(said), turn.asked(), turn.seen() - seen]).toEqual([said, [], 0, 0])
    }
  })

  it('still takes the keys that were asked for, and may be left', async () => {
    for (const [said, want] of [['새 탭 열어 줘', `${MOD}+t`], ['소리 좀 줄여 줘', 'volume-down:2'], ['유튜브 열어 줘', 'open https://www.youtube.com']] as const) {
      const turn = open('chrome-youtube-results', kept)
      expect(await turn.say(said)).toEqual([want])
      expect(turn.seen()).toBe(0)
    }
  })
})

describe('words no rule knows', () => {
  const said = '손에 밀가루 묻어서 그러는데 이거 잠깐만 세워줘'
  const short = { [said]: 'Stop video' }

  it('are done at once when the model on this Mac has said before the end what is asked for', async () => {
    const turn = open('chrome-youtube-video', { short, heardAhead: true, brainAfter: 200 })
    expect(await turn.say(said)).toEqual(['k'])
    expect(turn.asked()).toBe(0)
  })

  it('race the brain otherwise, and the brain is let go', async () => {
    const turn = open('chrome-youtube-video', { short, shortAfter: 20, brainAfter: 400 })
    const started = Date.now()
    expect(await turn.say(said)).toEqual(['k'])
    expect(Date.now() - started).toBeLessThan(350)
  })

  it('go to the brain when the two do not say the same', async () => {
    const turn = open('chrome-youtube-video', { short: { [said]: 'Open the settings' }, shortAfter: 5, brainAfter: 30 })
    expect(await turn.say(said)).toEqual(['brain'])
  })

  it('never come to only an answer: a guess does something or leaves it to the brain', async () => {
    const turn = open('chrome-youtube-video', { short, heardAhead: true, scene: (scene) => ({ ...scene, sound: { ...scene.sound, playing: false }, elements: scene.elements.map((one) => ({ ...one, label: one.label.replace('일시중지(k)', '재생(k)') })) }) })
    expect(await turn.say(said)).toEqual(['brain'])
  })
})

describe('"멈춰" with nothing of Freedive\'s under way', () => {
  it('is for the video that plays, and for nothing when none does', async () => {
    const spoken = async (front: string): Promise<Orchestrator> => {
      const { orchestrator } = open(front)
      orchestrator.speechStarted()
      await new Promise((resolve) => setTimeout(resolve, 0))
      return orchestrator
    }
    const video = await spoken('chrome-youtube-video')
    expect(video.stopsWhatPlays('멈춰')).toBe(true)
    expect(video.stopsWhatPlays('이거 뭐야')).toBe(false)
    expect((await spoken('finder')).stopsWhatPlays('멈춰')).toBe(false)
  })
})
