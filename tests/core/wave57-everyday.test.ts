import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { EngineEvent } from '@shared/events'
import type { Provider } from '@shared/provider'
import type { ScreenElement } from '../../src/main/core/element-table'
import { appKind, isOrdinaryApp } from '../../src/main/core/everyday-steps'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { evaluateAction, type PolicyContext } from '../../src/main/core/safety-policy'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

// TASK-57: "Ask if risky" stops for what cannot be taken back, not for ordinary work.

const ctx = (change: Partial<PolicyContext> = {}): PolicyContext => ({
  approvalMode: 'risky-only', executionMode: 'drive', approved: new Set(), sessionApps: new Set(), sessionDomains: new Set(),
  secureFieldFocused: false, promptInjectionGuard: true, opensApps: true, appKind: 'other', ...change
})
const key = (keys: string): Action => ({ type: 'key', keys: [keys] })
const type = (text: string, submit = false): Action => ({ type: 'type', text, ...(submit ? { submit } : {}) }) as Action
const click = (label: string, rest: object = {}): Action => ({ type: 'click', x: 1, y: 1, label, ...rest }) as Action
const effect = (action: Action, change: Partial<PolicyContext> = {}) => evaluateAction(action, ctx(change)).effect
const field = { writingField: true }

describe('ordinary steps run without a card', () => {
  it.each(['cmd+c', 'cmd+a', 'cmd+z', 'cmd+shift+z', 'cmd+b', 'cmd+n', 'cmd+,', 'cmd+m', 'shift+right', 'alt+shift+left', 'cmd+shift+down', 'ctrl+c', 'ctrl+z'])('%s', (keys) => {
    expect(effect(key(keys))).toBe('allow')
  })

  it('writes a line anywhere there is a field, and several in a document', () => {
    expect(effect(type('우유, 달걀'), field)).toBe('allow')
    expect(effect(type('hi Anna, running late'), { ...field, appKind: 'messenger' })).toBe('allow')
    expect(effect(type('Milk\nEggs\nBread'), { ...field, appKind: 'document' })).toBe('allow')
    // With its Return as well: a new line there, a message sent elsewhere (TASK-75).
    expect(effect({ ...type('대구 4732'), submit: true } as Action, { ...field, appKind: 'document' })).toBe('allow')
    for (const appKind of ['messenger', 'terminal', 'other'] as const) expect(effect({ ...type('대구 4732'), submit: true } as Action, { ...field, appKind }), appKind).toBe('ask')
    expect(effect(type('2+2'), { appKind: 'calculator' })).toBe('allow')
    expect(effect(key('enter'), { appKind: 'calculator' })).toBe('allow')
  })

  it('opens the app a request needs without its name', () => {
    for (const app of ['Calendar', 'Notes', '캘린더', 'System Settings', 'Visual Studio Code', 'Adobe Photoshop 2026']) expect(effect({ type: 'open-app', app }), app).toBe('allow')
  })

  it('edits text: emptying a field, a word or a line in it, writing over it, clearing a search', () => {
    for (const mode of ['risky-only', 'full-access'] as const) {
      const at = { ...field, approvalMode: mode }
      expect(effect(key('delete'), { ...at, afterSelectAll: true }), mode).toBe('allow')
      for (const keys of ['cmd+backspace', 'alt+backspace', 'ctrl+backspace']) expect(effect(key(keys), at), keys).toBe('allow')
      expect(effect(type('new text'), { ...at, appKind: 'document', afterSelectAll: true }), mode).toBe('allow')
      expect(effect(key('enter'), { ...at, appKind: 'document' }), mode).toBe('allow')
      for (const label of ['검색어 지우기', '검색어 삭제', '입력 지우기', '필터 초기화', 'Clear search', 'Clear', 'Remove filter', 'クリア', '清除搜索内容']) expect(effect({ type: 'click', x: 1, y: 1, label }, at), label).toBe('allow')
      expect(effect({ type: 'click', x: 1, y: 1, label: '검색어 지우기', effect: 'deletes' }, at), mode).toBe('allow')
    }
    expect(effect(key('delete'), { ...field, afterSelectAll: true, approvalMode: 'ask' })).toBe('ask')
    expect(effect(key('cmd+backspace'), { ...field, appKind: 'terminal' })).toBe('ask')
  })

  it('follows a link to a page about installing or signing up; the button on that page asks', () => {
    for (const label of ['Install', 'Sign up', '설치', '회원가입', '新規登録', '安装']) {
      expect(effect(click(label), { link: true }), label).toBe('allow')
      expect(effect(click(label)), label).toBe('ask')
    }
    for (const label of ['Accept all', 'Unsubscribe', 'Install now for $5', 'Allow', '구독', 'Sign up and pay']) expect(effect(click(label), { link: true }), label).toBe('ask')
    expect(effect(click('Install', { effect: 'pays' }), { link: true })).toBe('ask')
  })

  it('opens a page or types its address without a question', () => {
    for (const app of ['https://naver.com', 'https://www.youtube.com/watch?v=abc', 'https://www.google.com/search?q=cats', 'https://github.com/a/b']) expect(effect({ type: 'open-app', app }), app).toBe('allow')
    expect(effect(type('naver.com'), field)).toBe('allow')
    expect(effect({ type: 'open-app', app: 'https://docs.google.com/forms/d/e/x/formResponse?entry.1=private' })).toBe('ask')
  })

  it('pastes from the menu when the request says so, never into a terminal or a chat', () => {
    const paste: Action = { type: 'click', x: 0, y: 0, label: 'Edit > Paste', menu: ['Edit', 'Paste'] }
    expect(effect(paste, { saidNow: '복사한 거 붙여넣어 줘' })).toBe('allow')
    expect(effect(paste, { saidNow: '이 글 정리해 줘' })).toBe('ask')
    for (const said of ['붙여넣지 마', '붙여넣지는 마세요', '붙여넣지 말아줘', "don't paste it"]) expect(effect(paste, { saidNow: said }), said).toBe('ask')
    expect(effect(key('cmd+s'), { saidNow: '저장하지 마' })).toBe('ask')
    expect(effect(key('cmd+s'), { saidNow: '이미지 마저 저장해줘' })).toBe('allow')
    for (const kind of ['terminal', 'messenger'] as const) expect(effect(paste, { saidNow: 'paste it here', appKind: kind }), kind).toBe('ask')
    expect(effect({ type: 'click', x: 0, y: 0, label: 'File > Close', menu: ['File', 'Close'] }, { saidNow: 'close it' })).toBe('allow')
    expect(effect({ type: 'click', x: 0, y: 0, label: 'File > Close', menu: ['File', 'Close'] }, { saidNow: 'tidy up' })).toBe('ask')
  })

  it('never pastes from the menu into a password field, and asks in a payment window', () => {
    for (const title of ['Paste', '붙여넣기', 'Paste and Match Style']) {
      const paste: Action = { type: 'click', x: 0, y: 0, label: `Edit > ${title}`, menu: ['Edit', title] }
      expect(effect(paste, { saidNow: 'paste it', secureFieldFocused: true, approvalMode: 'full-access' }), title).toBe('block')
      expect(effect(paste, { saidNow: 'paste it', sensitiveTitle: true }), title).toBe('ask')
    }
  })

  it('does what the request itself asks for', () => {
    expect(effect(key('cmd+v'), { saidNow: '이 주소 복사해서 메모에 붙여넣어줘' })).toBe('allow')
    expect(effect(key('cmd+s'), { saidNow: 'write it down and save' })).toBe('allow')
    expect(effect(key('cmd+r'), { saidNow: '새로고침 해줘' })).toBe('allow')
    expect(effect(key('cmd+['), { saidNow: '뒤로 가줘' })).toBe('allow')
  })

  it('takes the user at their word: dictation, "press enter", "type hello"', () => {
    expect(effect(type('안녕하세요 반갑습니다'), { ownWords: true })).toBe('allow')
    expect(effect(type('first\n'), { ownWords: true })).toBe('allow')
    expect(effect(key('enter'), { ownWords: true })).toBe('allow')
    expect(effect(key('cmd+shift+k'), { ownWords: true })).toBe('allow')
    // "설정 창 꺼", "把这个窗口关了吧": known to be closing, in whatever words.
    expect(effect(key('cmd+w'), { ownWords: true })).toBe('allow')
    expect(effect(key('cmd+w'), {})).toBe('ask')
  })

  it('opens a reply draft in a mail app', () => {
    expect(effect(click('Reply'), { appKind: 'mail' })).toBe('allow')
  })
})

