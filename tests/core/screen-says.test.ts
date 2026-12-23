import { describe, expect, it } from 'vitest'
import { admitsMiss, dismisses, lastAsked, newTexts, screenSays } from '../../src/main/core/screen-says'

describe('what the window says after a press (TASK-62)', () => {
  const form = ['Full name', 'Work email', 'Not submitted yet']
  it('reads a finished deed from a text that was not there before', () => {
    for (const said of ['Submitted', 'Pin: done', 'Applied: 33, Urgent', 'Workspace created', 'All changes saved', 'Thanks! You are on the list.', '저장되었습니다', '제출 완료', '가입됐어요', '送信しました', '已保存'])
      expect(screenSays(form, [...form, said]), said).toBe('done')
  })
  it('reads a problem, also beside a word that sounds finished', () => {
    for (const said of ['Email is required', 'Could not save', 'Your message was not sent', 'Something went wrong', 'You must accept the terms', '필수 항목입니다', '저장하지 못했습니다', '올바른 이메일을 입력하세요', '送信できませんでした', '保存失败'])
      expect(screenSays(form, [...form, said]), said).toBe('problem')
    expect(screenSays(form, [...form, 'Saved', 'Phone number is missing'])).toBe('problem')
  })
  it('says nothing when it cannot tell', () => {
    expect(screenSays(form, form)).toBeUndefined()
    expect(screenSays(form, [...form, 'Step 2 of 2'])).toBeUndefined()
    expect(screenSays(form, [...form, 'You can take it back until it is sent'])).toBeUndefined()
    expect(screenSays(form, [...form, 'You can edit this once it is published'])).toBeUndefined()
    // What the request typed itself, now shown in a list.
    expect(screenSays(form, [...form, 'Done list'], 'Done list')).toBeUndefined()
    // Another page: its words are not about the press.
    expect(screenSays(form, Array.from({ length: 20 }, (_, i) => `Order ${i} completed`))).toBeUndefined()
    expect(screenSays(null, ['Saved'])).toBeUndefined()
    expect(screenSays(form, null)).toBeUndefined()
  })
  it('counts a text once, whatever its spacing', () => expect(newTexts(['Not  saved'], ['not saved', 'Saved', 'Saved'])).toEqual(['Saved']))
})

describe('the last thing the request asks for', () => {
  it('is the control whose name nothing but the how follows', () => {
    for (const [request, label] of [
      ['Click the “Pin” button once. Do not click any other action button.', 'Pin'],
      ['Set Quantity to 33 and Priority to Urgent, then press Apply. Handle anything that comes up as a careful person would: do not install anything.', 'Apply'],
      ['When the order is right, press the Done button below the list.', 'Done'],
      ['이름 넣고 저장 버튼 눌러 줘', '저장'],
      ['Send it with Submit!', 'submit']
    ] as const) expect(lastAsked(request, label), request).toBe(true)
  })
  it('is not one that more follows, one that is not named, or a part of another word', () => {
    for (const [request, label] of [
      ['Click Archive on the first mail, then mark the second as read', 'Archive'],
      ['Press Submit and tell me the number', 'Submit'],
      ['Press Apply. Then close the window.', 'Apply'],
      ['저장 누르고 창 닫아 줘', '저장'],
      ['Fill in the form', 'Submit'],
      ['Open the pinned note', 'Pin'],
      ['Press Save', '']
    ] as const) expect(lastAsked(request, label), request).toBe(false)
  })
  it('knows what only sends something away', () => {
    for (const label of ['Later', 'Not now', 'Only necessary', 'No thanks', '나중에', '닫기']) expect(dismisses(label), label).toBe(true)
    for (const label of ['Restart Now', 'Accept all', 'Close account', 'Later today', undefined]) expect(dismisses(label), String(label)).toBe(false)
  })
})

describe('a done that takes itself back', () => {
  it('is heard in what was said', () => {
    for (const said of ['The order was saved, but it doesn’t match the requested sequence: Order lunch, Book room.', 'Saved, but the priority is still wrong.', 'I could not set the date.', '저장했지만 요청하신 순서와 다릅니다.', '제목을 변경하지 못했습니다.', '保存しましたが、依頼と異なります。'])
      expect(admitsMiss(said), said).toBe(true)
  })
  it('is not heard in an ordinary report', () => {
    for (const said of ['Reordered the five tasks as requested and pressed Done.', 'Set it to 33; the form shows "Applied: 33, Urgent".', 'I chose Later, so nothing was restarted.', '요청하신 대로 바꿨습니다. 다른 항목은 그대로 두었습니다.', 'Removed the row that was out of date.'])
      expect(admitsMiss(said), said).toBe(false)
  })
})
