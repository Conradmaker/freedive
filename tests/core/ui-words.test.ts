import { describe, expect, it } from 'vitest'
import type { ScreenElement } from '../../src/main/core/element-table'
import { contradicts, meaningRequest, pickControl, requestedName } from '../../src/main/core/word-pick'
import { units } from '../../src/main/core/ui-words'

const el = (label: string, extra: Partial<ScreenElement> = {}): ScreenElement => ({ role: 'Button', label, x: 100, y: 100, ...extra })
const screen = (...labels: string[]): ScreenElement[] => labels.map((label, i) => el(label, { y: 40 + i * 30 }))
const pick = (said: string, elements: ScreenElement[]): string | undefined => pickControl(said, elements)?.element.label

const SETTINGS = [
  ...['Light', 'Dark', 'System', 'Reduce motion', 'Full motion'].map((label, i) => el(label, { role: 'RadioButton', y: 40 + i * 30 })),
  ...screen('Shortcuts', 'Language', 'Reset memory', 'Safety')
]
const MAC = [
  ...['사운드', '알림', '집중 모드', '디스플레이', '네트워크', 'Bluetooth', '배경화면', 'Touch ID 및 암호', '키보드'].map((label, i) => el(label, { role: 'Row', y: 40 + i * 30 })),
  el('뒤로', { y: 400 }),
  el('Dock 크기', { role: 'Slider', y: 430 }),
  el('자동으로 Dock 가리기와 보기', { role: 'Switch', on: true, y: 460 })
]

describe('meaning pick: everyday words for the controls on screen, with no model', () => {
  it('finds a control by what it means, across languages', () => {
    expect(pick('밝은 테마로 바꿔줘', SETTINGS)).toBe('Light')
    expect(pick('switch to the night theme', SETTINGS)).toBe('Dark')
    expect(pick('움직임 효과 줄여줘', SETTINGS)).toBe('Reduce motion')
    expect(pick('단축키 화면 열어줘', SETTINGS)).toBe('Shortcuts')
    expect(pick('소리 설정 열어줘', MAC)).toBe('사운드')
    expect(pick('방해 금지 설정으로 들어가줘', MAC)).toBe('집중 모드')
    expect(pick('open the display settings', MAC)).toBe('디스플레이')
    expect(pick('이전 화면으로 이동해줘', MAC)).toBe('뒤로')
    expect(pick('독 자동으로 숨기는 거 꺼줘', MAC)).toBe('자동으로 Dock 가리기와 보기')
  })

  it('leaves a request with a word the label does not account for to the brain', () => {
    for (const said of ['글자 크기 크게 바꿔줘', '프린터 설정 열어줘', '마우스 속도 바꿔줘', '언어를 영어로 바꿔줘', '배경을 파란색으로 바꿔줘', 'switch the region to Japan']) {
      expect(pick(said, MAC), said).toBeUndefined()
      expect(pick(said, SETTINGS), said).toBeUndefined()
    }
    expect(pick('open the team folder', screen('Team lunch on Friday', 'Inbox'))).toBeUndefined()
    // Leaving a chat room is not opening the chat list.
    expect(pick('채팅방 나가줘', screen('채팅', '친구'))).toBeUndefined()
    expect(units('채팅방 나가줘').length).toBe(2)
  })

  it('does not take one name for another that starts the same or stands beside it', () => {
    expect(pick('open the playlist', screen('Play', 'Mute'))).toBeUndefined()
    expect(pick('보낸 편지함 열어줘', screen('Inbox', 'Sent', 'Drafts'))).toBe('Sent')
    expect(pick('답장 눌러줘', screen('Reply', 'Reply All', 'Forward'))).toBe('Reply')
    expect(pick('회원가입 눌러줘', screen('Sign in', 'Sign up'))).toBe('Sign up')
    expect(pick('전체 답장 눌러줘', screen('Reply', 'Forward'))).toBeUndefined()
    // Two that fit as well: the brain looks at the screen.
    expect(pick('소리 설정 열어줘', screen('Sound', 'Audio'))).toBeUndefined()
  })

  it('turns only a switch whose state it knows, and says so when it is that way already', () => {
    const wifi = (on?: boolean): ScreenElement[] => [el('Wi-Fi', { role: 'Switch', ...(on === undefined ? {} : { on }) })]
    expect(pickControl('와이파이 꺼줘', wifi(true))).toMatchObject({ element: { label: 'Wi-Fi' } })
    expect(pickControl('와이파이 꺼줘', wifi(true))?.already).toBeUndefined()
    expect(pickControl('와이파이 꺼줘', wifi(false))?.already).toBe(true)
    expect(pickControl('와이파이 꺼줘', wifi())).toBeUndefined()
    // A sidebar row does not switch anything off.
    expect(pickControl('블루투스 꺼줘', MAC)).toBeUndefined()
    expect(pickControl('소리 설정 열어줘', [el('사운드', { role: 'Row', disabled: true })])).toBeUndefined()
  })

  it('never answers a request to type, send, delete, or show', () => {
    for (const said of ['메일 보내줘', '메시지 지워줘', '사운드 어디 있는지 보여줘', 'delete the sound file', '사운드 열고 그리고 알림 꺼줘']) {
      expect(meaningRequest(said), said).toBe(false)
      expect(pick(said, MAC), said).toBeUndefined()
    }
  })

  it('drops a name from the on-device model that goes against what was said', () => {
    expect(contradicts('보낸 편지함', 'Inbox')).toBe(true)
    expect(contradicts('재생목록 만들기', 'Play')).toBe(true)
    expect(contradicts('안전 설정', 'Safety')).toBe(false)
    expect(contradicts('받아쓰기', 'Dictation')).toBe(false)
    expect(pickControl('보낸 편지함 열어줘', screen('Inbox'), { names: ['Inbox'] })).toBeUndefined()
    // A description is not a name to translate.
    expect(requestedName('지운 메모 있는 데로 들어가줘')).toBeUndefined()
    expect(requestedName('안전 설정 열어줘')).toBe('안전 설정')
  })
})