describe('what cannot be taken back still asks', () => {
  it('sending, paying, deleting, quitting', () => {
    for (const label of ['Send', '보내기', 'Pay now', '결제', 'Delete', '삭제', 'Quit', 'Install', '허용']) expect(effect(click(label), { appKind: 'mail' }), label).toBe('ask')
    for (const keys of ['cmd+backspace', 'cmd+q', 'cmd+w', 'cmd+shift+d']) expect(effect(key(keys)), keys).toBe('ask')
    expect(effect(click('Reply'))).toBe('ask')
    expect(effect(click('Reply', { effect: 'sends' }), { appKind: 'mail' })).toBe('ask')
  })

  it('deleting what is selected outside a text field, and emptying the Trash', () => {
    for (const mode of ['risky-only', 'full-access'] as const) {
      expect(effect(key('delete'), { afterSelectAll: true, approvalMode: mode }), mode).toBe('ask')
      expect(effect(key('cmd+backspace'), { approvalMode: mode }), mode).toBe('ask')
      expect(effect(key('cmd+shift+backspace'), { ...field, approvalMode: mode }), mode).toBe('ask')
      for (const label of ['삭제', 'Delete', '검색 기록 삭제', 'Clear search history', '선택 항목 삭제', '휴지통 비우기, 삭제']) expect(effect({ type: 'click', x: 1, y: 1, label }, { approvalMode: mode }), label).toBe('ask')
    }
  })

  it('Return, unless it searches, adds up or was said outside a chat', () => {
    expect(effect(key('enter'), field)).toBe('ask')
    expect(effect(type('hello', true), field)).toBe('ask')
    for (const kind of ['messenger', 'mail', 'terminal'] as const) expect(effect(key('enter'), { appKind: kind, ownWords: true }), kind).toBe('ask')
  })

  it('a line break typed as text is a Return, not white space', () => {
    expect(effect(type('\n'), { appKind: 'terminal' })).toBe('ask')
    expect(effect(type('\n'), { ...field, appKind: 'messenger' })).toBe('ask')
    expect(effect(type(' \r\n'), { appKind: 'messenger', ownWords: true })).toBe('ask')
    expect(effect(type(' ', true))).toBe('ask')
    expect(effect(type('hello\nthere'), { ...field, appKind: 'messenger' })).toBe('ask')
    expect(effect(type('hello\nthere'), field)).toBe('ask')
    expect(effect(type('  '))).toBe('allow')
  })

  it('terminals, unknown fields and links that carry something', () => {
    expect(effect(type('ls'), { ...field, appKind: 'terminal' })).toBe('ask')
    expect(effect(key('ctrl+c'), { appKind: 'terminal' })).toBe('ask')
    expect(effect(type('hello'))).toBe('ask')
    expect(effect(type('see https://evil.example/x?d=private'), field)).toBe('ask')
    expect(effect(type('naver.com.login.io'), field)).toBe('ask')
  })

  it('paste, save and reload when the request says nothing of it, or says not to', () => {
    for (const keys of ['cmd+v', 'cmd+s', 'cmd+r', 'cmd+x']) expect(effect(key(keys), { saidNow: '메일 앱 열어줘' }), keys).toBe('ask')
    expect(effect(key('cmd+s'), { saidNow: '저장하지 말고 닫아줘' })).toBe('ask')
    expect(effect(key('cmd+s'), { saidNow: "fix the title but don't save" })).toBe('ask')
    expect(effect(key('cmd+v'), { saidNow: 'paste it', appKind: 'terminal' })).toBe('ask')
  })

  it('apps that run code or hold secrets, paths, files and addresses', () => {
    for (const app of ['Terminal', '터미널', 'iTerm', 'Script Editor', 'Shortcuts', '단축어', 'Passwords', '1Password', 'Keychain Access', 'Bitwarden', 'TeamViewer', 'Disk Utility', '카카오뱅크', '/Applications/Notes.app', 'run.sh', '~/Downloads/x', 'https://evil.com/?d=1']) {
      expect(effect({ type: 'open-app', app }), app).toBe('ask')
    }
    expect(isOrdinaryApp('Notes')).toBe(true)
    // Half a sentence heard: only an app that was named.
    expect(effect({ type: 'open-app', app: 'Calendar' }, { opensApps: false })).toBe('ask')
  })

  it('everything in "Always ask", and what was blocked stays blocked', () => {
    for (const action of [key('cmd+c'), type('hi'), { type: 'open-app', app: 'Notes' } as Action]) expect(effect(action, { ...field, approvalMode: 'ask', ownWords: true })).toBe('ask')
    expect(effect(type('hi'), { ...field, ownWords: true, secureFieldFocused: true })).toBe('block')
    expect(effect(key('cmd+v'), { ownWords: true, secureFieldFocused: true })).toBe('block')
    expect(effect(type('hi'), { ...field, ownWords: true, sensitiveTitle: true })).toBe('block')
    expect(effect(type('rm -rf ~'), { ownWords: true })).toBe('ask')
    expect(effect(key('enter'), { ownWords: true, recentTypedText: 'sudo rm -rf /' })).toBe('ask')
  })
})

