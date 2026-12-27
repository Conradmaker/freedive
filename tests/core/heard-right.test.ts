import { describe, expect, it, vi } from 'vitest'
import { everydayAsks } from '../../src/main/core/everyday-said'
import { heardRight } from '../../src/main/core/heard-right'
import { deedsInHindi, soundOfHindi, soundOfLatin } from '../../src/main/core/hindi-in-latin'
import { knownTarget, lettersSaid } from '../../src/main/core/known-names'
import { parseLocalCommand } from '../../src/main/core/local-commands'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { searchedFor } from '../../src/main/core/own-search'
import { playsThat } from '../../src/main/core/said-parts'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { lexiconOf, nearestMeant, nearly } from '../../src/main/core/sounds-like'
import { livingDesk } from '../fixtures/living-desk'

// TASK-98: short commands are misheard most. What was heard here is what Apple's recognizer wrote for the Mac's own voices.
const known = (words: string): boolean => everydayAsks(words) !== undefined || playsThat(words)
const right = (words: string, others: string[] = [], language = 'ko'): string => heardRight(words, others, { known, language })
const asks = (words: string): unknown => everydayAsks(words)?.[0]
/** The site or the app that is opened, where it is one that everybody knows or that is here. */
const opens = (words: string): string | undefined => {
  const [one] = parseLocalCommand(words)?.actions ?? []
  if (one?.type !== 'open-app') return undefined
  return /^https?:/.test(one.app) || knownTarget(one.app) || ['Notes', 'Mail', 'Google Chrome', 'FaceTime', 'Brave Browser', 'Reminders'].includes(one.app) ? one.app : undefined
}
const opened = (words: string, others: string[] = []): string | undefined => opens(heardRight(words, others, { known: (said) => known(said) || opens(said) !== undefined, opens, language: 'ko' }))

describe('a command that was heard as something else', () => {
  it('is the nearest one by sound that says something', () => {
    for (const [heard, ask] of [
      ['창타다', { ask: 'close-window' }],
      ['맨 미드로 쭉', { ask: 'to-bottom' }],
      ['설정 창고.', { ask: 'close-window' }],
      ['이거 분마크 해놔.', { ask: 'bookmark' }],
      ['이건 별로다 다음 명상.', { ask: 'next' }],
      ['옆에 있는 팁으로 가봐.', { ask: 'next-tab' }],
      ['1.5 페속으로 좀.', { ask: 'speed', to: 1.5 }],
      ['새 책 하나', { ask: 'new-tab' }]
    ] as const) {
      expect(asks(heard), heard).toBeUndefined()
      expect(asks(right(heard)), `${heard} → ${right(heard)}`).toEqual(ask)
    }
  })

  it('is another reading of the same clip, when that one says something', () => {
    expect(right('Sure, by newest.', ['Sort by newest.'], 'en')).toBe('Sort by newest.')
    expect(right('말이 너무 빠른데 좀 누리게 안 되나.', ['말이 너무 빠른데 좀 느리게 안 되나.'])).toBe('말이 너무 빠른데 좀 느리게 안 되나.')
    // It may be a name on the screen as well; words to search never come from there.
    expect(heardRight('뉴스 데 눌러', ['뉴스 탭 눌러'], { known, named: (words) => words.includes('뉴스 탭') })).toBe('뉴스 탭 눌러')
    expect(heardRight('find the word in relation', ['find the word inflation'], { known: () => false, language: 'en' })).toBe('find the word in relation')
  })

  it('stays when it says something, is not finished, or nothing near it does', () => {
    for (const heard of ['소리 줄여', '창 닫고', '이 창을']) expect(right(heard, ['창 닫아']), heard).toBe(heard)
    expect(right('맨 위로', ['맨 아래로'])).toBe('맨 위로')
    // Two syllables sound like anything: "커피" is no "카피" (copy).
    for (const talk of ['커피', '오늘 점심 뭐 먹지', '전화해', '내일 비 온대', '커피 한 잔 줘', '이거 전송해', '문자 열어 줘', '카드 좀 열어 봐', '금고 열어 줘', '']) expect(right(talk), talk).toBe(talk)
  })

  it('never throws anything away on a guess', () => {
    expect([asks('이 파일 삭제해 줘'), asks('Delete this file.')]).toEqual([{ ask: 'trash' }, { ask: 'trash' }])
    expect(right('이 파일 사제해 줘', ['이 파일 삭제해 줘'])).toBe('이 파일 사제해 줘')
    expect(right('Elite this file.', ['Delete this file.'], 'en')).toBe('Elite this file.')
  })

  it('never turns a word into its opposite, nor a question or a "do not" into a command', () => {
    for (const heard of ['음악 캐줘', '즐겨찾기 해제해 달래', '왜 노래를 건너뛰어?', '창 닫지 마라', '구독 좀 일시정지해줘', '근데 멈춰 라고 하면 진짜 멈추는 거야.', '소리 어', '이거 죄송해']) {
      expect(right(heard), heard).toBe(heard)
    }
    // "풀어" was heard, so "틀어" of another reading is not what was said.
    expect(asks(right('나 전체 화면 풀어.', ['확 전체 화면 틀어.']))).not.toEqual({ ask: 'fullscreen', on: true })
    expect(right('Close this app.', ['Close this tab.'], 'en')).toBe('Close this app.')
    expect(right("Don't close the tab.", ['Close the tab.'], 'en')).toBe("Don't close the tab.")
  })

  it('stays when two things to do are about as near', () => {
    const words = lexiconOf(['켜', '꺼'])
    const near = nearly('소리 커줘', words)
    expect(near.map(({ text }) => text).sort()).toEqual(['소리 꺼줘', '소리 켜줘'])
    expect(nearestMeant(near, (text) => text)).toBeUndefined()
    expect(nearestMeant(near, (text) => (text.includes('꺼') ? text : undefined))).toBe('소리 꺼줘')
    // A lower reading that then sounds this unlike its words is not taken either.
    expect(nearestMeant([{ text: '창 닫아', off: 1.2 }], (text) => text)).toBe('창 닫아')
    expect(nearestMeant([{ text: '창 닫아', off: 1.3 }], (text) => text)).toBeUndefined()
  })

  it('asks for a name on the screen only with what the recognizer read, not with all that sounds like it', () => {
    const named = vi.fn((_words: string) => false)
    heardRight('뉴스 데 눌러', ['뉴스 대 눌러'], { known, named })
    const asked = new Set(named.mock.calls.map(([words]) => words))
    expect(asked).toContain('뉴스 대 눌러')
    for (const words of asked) expect(['뉴스 데 눌러', '뉴스 대 눌러']).toContain(words)
  })

  it('is put right by itself among parts that were heard well', () => {
    expect(right('다운로드 들어가서 날짜 손으로 정렬해줘.')).toBe('다운로드 들어가서 날짜 순으로 정렬해줘')
    expect(everydayAsks(right('소리 줄이고 새 책 하나 열어 줘'))).toMatchObject([{ ask: 'volume' }, { ask: 'new-tab' }])
    // The part that was heard well keeps its words.
    expect(right('맨 위로 가고 창타다')).toBe('맨 위로 가고 창닫아')
  })
})

