import { describe, expect, it } from 'vitest'
import { parseLocalCommand } from '../../src/main/core/local-commands'
import { wordForWord } from '../../src/main/core/word-for-word'
import { sceneFor } from '../fixtures/scenes'

// TASK-94: "안녕하세요라고 써 줘" says the very words. They are typed as they were said, where the cursor is or into the one field of that
// name; what has to be thought up, or how it is to be written, is the brain's.

describe('the words to be typed, as they were said', () => {
  it.each([
    ['안녕하세요라고 써 줘', { text: '안녕하세요' }],
    ['회의록이라고 적어 줘', { text: '회의록' }],
    ['고양이라고 입력해 줘', { text: '고양이' }],
    ['3번 항목은 삭제해 주세요 라고 써줘', { text: '3번 항목은 삭제해 주세요' }],
    ['검색창에 고양이 입력해 줘', { text: '고양이', into: '검색창' }],
    ['제목은 다시 시작이라고 적어줘', { text: '다시 시작', into: '제목' }],
    ['메모 맨 위에 장보기 목록 이라고 적어', { text: '장보기 목록', place: 'start' }],
    ['여기에 마침표 찍어 줘', { text: '.' }],
    ['이 폴더 이름을 영수증 2026으로 바꿔', { text: '영수증 2026', name: true }],
    ['새 폴더 이름은 사진백업이라고 해', { text: '사진백업', name: true, fresh: true }],
    ['type see you at five', { text: 'see you at five' }],
    ["type 'buy milk and eggs' at the bottom", { text: 'buy milk and eggs', place: 'end' }],
    ['put running ten minutes late in the message box', { text: 'running ten minutes late', into: 'message' }],
    ["type running five minutes late but don't send it yet", { text: 'running five minutes late' }],
    ['name this folder invoices', { text: 'invoices', name: true }],
    ['name this folder Show and Tell', { text: 'Show and Tell', name: true }],
    ['rename this folder to Terms and Conditions', { text: 'Terms and Conditions', name: true }],
    ['type a question mark', { text: '?' }],
    ['「了解です」と入力して', { text: '了解です' }],
    ['メッセージ欄に、ごめん、遅れます、と入れて', { text: 'ごめん、遅れます', into: 'メッセージ' }],
    ['このフォルダの名前を写真整理にして', { text: '写真整理', name: true }],
    ['在光标这里写下明天带伞', { text: '明天带伞' }],
    ['नोट में लिखो आज की मीटिंग रद्द', { text: 'आज की मीटिंग रद्द', into: 'नोट' }],
    ['लिख लो दुकान खुलने का टाइम दस बजे', { text: 'दुकान खुलने का टाइम दस बजे' }]
  ])('%s', (said, words) => expect(wordForWord(said)).toEqual(words))

  it.each([
    // To be thought up.
    '거절하는 답장 정중하게 써줘', '답장 써 줘', "reply to Dan saying I can't make Friday", 'write a polite reply', 'write python that sorts a list', '帮我写一封邮件', 'बॉस को लिखो कि कल ऑफ़िस देर से आऊँगा',
    // What is told, not how it is said.
    '늦는다고 써 줘',
    // Stands for something that is not known here.
    '내 이름 입력해 줘', 'enter my password', '비밀번호 입력해 줘',
    // How it is to be written.
    'type the words stop press all in capitals', '영어로 안녕이라고 써 줘', '러그를 세 번 입력해줘', 'type hello three times', 'type hello twice',
    // Something else first, or after it.
    '새 메모 열고 제목에 장보기라고 써줘', '新しいメモ作って 買い物リストって書いて', 'type hello and hit enter',
    // The folder was called "Taxes and sort by name" (TASK-100).
    'rename this folder to Taxes and sort by name', '이 폴더 이름을 세금으로 바꾸고 정렬을 이름순으로 바꿔 줘',
    // Other verbs that only end like it.
    '설정 파일 열어서 포트 번호 3000으로 고쳐', '여기 답글 여러 개 달린 거 그거 펼쳐봐', '엔터 두 번 쳐줘', '박수 쳐 줘', '뭐라고 써야 돼'
  ])('not word for word: %s', (said) => expect(wordForWord(said)).toBeUndefined())
})

const at = (front: string, said: string, more: object = {}) => {
  const lang = /[가-힣]/.test(said) ? 'ko' : 'en'
  const { app, title, elements, field, sound, menu } = sceneFor(front, lang)
  return parseLocalCommand(said, { now: 1, platform: 'darwin', frontApp: app, title, elements, field, typing: Boolean(field), sound, menu, ...more })
}
const typed = (text: string) => ({ type: 'type', text })
const key = (...keys: string[]) => ({ type: 'key', keys })

describe('where they go', () => {
  it('where the cursor is', () => expect(at('slack', '오케이 확인했어요 라고 입력해')?.actions).toEqual([typed('오케이 확인했어요')]))
  it('nowhere without a cursor in a field', () => expect(at('chrome-article', '안녕하세요라고 써 줘')).toBeNull())
  it('above and below what a note holds, and only in one', () => {
    expect(at('notes', '맨 위에 장보기라고 적어 줘')?.actions).toEqual([key('cmd', 'up'), typed('장보기'), key('enter')])
    expect(at('notes', "type 'buy milk' at the bottom")?.actions).toEqual([key('cmd', 'down'), key('enter'), typed('buy milk')])
    expect(at('slack', '맨 위에 장보기라고 적어 줘')).toBeNull()
  })
  it('into the one field of that name, which is pressed first and asked about like any press', () => {
    const elements = [{ role: 'TextField', label: '받는 사람', x: 100, y: 100 }, { role: 'TextField', label: '제목', x: 100, y: 200 }]
    const command = at('mail', '제목에 회의록이라고 써 줘', { elements, field: null })
    expect(command).toMatchObject({ confirm: true, actions: [{ type: 'click', x: 100, y: 200, label: '제목' }, typed('회의록')] })
    // Two of one name: which one is the brain's to see.
    const two = ['제목 (한국어)', '제목 (영어)'].map((label, at) => ({ role: 'TextField', label, x: 100, y: 200 + at * 100 }))
    expect(at('mail', '제목에 회의록이라고 써 줘', { elements: two, field: null })).toBeNull()
  })
  it('into the title of a new note, and what comes next on the line below', () => {
    expect(at('notes', '제목에 장보기라고 써 줘')).toBeNull()
    expect(at('notes', '제목에 장보기라고 써 줘', { made: 'new' })?.actions).toEqual([typed('장보기')])
    expect(at('notes', '본문에 우유라고 써 줘', { made: 'title' })?.actions).toEqual([key('enter'), typed('우유')])
  })
  it('of the app in front, or of another', () => {
    expect(at('slack', 'type hello in slack')?.actions).toEqual([typed('hello')])
    expect(at('slack', 'type hello in Notes', { hasApp: (name: string) => /notes/i.test(name) })).toBeNull()
  })
  it('a name only in Finder, once its field is there', () => {
    expect(at('finder', '이 파일 이름을 회의록으로 바꿔 줘')).toMatchObject({ actions: [key('enter')], opens: true })
    expect(at('finder', '이 파일 이름을 회의록으로 바꿔 줘', { typing: true })?.actions).toEqual([typed('회의록'), key('enter')])
    // No file was chosen, so nothing came up: it is not typed into nothing.
    expect(at('finder', '이 파일 이름을 회의록으로 바꿔 줘', { here: true })).toBeNull()
    expect(at('slack', '이 파일 이름을 회의록으로 바꿔 줘')).toBeNull()
  })
})
