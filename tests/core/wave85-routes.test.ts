import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import { isCostlyClick, newlyWritten, wordsChanged } from '../../src/main/core/done-check'
import { placeUrl, searchUrl } from '../../src/main/core/known-names'
import { pageFirst, placeAhead } from '../../src/main/core/page-first'
import { answeredService, playsNothing, titleOnService, titleToWatch, watchNote, watchSites } from '../../src/main/core/watching'

const mac = { now: 0, platform: 'darwin' as const, lastScroll: null }
const opens = (text: string): string | undefined => {
  const action = pageFirst(text, mac)?.action
  return action?.type === 'open-app' ? decodeURIComponent(action.app) : undefined
}

describe('direct routes (TASK-85)', () => {
  it('searches the blogs of Naver when blogs are asked for', () => {
    expect(decodeURIComponent(searchUrl('네이버', '진관사 블로그 후기')!)).toBe('https://search.naver.com/search.naver?ssc=tab.blog.all&query=진관사 후기')
    expect(decodeURIComponent(searchUrl('네이버', '진관사 후기')!)).not.toContain('ssc=')
    expect(decodeURIComponent(searchUrl('네이버 블로그', '제주 맛집')!)).toContain('ssc=tab.blog.all&query=제주 맛집')
    // The word alone, or about blogs themselves.
    for (const query of ['블로그', '블로그 만드는 법']) expect(searchUrl('네이버', query), query).not.toContain('ssc=')
  })

  it('opens the page of YouTube that the words ask for', () => {
    const place = (words: string) => placeUrl('https://www.youtube.com', words)
    for (const words of ['유튜브 들어가서 내 구독목록들 확인해봐', '유튜브 구독 채널 보여줘', 'show my YouTube subscriptions']) expect(place(words), words).toContain('/feed/channels')
    expect(place('유튜브 시청 기록 보여줘')).toContain('/feed/history')
    expect(place('유튜브에서 나중에 볼 동영상 틀어줘')).toContain('list=WL')
    // Something to look for or to change, not a page to show.
    for (const words of ['유튜브에서 구독 채널 검색해줘', '이 영상 재생목록에 추가해줘', '구독 취소해줘']) expect(place(words), words).toBeUndefined()
    expect(opens('유튜브 들어가서 내 구독목록들 확인해봐')).toBe('https://www.youtube.com/feed/channels')
  })
})

describe('what to watch, and where (TASK-85)', () => {
  it('takes a title with no word on where', () => {
    for (const [said, title] of [
      ['귀멸의 칼날 틀어줘', '귀멸의 칼날'],
      ['오징어 게임 재생해줘', '오징어 게임'],
      ['play Demon Slayer', 'Demon Slayer'],
      ['I want to watch The Bear', 'The Bear'],
      ['鬼滅の刃を再生して', '鬼滅の刃']
    ] as const) expect(titleToWatch(said), said).toBe(title)
  })

  it('leaves songs, buttons of a player and named places alone', () => {
    for (const said of ['노래 틀어줘', '다음 영상 틀어줘', '이거 틀어줘', '넷플릭스에서 귀멸의 칼날 틀어줘', '유튜브에서 아이유 틀어줘', '첫 번째 영상 재생해줘', 'play it', 'play the next song', 'play video', '소리 틀어줘', '메일 열어줘'])
      expect(titleToWatch(said), said).toBeUndefined()
  })

  it('asks once, and goes where the note says from then on', () => {
    const asks = watchNote('귀멸의 칼날', [], true)
    expect(asks).toContain('"options":["넷플릭스","티빙","웨이브","디즈니+"]')
    const knows = watchNote('귀멸의 칼날', ['영화·드라마·애니는 넷플릭스에서 본다'], true)
    expect(knows).toContain('do not ask')
    expect(decodeURIComponent(knows)).toContain('https://www.netflix.com/search?q=귀멸의 칼날')
    expect(watchSites(['영화·드라마·애니는 넷플릭스에서 본다'])).toEqual(['www.netflix.com'])
    // A note about one they left is no answer.
    expect(watchSites(['넷플릭스는 해지했다'])).toEqual([])
  })

  it('opens the service that was named and keeps it', () => {
    const answer = answeredService('귀멸의 칼날 틀어줘', '넷플릭스 구독하고 있어', 'Korean')!
    expect(decodeURIComponent(answer.url)).toBe('https://www.netflix.com/search?q=귀멸의 칼날')
    expect(answer.note).toBe('영화·드라마·애니는 넷플릭스에서 본다')
    expect(answeredService('귀멸의 칼날 틀어줘', '넷플릭스는 없고 티빙 봐', 'Korean')!.note).toContain('티빙')
    expect(answeredService('귀멸의 칼날 틀어줘', '넷플릭스랑 라프텔', 'Korean')!.note).toContain('넷플릭스, 라프텔')
    // No service with a search page of its own: its front page.
    expect(answeredService('무빙 틀어줘', '디즈니플러스', 'Korean')!.url).toBe('https://www.disneyplus.com')
    for (const [goal, said] of [['귀멸의 칼날 틀어줘', '아무것도 없어'], ['귀멸의 칼날 틀어줘', '그냥 유튜브에서 봐'], ['메일 지워줘', '넷플릭스']] as const) expect(answeredService(goal, said, 'Korean'), said).toBeNull()
    // What is kept says the same thing back when it is read.
    for (const language of ['Korean', 'English', 'Japanese', 'Chinese', 'Hindi', undefined]) expect(watchSites([answeredService('play Demon Slayer', 'Netflix', language)!.note]), String(language)).toEqual(['www.netflix.com'])
  })
})

