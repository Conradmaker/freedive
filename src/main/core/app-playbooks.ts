/**
 * Built-in keyboard playbooks for the app in front: one or two lines the model reads only while that app is
 * in front, so a step that a shortcut can do takes one key press instead of a hunt through menus. The idea is
 * Codex Computer Use's per-app guidance; the wording and choice of keys are Freedive's own, from the apps'
 * documented shortcuts. Freefall/open-skydive say "Prefer keyboard shortcuts inside an app" in general; this
 * names the keys. Sending stays a step the user must ask for.
 */

import { appKind } from './everyday-steps'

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
    'chromium', 'ego lite', 'ego', 'dia', 'comet', 'chatgpt atlas', 'zen browser', 'zen', 'orion', 'whale', '사파리', '크롬', '웨일', 'サファリ', 'クローム'
  ],
  mac: 'cmd+l focuses the address bar (type a URL or a search, then return), cmd+t new tab, cmd+w closes the tab, cmd+[ and cmd+] go back and forward, cmd+r reloads, cmd+f marks a word on the page (to go to a part of it, click that part in its contents list).',
  other: 'ctrl+l focuses the address bar (type a URL or a search, then return), ctrl+t new tab, ctrl+w closes the tab, alt+left and alt+right go back and forward, ctrl+r reloads, ctrl+f marks a word on the page (to go to a part of it, click that part in its contents list).'
}

const PLAYBOOKS: readonly Playbook[] = [
  BROWSER,
  {
    names: ['finder', '파인더', 'ファインダー'],
    mac: 'cmd+shift+g opens a folder by its path, cmd+shift+n new folder (type its name, then return), return renames the selected item, cmd+o opens it, space previews it, cmd+f searches. Several at once: click the first, click the others with modifiers ["cmd"], then drag one of them onto the folder and all go; or cmd+c, open the folder, cmd+option+v moves them there.'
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
    names: ['spotify', '스포티파이'],
    mac: 'cmd+l or cmd+k focuses search (type a song or playlist, then return), space plays or pauses, cmd+right next track, cmd+left previous track, cmd+up and cmd+down change volume.',
    other: 'ctrl+l or ctrl+k focuses search, space plays or pauses, ctrl+right next track, ctrl+left previous track.'
  },
  {
    names: ['discord', '디스코드'],
    mac: 'cmd+k opens quick switcher (jump to a channel or person), cmd+f searches the channel, cmd+shift+m toggles mute. return sends the typed message: only when the user asked to send.',
    other: 'ctrl+k opens quick switcher, ctrl+f searches the channel, ctrl+shift+m toggles mute. enter sends the typed message: only when the user asked to send.'
  },
  {
    names: ['figma', '피그마'],
    mac: 'cmd+/ or cmd+p opens quick actions, cmd+0 resets zoom to 100%, shift+1 zooms to fit.',
    other: 'ctrl+/ or ctrl+p opens quick actions, ctrl+0 resets zoom to 100%, shift+1 zooms to fit.'
  },
  {
    names: ['linear', '리니어'],
    mac: 'cmd+k opens the command menu, c creates a new issue, / focuses search.',
    other: 'ctrl+k opens the command menu, c creates a new issue, / focuses search.'
  },
  {
    names: ['zoom.us', 'zoom', '줌'],
    mac: 'cmd+shift+a toggles audio mute, cmd+shift+v toggles video, cmd+shift+h toggles chat.',
    other: 'alt+a toggles audio mute, alt+v toggles video, alt+h toggles chat.'
  },
  {
    names: ['kakaotalk', '카카오톡', '카톡', 'whatsapp'],
    mac: 'cmd+f searches chats and messages. return sends the typed message: only when the user asked to send.',
    other: 'ctrl+f searches chats and messages. enter sends the typed message: only when the user asked to send.'
  },
  {
    names: ['textedit', 'pages', 'microsoft word', 'word', '텍스트 편집기', 'テキストエディット'],
    mac: 'cmd+n new document, cmd+s saves, cmd+b, cmd+i and cmd+u bold, italic and underline, cmd+z undoes.',
    other: 'ctrl+n new document, ctrl+s saves, ctrl+b, ctrl+i and ctrl+u bold, italic and underline, ctrl+z undoes.'
  }
]

const CALCULATOR_KEYS = 'it takes the keyboard: write the whole sum in one type with submit, like {"type":"type","text":"1200*1.1/3","submit":true}, instead of pressing its buttons. Its own percent keys differ from app to app: write 0.19, not 19%.'

const CALCULATOR_KEY =
  /^(?:[0-9]|[.,=+\-−–×÷*/%]|add|plus|subtract|minus|multiply|times|divide|equals?|(?:decimal )?point|decimal|percent|더하기|빼기|곱하기|나누기|같음|등호|소수점|퍼센트|足す|引く|かける|掛ける|割る|イコール|小数点|パーセント|加|减|乘|除|等于|小数点|百分比)$/i

/** A key of a calculator that the keyboard has too. "AC" and the rest stay listed. */
export function isCalculatorKey(control: { role: string; label: string }): boolean {
  return /^(?:ax)?button$/i.test(control.role) && CALCULATOR_KEY.test(control.label.trim())
}

/** The keys line for the app in front, or undefined when Freedive has none for it. */
export function appPlaybook(appName: string | null | undefined, platform: NodeJS.Platform = process.platform): string | undefined {
  const name = appName?.trim().toLowerCase()
  if (!name) return undefined
  if (appKind({ name }) === 'calculator') return CALCULATOR_KEYS
  const playbook = PLAYBOOKS.find((p) => p.names.includes(name))
  if (!playbook) return undefined
  return platform === 'darwin' ? playbook.mac : playbook.other
}
