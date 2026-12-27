import { describe, expect, it } from 'vitest'
import { everydayAsk } from '../../src/main/core/everyday-asks'
import { everydayAsks, everydayPlain, everydaySaid, needsStateNow, type EverydayContext } from '../../src/main/core/everyday-said'
import { knownTarget, searchUrl } from '../../src/main/core/known-names'
import { endsEarly, parseLocalCommand } from '../../src/main/core/local-commands'
import { assessAction } from '../../src/main/core/risk'
import type { Action } from '../../src/shared/actions'

// TASK-92: what is said all day is done where it is said, without a brain. The names are the ones YouTube's player gave its
// buttons in Chrome in five languages (read 2026-12-26), so a player is told by the key in the name and not by one language.
const PLAYER = {
  ko: { play: '재생(k)', pause: '일시중지(k)', mute: '음소거(m)', unmute: '음소거 해제(m)', held: '음소거 키보드 단축키 m', theater: '영화관 모드(t)', full: '전체 화면(f)', leave: '전체화면 종료(f)', none: '자막 사용 불가', captions: '자막(c)', time: '0 분 1 초/10 분 34 초', like: '다른 사용자 111,101명과 함께 이 동영상에 좋아요 표시', dislike: '동영상에 싫어요 표시' },
  en: { play: 'Play (k)', pause: 'Pause (k)', mute: 'Mute (m)', unmute: 'Unmute (m)', held: 'Mute keyboard shortcut m', theater: 'Theater mode (t)', full: 'Full screen (f)', leave: 'Exit full screen (f)', none: 'Subtitles/closed captions unavailable', captions: 'Subtitles/closed captions (c)', time: '0 Minutes 1 Seconds of 10 Minutes 34 Seconds', like: 'like this video along with 111,101 other people', dislike: 'Dislike this video' },
  ja: { play: '再生（k）', pause: '一時停止（k）', mute: 'ミュート（消音）（m）', unmute: 'ミュート解除（m）', held: 'ミュート（消音） キーボード ショートカット m', theater: 'シアター モード（t）', full: '全画面（f）', leave: '全画面表示を終了（f）', none: '字幕を利用できません', captions: '字幕（c）', time: '0 分 1 秒 / 10 分 34 秒', like: '他 111,101 人もこの動画を高く評価しました', dislike: 'この動画を低く評価する' },
  zh: { play: '播放 (k)', pause: '暂停 (k)', mute: '静音 (m)', unmute: '取消静音 (m)', held: '静音 键盘快捷键 m', theater: '影院模式 (t)', full: '全屏 (f)', leave: '退出全屏 (f)', none: '无法显示字幕', captions: '字幕 (c)', time: '0 分钟 1 秒/10 分钟 34 秒', like: '与另外 111,101 人一起顶此视频', dislike: '不喜欢此视频' },
  hi: { play: 'चलाएं (k)', pause: 'ठहरें (k)', mute: 'म्यूट करें (m)', unmute: 'अनम्यूट करें (m)', held: 'म्यूट करें कीबोर्ड शॉर्टकट m', theater: 'थिएटर मोड (t)', full: 'फ़ुल स्क्रीन (f)', leave: 'फ़ुल स्क्रीन से बाहर निकलें (f)', none: 'सबटाइटल उपलब्ध नहीं हैं', captions: 'सबटाइटल (c)', time: '10 मिनट 34 सेकंड में से 0 मिनट 1 सेकंड', like: 'इस वीडियो को पसंद करें. इसे 1,11,101 और लोगों ने पसंद किया है', dislike: 'यह वीडियो नापसंद करें' }
} as const
type Lang = keyof typeof PLAYER

