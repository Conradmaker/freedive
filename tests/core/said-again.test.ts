import { describe, expect, it } from 'vitest'
import type { Everyday } from '../../src/main/core/everyday-asks'
import { followUp, repaired, takenBack, type LastDone } from '../../src/main/core/said-again'

// TASK-94: "아니 세 번째", "더", "원래대로" say what they mean only by what was done last. The person's words are put back together
// with that and read by the same rules as any request; what is no such thing stays with the brain, in the words it was said in.

const AT = 1_000_000
const after = (last: Partial<LastDone>, said: string, ms = 3000) => followUp(said, { at: AT, said: '', ...last }, AT + ms)
const softer = { asked: { ask: 'volume', by: -2 } as Everyday, volume: 50 }
const second = { asked: { ask: 'item', at: 2, of: 'any' } as Everyday, left: true }
const jazz = { said: '유튜브에서 재즈 피아노 틀어 줘', query: '재즈 피아노', left: true, asked: { ask: 'item', at: 1, of: 'any' } as Everyday }
const ten = { asked: { ask: 'seek', seconds: 10 } as Everyday }
const faster = { asked: { ask: 'speed', to: 1.5 } as Everyday }
const captions = { asked: { ask: 'captions', on: true } as Everyday }
const cheap = { asked: { ask: 'sort', by: 'price-low' } as Everyday, left: true }
const chrome = { said: '크롬 열어 줘', opened: true, appBefore: 'Notes' }
const share = { said: '공유 눌러 줘', left: true, names: ['공유', '설정', '자막(c)', '댓글 128', '재생목록에 저장'] }