describe('a title and the service it is on (TASK-85)', () => {
  it('goes to that service and searches there, in any of the five languages', () => {
    for (const [said, title] of [
      ['넷플릭스에서 오징어 게임 틀어줘', '오징어 게임'],
      ['아 그거 말고 넷플릭스 열어서 오징어 게임 틀어줘', '오징어 게임'],
      ['play Squid Game on Netflix', 'Squid Game'],
      ['在Netflix上播放鱿鱼游戏', '鱿鱼游戏'],
      ['打开网飞播放鱿鱼游戏', '鱿鱼游戏'],
      ['Netflixでイカゲームを再生して', 'イカゲーム'],
      ['नेटफ्लिक्स पर स्क्विड गेम चलाओ', 'स्क्विड गेम']
    ] as const) {
      expect(titleOnService(said)?.title, said).toBe(title)
      expect(pageFirst(said)?.action.app, said).toBe(`https://www.netflix.com/search?q=${encodeURIComponent(title)}`)
    }
  })

  it('leaves alone what names no title, or two services', () => {
    for (const said of ['넷플릭스에서 아무거나 틀어줘', '넷플릭스에서 이어서 재생해줘', 'watch something on Netflix', '넷플릭스 구독 해지해줘', '넷플릭스랑 티빙에서 무빙 틀어줘', '유튜브에서 고양이 영상 틀어줘']) expect(titleOnService(said), said).toBeUndefined()
  })

  it('is not playing once the title was only chosen', () => {
    const chosen: Action = { type: 'click', x: 1, y: 1, label: '오징어 게임' }
    expect(playsNothing('在Netflix上播放 오징어 게임', [chosen])).toBe(true)
    expect(playsNothing('在Netflix上播放 오징어 게임', [chosen, { type: 'click', x: 1, y: 1, label: '재생' }])).toBe(false)
  })
})

describe('a site named after something else to do (TASK-85)', () => {
  it('does the first part first, and knows the page of the later one', () => {
    for (const said of ['선크림 하나 장바구니에 담고 유튜브 구독 목록 열어줘', 'add the sunscreen to the cart and open my YouTube subscriptions']) {
      expect(pageFirst(said)?.action.app ?? '', said).not.toContain('youtube.com/feed')
      expect(placeAhead(said), said).toMatch(/youtube\.com\/feed\/(?:channels|subscriptions)/)
    }
    for (const said of ['유튜브에서 내가 구독한 채널 뭐뭐 있는지 말해줘', 'show my YouTube subscriptions']) {
      expect(pageFirst(said)?.action.app, said).toMatch(/youtube\.com\/feed/)
      expect(placeAhead(said), said).toBeUndefined()
    }
  })
})

describe('words a done is to be known by, written in the window (TASK-85)', () => {
  it('counts them only when the press brought them', () => {
    expect(newlyWritten('장바구니 1', ['장바구니 0', '담기'], ['장바구니 1', '담았어요'])).toBe(true)
    expect(newlyWritten('장바구니 1', ['장바구니 0'], ['장바구니 10'])).toBe(false)
    expect(newlyWritten('장바구니', ['장바구니 0'], ['장바구니 1'])).toBe(false)
    expect(newlyWritten('Added', ['Add'], [`${'long text '.repeat(12)} Added`])).toBe(false)
  })

  it('one digit in the window is a change, a clock is not', () => {
    expect(wordsChanged(['담기', '1개 있음'], ['담기', '2개 있음'])).toBe(true)
    expect(wordsChanged(['1', '1', '2'], ['1', '2', '2'])).toBe(true)
    expect(wordsChanged(['담기', '1개 있음'], ['1개 있음', '담기'])).toBe(false)
    expect(wordsChanged(['오후 3:41', '배터리 81%', '3초 전'], ['오후 3:42', '배터리 80%', '4초 전'])).toBe(false)
    // Something went away: nothing new is said.
    expect(wordsChanged(['담기', '저장됨'], ['담기'])).toBe(false)
  })
})

describe('a button that puts a thing into the cart (TASK-85)', () => {
  it('is worth a look at the rest of the list, whatever the thing is called', () => {
    for (const label of ['Add Clip Light to cart', 'Add to cart', 'Add Halo Lamp (Black) to your bag', '무선 이어폰 담기', '장바구니에 추가']) expect(isCostlyClick({ type: 'click', x: 1, y: 1, label }), label).toBe(true)
    for (const label of ['Add a comment', 'Cart', '장바구니', 'Next page']) expect(isCostlyClick({ type: 'click', x: 1, y: 1, label }), label).toBe(false)
  })
})