describe('what is heard as another word again and again', () => {
  it('is that word where the sentence then says something', () => {
    for (const [heard, language, ask] of [
      ['Sword by newest.', 'en', { ask: 'sort', by: 'newest' }],
      ['Stroll up a bit.', 'en', { ask: 'scroll', direction: 'up' }],
      ['Close this tap.', 'en', { ask: 'close-tab' }],
      ['もうちょいした。', 'ja', { ask: 'scroll', direction: 'down' }],
      ['10,000上に戻って', 'ja', { ask: 'to-top' }],
      ['1000秒まで戻って。', 'ja', { ask: 'to-top' }],
      ['翻回上一页', 'zh', { ask: 'back' }]
    ] as const) {
      expect(asks(heard), heard).toBeUndefined()
      expect(asks(right(heard, [], language)), `${heard} → ${right(heard, [], language)}`).toMatchObject(ask)
    }
    for (const said of ['The sword by the door is old.', 'Stroll along the river.', 'He stored it by accident.']) expect(right(said, [], 'en'), said).toBe(said)
  })
})

// TASK-100: beside small words and with a reason behind it no sentence sounds like what was heard, so nothing was put right there.
describe('what was misheard beside small words', () => {
  it('is put right without them', () => {
    for (const [heard, language, ask] of [
      ['음 그냥 1.5 배속으로 들어줄래.', 'ko', { ask: 'speed', to: 1.5 }],
      ['이름 순으로 정렬 좀 해줘음 그래 그렇게.', 'ko', { ask: 'sort', by: 'name' }],
      ['Hey, can you do one. 5 speed? I\'m in a hurry.', 'en', { ask: 'speed', to: 1.5 }],
      ['按价格从低到高排一下巴贵的太多了。', 'zh', { ask: 'sort', by: 'price-low' }],
      ['自放大一点 ，我老花眼看不清。', 'zh', { ask: 'zoom', by: 1 }],
      ['A先暂停一下好不好 ？', 'zh', { ask: 'pause' }],
      ['別途ごめん。一時停止してもらっていい。', 'ja', { ask: 'pause' }]
    ] as const) expect([heard, asks(right(heard, [], language))]).toMatchObject([heard, ask])
  })

  it('and what was told stays behind it', () => {
    expect(right('按价格从低到高排一下巴贵的太多了。', [], 'zh')).toBe('按价格从低到高排一下吧贵的太多了。')
    expect(right('음 그냥 1.5 배속으로 들어줄래 너무 느려', [], 'ko')).toMatch(/틀어줄래 너무 느려$/)
  })

  it('but words that make sense are left as they are', () => {
    for (const [said, language] of [['自行车放大图', 'zh'], ['A股今天怎么样', 'zh'], ['別途料金はかかりますか', 'ja'], ['one. 5 people came', 'en'], ['엄마 오늘 늦는대 어떡하지', 'ko'], ['음 그래 그렇게', 'ko']] as const) expect(right(said, [], language)).toBe(said)
  })
})