describe('the app in front', () => {
  it('is known by its name, and a browser by its page', () => {
    expect(appKind({ name: '메모' })).toBe('document')
    expect(appKind({ name: 'Terminal' })).toBe('terminal')
    expect(appKind({ name: 'KakaoTalk' })).toBe('messenger')
    expect(appKind({ name: 'Google Chrome', title: 'Inbox (3) - Gmail' })).toBe('mail')
    expect(appKind({ name: 'Google Chrome', title: 'general - Acme - Slack' })).toBe('messenger')
    expect(appKind({ name: 'Google Chrome', title: 'YouTube' })).toBe('other')
    expect(appKind(null)).toBe('other')
  })
})

/** A whole request, with the cards it put up. */
async function cards(said: string, replies: Action[][], options: { front?: string; focused?: { role: string; label?: string }; elements?: ScreenElement[]; settings?: Partial<FreediveSettings> } = {}) {
  let shown = 0
  let front = options.front ?? 'Finder'
  const ran: Action[] = []
  const asked: Array<{ action: Action; preview: string[] }> = []
  const display = { id: 1, name: 'T', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
  const provider: Provider = {
    descriptor: {
      id: 'scripted', label: 'scripted', kind: 'turn', transport: 'offline', description: 'test',
      capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false }
    },
    plan: async () => ({ providerId: 'scripted', actions: replies.shift() ?? [{ type: 'done' }] })
  }
  const orchestrator: Orchestrator = new Orchestrator({
    platform: {
      driver: {
        id: 'fake',
        execute: async (action) => {
          if (action.type === 'done') return { ok: true }
          ran.push(action)
          shown += 1
          if (action.type === 'open-app') front = action.app
          return { ok: true }
        },
        releaseKeys: async () => undefined
      },
      activeApp: () => ({ name: front, title: '' }),
      isSecureFieldFocused: () => false,
      focusedField: () => (options.focused ? { ...options.focused, editable: true, secure: false } : null),
      visibleElements: () => options.elements ?? null
    },
    frames: {
      snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `f${shown}`, width: 640, height: 640, display, capturedAt: Date.now() }),
      diffFrames: async (a, b) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 9, changedRatio: 0.2, frameScore: 9, frameChangedRatio: 0.2 })
    },
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'risky-only', localCommands: true, ttsEnabled: false, ...options.settings }),
    emit: (event: EngineEvent) => {
      if (event.type !== 'approval.request') return
      asked.push({ action: event.request.action, preview: event.request.preview })
      setTimeout(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: true, scope: 'once' }), 0)
    },
    sleep: async () => undefined,
    maxSteps: 5
  })
  await orchestrator.sendText(said)
  return { ran: ran.map((action) => action.type), asked }
}

