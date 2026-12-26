import { describe, expect, it } from 'vitest'
import { pressByName, pressByWord, pressRequest } from '../../src/main/core/press-by-name'

// TASK-92: one control asked for by its name, however the request is wrapped.
const PAGE = [
  { role: 'Link', label: '메일' }, { role: 'Link', label: '카페' }, { role: 'Link', label: '블로그' }, { role: 'Link', label: '쇼핑' }, { role: 'Link', label: '뉴스' }, { role: 'Link', label: '지도' },
  { role: 'Button', label: '검색 필터' }, { role: 'Button', label: '다음' }, { role: 'Button', label: '공유' }, { role: 'Button', label: '글 삭제' }, { role: 'TextField', label: '검색' },
  { role: 'Link', label: 'Shopping' }, { role: 'Link', label: '蓝牙' }, { role: 'Link', label: 'サウンド' }, { role: 'Button', label: 'Save draft' }, { role: 'StaticText', label: '날씨' }
]
const pressed = (said: string): string | undefined => {
  const request = pressRequest(said)
  return request && pressByName(request, PAGE)?.label
}

describe('a request that names one control', () => {
  it.each([
    ['쇼핑으로 가자', '쇼핑'], ['어 필터 버튼 좀 눌러줘', '검색 필터'], ['뉴스 탭', '뉴스'], ['메일함 들어가 줘', '메일'], ['블로그 쪽으로 가 볼래', '블로그'], ['매일 눌러줘', '메일'],
    ['take me to the shopping tab', 'Shopping'], ['サウンドのとこ開いて', 'サウンド'], ['点一下蓝牙', '蓝牙'], ['공유 버튼 눌러', '공유']
  ])('%s → %s', (said, label) => expect(pressed(said)).toBe(label))
  it.each([['카페 가자'], ['날씨 눌러줘'], ['새 탭'], ['이 노래 좋다'], ['지도 어디 갔지']])('%s: none', (said) => expect(pressed(said)).toBeUndefined())
})

describe('one name inside a longer sentence', () => {
  it('is pressed when the model says that something is to be opened', () => {
    expect(pressByWord('길 좀 찾아보게 지도 들어가 줘', 'Open maps', PAGE)?.label).toBe('지도')
    expect(pressByWord('우리 동호회 카페 가야 되는데 카페 눌러 줘요', 'Go to the cafe', PAGE)?.label).toBe('카페')
    expect(pressByWord('블로그 눌러주세요 이웃 새 글 좀 보게', 'Click on the blog', PAGE)?.label).toBe('블로그')
  })
  it.each([
    ['다음 카페 들어가 줘', 'Open the cafe', 'a site called so'],
    ['다음 날 오는 걸로만 보여줘', 'Show next day delivery', 'where a list goes on'],
    ['길 좀 찾아보게 지도 들어가 줘', 'nothing', 'the model hears no request'],
    ['지도랑 뉴스 둘 다 열어줘', 'Open maps and news', 'two of them'],
    ['글 삭제 눌러줘 저거', 'Click delete', 'it does more than open'],
    ['지도 앱 별로더라 왜 쓰는지 몰라', 'Open maps', 'only told']
  ])('%s: none (%s: %s)', (said, short) => expect(pressByWord(said, short, PAGE)).toBeUndefined())
})