describe('the name of an app or a site that was misheard', () => {
  it('is the one that sounds like it, where something is opened', () => {
    for (const [heard, app, ...others] of [
      ['매일 켜줘', 'Mail'],
      ['피그만 띄워줘.', 'https://www.figma.com'],
      ['그레이브 좀 열어줄래?', 'Brave Browser'],
      ['케이스타임 띄워줘.', 'FaceTime'],
      ['채치PT 좀 열어줄래?', 'https://chatgpt.com'],
      ['그럼 비워줘.', 'Google Chrome', '크롱 띄워줘', '크럼 비워줘.', '그럼 띄워줘.'],
      ['나무 위키 히어로', 'https://namu.wiki'],
      ['리마인더 키어과', 'Reminders']
    ] as const) {
      expect(opens(heard) && known(heard), heard).toBeFalsy()
      expect(opened(heard, [...others]), heard).toBe(app)
    }
  })

  it('is no other one than was said, nor anything where nothing is opened', () => {
    for (const heard of ['블로그 들어가', '가이드 열어 줘', '티비 켜 줘', '집에 들어가자', '집에 가자', '시동 켜 줘', '네이버 페이 열어 줘', '네이버 세일 들어가 줘', '구글 어스 열어 줘', '구글 피드 열어 줘', '창문 좀 열어 줄래', '회의록 열어 줘', '다음 웹툰 들어가 줘']) {
      expect(opened(heard), heard).toBeUndefined()
    }
  })

  it('may be spelt with the names of its letters', () => {
    expect(lettersSaid('채치PT 열어')).toBe('채치피티 열어')
    expect(lettersSaid('VS 코드 켜 줘')).toBe('브이에스 코드 켜 줘')
    for (const said of ['Slack 열어 줘', 'YouTube 켜 줘', 'open ABC']) expect(lettersSaid(said), said).toBe(said)
    expect(knownTarget('VS 코드')).toBe('Visual Studio Code')
  })
})

describe('Hindi in Latin letters', () => {
  it('sounds alike in both', () => {
    for (const [latin, hindi] of [['doosra', 'दूसरा'], ['awaaz', 'आवाज़'], ['kholo', 'खोलो'], ['neeche', 'नीचे']] as const) {
      expect(soundOfLatin(latin).replaceAll('a', ''), latin).toBe(soundOfHindi(hindi).replaceAll('a', ''))
    }
  })

  it('is read as it would have been written', () => {
    for (const heard of ['Doosra wala chalao', 'awaaz thodi kam karo', 'full screen kar do', 'neeche Jaao aur Agla page Kholo']) {
      const meant = right(heard, [], 'hi')
      expect(meant, heard).toMatch(/[\u0900-\u097f]/)
      expect(everydayAsks(meant), meant).toBeDefined()
    }
    expect(asks(right('awaaz thodi kam karo', [], 'hi'))).toMatchObject({ ask: 'volume', by: -1 })
    // What it is done with stays as it was heard; only the deed and the joints are in the letters of the rules.
    expect(deedsInHindi('Arijit Singh ke gaane search karo')).toBe('Arijit Singh ke gaane सर्च करो')
    expect(deedsInHindi('YouTube pe Arijit Singh ke gaane chala do')).toBe('YouTube पर Arijit Singh ke gaane चलाओ')
    expect(deedsInHindi('purane gaane search karke pahela wala chala do')).toBe('purane gaane सर्च करके pahela wala chala do')
    expect(opens(deedsInHindi('YouTube Kholo'))).toBe('https://www.youtube.com')
    expect(deedsInHindi('अरिजीत के गाने search karo')).toBe('अरिजीत के गाने सर्च करो')
    expect(heardRight('Arijit Singh ke gaane search karo', [], { known: (words) => searchedFor(words) !== undefined, language: 'hi' })).toBe('Arijit Singh ke gaane सर्च करो')
    // TASK-100: with the small words, and what is told behind it, that no rule has.
    expect(asks(right('arey yaar das second aage jaao bahut lamba hai', [], 'hi'))).toEqual({ ask: 'seek', seconds: 10 })
    expect(asks(right('das second piche Jaao vo scene Miss ho Gaya.', [], 'hi'))).toEqual({ ask: 'seek', seconds: -10 })
    expect(asks(right('nava note Banao abhi kuch yaad rakhna Hai.', [], 'hi'))).toEqual({ ask: 'new' })
    expect(['accha agla gaana chalao bhai', 'arey yaar full screen karo bachcha so raha hai'].map((said) => asks(right(said, [], 'hi')))).toEqual([{ ask: 'next' }, { ask: 'fullscreen', on: true }])
    // "Write: tomorrow at five …" is not "like", and what no rule knows stays in the letters it came in.
    for (const told of ['Likho kal Shaam panch baje Dr ke paas jaana Hai.', 'Sasti wale pehle kar do fir Doosre number wala', 'arey mummy abhi mat band karo mei Dekh raha Hoo.', 'main ghar ja raha hoon', 'usne kaha ki video accha hai']) expect(right(told, [], 'hi')).toBe(told)
    // Only where Hindi is listened for, and never what says nothing.
    expect(right('awaaz thodi kam karo', [], 'en')).toBe('awaaz thodi kam karo')
    expect(right('mujhe bhookh lagi hai yaar', [], 'hi')).toBe('mujhe bhookh lagi hai yaar')
  })
})

