import { describe, expect, it } from 'vitest'
import { everydayAsks } from '../../src/main/core/everyday-said'
import { withoutHungOn } from '../../src/main/core/hung-on'
import { parseLocalCommand } from '../../src/main/core/local-commands'
import { searchedFor } from '../../src/main/core/own-search'
import { pageFirst, pageOn } from '../../src/main/core/page-first'
import { playsThat } from '../../src/main/core/said-parts'

// TASK-97: how soon, how kindly and whether one may ask changes nothing about what is asked.
const CONTEXT = { frontApp: 'Google Chrome', title: 'x - Chrome', platform: 'darwin' as const, now: 0, elements: [] }
const opens = (words: string): string | undefined => {
  const [action] = parseLocalCommand(words, CONTEXT)?.actions ?? []
  return action?.type === 'open-app' ? action.app : undefined
}
const YOUTUBE = 'https://www.youtube.com'

describe('what is only hung onto a request', () => {
  it.each([
    ['유튜브 열어 줘 빨리', '유튜브 빨리 열어 줘', '지금 바로 유튜브 열어 줘', '유튜브 열어 달라고', '유튜브 열어 주면 좋겠어', '유튜브 열어 줘 고마워', '미안한데 유튜브 좀 열어 줄래 지금'],
    ['open youtube for me please', 'can you go ahead and open youtube for me', "let's open youtube", "I'd like to open youtube", 'I want you to open youtube right now', 'would you mind opening youtube', 'just open youtube already'],
    ['YouTube開いて早く', 'YouTubeを今すぐ開いて', 'YouTube開いてくれる？', '早くYouTube開いて', 'YouTubeを開いてほしいんだけど', 'YouTube開いてお願い'],
    ['快打开YouTube', '帮我打开一下YouTube', '打开YouTube谢谢', '麻烦你现在打开YouTube', '能不能帮我打开YouTube'],
    ['जल्दी से यूट्यूब खोलो', 'यूट्यूब खोलो जल्दी', 'यूट्यूब खोल दो प्लीज़', 'ज़रा यूट्यूब खोलना', 'क्या तुम यूट्यूब खोल सकते हो']
  ])('says nothing about what to open (%s, …)', (...said) => {
    expect(said.map(opens)).toEqual(said.map(() => YOUTUBE))
  })

  it.each([
    ['소리 줄여 줘 얼른', '고마워 소리 줄여 줘', '소리 줄여 달라니까', 'would you mind turning it down', 'can you quickly turn it down for me', '今すぐ音量下げて', '能不能帮我把声音调小一点', '赶紧把声音调小', 'आवाज़ कम करो जल्दी', 'क्या तुम आवाज़ कम कर सकते हो']
  ])('nor about what to do here (%s, …)', (...said) => {
    expect(said.map((one) => everydayAsks(one)?.map(({ ask }) => ask))).toEqual(said.map(() => ['volume']))
  })

  it('is no part of an app\'s name', () => {
    expect(['open Planner now', 'open Planner real quick please', 'open Planner for me', 'open Quick Notes'].map(opens)).toEqual(['Planner', 'Planner', 'Planner', 'Quick Notes'])
  })

  it('nor about what to look for or to play', () => {
    expect(['재즈 검색해 줘 빨리', '재즈 검색해 달라고'].map((one) => searchedFor(one)?.words)).toEqual(['재즈', '재즈'])
    expect(['틀어 줘 빨리', 'play it for me', 'just play it now', '재생해 달라고'].map(playsThat)).toEqual([true, true, true, true])
    const jazz = `${YOUTUBE}/results?search_query=${encodeURIComponent('재즈')}`
    expect([pageFirst('유튜브에서 재즈 틀어 줘 빨리', CONTEXT)?.action.app, pageOn(YOUTUBE, '재즈 틀어 줘 얼른', CONTEXT)?.action.app]).toEqual([jazz, jazz])
    expect(pageFirst('play some jazz on youtube for me please', CONTEXT)?.first).toBe('jazz')
    expect(pageOn(YOUTUBE, 'play some jazz for me', CONTEXT)?.first).toBe('jazz')
  })

  it('nor does the word it goes on with, said behind a pause', () => {
    const google = (words: string): string => `https://www.google.com/search?q=${encodeURIComponent(words)}`
    expect(['그리고 재즈 검색해 줘', '그런 다음에 재즈 검색해 줘', 'and then search for jazz', 'それからジャズを検索して', '然后搜索爵士钢琴'].map(opens)).toEqual(['재즈', '재즈', 'jazz', 'ジャズ', '爵士钢琴'].map(google))
    expect(['그 다음에 소리 줄여 줘', 'and then turn it down', '次に音量下げて', '再把声音调小', 'और फिर आवाज़ कम करो'].map((one) => everydayAsks(one)?.map(({ ask }) => ask))).toEqual(Array(5).fill(['volume']))
    // In a page's own search box as well.
    expect(['그리고 재즈 검색해 줘', 'and then search for jazz', '然后搜索爵士钢琴'].map((one) => searchedFor(one)?.words)).toEqual(['재즈', 'jazz', '爵士钢琴'])
    // A book of that name, and the next one of a list.
    expect(opens('그리고 아무도 없었다 검색해 줘')).toBe(google('그리고 아무도 없었다'))
    expect(everydayAsks('그 다음 영상')).toEqual([{ ask: 'next' }])
  })

  it('but stays where the words need it', () => {
    // Known as they are: the last word is the song's, the text's, the command's.
    expect(searchedFor('빨리 걷기 운동 검색해 줘')?.words).toBe('빨리 걷기 운동')
    expect(pageFirst('유튜브에서 지금 이 순간 틀어 줘', CONTEXT)?.first).toBe('지금 이 순간')
    expect(pageFirst('play apocalypse now on youtube', CONTEXT)?.first).toBe('apocalypse now')
    expect(parseLocalCommand('type thanks', CONTEXT)?.actions).toEqual([{ type: 'type', text: 'thanks' }])
    expect(everydayAsks('빨리 감아 줘')).toEqual([{ ask: 'seek', seconds: 10 }])
    // Something on the screen, for want of a name.
    expect(opens('サウンドのとこ開いて')).toBeUndefined()
  })

  // TASK-100: what one says to get going, to think, or about what was just done.
  it.each([
    ['Korean', ['음 소리 줄여 줘', '어 저기 소리 좀 줄여 줘', '오케이 그럼 소리 줄여 줘', '좋아 이제 소리 줄여 줘', '아 근데 소리 좀 줄여 줘', '그냥 소리 줄여 줘', '소리 음 줄여 줘', '소리 좀 어 줄여 줘', '줄여 줘 소리', '소리 줄여 줘 응', '그 소리 줄여 줘', '일단 소리 줄여 줘 고마워']],
    ['English', ['um turn it down', 'okay so turn it down', 'alright, turn it down', 'ugh turn it down', 'dude turn it down', 'great, turn it down', 'hey can you turn it down', 'turn it uh down', 'turn it down bro', 'turn it down, cheers', 'go ahead and turn it down now']],
    ['Japanese', ['えっと音量下げて', 'あの、音量下げて', 'じゃあ音量下げて', 'ねえ音量下げて', '音量下げてね', '音量下げてよー', '音量下げてくんない', 'とりあえず音量下げて']],
    ['Chinese', ['嗯把声音调小', '那把声音调小', '好的把声音调小', '诶把声音调小', '把声音调小吧', '把声音调小谢啦', '把声音调小哎', '麻烦把声音调小']],
    ['Hindi', ['अरे आवाज़ कम करो', 'अच्छा आवाज़ कम करो', 'यार आवाज़ कम करो', 'आवाज़ कम करो भई', 'आवाज़ कम करो बस', 'ठीक है आवाज़ कम करो']]
  ])('nor do the words one begins or ends with in %s', (_, said) => {
    expect(said.map((one) => [one, everydayAsks(one)?.map(({ ask }) => ask)])).toEqual(said.map((one) => [one, ['volume']]))
  })

  it('and they are kept where they are a part of what is asked', () => {
    expect(everydayAsks('네 번째 거 눌러 줘')).toEqual([{ ask: 'item', at: 4, of: 'any' }])
    expect(withoutHungOn('오 분 뒤로 가 줘')).toBeUndefined()
    expect(everydayAsks('next video')).toEqual([{ ask: 'next' }])
    // Pressed once more, and not once.
    expect(['click again', 'press it again'].map((one) => withoutHungOn(one))).toEqual([undefined, undefined])
    expect(['快进10秒', '先生'].map((one) => withoutHungOn(one))).toEqual([undefined, undefined])
    // Only what stands before it, or only what stands behind.
    expect([withoutHungOn('um turn it down please', 'before'), withoutHungOn('um turn it down please', 'behind')]).toEqual(['turn it down please', 'um turn it down'])
  })

  it('and nothing comes of words that are nothing else, or of a request no rule knows', () => {
    for (const said of ['빨리', '고마워', 'please', 'thank you', 'would you mind', 'お願い', '快点', 'जल्दी', '지금 뭐 하고 있어', '이거 지금 결제해 줘', "I'd like to order a pizza", 'let me think', '现在付款', 'खाना'])
      expect([said, parseLocalCommand(said, CONTEXT), everydayAsks(said)]).toEqual([said, null, undefined])
    expect([withoutHungOn('유튜브 열어 줘'), withoutHungOn('빨리'), withoutHungOn('')]).toEqual([undefined, undefined, undefined])
  })
})