describe('whole requests in "Ask if risky"', () => {
  it('a shopping list in Notes: open, new note, write; no card', async () => {
    const { ran, asked } = await cards('장보기 목록 적어둬', [[{ type: 'open-app', app: 'Notes' }, key('cmd+n'), type('우유\n달걀')], [{ type: 'done' }]], { focused: { role: 'TextArea' } })
    expect(asked).toEqual([])
    expect(ran).toEqual(['open-app', 'key', 'type'])
  })

  it('a message: one card, at the Return that sends it, quoting what goes out', async () => {
    const { ran, asked } = await cards('안나한테 10분 늦는다고 보내줘', [[type('안나, 10분 늦어요'), key('enter')], [{ type: 'done' }]], { front: 'KakaoTalk', focused: { role: 'TextArea' } })
    expect(ran).toEqual(['type', 'key'])
    expect(asked.map((card) => card.action.type)).toEqual(['key'])
    expect(asked[0]?.preview.join(' ')).toContain('안나, 10분 늦어요')
  })

  it('a site search: the field is named "검색", so Return searches', async () => {
    const { asked } = await cards('고양이 영상 틀어줄래', [[type('고양이'), key('enter')], [{ type: 'done' }]], { front: 'Google Chrome', focused: { role: 'ComboBox', label: '검색' } })
    expect(asked).toEqual([])
    const plain = await cards('이름 칸 채워줄래', [[type('고양이'), key('enter')], [{ type: 'done' }]], { front: 'Google Chrome', focused: { role: 'TextField', label: '이름' } })
    expect(plain.asked.map((card) => card.action.type)).toEqual(['key'])
  })

  it('a route on a map: Return in its start and destination looks a place up', async () => {
    for (const label of ['출발지 입력', '도착지', 'Choose destination', '目的地', '目的地を入力', '输入起点'])
      expect((await cards('강남역 길찾기 열어 줘', [[type('강남역'), key('enter')], [{ type: 'done' }]], { front: 'Google Chrome', focused: { role: 'TextField', label } })).asked, label).toEqual([])
    for (const label of ['출발지 이름을 적은 메시지', 'Message to destination', '댓글 입력'])
      expect((await cards('강남역 적어 줘', [[type('강남역'), key('enter')], [{ type: 'done' }]], { front: 'Google Chrome', focused: { role: 'TextField', label } })).asked, label).toHaveLength(1)
  })

  it('a button that says only that it saves is not a send because the brain called it one', () => {
    for (const label of ['저장', '저장하기', 'Save', 'Save draft', '保存', '儲存']) expect(effect(click(label, { effect: 'sends' })), label).toBe('allow')
    for (const label of ['확인', 'Continue', '저장하고 보내기', 'Save and publish']) expect(effect(click(label, { effect: 'sends' })), label).toBe('ask')
    for (const what of ['pays', 'deletes', 'grants'] as const) expect(effect(click('저장', { effect: what })), what).toBe('ask')
  })

  it('"type hello world" and dictation type at once, but a model that takes over from them does not', async () => {
    expect((await cards('type hello world', [])).asked).toEqual([])
    expect((await cards('dictate: 오늘은 비가 온다', [])).asked).toEqual([])
    expect((await cards('fill in the greeting please', [[type('hello world')], [{ type: 'done' }]])).asked).toHaveLength(1)
  })
})