describe('said right after something was done', () => {
  it.each<[string, Partial<LastDone>, string, unknown]>([
    ['the same again', softer, '더', { asked: { ask: 'volume', by: -2 } }],
    ['a little more', softer, '조금만 더', { asked: { ask: 'volume', by: -1 } }],
    ['the other way', softer, '아니 더 크게', { asked: { ask: 'volume', by: 2 } }],
    ['too far', softer, '너무 줄였어', { asked: { ask: 'volume', by: 1 } }],
    ['a number', softer, '아니 30으로', { asked: { ask: 'volume-to', percent: 30 } }],
    ['in English', softer, 'a bit more', { asked: { ask: 'volume', by: -1 } }],
    ['in English, the other way', softer, 'no, louder', { asked: { ask: 'volume', by: 2 } }],
    ['in Japanese', softer, 'いや大きく', { asked: { ask: 'volume', by: 2 } }],
    ['in Chinese', softer, '再小一点', { asked: { ask: 'volume', by: -1 } }],
    ['in Hindi', softer, 'थोड़ा और', { asked: { ask: 'volume', by: -1 } }],
    ['by so much', { asked: { ask: 'volume-to', percent: 40 } }, '한 오 정도 줄여줘', { asked: { ask: 'volume-to', percent: 35 } }],
    ['another of the list', second, '아니 세 번째', { back: true, said: '3번째 거 눌러 줘' }],
    ['another, without a no', second, '세 번째 말이야', { back: true, said: '3번째 거 눌러 줘' }],
    ['the one beside it', second, 'no, the one below', { back: true, said: 'open the 3rd one' }],
    ['the last of the list, no song before', second, 'not that one, the last one', { back: true, said: 'open the bottom one' }],
    ['another, in Chinese', second, '不对，第三个', { back: true, said: '打开第3个' }],
    ['another name', jazz, '아니 보사노바로', { said: '유튜브에서 보사노바 틀어 줘' }],
    ['another name, in English', { ...jazz, said: 'play some jazz on youtube', query: 'some jazz' }, 'no, bossa nova', { said: 'play bossa nova on youtube' }],
    ['another of what was found', jazz, '아니 두 번째 거', { back: true, said: '2번째 거 눌러 줘' }],
    ['another app', chrome, '아니 사파리', { said: '사파리 열어 줘' }],
    // Ten are gone already: thirty in all is twenty more, and ten back from where it was is twenty back.
    ['another time', ten, '아니 30초', { asked: { ask: 'seek', seconds: 20 } }],
    ['the other way in time', ten, '아니 뒤로', { asked: { ask: 'seek', seconds: -20 } }],
    ['another speed', faster, '아니 두 배로', { asked: { ask: 'speed', to: 2 } }],
    ['another order', cheap, '아니 인기순', { asked: { ask: 'sort', by: 'popular' } }],
    ['another tab', { asked: { ask: 'tab', at: 2 } }, 'no, the third', { asked: { ask: 'tab', at: 3 } }],
    ['with why, between commas', softer, '아니, 너무 작아서, 더 크게', { asked: { ask: 'volume', by: 2 } }],
    ['the file was named wrong', { asked: { ask: 'rename' }, said: '이 파일 이름 회의록으로 바꿔', query: '회의록' }, '아 그거 회의록 2로', { said: '이 파일 이름 회의록 2으로 바꿔' }],
    ['more of the same name', jazz, '아니 재즈 피아노 연주곡', { said: '유튜브에서 재즈 피아노 연주곡 틀어 줘' }],
    ['another control, by all of its name', share, '아니 설정', { back: true, said: '설정 눌러 줘' }],
    ['another control, without its count and its key', share, '아니 댓글', { back: true, said: '댓글 눌러 줘' }],
    ['another control, to be pressed', share, '아니 자막 눌러 줘', { back: true, said: '자막 눌러 줘' }],
    ['another control, in English', { ...share, said: 'press share', names: ['Share', 'Settings', 'Comments (12)'] }, 'no, settings', { back: true, said: 'click settings' }],
    ['politely', captions, 'cancel that would you', { asked: { ask: 'captions', on: false } }],
    ['politely, with a please', captions, 'put it back could you please', { asked: { ask: 'captions', on: false } }]
  ])('%s', (_, last, said, comesTo) => expect(after(last, said)).toEqual(comesTo))

  it.each<[string, Partial<LastDone>, string, unknown]>([
    ['the sound, as loud as it was', softer, '원래대로 해 줘', { asked: { ask: 'volume-to', percent: 50 } }],
    ['the sound, before the first of several', { ...softer, volumeAtFirst: 80 }, '원래대로 해 줘', { asked: { ask: 'volume-to', percent: 80 } }],
    ['the sound of a player that tells no number', { asked: { ask: 'volume', by: -2 }, inAll: -4 }, '원래대로 해 줘', { asked: { ask: 'volume', by: 4 } }],
    ['only the last step of that', { asked: { ask: 'volume', by: -2 }, inAll: -4 }, '취소', { asked: { ask: 'volume', by: 2 } }],
    ['only the last of several', { ...softer, volumeAtFirst: 80 }, '취소', { asked: { ask: 'volume-to', percent: 50 } }],
    ['the page', second, '취소', { back: true }],
    ['the speed', faster, 'back to normal', { asked: { ask: 'speed', to: 1 } }],
    ['the speed, to the one before it', { asked: { ask: 'speed', to: 2 }, speedBefore: 1.5 }, '취소', { asked: { ask: 'speed', to: 1.5 } }],
    ['no speed that it had already', { asked: { ask: 'speed', to: 1.5 }, speedBefore: 1.5 }, '취소', undefined],
    ['the speed, to how the video was', { asked: { ask: 'speed', to: 2 }, speedBefore: 1.5 }, '원래대로', { asked: { ask: 'speed', to: 1 } }],
    ['captions', captions, 'turn them back off', { asked: { ask: 'captions', on: false } }],
    ['a pause', { asked: { ask: 'pause' } }, 'actually keep playing', { asked: { ask: 'play' } }],
    ['a closed tab', { asked: { ask: 'close-tab' } }, 'wait no bring it back', { asked: { ask: 'reopen-tab' } }],
    ['the app it covered', chrome, '다시 돌려놔', { said: 'open Notes' }],
    ['the archive', { asked: { ask: 'archive' }, said: '把这封邮件归档' }, '别归档，还给我放回收件箱', { asked: { ask: 'undo' } }],
    ['a command of the menu', { said: '이 메모 고정해', menu: ['파일', '메모 고정'] }, '고정 풀어, 원래대로', { undoes: ['파일', '메모 고정'] }],
    ['the song before', { asked: { ask: 'next' } }, '아니 그 전 곡으로 돌아가', { asked: { ask: 'previous' } }]
  ])('taken back: %s', (_, last, said, comesTo) => expect(after(last, said)).toEqual(comesTo))

  it.each<[Partial<LastDone>, string]>([
    [softer, '오늘 저녁 뭐 먹지'],
    [softer, '왜 이렇게 작아'],
    [captions, 'what time is it in Tokyo'],
    [chrome, '메일 확인해 줘'],
    [second, '근데 이 폴더 용량 얼마나 돼?'],
    [{ asked: { ask: 'folder', name: 'downloads' }, opened: true }, "ugh, never mind, I'm just tired"]
  ])('no such thing: %o %s', (last, said) => {
    const found = after(last, said)
    // What was said stays as it is, at most without the "no" in front of it.
    expect(found === undefined || ('said' in found && !('back' in found) && said.includes(found.said!))).toBe(true)
  })

  it('counts for a minute to put right, for two to take back', () => {
    expect(after(softer, '더', 59_000)).toBeDefined()
    expect(after(softer, '더', 61_000)).toBeUndefined()
    expect(after(softer, '원래대로', 119_000)).toBeDefined()
    expect(after(softer, '원래대로', 121_000)).toBeUndefined()
    // "하지 마" is about what was done this moment, or about nothing.
    expect(after(softer, 'never mind', 5000)).toBeDefined()
    expect(after(softer, 'never mind', 20_000)).toBeUndefined()
  })
  it('what has no way back is not taken back', () => {
    expect(takenBack({ at: AT, said: '이 링크 복사해', asked: { ask: 'copy-link' } })).toBeUndefined()
    expect(takenBack({ at: AT, said: '이거 저장해', asked: { ask: 'save' } })).toBeUndefined()
  })
})

