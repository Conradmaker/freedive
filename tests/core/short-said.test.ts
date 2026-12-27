import { describe, expect, it } from 'vitest'
import { bothSay, isTalk, joinsDeeds, numberOf, placeSaid, sceneSaid } from '../../src/main/core/short-said'

// TASK-92: the model that comes with the Mac says in a few words what is asked for, and nothing happens unless the person's
// own words name the same thing. The left column is what was said, the middle what that model answered (recorded 2026-12-26).
describe('what the model on this Mac and the person both say', () => {
  it.each([
    ['손에 밀가루 묻어서 그러는데 이거 잠깐만 세워줘', 'Stop video', [{ ask: 'pause' }]],
    ['음악 잠깐 꺼 봐 전화 왔어', 'Mute', [{ ask: 'pause' }]],
    ['소리 좀 키워 줄래? 잘 안 들려', 'Turn up the volume', [{ ask: 'volume', by: 2 }]],
    ['볼륨 좀 낮춰 주겠니 시끄럽구나', 'Lower the volume', [{ ask: 'volume', by: -2 }]],
    ['글씨 좀 크게 해 줘 눈이 침침하다', 'Make the text bigger', [{ ask: 'zoom', by: 2 }]],
    ['글자 키우고 천천히 아래로 내려 줘', 'Increase text size and scroll down', [{ ask: 'zoom', by: 2 }, { ask: 'scroll', direction: 'down', amount: 3 }]],
    ['리뷰 많은 걸로 먼저 보여줄래', 'Show me the most reviewed products', [{ ask: 'sort', by: 'reviews' }]],
    ['이전 노래 다시 듣고 싶어', 'Play previous song', [{ ask: 'previous' }]],
    ['이 기사 즐겨찾기 해 놔', 'Add to favorites', [{ ask: 'bookmark' }]],
    ['저장하고 터미널 열어 줘', 'Save the file and open the terminal', [{ ask: 'save' }, { ask: 'terminal' }]],
    ['별표 해 둬', 'Mark as important', [{ ask: 'flag' }]],
    ['mark it as unread for now', 'Mark as unread', [{ ask: 'mark-unread' }]],
    ['ちょっと中身だけプレビューして', 'Preview the file', [{ ask: 'quick-look' }]],
    ['DMの一覧開いて', 'Open the direct messages list', [{ ask: 'direct-messages' }]],
    ['歌词给我显示出来', 'Show lyrics', [{ ask: 'lyrics', on: true }]],
    ['把侧边栏收起来', 'Show side menu.', [{ ask: 'sidebar' }]],
    ['看看电池那一页', 'Show the battery page', [{ ask: 'pane', name: 'battery' }]],
    ["where's the sound output thing, open it", 'Open Sound Settings', [{ ask: 'pane', name: 'sound' }]]
  ])('%s', (said, short, asked) => expect(bothSay(short, said)).toEqual(asked))

  it.each([
    // It always finds something to do, also when somebody only talks.
    ['아까 볼륨 너무 커서 깜짝 놀랐잖아', 'Turn down the volume'],
    ['엄마 티비 소리 좀 줄여줘', 'Turn down the volume'],
    ['그 영상 멈추지 말고 그냥 둬', 'Pause the video'],
    ['소리 끄는 버튼이 어디 갔지 원래 여기 있었는데', 'Mute'],
    ['다음에 하자 피곤하다', 'Next'],
    ['창문 좀 닫아줄래', 'Close the window'],
    ['왜 자막이 안 나와?', 'Turn on subtitles'],
    ['what does the captions button do', 'Turn on captions'],
    ["don't close the tab", 'Close the tab'],
    ['누가 이거 저장했어', 'Save the file'],
    // Its words alone, or the person's alone, are not enough.
    ['와 저 고양이 봐라', 'Play the video'],
    ['소리 좀 키워줘', 'nothing'],
    ['소리 좀 키워줘', 'Open the settings'],
    // Neither is a guess at how far or which way.
    ['와 저 소리 봐라', 'Turn up the volume'],
    // Of two things said, two have to be there.
    ['grab the link to this and then close the tab', 'Close the tab'],
    ['play some Fleetwood Mac but shuffle it', 'Shuffle the music'],
    // Words to write or send are for the brain.
    ['고맙다고 답장해줘', 'Reply'],
    ['장바구니에 담아줘', 'Open the cart'],
    // A name of its own in the command: it is about that one, and which one it is takes a look.
    ['민수가 보낸 메일 보관해줘', 'Archive the email from Minsu'],
    ['구독 좀 일시정지해줘', 'Pause the subscription']
  ])('%s, though it says "%s": nothing', (said, short) => expect(bothSay(short, said)).toBeUndefined())

  it('takes how much, which one and which way from the person, never from the model', () => {
    expect(bothSay('Set the volume to 50%', '볼륨 삼십 퍼센트로 맞춰')).toEqual([{ ask: 'volume-to', percent: 30 }])
    expect(bothSay('Turn up the volume', '소리 좀 많이 줄여봐')).toEqual([{ ask: 'volume', by: -5 }])
    expect(bothSay('Play the first video', '세 번째 영상 틀어')).toBeUndefined()
    expect(bothSay('Play the third video', '세 번째 영상 틀어')).toEqual([{ ask: 'item', at: 3, of: 'video' }])
    expect(bothSay('Speed up the video', '일 점 오 배속으로 돌려')).toEqual([{ ask: 'speed', to: 1.5 }])
    expect(bothSay("screen's too dim brighten it up", "screen's too dim brighten it up")).toEqual([{ ask: 'brightness', by: 2 }])
  })
})

