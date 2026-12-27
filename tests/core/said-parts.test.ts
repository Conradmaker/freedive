import { describe, expect, it } from 'vitest'
import { calledThere, cutsOf, firstWillDo, isAbout, isRemark, onlyWhy, piecesOf, playsThat, putRight, sharesWord, showsThat, toldBehind, withoutRemarks } from '../../src/main/core/said-parts'

// TASK-93: where a request of several parts can be cut. Whether a cut is right shows by its first part being known how to do;
// here only that the right one is among them, and that nothing that is one thing is cut in the middle of a meaning.

describe('a request said in parts', () => {
  it.each([
    ['고양이 영상 검색해서 첫 번째 거 틀어 줘', '고양이 영상 검색해 | 첫 번째 거 틀어 줘'],
    ['리뷰 많은 순으로 바꾸고 맨 위에 거 열어', '리뷰 많은 순으로 바꿔 | 맨 위에 거 열어'],
    ['무선 마우스 검색한 다음에 낮은 가격순으로 정렬해 줘', '무선 마우스 검색해 | 낮은 가격순으로 정렬해 줘'],
    ['소리 줄여줘 그리고 자막 켜 줘', '소리 줄여줘 | 자막 켜 줘'],
    ['주소 복사해가지고 메모에 붙여 줘', '주소 복사해 | 메모에 붙여 줘'],
    ['맨 위로 갔다가 링크 복사해 줘', '맨 위로 가 | 링크 복사해 줘'],
    ['search for lofi and play the first one', 'search for lofi | play the first one'],
    ['pause this open a new tab', 'pause this | open a new tab'],
    ['猫の動画を検索して一番上の流して', '猫の動画を検索して | 一番上の流して'],
    ['搜一下蓝牙耳机，然后按销量排序', '搜一下蓝牙耳机 | 按销量排序'],
    ['पुराने गाने सर्च करके पहला वाला चला दो', 'पुराने गाने सर्च करो | पहला वाला चला दो']
  ])('%s', (said, parts) => {
    expect(piecesOf(said).join(' | ')).toBe(parts)
  })

  it.each([
    '보고 싶은 영화 있어',
    '자막 켜고 싶어',
    'salt and pepper',
    'rock and roll radio',
    '검색하고 있어',
    '유튜브에서 아이유 틀어 줘',
    '바로 이거라고 적어 줘',
    '메모장 좀 켜줘 봐',
    '소리 좀 줄이고 있어 봐'
  ])('%s is one thing', (said) => expect(cutsOf(said)).toEqual([]))

  it.each([
    // How it is to be shown stands inside: the thing first, then that (TASK-99).
    ['첫 번째 영상 전체 화면으로 틀어 줘', '첫 번째 영상 틀어 줘 | 전체 화면으로 해 줘'],
    ['김치볶음밥 1.5배속으로 틀어 줘', '김치볶음밥 틀어 줘 | 1.5배속으로 해 줘'],
    ['Play the second one full screen', 'Play the second one | full screen']
  ])('%s: what, and how', (said, parts) => expect(cutsOf(said).map(({ head, rest }) => `${head} | ${rest}`)).toContain(parts))
  it('and how alone is one thing', () => {
    for (const said of ['전체 화면으로 틀어 줘', '전체 화면으로 해 줘', '1.5배속으로 틀어 줘']) expect([said, cutsOf(said)]).toEqual([said, []])
  })

  it('a part that takes the one before it back is not a part', () => {
    expect(cutsOf('search for mugs, not the plastic ones')).toEqual([])
    expect(cutsOf('搜一下杯子，不要塑料的')).toEqual([])
  })

  it('what is said around it goes, what it is about stays', () => {
    expect(withoutRemarks('소리 좀 줄여줘 전화 왔어')).toBe('소리 좀 줄여줘')
    expect(withoutRemarks('밝기 좀 낮춰 눈 아프다')).toBe('밝기 좀 낮춰')
    expect(withoutRemarks("bookmark this then close it I'll read it on the train")).toBe('bookmark this then close it')
    expect(withoutRemarks('고양이가 우는 영상 찾아 줘')).toBe('고양이가 우는 영상 찾아 줘')
    expect(withoutRemarks('아까 보던 거 있잖아 그거 열어 줘')).toBe('아까 보던 거 있잖아 그거 열어 줘')
  })

  it('a reason told first or last goes too, however it is told', () => {
    for (const [said, asked] of [
      ['시끄러워서 그런데 소리 좀 줄여 줘', '소리 좀 줄여 줘'],
      ['안 들려서 그러는데 소리 키워 줘', '소리 키워 줘'],
      ['소리 좀 줄여 줘 시끄러워서 그래', '소리 좀 줄여 줘'],
      ['it is too loud, turn it down', 'turn it down'],
      ["it's too loud, turn it down", 'turn it down'],
      ['turn it down, it is too loud', 'turn it down'],
      ['10秒戻して聞き逃した', '10秒戻して'],
      ['太吵了，小声一点', '小声一点'],
      ['बहुत शोर है, आवाज़ कम करो', 'आवाज़ कम करो']
    ] as const) expect(withoutRemarks(said), said).toBe(asked)
  })

  it('and is known to ask for nothing by itself', () => {
    for (const said of ['시끄러워서 그런데', '안 들려서 그러는데', '전화 왔어', 'it is too loud,', '太吵了，', 'बहुत शोर है,']) expect(isRemark(said), said).toBe(true)
    for (const said of ['소리 줄이고', '유튜브 열고', 'turn it down', 'open youtube', '音楽を止めて', '打开油管，', 'आवाज़ कम करो']) expect(isRemark(said), said).toBe(false)
  })

  it('knows when somebody put it right', () => {
    for (const said of ['두 번째 아니 세 번째 거 틀어 줘', '소리 키워 아 됐어', 'open the second no wait the third', '打开第二个不对第三个']) expect(putRight(said), said).toBe(true)
    for (const said of ['두 번째 거 틀고 소리 키워 줘', 'open notes and make a new one', '北京天气怎么样']) expect(putRight(said), said).toBe(false)
  })
})