describe('the engine', () => {
  const engine = (settings: Record<string, unknown> = {}): Orchestrator => {
    const desk = livingDesk('chrome-youtube-video', 'ko', {})
    return new Orchestrator({
      platform: desk.platform as never,
      frames: desk.frames as never,
      getProvider: () => undefined,
      settings: () => ({ ...DEFAULT_SETTINGS, localCommands: true, excludedApps: [], ...settings }),
      emit: () => undefined,
      now: desk.now,
      sleep: desk.sleep
    } as never)
  }

  it('puts it right between requests; at work it only looks for a stop', () => {
    const idle = engine()
    expect(idle.heardRight('창타다', [], 'ko')).toBe('창닫아')
    // Once for the pause and once more for the end of the sentence: thought about once.
    expect(idle.heardRight('창타다', [], 'ko')).toBe('창닫아')
    expect(idle.heardRight('창타다', ['창 닫아'], 'ko')).toBe('창 닫아')
    const busy = engine()
    vi.spyOn(busy, 'working', 'get').mockReturnValue(true)
    expect(busy.heardRight('창타다', ['창 닫아'], 'ko')).toBe('창타다')
    expect(busy.heardRight('그만에', ['그만해', '창 닫아'], 'ko')).toBe('그만해')
  })

  it('knows an app by what is installed, and takes nothing it does not know for one', () => {
    const here = engine()
    const { platform } = (here as unknown as { deps: { platform: Record<string, unknown> } }).deps
    platform.installedApps = () => [{ name: 'Freeform', aliases: ['프리폼'] }]
    platform.hasApp = (name: string) => name === 'Freeform'
    platform.appCalled = (name: string) => (name === '프리폼' ? 'Freeform' : undefined)
    expect(here.heardRight('프리홈 열어줘', [], 'ko')).toBe('프리폼 열어줘')
    // "D-Top" could be an app that nobody knows; no app here has that name.
    expect(parseLocalCommand('DTop 실행해줘')?.actions).toEqual([{ type: 'open-app', app: 'DTop' }])
    expect(here.heardRight('DTop 실행해줘', ['깃헙 실행해줘'], 'ko')).toBe('깃헙 실행해줘')
    platform.hasApp = (name: string) => name === 'Freeform' || name === 'DTop'
    expect(here.heardRight('DTop 실행해줘.', ['깃헙 실행해줘'], 'ko')).toBe('DTop 실행해줘.')
    expect(here.heardRight('프리폼 열어줘', ['피그마 열어줘'], 'ko')).toBe('프리폼 열어줘')
  })

  it('leaves dictation alone, and every word where commands without the brain are off', async () => {
    expect(engine({ localCommands: false }).heardRight('창타다', ['창 닫아'], 'ko')).toBe('창타다')
    const writes = engine()
    await writes.startSession()
    await writes.sendText('받아쓰기 시작')
    expect(writes.inDictation).toBe(true)
    expect(writes.heardRight('창타다', ['창 닫아'], 'ko')).toBe('창타다')
  })
})