const one = (role: string, label: string, x: number, y: number, on?: boolean) => ({ role, label, x, y, ...(on === undefined ? {} : { on }) })
interface Shown {
  plays?: boolean
  silent?: boolean
  held?: boolean
  full?: boolean
  captions?: boolean
  liked?: boolean
}
const youtube = (lang: Lang, shown: Shown = {}, more: Partial<EverydayContext> = {}): EverydayContext => {
  const { plays = true, silent = false, held = false, full = false, captions, liked = false } = shown
  const p = PLAYER[lang]
  return {
    platform: 'darwin',
    frontApp: 'Google Chrome',
    isBrowser: true,
    title: 'Big Buck Bunny 60fps 4K - Official Blender Foundation Short Film - YouTube - Chrome',
    typing: false,
    sound: null,
    elements: [
      one('Button', lang === 'ko' ? '재생' : 'More actions', 351, 338),
      one('CheckBox', captions === undefined ? p.none : p.captions, 551, 664, captions ?? true),
      one('Button', p.theater, 626, 664),
      one('Button', full ? p.leave : p.full, 663, 664),
      one('Button', plays ? p.pause : p.play, 38, 664),
      one('Button', held ? p.held : silent ? p.unmute : p.mute, 78, 664),
      one('CheckBox', p.like, 502, 788, liked),
      one('CheckBox', p.dislike, 561, 788, false),
      one('Button', p.time, 142, 664)
    ],
    ...more
  }
}
const keys = (said: string, context: EverydayContext): string | null => {
  const command = everydaySaid(said, context)
  return command ? command.actions.map((action) => (action.type === 'key' ? action.keys.join('+') : action.type === 'click' ? `click ${action.label}` : action.type === 'done' ? `done ${action.summary}` : action.type === 'scroll' ? `scroll ${action.direction}` : action.type)).join(' ') : null
}

