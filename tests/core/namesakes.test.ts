import { describe, expect, it } from 'vitest'
import { namesakes } from '../../src/main/core/namesakes'

const LIST = ['김지민 · 디자인팀', '박지민 · 영업팀', '이서준 · 개발팀', '새 메모']

describe('two people the request may mean', () => {
  it('are both named, in the words of the list', () => {
    for (const said of ['지민이한테 파일 보내줘', '지민한테 늦는다고 전해줘', '지민님께 답장해줘', '지민 씨에게 견적서 공유해줘']) expect(namesakes(said, LIST), said).toEqual(['김지민 · 디자인팀', '박지민 · 영업팀'])
    for (const said of ['send the file to Alex', 'tell Alex I am late', 'message alex about lunch']) expect(namesakes(said, ['Alex Kim', 'Alex Park', 'Dana']), said).toEqual(['Alex Kim', 'Alex Park'])
    expect(namesakes('田中さんに資料を送って', ['田中太郎', '田中花子'])).toEqual(['田中太郎', '田中花子'])
    expect(namesakes('把文件发给小明', ['王小明', '李小明'])).toEqual(['王小明', '李小明'])
  })

  it('are no question when the request tells them apart, one fits, or nothing goes to anyone', () => {
    for (const said of ['김지민한테 파일 보내줘', '영업팀 지민이한테 파일 보내줘', '서준이한테 보내줘', '지민이 대화 열어줘', '메모 하나 써줘', '회의실로 보내줘']) expect(namesakes(said, LIST), said).toBeUndefined()
    expect(namesakes('send it to Alex Park', ['Alex Kim', 'Alex Park'])).toBeUndefined()
    expect(namesakes('send it to Alex', ['Alex', 'Alex Park'])).toBeUndefined()
    expect(namesakes('switch to the light theme', ['Light', 'Light high contrast'])).toBeUndefined()
    expect(namesakes('go to Settings', ['Settings general', 'Settings audio'])).toBeUndefined()
    // One person, many rows.
    expect(namesakes('지민이한테 보내줘', ['김지민 안녕하세요', '김지민 사진'])).toBeUndefined()
  })
})
