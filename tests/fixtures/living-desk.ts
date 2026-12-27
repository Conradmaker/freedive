// A desk whose screens answer: a search brings its results a second later, a link its page, a sort another order. The screens are
// those of scenes.ts; what a page does while it loads is as seen on 24 real ones (the title first, half of the list, then all of it).
import type { ScreenElement } from '../../src/main/core/element-table'
import { sceneFor, type Scene } from './scenes'

const display = { id: 1, name: 'd', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const VIDEO = /\d+\s*(?:초|seconds|秒|秒钟|सेकंड)$/
const FIND = { role: 'SearchField', label: 'Search', editable: true, secure: false }
/** What a player's button says, and what it says once it was pressed: the longer of a pair is looked for first. */
const PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['일시중지', '재생'], ['Pause', 'Play'], ['一時停止', '再生'], ['暂停', '播放'], ['ठहरें', 'चलाएं'],
  ['전체 화면', '전체 화면 종료'], ['Full screen', 'Exit full screen'], ['全画面表示', '全画面表示を終了'], ['全屏', '退出全屏'], ['फ़ुल स्क्रीन', 'फ़ुल स्क्रीन से बाहर निकलें'],
  ['음소거', '음소거 해제'], ['Mute', 'Unmute'], ['ミュート', 'ミュート解除'], ['静音', '取消静音'], ['म्यूट करें', 'अनम्यूट करें']
]
/** Commands of a menu bar that name what they do next. */
const HALVES: ReadonlyArray<readonly [string, string]> = [
  ['메모 고정', '메모 고정 해제'], ['Pin Note', 'Unpin Note'], ['メモを固定', 'メモの固定を解除'], ['置顶备忘录', '取消置顶备忘录'],
  ['즐겨찾기', '즐겨찾기 해제'], ['Favorite', 'Undo Favorite'], ['사이드바 가리기', '사이드바 보기'], ['Hide Sidebar', 'Show Sidebar']
]
/**
 * The desk is a Mac's. On another system the engine presses the keys of that one: here they do what they do there, and `did` tells
 * them under the Mac's names, so that one test goes for all three. A Mac's key pressed there is told as what it is: a mistake.
 */
const ELSEWHERE: Readonly<Record<string, readonly string[]>> = {
  'alt+left': ['cmd', '['], 'alt+right': ['cmd', ']'], 'ctrl+home': ['cmd', 'up'], 'ctrl+end': ['cmd', 'down'], 'ctrl+`': ['ctrl', '`']
}
const asOnMac = (keys: readonly string[], loading: boolean): string[] => {
  if (process.platform === 'darwin') return [...keys]
  if (keys.includes('cmd')) return ['not a key here:', ...keys]
  // Escape stops a page that loads; on a Mac that is ⌘. as well.
  if (loading && keys.join('+') === 'escape') return ['cmd', '.']
  return [...(ELSEWHERE[keys.join('+')] ?? (keys[0] === 'ctrl' ? ['cmd', ...keys.slice(1)] : keys))]
}
type Done = { type: string; keys?: string[]; text?: string; app?: string; dy?: number; label?: string; submit?: boolean; x?: number; y?: number; direction?: string; amount?: number }

/** What YouTube writes behind the address of all that it found for these words. */
export const foundFor = (words: string): string => {
  const [text, size] = [Buffer.from(words), Buffer.byteLength(words)]
  return `&pp=${encodeURIComponent(Buffer.concat([Buffer.from([0xca, 0x05, ...(size < 128 ? [size] : [(size & 127) | 128, size >> 7])]), text, Buffer.from([0xd2, 0x07])]).toString('base64'))}`
}

export interface LivingDesk {
  /** What was done, in order: 'key cmd+t', 'click “뉴스”', 'type "고양이"'. */
  did: string[]
  /** When each of them was done. */
  at: number[]
  scene: () => Scene
  /** Puts this on the screen at once. */
  put: (next: Scene) => void
  now: () => number
  sleep: (ms: number) => Promise<void>
  platform: Record<string, unknown>
  frames: Record<string, unknown>
}