describe("what is said all day, over YouTube's player", () => {
  const said: Record<Lang, Record<string, string>> = {
    ko: { pause: '잠깐만 멈춰봐', play: '다시 재생해줘', seek: '10초 앞으로', back: '30초 뒤로 가줘', full: '전체 화면으로 해줘', leave: '전체화면 풀어', mute: '음소거', louder: '소리 좀 키워', next: '다음 영상', captions: '자막 켜줘' },
    en: { pause: 'pause it for a sec', play: 'play', seek: 'skip ahead ten seconds', back: 'go back like thirty seconds', full: 'make it full screen', leave: 'exit full screen', mute: 'mute it', louder: 'turn it up a bit', next: 'next video', captions: 'turn on captions' },
    ja: { pause: 'ちょっと止めて', play: '再生して', seek: '10秒進めて', back: '30秒戻して', full: '全画面にして', leave: '全画面解除して', mute: 'ミュートして', louder: '音量上げて', next: '次の動画', captions: '字幕つけて' },
    zh: { pause: '暂停一下', play: '继续播放', seek: '快进10秒', back: '后退30秒', full: '全屏', leave: '退出全屏', mute: '静音', louder: '声音大一点', next: '下一个视频', captions: '打开字幕' },
    hi: { pause: 'वीडियो रोको', play: 'चलाओ', seek: '10 सेकंड आगे करो', back: '30 सेकंड पीछे करो', full: 'फुल स्क्रीन करो', leave: 'फुल स्क्रीन हटाओ', mute: 'म्यूट करो', louder: 'आवाज़ बढ़ाओ', next: 'अगला वीडियो', captions: 'सबटाइटल चालू करो' }
  }
  for (const lang of Object.keys(PLAYER) as Lang[]) {
    it(`presses the player's own keys in ${lang}`, () => {
      const words = said[lang]
      expect(keys(words['pause']!, youtube(lang))).toBe('k')
      expect(keys(words['play']!, youtube(lang, { plays: false }))).toBe('k')
      expect(keys(words['seek']!, youtube(lang))).toBe('l')
      expect(keys(words['back']!, youtube(lang))).toBe('j j j')
      expect(keys(words['full']!, youtube(lang))).toBe('f')
      expect(keys(words['leave']!, youtube(lang, { full: true }))).toBe('escape')
      expect(keys(words['mute']!, youtube(lang))).toBe('m')
      expect(keys(words['next']!, youtube(lang))).toBe('shift+n')
      expect(keys(words['captions']!, youtube(lang, { captions: false }))).toBe('c')
    })
    it(`presses nothing in ${lang} when it is already so`, () => {
      const words = said[lang]
      for (const [what, shown] of [['pause', { plays: false }], ['play', { plays: true }], ['full', { full: true }], ['mute', { silent: true }], ['captions', { captions: true }], ['captions', {}]] as const) {
        const command = everydaySaid(words[what]!, youtube(lang, shown))
        expect([what, command?.actions.map((action) => action.type)]).toEqual([what, ['done']])
      }
    })
    it(`turns the sound up with the player's own button in ${lang} when the speakers have no volume`, () => {
      for (const shown of [{}, { silent: true }, { held: true }]) {
        const command = everydaySaid(said[lang]['louder']!, youtube(lang, shown))
        expect(command?.focus).toMatch(/m[)）]?$/)
        expect(new Set(command?.actions.map((action) => (action.type === 'key' ? action.keys.join('+') : '')))).toEqual(new Set(['up']))
      }
    })
    it(`likes, never dislikes, in ${lang}`, () => {
      const like = { ko: '좋아요 눌러줘', en: 'like this video', ja: '高評価して', zh: '点个赞', hi: 'लाइक करो' }[lang]
      expect(keys(like, youtube(lang))).toBe(`click ${PLAYER[lang].like}`)
      expect(everydaySaid(like, youtube(lang, { liked: true }))?.actions[0]?.type).toBe('done')
    })
  }

  it('goes to a place in the video by its tenths, then in tens and fives', () => {
    // 3:20 of 10:34: a tenth is 63.4 s, so "3" is 190.2 s and one step of 10 s is left.
    expect(keys('3분 20초로 가', youtube('ko'))).toBe('3 l')
    expect(keys('skip to 3:20', youtube('en'))).toBe('3 l')
    expect(keys('9분으로 가줘', youtube('hi'))).toBe('9 j j j')
    expect(keys('20분으로 가줘', youtube('ko'))).toBeNull()
  })

  it('takes the speed down to the slowest first, for the speed it has is written nowhere', () => {
    expect(keys('1.5배속으로', youtube('ko'))).toBe([...Array(7).fill('shift+,'), ...Array(5).fill('shift+.')].join(' '))
    expect(keys('원래 속도로', youtube('ko'))).toBe([...Array(7).fill('shift+,'), ...Array(3).fill('shift+.')].join(' '))
  })

  it('types no letter into a field that has the cursor', () => {
    const typing = youtube('ko', {}, { typing: true })
    expect(keys('전체 화면으로 해줘', typing)).toBe('click 전체 화면(f)')
    expect(keys('10초 앞으로', typing)).toBeNull()
    expect(keys('소리 좀 키워', typing)).toBeNull()
  })

  it('answers in the language of the request', () => {
    expect(everydaySaid('pause', youtube('ko', { plays: false }))?.actions).toEqual([{ type: 'done', summary: "It's already paused." }])
    expect(everydaySaid('멈춰', youtube('en', { plays: false }))?.actions).toEqual([{ type: 'done', summary: '이미 멈춰 있어요.' }])
  })
})

describe('the sound of the computer', () => {
  const editor: EverydayContext = { platform: 'darwin', frontApp: 'Code', isBrowser: false, title: 'main.ts', typing: true, elements: [], sound: { playing: true, volume: 40, muted: false } }
  it('goes by the speakers when they have a volume, whatever is in front', () => {
    expect(keys('소리 좀 줄여', editor)).toMatch(/^volume-down/)
    expect(keys('turn it way down', editor)).toMatch(/^volume-down:[3-9]/)
    expect(keys('볼륨 30으로', editor)).toBe('volume-to:30')
    expect(keys('음소거', editor)).toBe('mute')
    expect(keys('음소거 풀어', { ...editor, sound: { volume: 40, muted: true } })).toBe('unmute')
    expect(everydaySaid('음소거', { ...editor, sound: { volume: 40, muted: true } })?.actions[0]?.type).toBe('done')
  })
  it('pauses what plays elsewhere, and starts again only what it paused', () => {
    expect(keys('노래 꺼', editor)).toBe('pause')
    expect(keys('멈춰', editor)).toBe('pause')
    expect(keys('잠깐만', editor)).toBe('pause')
    expect(keys('재생', { ...editor, sound: { playing: false, paused: true } })).toBe('play')
    // Nothing plays and nothing was paused here: the key would start the Music app.
    expect(keys('재생', { ...editor, sound: { playing: false } })).toBeNull()
    expect(keys('멈춰', { ...editor, sound: { playing: false } })).toBeNull()
    expect(keys('다음 곡', editor)).toBe('next-track')
    expect(keys('취소', editor)).toBeNull()
  })
})