// TASK-100
describe('what is told beside a request', () => {
  it('is no correction', () => {
    for (const said of ['방금 한 거 되돌려 줘 잘못 눌렀다', '아 맞다 소리 줄여 줘', 'actually, turn it down', "turn it up there's no sound", 'pause it no rush', 'この曲飛ばして今日の気分じゃないや', 'आवाज़ बढ़ाओ सुनाई नहीं दे रहा']) expect([said, putRight(said)]).toEqual([said, false])
    for (const said of ['두 번째 거 잘못 세 번째 거', '소리 줄여 줘 맞다 말고 키워 줘', 'turn it down no actually turn it up', '一番目いや二番目']) expect([said, putRight(said)]).toEqual([said, true])
  })

  it('is taken off before it as well', () => {
    for (const [said, asked] of [
      ['ugh this guy is so annoying just mute him', 'mute him'], ['这个不太行，下一个吧', '下一个吧'], ['这首不喜欢切下一首', '切下一首'], ['这段太长了快进十秒', '快进十秒']
    ] as const) expect([said, withoutRemarks(said)]).toEqual([said, asked])
  })

  it('goes with what is left for the brain', () => {
    expect(toldBehind('노트북 열고 리뷰 요약해 줘 시간이 없어서 그래', '노트북 열고 리뷰 요약해 줘')).toBe(' 시간이 없어서 그래')
    expect(toldBehind('소리 줄여 줘', '소리 줄여 줘')).toBe('')
    expect(toldBehind('소리 줄여 줘', '자막 켜 줘')).toBe('')
  })

  it('may come a breath later, and is no request then either', () => {
    for (const [asked, why] of [
      ['소리 좀 줄여 줘', '너무 시끄러워'], ['10초 뒤로 가 줘.', '방금 못 들었어.'], ['글씨 좀 키워 줘', '눈이 침침해서'], ['turn it down please', 'the baby is sleeping'], ['Skip ahead ten seconds.', 'This part’s so slow.'],
      ['10秒進めて', 'ちょっと長いから'], ['快进十秒吧', '这段太长了'], ['आवाज़ कम करो', 'बहुत शोर है'], ['make it a bit smaller so I can see more', 'my eyes are tired']
    ]) expect([asked, why, onlyWhy(asked!, why!)]).toEqual([asked, why, true])
  })

  it('but a request, a wish, a question and a change of mind are never passed over', () => {
    for (const [asked, more] of [
      ['소리 좀 줄여 줘', '진짜?'], ['音を小さくして', 'ほんとに？'], ['소리 좀 줄여 줘', '더 줄여 줘'], ['소리 좀 줄여 줘', '아니 키워 줘'], ['소리 좀 줄여 줘', '아니다 됐어'], ['다음 곡 틀어 줘', '이전 노래 다시 듣고 싶어'], ['자막 켜 줘', '말이 너무 빠른데 좀 느리게 안 되나'], ['새 탭 열어 줘', '웹툰이나 볼란다'],
      ['영상 멈춰 줘', '오늘 비 온대 안 온대'], ['글씨 키워 줘', '이거 이름 바꿀 거야'], ['make it a bit smaller so I can see more', 'can you zoom out a little'], ['skip ahead a bit, please', 'theater mode please'], ['theater mode please', 'run it at double speed'],
      ['turn it down', "the print's tiny can you blow it up a bit"], ['音を小さくして', 'さっきのとこ十秒戻してもっかい見たい'], ['字幕をつけて', 'ダークモードにしてくんない'], ['把声音调小一点', '今天天气怎么样啊'], ['आवाज़ कम करो', 'पहला नहीं'], ['Pause it.', 'Is it raining?']
    ]) expect([asked, more, onlyWhy(asked!, more!)]).toEqual([asked, more, false])
  })
})