describe('put right in the same breath', () => {
  /** What the rules here know, and what is looked for in it. */
  const way = (said: string): string | boolean => {
    const name = /^(?:유튜브에서 )?(.+?) (?:검색해|틀어) 줘$|^(?:search for|play) (.+)$|^(.+)を検索して$|^搜索(.+)$/.exec(said)
    return name ? (name[1] ?? name[2] ?? name[3] ?? name[4])! : /(?:번째|번) (?:거|영상)|番目|^open the \w+ one$|폴더 열어/.test(said)
  }
  it.each<[string, unknown]>([
    ['볼륨 올려 아니 내려', { asked: { ask: 'volume', by: -2 } }],
    ['음량 올려 아니 내려, 너무 시끄러워', { asked: { ask: 'volume', by: -2 } }],
    ['turn the sound up, no wait, down', { asked: { ask: 'volume', by: -2 } }],
    // Only a breath, and a number for a number.
    ['볼륨 이십으로 맞춰 아 삼십으로', { asked: { ask: 'volume-to', percent: 30 } }],
    ['scroll down no up', { asked: expect.objectContaining({ ask: 'scroll', direction: 'up' }) }],
    ['10초 앞으로 아니 뒤로', { asked: { ask: 'seek', seconds: -10 } }],
    ['go back 10 seconds i mean 30', { asked: { ask: 'seek', seconds: -30 } }],
    ['두 번째 영상 열어 아 아니 세 번째 거', { asked: { ask: 'item', at: 3, of: 'video' } }],
    ['open the second, no, the third', { asked: { ask: 'item', at: 3, of: 'any' } }],
    ['打开第二个，不对，第三个', { asked: { ask: 'item', at: 3, of: 'any' } }],
    ['गाना बंद करो, नहीं नहीं, बस वॉल्यूम कम करो', { asked: { ask: 'volume', by: -2 } }],
    ['두 번째 아니 세 번째 거 열어 줘', { said: '세 번째 거 열어 줘' }],
    ['유튜브에서 재즈 피아노 아니 보사노바 틀어 줘', { said: '유튜브에서 보사노바 틀어 줘' }],
    ['유튜브에서 아이유 틀어 줘 아니 뉴진스', { said: '유튜브에서 뉴진스 틀어 줘' }],
    ['search for cats, no, dogs', { said: 'search for dogs' }],
    ['搜索猫，不对，搜索狗', { said: '搜索狗' }]
  ])('%s', (said, comesTo) => expect(repaired(said, way)).toEqual(comesTo))
  it.each(['play no woman no cry', '이거 왜 아니 근데 왜 안 돼', '사랑이 아니 라고 말하지 마 틀어 줘', '这不是我要的', 'what does no mean', '소리 키워 아 아니다 됐어', '새 탭 열어 아니 닫아'])('is no repair the rules know: %s', (said) => expect(repaired(said, way)).toBeUndefined())
})