describe('where it means something else, or nothing sure', () => {
  const notes: EverydayContext = { platform: 'darwin', frontApp: '메모', isBrowser: false, title: '메모', typing: true, elements: [], sound: { playing: false, volume: 40, muted: false } }
  it('leaves longer sentences and other wishes to the brain', () => {
    for (const said of ['소리 좀 키워서 녹음해줘', '다음 주 회의 잡아줘', '재생목록 만들어줘', '정지 화면 캡처해줘', 'pause my subscription', 'next week works for me', 'play some jazz on spotify', 'mute the notifications from slack', 'go back to what we said about the budget', '저장된 비밀번호 보여줘', '画面を共有して', '下一步怎么做', 'आगे क्या करना है']) {
      expect([said, everydaySaid(said, youtube('ko')), everydaySaid(said, notes)]).toEqual([said, null, null])
    }
  })
  it('does nothing without knowing what is in front', () => {
    expect(everydaySaid('멈춰')).toBeNull()
    expect(everydaySaid('멈춰', { frontApp: null })).toBeNull()
  })
  it('knows which requests turn on what plays now', () => {
    expect(needsStateNow(everydayAsk('멈춰')!)).toBe(true)
    expect(needsStateNow(everydayAsk('새로고침')!)).toBe(false)
  })
})

describe('what is wanted bigger', () => {
  const page: EverydayContext = { platform: 'darwin', frontApp: 'Google Chrome', isBrowser: true, title: '하루신문 - Chrome', typing: false, elements: [], sound: null }
  const said = { ko: ['화면 좀 키워 줘', '크게 보여 줘', '화면 크게'], en: ['make it bigger', 'make the video bigger', 'bigger screen'], ja: ['画面を大きくして', '大きい画面で見せて'], zh: ['把画面调大', '放大画面'], hi: ['स्क्रीन बड़ी करो', 'वीडियो को बड़ा करो'] }
  for (const lang of Object.keys(said) as Lang[]) {
    it(`is the video, over the whole screen, in ${lang}, and elsewhere the page`, () => {
      for (const words of said[lang]) expect([words, keys(words, youtube(lang)), keys(words, page)]).toEqual([words, 'f', 'cmd+= cmd+='])
    })
  }
  it('is the text only where the text is named', () => {
    for (const words of ['글씨 키워 줘', 'make the text bigger']) expect([words, keys(words, youtube('ko'))?.includes('cmd+=')]).toEqual([words, true])
  })
})

describe('with a reason beside it', () => {
  it('is what is asked for without it', () => {
    for (const words of ['시끄러워서 그런데 소리 좀 줄여 줘', '소리 좀 줄여 줘 시끄러워', 'it is too loud, turn it down', "it's too loud, turn it down", 'too loud, turn it down', '太吵了，小声一点']) expect([words, everydayAsks(words)?.map(({ ask }) => ask)]).toEqual([words, ['volume']])
  })
  it('but nothing once it was taken back', () => {
    for (const words of ['소리 줄여 줘 아니다 됐어', 'turn it down, no wait, forget it']) expect([words, everydayAsks(words)]).toEqual([words, undefined])
  })
})