describe('the words of the person', () => {
  it('says numbers as they are spoken', () => {
    for (const [said, value] of [['120', 120], ['백이십', 120], ['일 점 오', 1.5], ['八十五', 85], ['twenty', 20], ['스무', 20], ['पंद्रह', 15]] as const) expect([said, numberOf(said)]).toEqual([said, value])
    expect(numberOf('사과')).toBeNaN()
  })
  it('names one place in a list, or none', () => {
    for (const [said, place] of [['세 번째 거 틀어', 3], ['맨 마지막 거', -1], ['2番目の動画', 2], ['点第三个', 3], ['play the second one', 2], ['दूसरा वाला', 2]] as const) expect([said, placeSaid(said)]).toEqual([said, place])
    expect(placeSaid('첫 번째랑 세 번째 비교해줘')).toBeUndefined()
    expect(placeSaid('이거 틀어줘')).toBeUndefined()
  })
  it('tells a reason from a second request', () => {
    for (const said of ['시끄러워서 그런데 소리 줄여줘', '순서 뒤죽박죽으로 섞어줘', '깨알 같아서 안 보여 키워줘']) expect([said, joinsDeeds(said)]).toEqual([said, false])
    for (const said of ['내려가서 첫 번째 거 눌러줘', '소리 줄이고 자막 켜줘', '止めてメール開いて', 'pause this and pull up slack', '先暂停然后打开邮件', 'इसे बंद करो और मेल खोलो']) expect([said, joinsDeeds(said)]).toEqual([said, true])
  })
  it('hears when nobody asks for anything', () => {
    for (const said of ['그거 내가 볼게', '엄마 이거 봐봐', '어제 그 노래 껐대', '이 노래 뭐야?', 'why is it so loud']) expect([said, isTalk(said)]).toEqual([said, true])
    for (const said of ['소리 좀 크게', '이거 좀 멈춰봐', 'turn it up']) expect([said, isTalk(said)]).toEqual([said, false])
  })
})

it('tells the model what is on the screen without any of its words', () => {
  expect(sceneSaid({ isBrowser: true, frontApp: 'Google Chrome', title: 'My bank account - Chrome' })).toBe('a web page')
  expect(sceneSaid({ isBrowser: true, frontApp: 'Google Chrome', title: 'Big Buck Bunny - YouTube - Chrome' })).toBe('a YouTube video is playing')
  expect(sceneSaid({ isBrowser: true, frontApp: 'Google Chrome', title: '요리 - YouTube 검색' })).toBe('a list of YouTube videos')
  expect(sceneSaid({ frontApp: '메모', title: '비밀' })).toBe('a note they are writing')
  expect(sceneSaid({ frontApp: 'Figma' })).toBe('the app Figma')
  expect(sceneSaid({})).toBe('the desktop')
})
