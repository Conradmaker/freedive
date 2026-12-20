/**
 * Built-in keyboard playbooks for the app in front: one or two lines the model reads only while that app is
 * in front, so a step that a shortcut can do takes one key press instead of a hunt through menus. The idea is
 * Codex Computer Use's per-app guidance; the wording and choice of keys are Freedive's own, from the apps'
 * documented shortcuts. Freefall/open-skydive say "Prefer keyboard shortcuts inside an app" in general; this
 * names the keys. Sending stays a step the user must ask for.
 */

interface Playbook {
  /** Lower-case app names as the OS reports them, localized names included. */
  names: readonly string[]
  mac: string
  /** Windows and Linux, when the app and its keys exist there. */
  other?: string
}

const BROWSER: Playbook = {
  names: [
    'safari', 'google chrome', 'chrome', 'arc', 'firefox', 'microsoft edge', 'brave browser', 'opera', 'vivaldi',
    'chromium', '사파리', '크롬', 'サファリ', 'クローム'
  ],
  mac: 'cmd+l focuses the address bar (type a URL or a search, then return), cmd+t new tab, cmd+w closes the tab, cmd+[ and cmd+] go back and forward, cmd+r reloads, cmd+f finds on the page.',
  other: 'ctrl+l focuses the address bar (type a URL or a search, then return), ctrl+t new tab, ctrl+w closes the tab, alt+left and alt+right go back and forward, ctrl+r reloads, ctrl+f finds on the page.'
}

const PLAYBOOKS: readonly Playbook[] = [
  BROWSER,
  {
    names: ['finder', '파인더', 'ファインダー'],
    mac: 'cmd+shift+g opens a folder by its path, cmd+shift+n new folder, return renames the selected item, cmd+o opens it, space previews it, cmd+f searches.'
  },
  {
    names: ['mail', '메일', 'メール', '邮件', '郵件'],
    mac: 'cmd+n new message, cmd+r reply, cmd+shift+r reply all, cmd+shift+f forward, cmd+option+f searches mail. cmd+shift+d sends: only when the user asked to send.'
  },
  {
    names: ['notes', '메모', 'メモ', '备忘录', '備忘錄'],
    mac: 'cmd+n new note, cmd+option+f searches all notes, cmd+shift+l makes a checklist.'
  },
  {
    names: ['messages', '메시지', 'メッセージ', '信息', '訊息'],
    mac: 'cmd+n new conversation, cmd+f searches. return sends the typed message: only when the user asked to send.'
  },
  {
    names: ['slack', '슬랙', 'スラック'],
    mac: 'cmd+k jumps to a channel or person, cmd+shift+a shows all unreads, cmd+f searches. return sends the typed message: only when the user asked to send.',
    other: 'ctrl+k jumps to a channel or person, ctrl+shift+a shows all unreads, ctrl+f searches. enter sends the typed message: only when the user asked to send.'
  },
  {
    names: ['calendar', '캘린더', 'カレンダー', '日历', '行事曆'],
    mac: 'cmd+n new event, cmd+t goes to today, cmd+1 day, cmd+2 week, cmd+3 month view.'
  },
  {
    names: ['system settings', 'system preferences', '시스템 설정', 'システム設定', '系统设置', '系統設定'],
    mac: 'cmd+f focuses the search field: type the setting’s name, then click the result.'
  },
  {
    names: ['visual studio code', 'code', 'cursor', 'vscode', 'vs code', 'windsurf'],
    mac: 'cmd+p opens a file by name, cmd+shift+p runs a command by name, cmd+s saves, cmd+f finds.',
    other: 'ctrl+p opens a file by name, ctrl+shift+p runs a command by name, ctrl+s saves, ctrl+f finds.'
  },
  {
    names: ['notion', '노션'],
    mac: 'cmd+p searches pages, cmd+n new page.',
    other: 'ctrl+p searches pages, ctrl+n new page.'
  },
  {
    names: ['music', '음악', 'ミュージック'],
    mac: 'space plays or pauses, cmd+right next track, cmd+left previous track, cmd+up and cmd+down change the volume.'
  },
  {
    names: ['textedit', 'pages', 'microsoft word', 'word', '텍스트 편집기', 'テキストエディット'],
    mac: 'cmd+n new document, cmd+s saves, cmd+b, cmd+i and cmd+u bold, italic and underline, cmd+z undoes.',
    other: 'ctrl+n new document, ctrl+s saves, ctrl+b, ctrl+i and ctrl+u bold, italic and underline, ctrl+z undoes.'
  }
]

/** The keys line for the app in front, or undefined when Freedive has none for it. */
export function appPlaybook(appName: string | null | undefined, platform: NodeJS.Platform = process.platform): string | undefined {
  const name = appName?.trim().toLowerCase()
  if (!name) return undefined
  const playbook = PLAYBOOKS.find((p) => p.names.includes(name))
  if (!playbook) return undefined
  return platform === 'darwin' ? playbook.mac : playbook.other
}