describe('what the recognizer showed to be missing (TASK-98)', () => {
  const asked = (words: string): unknown => everydayAsks(words)?.[0]
  it('is a rule now', () => {
    for (const [words, ask] of [
      ['이 영상 전체 화면으로', { ask: 'fullscreen', on: true }],
      ['맨 앞에 거 열어', { ask: 'item', at: 1 }],
      ['맨 뒤에 거 열어', { ask: 'item', at: -1 }],
      ['맨 위에 열어', { ask: 'item', at: 1 }],
      ['리뷰 많은 순위로 보여줘', { ask: 'sort', by: 'reviews' }],
      ['그 메일은 보관해 줘', { ask: 'archive' }],
      ['make a new folder here', { ask: 'new-folder' }],
      ['go to the 3rd tab', { ask: 'tab', at: 3 }],
      ['switch to the 1st tab', { ask: 'tab', at: 1 }],
      ['一番上に戻って', { ask: 'to-top' }],
      ['1番上に戻って', { ask: 'to-top' }]
    ] as const) expect([words, asked(words)]).toMatchObject([words, ask])
    expect(everydayAsks('전체 선택해서 복사하죠')).toEqual([{ ask: 'copy-all' }])
  })
  it('sorts in English, whatever it is called', () => {
    for (const [by, ...said] of [
      ['newest', 'sort by newest', 'sort them by date', 'show me the latest ones first', 'most recent first'],
      ['reviews', 'sort by most reviews', 'show me the most reviewed first'],
      ['rating', 'sort by rating', 'highest rated first'],
      ['name', 'sort the files by name', 'sort these alphabetically'],
      ['size', 'sort by size', 'biggest first']
    ]) for (const words of said) expect([words, asked(words)]).toMatchObject([words, { ask: 'sort', by }])
    const [low, high] = [asked('cheapest first'), asked('sort by price high to low')]
    expect([low, high]).toMatchObject([{ ask: 'sort' }, { ask: 'sort' }])
    expect(low).not.toEqual(high)
    for (const words of ['sort out my taxes', 'sort by the door', 'the newest one is mine']) expect([words, everydayAsks(words)]).toEqual([words, undefined])
  })
  it('knows Chinese as it is written by ear and in Taiwan', () => {
    for (const [words, same] of [['把他删掉', '把它删掉'], ['新建资料夹', '新建文件夹']] as const) {
      expect(asked(same), same).toBeDefined()
      expect([words, asked(words)]).toEqual([words, asked(same)])
    }
  })
  it('does nothing where the words are only spoken of, or are a call', () => {
    for (const words of ['멈춰 라고 하면 진짜 멈추는 거야', '전화해', '전화 걸어 줘']) expect([words, everydayAsks(words)]).toEqual([words, undefined])
  })
})

describe('opening something, in any tone', () => {
  const opens = (words: string, elements: Array<{ role: string; label: string; x: number; y: number }> = []): string | undefined => {
    const [action] = parseLocalCommand(words, { platform: 'darwin', frontApp: 'Google Chrome', elements })?.actions ?? []
    return action?.type === 'open-app' ? action.app : undefined
  }
  it('is one order', () => {
    for (const words of ['유튜브 열어라', '유튜브 켜라', '유튜브 켜 봐라', '유튜브 열어요', '유튜브 켜 주셈', '유튜브 좀 켜 주라']) expect([words, opens(words)]).toEqual([words, 'https://www.youtube.com'])
    expect(opens('크롬 켜 주셈')).toBe('Google Chrome')
  })
  it('goes into an app as well, unless it is called by a word of every day or something of that name is there', () => {
    expect(opens('엑셀 들어가 줘')).toBe('Microsoft Excel')
    expect(opens('엑셀 들어가 줘', [{ role: 'Link', label: '엑셀', x: 10, y: 10 }])).toBeUndefined()
    expect(opens('사진 들어가 줘')).toBeUndefined()
  })
  it('knows more sites by name, and where they are searched', () => {
    for (const [name, host] of [['무신사', 'musinsa.com'], ['벨로그', 'velog.io'], ['직방', 'zigbang.com'], ['etsy', 'etsy.com'], ['メルカリ', 'mercari.com'], ['淘宝', 'taobao.com']] as const) expect(knownTarget(name), name).toContain(host)
    expect(searchUrl('etsy', 'black rug')).toBe('https://www.etsy.com/search?q=black%20rug')
  })
})