export interface DeskOptions {
  /** How long a page takes to come. */
  loads?: number
  /** Pages come in one piece, not half of them first. */
  whole?: boolean
  apps?: readonly string[]
  /** What some of them are called in the person's language. */
  called?: Readonly<Record<string, string>>
  onApp?: (name: string) => Scene | undefined
  /** No page ever comes. */
  never?: boolean
  /** What is pressed opens in a tab of its own, where there is nothing to go back to. */
  newTabs?: boolean
  /** The results for these words, the how manieth search this is; 'lost' when the page did not hear it. */
  onFound?: (words: string, times: number) => Scene | 'lost' | undefined
  /** So long after it was told to, the page has the cursor in the field; keys that come sooner go nowhere. */
  busy?: number
  /** As the cursor comes the page puts another field in place of the one it was given to. */
  swaps?: boolean
  /** So long nothing is listed of a player that is filling the screen. */
  blinks?: number
  /** The time is that of the timers, which the test has faked: only then do things go on beside each other. */
  timers?: boolean
  /** With those: a stream of the screen is open (TASK-96), and waiting for something to move takes until it does. A press alone leaves nothing to see. */
  stream?: boolean
  /** What is pressed lights up at once, before anything comes of it. */
  marks?: boolean
  /** So long it takes to read the controls. */
  reads?: number
  /** On this page something large never stands still: a video. */
  plays?: (scene: Scene) => boolean
  /** What stands on the page besides its controls. */
  texts?: (scene: Scene) => string[]
  /** What a press brings up, where the desk's own rules do not say; null: nothing. */
  onPress?: (one: ScreenElement, scene: Scene) => Scene | null | undefined
  onScroll?: (scene: Scene, by: { direction?: string; amount?: number }) => Scene
  /** Where a listed link leads, the page's own address, and how large a thing on it is. */
  leads?: {
    page: string | ((now: Scene) => string)
    to: (one: ScreenElement) => string | null
    size?: (one: ScreenElement) => readonly [width: number, height: number]
    /** Every link of the page as it is now, in view or not, and the page with one of them brought into view. */
    all?: (now: Scene) => Array<{ handle: string; to: string; label: string }>
    up?: (handle: string) => Scene
  }
}