describe('what follows a search', () => {
  it('plays or shows what was found', () => {
    for (const said of ['틀어 줘', '하나 틀어줘', '재생해 줘', 'play it', '流して', '播放', 'चला दो']) expect(playsThat(said), said).toBe(true)
    for (const said of ['두 번째 거 틀어 줘', 'play the longest one', '다음 곡 틀어 줘']) expect(playsThat(said), said).toBe(false)
    for (const said of ['보여 줘', '좀 보여줘', 'show me', '見せて']) expect(showsThat(said), said).toBe(true)
    expect(showsThat('제일 싼 거 보여 줘')).toBe(false)
  })
  it('the first one does only when nothing was said about which', () => {
    for (const words of ['아이유 노래', '고양이 영상', 'lofi hip hop']) expect(firstWillDo(words), words).toBe(true)
    for (const words of ['20분짜리 요가', '제일 긴 영상', '최신 뉴스', 'latest iu song', '10 minute yoga']) expect(firstWillDo(words), words).toBe(false)
  })
  it('and it has to be about it', () => {
    expect(sharesWord('아이유 노래', '[MV] 아이유(IU) - 좋은 날 5분 12초')).toBe(true)
    expect(sharesWord('아이유 노래', '무선 청소기 광고 15초')).toBe(false)
    expect(sharesWord('lofi beats', 'City lights from above 12 minutes')).toBe(false)
  })
  it('a name in other letters is what most of the titles found for it have in common', () => {
    const titles = ['Arctic Monkeys - 505 (lyrics) 4분 14초', 'The Chainsmokers & Coldplay - Something Just Like This 4분 7초', 'Coldplay - Yellow (Official Video) 4분 33초', 'Coldplay - The Scientist (Official 4K Video) 4분 27초', '𝗖𝗼𝗹𝗱𝗽𝗹𝗮𝘆 노래 모음 58분']
    const called = calledThere('콜드플레이', titles)
    expect(called).toEqual(['coldplay'])
    expect(titles.filter((title) => isAbout('콜드플레이', title, called))).toEqual([titles[1], titles[2], titles[3], titles[4]])
    // Nothing in common, or only what any title has: no name.
    expect(calledThere('콜드플레이', titles.slice(0, 3))).toEqual([])
    expect(calledThere('한스 짐머', ['F1 (Official Audio)', 'Time (Official Audio)', 'Dune (Official Video)'])).toEqual([])
    // Nor is how long it runs, or a word as short as "of".
    expect(calledThere('콜드플레이', ['Yellow 4 minutes, 33 seconds', 'Paradise 4 minutes, 20 seconds', 'Fix You 4 minutes, 55 seconds'])).toEqual([])
    expect(calledThere('콜드플레이', ['Head of Fish', 'Out of Time', 'Sky of Stars'])).toEqual([])
    // In the letters that were said, a word is there or it is not.
    expect(calledThere('lofi beats', ['City lights', 'City nights', 'City rain'])).toEqual([])
    expect(isAbout('lofi beats', 'City lights from above 12 minutes')).toBe(false)
    expect(isAbout('jazz piano', '𝗝𝗮𝘇𝘇 𝗣𝗶𝗮𝗻𝗼 3 hours')).toBe(true)
  })
})