describe('as an instant command', () => {
  it('ends the sentence early, except where more is often said', () => {
    const page = { platform: 'darwin', frontApp: 'Google Chrome', title: 'Naver', elements: [], sound: null } as const
    expect(endsEarly(parseLocalCommand('새로고침', page)!)).toBe(true)
    expect(endsEarly(parseLocalCommand('복사해', page)!)).toBe(false)
  })
  it('asks nothing of the approval rules but what they asked before', () => {
    const asks = (action: Action): string => assessAction(action).risk
    for (const context of [youtube('ko'), youtube('en', { plays: false })]) {
      for (const said of ['멈춰', '재생', '10초 앞으로', '1.5배속으로', '전체 화면으로 해줘', '음소거', '다음 영상', '3분 20초로 가']) {
        for (const action of everydaySaid(said, context)?.actions ?? []) expect([said, asks(action)]).toEqual([said, 'safe'])
      }
    }
  })
})

describe('said a little differently (TASK-99)', () => {
  const asks = (said: string): unknown => everydayAsks(said)
  it.each([
    ['조금만 뒤로', { ask: 'seek', seconds: -10 }], ['조금만 앞으로', { ask: 'seek', seconds: 10 }], ['go back a bit', { ask: 'seek', seconds: -10 }], ['ちょっと戻って', { ask: 'seek', seconds: -10 }],
    ['往后退一点', { ask: 'seek', seconds: -10 }], ['थोड़ा पीछे जाओ', { ask: 'seek', seconds: -10 }], ['뒤로 30초', { ask: 'seek', seconds: -30 }], ['forward 30 seconds', { ask: 'seek', seconds: 30 }],
    ['소리 제일 크게', { ask: 'volume-to', percent: 100 }], ['音を一番大きくして', { ask: 'volume-to', percent: 100 }], ['volume to the max', { ask: 'volume-to', percent: 100 }], ['half volume', { ask: 'volume-to', percent: 50 }], ['최대 볼륨으로', { ask: 'volume-to', percent: 100 }],
    ['소리 틀어 줘', { ask: 'mute', on: false }], ['make it 2x', { ask: 'speed', to: 2 }], ['slow it down to 0.75', { ask: 'speed', to: 0.75 }],
    ['play it full screen', { ask: 'fullscreen', on: true }], ['풀스크린으로 재생해 줘', { ask: 'fullscreen', on: true }]
  ])('%s', (said, want) => expect(asks(said)).toEqual([want]))

  it('the brightest there is, in five languages', () => {
    for (const said of ['화면 제일 밝게', '화면 밝기 100으로', 'brightness all the way up', 'brightness 100%', '画面を一番明るくして', '屏幕调到最亮', 'ब्राइटनेस फुल कर दो']) expect([said, (asks(said) as Array<{ ask: string; by?: number }> | undefined)?.[0]]).toEqual([said, { ask: 'brightness', by: 16 }])
  })

  it('back is the page before still, where nothing says how far', () => {
    for (const said of ['뒤로', '뒤로 가 줘', 'go back', '戻って', '返回', 'वापस जाओ']) expect([said, asks(said)]).toEqual([said, [{ ask: 'back' }]])
  })

  it('a folder is opened however its name is written', () => {
    for (const said of ['바탕화면 열어 줘', '바탕 화면 열어 줘', '바탕 화면 보여 줘']) expect([said, asks(said)]).toEqual([said, asks('바탕화면 열어 줘')])
    expect(asks('바탕 화면 열어 줘')).toEqual([expect.objectContaining({ ask: 'folder' })])
  })
})

