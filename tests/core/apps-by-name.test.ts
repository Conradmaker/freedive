import { describe, expect, it } from 'vitest'
import { parseLaunchFirst, parseLocalCommand, type LocalCommandContext } from '../../src/main/core/local-commands'

// TASK-97: any installed app opens by the name it has in the person's language, not only the thirty or so that are written down.
const HERE: Record<string, string> = { 연락처: 'Contacts', '음성 메모': 'VoiceMemos', 도서: 'Books', '디스크 유틸리티': 'Disk Utility', 連絡先: 'Contacts', 通讯录: 'Contacts', संपर्क: 'Contacts' }
const mac: LocalCommandContext = { platform: 'darwin', frontApp: 'Finder', title: '', elements: [], appCalled: (name) => HERE[name] }
const opens = (words: string, context: LocalCommandContext = mac): unknown => parseLocalCommand(words, context)?.actions

describe('an app by its name in the person\'s language', () => {
  it.each([
    ['연락처 열어 줘', 'Contacts'], ['연락처 앱 실행해 줘', 'Contacts'], ['음성 메모 켜 줘', 'VoiceMemos'], ['도서 앱 열어 줘 빨리', 'Books'], ['디스크 유틸리티 열어', 'Disk Utility'],
    ['連絡先を開いて', 'Contacts'], ['打开通讯录', 'Contacts'], ['संपर्क खोलो', 'Contacts']
  ])('%s', (words, app) => {
    expect(opens(words)).toEqual([{ type: 'open-app', app }])
  })

  it('is opened first where more is to be done in it', () => {
    expect(parseLaunchFirst('연락처 열고 엄마 번호 찾아 줘', mac)).toEqual({ app: 'Contacts', rest: '엄마 번호 찾아 줘' })
    expect(parseLaunchFirst('사운드 열고 볼륨 줄여 줘', mac)).toBeNull()
  })

  it('unless something on the screen is called that, or nothing is', () => {
    const page = { ...mac, frontApp: 'Google Chrome', elements: [{ label: '연락처', x: 500, y: 40, role: 'Link' }] }
    // The press itself is found with the list of controls as it is then.
    expect([opens('연락처 열어 줘', page), parseLaunchFirst('연락처 열고 전화번호 알려 줘', page)]).toEqual([undefined, null])
    expect(opens('연락처 앱 열어 줘', page)).toEqual([{ type: 'open-app', app: 'Contacts' }])
    expect([opens('사운드 열어 줘'), opens('블루투스 켜 줘'), opens('연락처 열어 줘', { ...mac, appCalled: undefined })]).toEqual([undefined, undefined, undefined])
  })
})