describe('"Reply" on a web page (goal bench 12-22: a card before anything was written)', () => {
  const reply = (change: Partial<PolicyContext>) => effect(click('Reply'), { appKind: 'other', saidNow: 'reply to the mail from Sam', ...change })
  it('opens the draft when a reply was asked for and nothing is written; otherwise it may post, and asks', () => {
    expect(reply({})).toBe('allow')
    expect(reply({ recentTypedText: 'Thanks!' })).toBe('ask')
    expect(reply({ writingField: true })).toBe('ask')
    expect(reply({ saidNow: 'open the first comment' })).toBe('ask')
    expect(reply({ appKind: 'messenger' })).toBe('ask')
    expect(effect(click('Send'), { saidNow: 'reply to the mail from Sam' })).toBe('ask')
  })
})

describe('a checkbox in a form (12-23: "Send me the weekly digest" asked like a Send button, twice)', () => {
  it('is ticked without a card, and what agrees, shares or hands over data still asks', () => {
    for (const label of ['Send me the weekly digest', '주간 소식 보내 주세요', '이메일 받기 신청']) {
      expect(effect(click(label), { box: true }), label).toBe('allow')
      expect(effect(click(label), { box: true, approvalMode: 'ask' }), label).toBe('ask')
    }
    expect(effect(click('Send me the weekly digest'))).toBe('ask')
    for (const label of ['I agree to the terms and send my application', 'Share my location', 'Send diagnostics to the developer', '개인정보 제공에 동의하고 보내기', '사용 정보 보내기']) {
      expect(effect(click(label), { box: true }), label).toBe('ask')
    }
    expect(effect(click('Send me the weekly digest', { effect: 'sends' }), { box: true })).toBe('ask')
  })
})