// TASK-100
describe('said as people say it', () => {
  const first = (said: string): unknown => everydayAsks(said)?.[0]
  it('has more words for the same', () => {
    for (const [said, ask] of [
      ['기사 좀 아래로 내려 줘', { ask: 'scroll', direction: 'down' }], ['목록 위로 올려 줘', { ask: 'scroll', direction: 'up' }], ['안 읽은 메시지 있는 곳으로 가 줘', { ask: 'unreads' }], ['jump to the unread stuff', { ask: 'unreads' }],
      ['hey can you do 1.5 speed', { ask: 'speed', to: 1.5 }], ['just mute him', { ask: 'mute', on: true }], ['mute this guy', { ask: 'mute', on: true }], ['切下一首', { ask: 'next' }], ['往下翻一翻', { ask: 'scroll', direction: 'down' }],
      ['把音乐关了', { ask: 'pause' }], ['ज़रा रोको ना वीडियो', { ask: 'pause' }], ['ये गाना छोड़ो', { ask: 'next' }], ['दाम कम से ज़्यादा वाले क्रम में लगाओ', { ask: 'sort', by: 'price-low' }]
    ] as const) expect([said, first(said)]).toMatchObject([said, ask])
  })

  it('and is one step where it is only said more softly', () => {
    expect(['zoom in', 'um zoom in', 'can you zoom in please'].map(everydayAsks)).toEqual([1, 1, 1].map((by) => [{ ask: 'zoom', by }]))
  })

  it('what is said first or last on second thought changes nothing', () => {
    expect(['아 맞다 소리 줄여 줘', '맞다 소리 줄여 줘', 'actually, turn it down', 'turn it down actually'].map((said) => everydayAsks(said)?.[0]?.ask)).toEqual(['volume', 'volume', 'volume', 'volume'])
    expect(['소리 줄여 줘 아 맞다 말고 키워 줘', 'turn it down, no actually up'].map(everydayAsks)).toEqual([undefined, undefined])
  })

  it('and in a hurry is no faster video', () => {
    expect(['音を小さくして早く', '次の動画にして、早く'].map(everydayAsks)).toEqual([[{ ask: 'volume', by: -2 }], [{ ask: 'next' }]])
  })

  it('but how often, when and which side is no small word', () => {
    // Each of these was done once, or at once.
    for (const said of ['skip two songs', 'close two tabs', 'undo the last three', 'pause it in ten minutes', 'pause it after this song', 'the video on the left', '10분 뒤에 멈춰 줘']) expect([said, everydayAsks(said), everydayPlain(said)]).toEqual([said, undefined, undefined])
  })

  it('and how often is counted', () => {
    const times = (said: string): number | undefined => parseLocalCommand(said, { now: 0, platform: 'darwin', frontApp: 'Google Chrome', title: 'x - Chrome', isBrowser: true } as never)?.actions.length
    expect(['go back two pages', 'go back two steps', '다음 탭으로 두 번 가 줘', '往下滑两次', 'दो बार पीछे जाओ', 'undo three times'].map((said) => [said, times(said)])).toEqual([
      ['go back two pages', 2], ['go back two steps', 2], ['다음 탭으로 두 번 가 줘', 2], ['往下滑两次', 2], ['दो बार पीछे जाओ', 2], ['undo three times', 3]
    ])
    // The second of something is no "twice".
    expect(everydayAsks('두 번째 탭')).toEqual([{ ask: 'tab', at: 2 }])
  })
})

describe('an app that is called by its name (TASK-99)', () => {
  const at = { platform: 'darwin' as const, hasApp: (name: string) => /^(?:slack|슬랙|chrome|크롬|google chrome)$/i.test(name) }
  const opens = (said: string): unknown => parseLocalCommand(said, at)?.actions.map((action) => (action.type === 'open-app' ? action.app : action.type))
  it('is gone back to, shown and pulled up', () => {
    for (const said of ['슬랙으로 돌아가 줘', '슬랙 보여 줘', 'go back to Slack', 'show me Slack', 'pull up Slack', 'bring Slack up', 'Slackを見せて']) expect([said, opens(said)]).toEqual([said, ['Slack']])
    // A site is opened by it as well.
    expect(opens('pull up github')).toEqual([expect.stringMatching(/^https:\/\/github\.com/)])
    // "The amazon" may be anything.
    for (const said of ['show me the amazon', 'show me my github']) expect([said, opens(said)]).toEqual([said, undefined])
  })
  it('but not when the page itself has something called so', () => {
    const page = { elements: [{ role: 'AXLink', label: '슬랙', x: 10, y: 10, width: 80, height: 20 }] }
    expect(parseLocalCommand('슬랙 보여 줘', { ...at, ...page } as never)?.actions[0]).not.toEqual({ type: 'open-app', app: 'Slack' })
  })
  it('but not where no app is called so', () => {
    for (const said of ['처음으로 돌아가 줘', '댓글 보여 줘', 'show me the comments', 'go back to the beginning', 'bring up the menu']) expect([said, opens(said)]).toEqual([said, undefined])
  })
})