const NOTES = /^(?:notes|메모|メモ|备忘录|नोट्स)$/i
export function livingDesk(front: string, lang: string, options: DeskOptions = {}): LivingDesk {
  const loads = options.loads ?? 900
  const apps = options.apps ?? []
  let clock = 1_000_000
  const time = (): number => (options.timers ? Date.now() : clock)
  let scene = sceneFor(front, lang)
  let coming: { at: number; scene: Scene; from?: Scene; named: number } | undefined
  let acts = 0
  /** The app whose menu bar was read last. */
  let menuOf: string | undefined
  let searches = 0
  /** The field with the cursor, and whether the page put another in its place. */
  let into = { handle: '', gone: false }
  let focusing: { at: number; field: Scene } | undefined
  let blind = 0
  let swapped = false
  const did: string[] = []
  const at: number[] = []
  /** The pages before this one. */
  const past: Scene[] = []
  const browser = (): boolean => scene.app === 'Google Chrome'
  const handles = (elements: readonly ScreenElement[]): ScreenElement[] => elements.map((one, index) => {
    const [width, height] = options.leads?.size?.(one) ?? [one.width, one.height]
    return { ...one, width, height, axHandle: `${swapped ? 'n' : 'h'}${index}`, pressable: true } as ScreenElement
  })
  const show = (next: Scene, after = loads): void => { if (!options.never) coming = { at: time() + after, scene: next, named: time() + after - 700 } }
  // YouTube writes the new page down at once, all else when the page is there: until then ⌘[ goes back from the old one.
  const arrive = (): void => { if (coming?.from) past.push(coming.from); [scene, coming] = [coming!.scene, undefined] }
  const leave = (next: Scene, after = loads): void => {
    const atOnce = options.newTabs === true || (/YouTube/.test(scene.title) && /YouTube/.test(next.title))
    const from = scene
    if (atOnce) past.push(scene)
    show(options.newTabs ? { ...next, elements: [{ role: 'Button', label: '뒤로', x: 20, y: 60, width: 30, height: 30, inPage: false, disabled: true } as ScreenElement, ...next.elements] } : next, after)
    if (coming && !atOnce) coming.from = from
    else if (coming && !options.newTabs) coming.named = time() + 40
  }
  const look = (): Scene => {
    if (focusing && time() >= focusing.at) [scene, focusing] = [focusing.field, undefined]
    if (time() < blind) return { ...scene, elements: [] }
    if (coming && time() >= coming.at) arrive()
    // YouTube changes the name of the page at once and leaves the old list there until the new one comes; many a shop does for most of a second.
    else if (coming && [/YouTube/, /모두마켓/].some((site) => site.test(scene.title) && site.test(coming!.scene.title)) && time() >= coming.named && time() < coming.at - 250) return { ...scene, title: coming.scene.title }
    // The title and the first half are there a little sooner.
    else if (coming && !options.whole && coming.scene.title !== scene.title && time() >= coming.at - 250) return { ...coming.scene, elements: coming.scene.elements.slice(0, Math.floor(coming.scene.elements.length / 2)) }
    return scene
  }
  const turned = (from: Scene, list: (one: ScreenElement) => boolean, rename?: (label: string) => string): ScreenElement[] => {
    const members = from.elements.filter(list).map((one) => one.label)
    const order = [...members.slice(2), ...members.slice(0, 2)]
    let next = 0
    return from.elements.map((one) => (list(one) ? { ...one, label: (rename ?? ((label: string) => label))(order[next++]!) } : one))
  }
  const listed = (one: ScreenElement): boolean => VIDEO.test(one.label) || /[₩¥$₹]|円$|원$/.test(one.label)
  const found = (words: string): Scene => {
    const video = /YouTube/.test(scene.title)
    const next = video ? sceneFor('chrome-youtube-results', lang) : scene.elements.some(listed) ? scene : sceneFor('chrome-article', lang)
    return { ...next, title: `${words} - ${video ? 'YouTube' : (scene.title.split(' - ').at(-2) ?? 'NAVER')} - Chrome`, elements: turned(next, listed, (label) => `${words} ${label}`) }
  }
  const field = (role: string, label: string): Scene => ({ ...scene, field: { role, label, editable: true, secure: false } })
  const press = (one: ScreenElement | undefined): void => {
    const own = one && options.onPress?.(one, scene)
    if (own !== undefined) return own ? leave(own) : undefined
    if (!one || !browser()) return
    const { label } = one
    if (/check ?box/i.test(one.role)) scene = { ...scene, elements: scene.elements.map((other) => (other === one || other.label === label ? { ...other, on: other.on !== true } : other)) }
    if (VIDEO.test(label)) return leave({ ...sceneFor('chrome-youtube-video', lang), title: `${label.replace(/\s*\d+\s*(?:분|minutes|分|分钟|मिनट).*$/, '')} - YouTube - 오디오 재생 - Chrome` })
    if (scene.elements.some(listed) && !VIDEO.test(scene.elements.find(listed)!.label) && one.y === 150) return show({ ...scene, elements: turned(scene, listed) })
    if (/^(?:다음|Next|次へ|下一页|अगला)$/.test(label) && one.y === 960) return show({ ...scene, elements: turned(scene, listed, (name) => `B ${name}`) })
    if (/link/i.test(one.role)) leave({ ...sceneFor('chrome-article', lang), title: `${label} - Chrome` })
  }
  /** The player's own keys, and the Mac's sound, leave what the buttons say and how loud it is changed. */
  const turn = (keys: string): void => {
    const [name, much] = [keys.split(':')[0]!, Number(keys.split(':')[1] ?? 1)]
    const sound = scene.sound
    if (sound && /^volume-(?:up|down|to)$/.test(name) && sound.volume !== undefined) {
      const next = name === 'volume-to' ? much : sound.volume + (name === 'volume-up' ? 6.25 : -6.25) * much
      scene = { ...scene, sound: { ...sound, volume: Math.max(0, Math.min(100, next)) } }
    } else if (sound && /^(?:mute|unmute)$/.test(name)) scene = { ...scene, sound: { ...sound, muted: name === 'mute' } }
    else if (sound && /^(?:play|pause)$/.test(name)) scene = { ...scene, sound: { ...sound, playing: name === 'play', paused: name === 'pause' } }
    if (!/YouTube/.test(scene.title) || !/^[kcfm]$/.test(name)) return
    if (name === 'f') blind = time() + (options.blinks ?? 0)
    if (name === 'k' && scene.sound) scene = { ...scene, sound: { ...scene.sound, playing: scene.sound.playing === false, paused: scene.sound.playing !== false } }
    scene = {
      ...scene,
      elements: scene.elements.map((one) => {
        if (!new RegExp(`[(（]\\s*${name}\\s*[)）]`, 'i').test(one.label)) return one
        if (one.on !== undefined) return { ...one, on: !one.on }
        const pair = PAIRS.find(([a, z]) => one.label.startsWith(z) || one.label.startsWith(a))
        const [from, to] = pair ? (one.label.startsWith(pair[1]) ? [pair[1], pair[0]] : pair) : ['', '']
        return { ...one, label: one.label.replace(from, to) }
      })
    }
  }
  const act = (a: Done): void => {
    const keys = (a.keys ?? []).join('+')
    if (a.type === 'open-app') {
      const words = /[?&](?:search_query|q|query)=([^&]+)/.exec(a.app ?? '')?.[1]
      // The page that was coming before it has its name already, and does not go back to the old one.
      if (coming && time() >= coming.named) scene = { ...scene, title: coming.scene.title }
      if (/youtube\.com\/results/.test(a.app ?? '')) return show({ ...found(decodeURIComponent(words ?? '').replace(/\+/g, ' ')), ...{ app: 'Google Chrome', elements: turned(sceneFor('chrome-youtube-results', lang), listed, (label) => `${decodeURIComponent(words ?? '')} ${label}`), title: `${decodeURIComponent(words ?? '')} - YouTube - Chrome` } })
      if (/^https:\/\/www\.youtube\.com\/?$/.test(a.app ?? '')) return leave({ ...sceneFor('chrome-youtube-results', lang), title: 'YouTube - Chrome' })
      if (/^https?:/.test(a.app ?? '')) return leave({ ...sceneFor('chrome-article', lang), title: `${words ? decodeURIComponent(words) : /\.naver\.com\/?$/.test(a.app!) ? 'NAVER' : new URL(a.app!).host} - Chrome` })
      const next = options.onApp?.(a.app ?? '')
      // In front already: its window stays as it is.
      if (!next && (scene.app.toLowerCase() === (a.app ?? '').toLowerCase() || (NOTES.test(scene.app) && NOTES.test(a.app ?? '')))) return
      scene = next ?? { app: a.app ?? '', title: '', elements: [], menu: [], sound: scene.sound }
      return
    }
    if (a.type === 'type' && a.submit) {
      const own = options.onFound?.(a.text ?? '', (searches += 1))
      into.gone = own === 'lost'
      return own === 'lost' ? undefined : leave(own ?? found(a.text ?? ''))
    }
    if (a.type === 'scroll' && options.onScroll) return show(options.onScroll(scene, a), 150)
    // On a page that is there by half as well.
    const { elements } = look()
    if (a.type === 'click' && coming && elements !== scene.elements) arrive()
    if (a.type === 'click') return press(elements.find((one) => one.label === a.label && (a.x === undefined || Math.abs(one.x - a.x) < 2)) ?? elements.find((one) => one.label === a.label))
    if (a.type !== 'key') return
    turn(keys)
    if (keys === 'cmd+t') scene = { ...scene, title: '새 탭 - Chrome', elements: [], field: { role: 'TextField', label: '주소창 및 검색창', editable: true, secure: false } }
    else if (/^cmd\+(?:f|k|g|alt\+f|shift\+f)$/.test(keys)) scene = { ...scene, field: FIND }
    else if (keys === 'cmd+shift+n' && scene.app === 'Finder') scene = field('TextField', '이름')
    // The name of what is chosen can be written over, and Return keeps it.
    else if (keys === 'enter' && scene.app === 'Finder') scene = scene.field ? { ...scene, field: undefined as never } : field('TextField', '이름')
    else if (keys === 'enter' && scene.field?.role === 'SearchField') show({ ...scene, field: undefined as never })
    else if (keys === 'shift+n' && browser()) show({ ...scene, title: `next ${scene.title}` })
    else if (keys === 'cmd+.') coming = undefined
    else if (/^cmd\+(?:\[|left)$/.test(keys) && browser() && past.length > 0) show(past.pop()!, Math.min(loads, 400))
    else if (keys === 'cmd+w' && options.newTabs && past.length > 0) show(past.pop()!, Math.min(loads, 100))
    else if (/^cmd\+(?:\[|\]|left|right)$/.test(keys) && browser()) show({ ...sceneFor('chrome-article', lang), title: 'before - Chrome' })
  }
  /** "메모 고정" says "메모 고정 해제" once it was run. */
  const halve = (path: readonly string[]): void => {
    const whole = path.join(' > ')
    const pair = HALVES.find(([a, z]) => a === path.at(-1) || z === path.at(-1))
    if (pair) scene = { ...scene, menu: scene.menu.map((one) => (one.path.join(' > ') === whole ? { ...one, path: [...one.path.slice(0, -1), pair[0] === path.at(-1) ? pair[1] : pair[0]] } : one)) }
  }
  let text = ''
  const note = (what: string): void => { did.push(what); at.push(time()) }
  const picture = (): string => {
    const now = look()
    const [listed, played] = [now.elements.map((one) => one.label).join(''), options.plays?.(now) ? ` ${Math.floor(time() / 30)}` : '']
    return options.stream ? `${now.app}|${now.title}|${listed}|${JSON.stringify([now.field, now.elements.map((one) => one.on)])}${options.marks ? acts : ''}${played}` : `f${acts}${now.title}${listed.length}${played}`
  }
  const sleep = async (ms: number): Promise<void> => { if (options.timers) await new Promise((done) => setTimeout(done, ms)); else clock += ms }
  /** What the stream showed last and since when, and what was looked at last. */
  let [shown, since, seen] = ['', 0, '']
  const watch = (): void => { const now = picture(); if (now !== shown) [shown, since] = [now, time()] }
  if (options.stream) setInterval(watch, 10)
  const read = <T>(what: () => T) => async (): Promise<T> => { if (options.reads) await sleep(options.reads); return what() }
  const execute = async (told: Done): Promise<{ ok: boolean }> => {
    acts += 1
    look()
    const a = told.type === 'key' ? { ...told, keys: asOnMac(told.keys ?? [], coming !== undefined) } : told
    if (focusing && /^(?:key|type)$/.test(a.type)) { note('to the page'); return { ok: true } }
    if (a.type === 'key') note(`key ${(a.keys ?? []).join('+')}`)
    else if (a.type === 'type') note(`type "${a.text}"`)
    else if (a.type === 'open-app') note(`open ${a.app}`)
    else if (a.type === 'scroll') note(`scroll ${a.dy ?? 0}`)
    else if (a.type !== 'done' && a.type !== 'wait') note(`${a.type}${a.label ? ` “${a.label}”` : ''}`)
    if (a.type === 'type') text = a.text ?? ''
    // Written, then Return: what is looked up, or in Finder the name of a file.
    if (a.type === 'key' && /^(?:enter|return)$/i.test((a.keys ?? []).join('+')) && text && scene.app !== 'Finder') { act({ type: 'type', text, submit: true }); text = '' } else if (a.type !== 'type') act(a)
    return { ok: true }
  }
  const pressed = async (handle: string): Promise<boolean> => {
    acts += 1
    const one = look().elements[Number(handle.slice(1))]
    note(`click “${one?.label}”`)
    press(one)
    return true
  }
  const app = (): { name: string; title: string; file?: string } => ({ name: look().app, title: look().title, ...(look().file ? { file: look().file } : {}) })
  return {
    did, at,
    scene: look,
    put: (next) => { [scene, coming, focusing] = [next, undefined, undefined] },
    now: () => time(),
    sleep,
    platform: {
      driver: { id: 'fake', execute, releaseKeys: async () => undefined },
      activeApp: app,
      refreshActiveApp: async () => app(),
      appBehindFreedive: () => look().app,
      frontWindowBounds: () => display.bounds,
      visibleElements: () => handles(look().elements),
      refreshElements: read(() => handles(look().elements)),
      ...(options.stream ? { labelsNow: async () => look().elements.map((one) => one.label) } : {}),
      ...(options.texts ? { readTexts: async () => options.texts!(look()) } : {}),
      focusedField: () => look().field ?? null,
      isSecureFieldFocused: () => false,
      // As on a Mac: what was read of the app before says nothing of the one in front now.
      menuCommands: () => (menuOf === look().app ? look().menu : null),
      refreshMenu: async () => { menuOf = look().app; return look().menu },
      pressMenu: async (path: string[]) => { acts += 1; note(`menu ${path.join(' > ')}`); halve(path); return { ok: true } },
      pressElement: pressed,
      setElement: async (handle: string, value: boolean) => { acts += 1; note(`set “${look().elements[Number(handle.slice(1))]?.label}” ${value}`); return value },
      focusElement: async (handle: string) => {
        const one = look().elements[Number(handle.slice(1))]
        note(`focus “${one?.label}”`)
        if (options.swaps && !swapped) return (swapped = true)
        if (one && /field|combo|textarea/i.test(one.role)) [focusing, into] = [{ at: time() + (options.busy ?? 0), field: field(one.role, one.label) }, { handle, gone: false }]
        return true
      },
      placeNow: async (handle: string) => ((into.gone && handle === into.handle) || (swapped && handle.startsWith('h')) ? 'gone' : null),
      soundNow: async () => look().sound,
      ...(options.leads?.all ? { allLinks: async () => options.leads!.all!(look()), bringUp: async (handle: string) => { note(`up ${handle}`); show(options.leads!.up!(handle), 100); return true } } : {}),
      ...(options.leads ? { pageLinks: async (asked: string[]) => ({ page: typeof options.leads!.page === 'string' ? options.leads!.page : options.leads!.page(look()), to: asked.map((handle) => options.leads!.to(look().elements[Number(handle.slice(1))]!)) }) } : {}),
      hasApp: (name: string) => apps.some((one) => one.toLowerCase() === name.toLowerCase()),
      installedApps: () => apps.map((name) => ({ name })),
      appCalled: (name: string) => options.called?.[name],
      resolveApp: async (query: string) => (apps.some((one) => one.toLowerCase() === query.toLowerCase()) || /^https?:|\.\w+$/.test(query) ? { ok: true, name: query } : { ok: false, reason: 'not-found', candidates: [] }),
      defaultBrowser: () => 'Google Chrome',
      refocusTarget: async () => true,
      reachesElement: async () => true,
      pressIfCovered: async () => false
    },
    frames: {
      snapshot: async () => { seen = picture(); return { mimeType: 'image/jpeg', dataBase64: seen, width: 640, height: 640, display, capturedAt: time() } },
      ...(options.stream ? { motion: async (ms: number, still?: number) => {
        const until = time() + ms
        const done = (): boolean => { watch(); return still === undefined ? shown !== seen : time() - since >= still }
        while (!done() && time() < until) await sleep(Math.min(10, until - time()))
        const is = done()
        if (is && still === undefined) seen = shown
        return is
      } } : {}),
      diffFrames: async (a: { dataBase64: string }, b: { dataBase64: string }) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 9, changedRatio: 0.2, frameScore: 9, frameChangedRatio: 0.2 })
    }
  }
}
