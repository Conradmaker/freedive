import { describe, expect, it } from 'vitest'
import { bareName } from '../../src/main/core/bare-name'
import { namedThings } from '../../src/main/core/named-thing'
import { searchedFor } from '../../src/main/core/own-search'

// TASK-100: "음 그럼 재즈", "jazz if you can" name jazz. A word too many finds it all the same, one that is missing finds something else.
describe('what is to be looked for or played', () => {
  it('is named without the small words around it', () => {
    for (const [said, name] of [
      ['음 재즈', '재즈'], ['우선 재즈', '재즈'], ['그럼 재즈', '재즈'], ['오케이 그럼 재즈', '재즈'], ['저기요 고양이 영상', '고양이 영상'], ['um jazz', 'jazz'], ['jazz please', 'jazz'], ['jazz thank you so much', 'jazz'],
      ['lofi hip hop if you can', 'lofi hip hop'], ['えっとジャズ', 'ジャズ'], ['嗯，爵士乐', '爵士乐'], ['爵士乐谢谢', '爵士乐'], ['ओके जैज़', 'जैज़']
    ] as const) expect([said, bareName(said)]).toEqual([said, name.normalize('NFC')])
  })

  it('but keeps the words that are a part of it', () => {
    for (const name of [
      '다시 사랑한다 말할까', '이제 나만 믿어요', '바로 너', '오케이 광자매', '네 멋대로 해라', '어퓨 미샤', '그 남자 작곡', '그 해 우리는', '먼저 갈게', '그냥 사랑하는 사이', '아 옛날이여',
      'Apocalypse Now', 'See You Again', 'Wait for Me', 'This Time', 'Please Please Please', 'Right Now', 'how to hold my breath for a minute', 'where to eat right now',
      'そして父になる', 'まずいラーメン', 'じゃあまたね', '好好学习', '谢谢你的爱', '对不起谢谢你', '对不起谢谢', 'ठीक है'
    ]) expect([name, bareName(name)]).toEqual([name, name.normalize('NFC')])
  })

  it('takes a guess only among the few things in view', () => {
    expect([bareName('the cat video now'), bareName('the cat video now', true)]).toEqual(['the cat video now', 'the cat video'])
  })

  it('goes to the search as such', () => {
    expect(['우선 재즈 검색해 줘', '재즈 검색해 줘 바로', '음 재즈 검색해 줄래', 'um search for jazz please', 'えっとジャズを検索して', '嗯搜一下爵士乐'].map((said) => searchedFor(said)?.words)).toEqual(['재즈', '재즈', '재즈', 'jazz', 'ジャズ', '爵士乐'])
    expect(['search for Apocalypse Now', 'search for Wait for Me', '그리고 아무도 없었다 검색해 줘', 'そして父になるを検索して'].map((said) => searchedFor(said)?.words)).toEqual(['Apocalypse Now', 'Wait for Me', '그리고 아무도 없었다', 'そして父になる'])
  })

  it('and to a name on the page, as it was said and without them', () => {
    expect(namedThings('음 재즈 틀어 줘').map(({ name }) => name)).toContain('재즈')
    expect(['play The Man', 'play This Time', 'play Apocalypse Now', '이제 나만 믿어요 틀어 줘'].map((said) => namedThings(said)[0]?.name)).toEqual(['The Man', 'This Time', 'Apocalypse Now', '이제 나만 믿어요'])
    expect(namedThings('play the cat video now').map(({ words }) => words.join(' '))).toContain('cat')
  })
})