describe('whether it is about the last one at all (TASK-99)', () => {
  const full = { asked: { ask: 'fullscreen', on: true } as Everyday }
  const bigger = { asked: { ask: 'zoom', by: 2 } as Everyday }
  const lower = { asked: { ask: 'scroll', direction: 'down', amount: 3 } as Everyday }
  const tab = { asked: { ask: 'previous-tab' } as Everyday }
  const next = { asked: { ask: 'next' } as Everyday }

  it.each<[string, Partial<LastDone>, string]>([
    ['the sound is not the captions', captions, 'Turn it down a bit'],
    ['nor the whole screen', full, 'Turn it down a bit'],
    ['nor turned up with them', captions, 'turn it up'],
    ['nor turned up with what has no on and off', { asked: { ask: 'theater' } }, 'turn it up'],
    ['too loud, said after something else', captions, '너무 시끄러워'],
    ['too loud, after the speed', faster, 'too loud'],
    ['too loud and what to do about it, after the speed', faster, '너무 시끄러 좀만 줄여'],
    ['too bright, after the sound', softer, '너무 밝아'],
    ['too fast, after the sound', { asked: { ask: 'volume', by: 2 } }, 'too fast'],
    ['the size, after the sound', softer, '다시 원래 크기로'],
    ['a song before is no tab before', tab, 'play the previous song'],
    ['the same in Korean', tab, '이전 노래 틀어 줘']
  ])('%s', (_, last, said) => expect(after(last, said)).toBeUndefined())

  it.each<[string, Partial<LastDone>, string, unknown]>([
    ['the size, after the whole screen', full, '다시 원래 크기로', { asked: { ask: 'fullscreen', on: false } }],
    ['the size, after the zoom', bigger, '다시 원래 크기로', { asked: { ask: 'zoom', by: -2 } }],
    ['asked politely', captions, 'Could you turn it off', { asked: { ask: 'captions', on: false } }],
    ['asked politely at the end', softer, 'a bit more, would you', { asked: { ask: 'volume', by: -1 } }],
    ['too big can be the sound', { asked: { ask: 'volume', by: 2 } }, '너무 커', { asked: { ask: 'volume', by: -1 } }],
    ['too fast', faster, '너무 빨라', { asked: { ask: 'slower' } }],
    ['the song before', next, 'go back to the previous song', { asked: { ask: 'previous' } }],
    ['a bit back, after a scroll', lower, 'go back a bit', { asked: { ask: 'scroll', direction: 'up', amount: 1 } }],
    ['a bit back, after a skip', ten, '조금만 뒤로', { asked: { ask: 'seek', seconds: -5 } }]
  ])('%s', (_, last, said, comesTo) => expect(after(last, said)).toEqual(comesTo))
})

describe('another one by its name (TASK-99)', () => {
  const cook = { said: '김치볶음밥 틀어 줘', query: '김치볶음밥', left: true, names: ['집에서 만드는 김치볶음밥 8분 12초', '고양이 목욕시키는 법 5분 40초'] }
  const rice = { said: 'play the fried rice one', query: 'fried rice', left: true, names: ['Homemade fried rice', 'How to bathe a cat'] }
  it('is one of those that stood there, or something to look for in its place', () => {
    expect([after(cook, '아니 고양이 거'), after(rice, 'no, the cat one')]).toEqual([{ back: true, said: '고양이 거 틀어 줘' }, { back: true, said: 'play the cat one' }])
    expect([after(cook, '아니 재즈'), after(rice, 'no, jazz')]).toEqual([{ said: '재즈 틀어 줘' }, { said: 'play jazz' }])
    // A site is where, not what.
    expect([after(cook, '아니 넷플릭스'), after(jazz, '아니 넷플릭스')]).toEqual([{ said: '넷플릭스' }, { said: '넷플릭스' }])
    // What stands there may be called like a remark.
    expect(after({ said: '뉴스 눌러 줘', left: true, names: ['뉴스', '소리', '화면', '쇼핑'] }, '아니 소리만')).toEqual({ said: '소리만' })
    expect(after({ said: '뉴스 눌러 줘', left: true, names: ['뉴스', '소리', '화면', '쇼핑'] }, '아니 쇼핑')).toEqual({ back: true, said: '쇼핑 눌러 줘' })
  })
  it('but how, which or where is no name, nor is a remark', () => {
    for (const said of ['아니 천천히', '아니 짧은 거', '아니 물 좀', '아니 그냥 놔둬', '아니 새 탭으로', '아니 유튜브 뮤직에서', 'No, in a new tab', '아니 근데', '아니 잠깐만', 'No wait', '아니 그거 말고']) {
      const about = after(jazz, said)
      // As it was said, or nothing: never put in the place of what was looked for.
      expect([said, about && 'said' in about && /틀어|유튜브에서 재즈/.test(about.said ?? '')]).toEqual([said, about && 'said' in about ? false : undefined])
    }
  })
})
