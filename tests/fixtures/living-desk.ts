// A desk whose screens answer: a search brings its results a second later, a link its page, a sort another order. The screens are
// those of scenes.ts; what a page does while it loads is as seen on 24 real ones (the title first, half of the list, then all of it).
import type { ScreenElement } from '../../src/main/core/element-table'
import { sceneFor, type Scene } from './scenes'

const display = { id: 1, name: 'd', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const VIDEO = /\d+\s*(?:초|seconds|秒|秒钟|सेकंड)$/
const FIND = { role: 'SearchField', label: 'Search', editable: true, secure: false }
type Done = { type: string; keys?: string[]; text?: string; app?: string; dy?: number; label?: string; submit?: boolean; x?: number; y?: number }

export interface LivingDesk {
  /** What was done, in order: 'key cmd+t', 'click “뉴스”', 'type "고양이"'. */
  did: string[]
  /** When each of them was done. */
  at: number[]
  scene: () => Scene
  now: () => number
  sleep: (ms: number) => Promise<void>
  platform: Record<string, unknown>
  frames: Record<string, unknown>
}

export interface DeskOptions {
  /** How long a page takes to come. */
  loads?: number
  apps?: readonly string[]
  onApp?: (name: string) => Scene | undefined
  /** No page ever comes. */
  never?: boolean
  /** The results for these words, the how manieth search this is; 'lost' when the page did not hear it. */
  onFound?: (words: string, times: number) => Scene | 'lost' | undefined
  onScroll?: (scene: Scene) => Scene
  /** Where a listed link leads, the page's own address, and how large a thing on it is. */
  leads?: { page: string; to: (one: ScreenElement) => string | null; size?: (one: ScreenElement) => readonly [width: number, height: number] }
}

export function livingDesk(front: string, lang: string, options: DeskOptions = {}): LivingDesk {
  const loads = options.loads ?? 900
  const apps = options.apps ?? []
  let clock = 1_000_000
  let scene = sceneFor(front, lang)
  let coming: { at: number; scene: Scene } | undefined
  let acts = 0
  let searches = 0
  /** The field with the cursor, and whether the page put another in its place. */
  let into = { handle: '', gone: false }
  const did: string[] = []
  const at: number[] = []
  const browser = (): boolean => scene.app === 'Google Chrome'
  const handles = (elements: readonly ScreenElement[]): ScreenElement[] => elements.map((one, index) => {
    const [width, height] = options.leads?.size?.(one) ?? [one.width, one.height]
    return { ...one, width, height, axHandle: `h${index}`, pressable: true } as ScreenElement
  })
  const show = (next: Scene, after = loads): void => { if (!options.never) coming = { at: clock + after, scene: next } }
  const look = (): Scene => {
    if (coming && clock >= coming.at) [scene, coming] = [coming.scene, undefined]
    // YouTube changes the name of the page at once and leaves the old list there for most of a second.
    else if (coming && /YouTube/.test(scene.title) && /YouTube/.test(coming.scene.title) && clock >= coming.at - 700 && clock < coming.at - 250) return { ...scene, title: coming.scene.title }
    // The title and the first half are there a little sooner.
    else if (coming && coming.scene.title !== scene.title && clock >= coming.at - 250) return { ...coming.scene, elements: coming.scene.elements.slice(0, Math.floor(coming.scene.elements.length / 2)) }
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
    if (!one || !browser()) return
    const { label } = one
    if (/check ?box/i.test(one.role)) scene = { ...scene, elements: scene.elements.map((other) => (other === one || other.label === label ? { ...other, on: other.on !== true } : other)) }
    if (VIDEO.test(label)) return show({ ...sceneFor('chrome-youtube-video', lang), title: `${label.replace(/\s*\d+\s*(?:분|minutes|分|分钟|मिनट).*$/, '')} - YouTube - 오디오 재생 - Chrome` })
    if (scene.elements.some(listed) && !VIDEO.test(scene.elements.find(listed)!.label) && one.y === 150) return show({ ...scene, elements: turned(scene, listed) })
    if (/^(?:다음|Next|次へ|下一页|अगला)$/.test(label) && one.y === 960) return show({ ...scene, elements: turned(scene, listed, (name) => `B ${name}`) })
    if (/link/i.test(one.role)) show({ ...sceneFor('chrome-article', lang), title: `${label} - Chrome` })
  }
  const act = (a: Done): void => {
    const keys = (a.keys ?? []).join('+')
    if (a.type === 'open-app') {
      const words = /[?&](?:search_query|q|query)=([^&]+)/.exec(a.app ?? '')?.[1]
      if (/youtube\.com\/results/.test(a.app ?? '')) return show({ ...found(decodeURIComponent(words ?? '').replace(/\+/g, ' ')), ...{ app: 'Google Chrome', elements: turned(sceneFor('chrome-youtube-results', lang), listed, (label) => `${decodeURIComponent(words ?? '')} ${label}`), title: `${decodeURIComponent(words ?? '')} - YouTube - Chrome` } })
      if (/^https?:/.test(a.app ?? '')) return show({ ...sceneFor('chrome-article', lang), title: `${words ? decodeURIComponent(words) : new URL(a.app!).host} - Chrome` })
      const next = options.onApp?.(a.app ?? '')
      scene = next ?? { app: a.app ?? '', title: '', elements: [], menu: [], sound: scene.sound }
      return
    }
    if (a.type === 'type' && a.submit) {
      const own = options.onFound?.(a.text ?? '', (searches += 1))
      into.gone = own === 'lost'
      return own === 'lost' ? undefined : show(own ?? found(a.text ?? ''))
    }
    if (a.type === 'scroll' && options.onScroll) return show(options.onScroll(scene), 150)
    if (a.type === 'click') return press(scene.elements.find((one) => one.label === a.label && (a.x === undefined || Math.abs(one.x - a.x) < 2)) ?? scene.elements.find((one) => one.label === a.label))
    if (a.type !== 'key') return
    if (keys === 'cmd+t') scene = { ...scene, title: '새 탭 - Chrome', elements: [], field: { role: 'TextField', label: '주소창 및 검색창', editable: true, secure: false } }
    else if (/^cmd\+(?:f|k|g|alt\+f|shift\+f)$/.test(keys)) scene = { ...scene, field: FIND }
    else if (keys === 'cmd+shift+n' && scene.app === 'Finder') scene = field('TextField', '이름')
    else if (keys === 'enter' && scene.field?.role === 'SearchField') show({ ...scene, field: undefined as never })
    else if (keys === 'shift+n' && browser()) show({ ...scene, title: `next ${scene.title}` })
    else if (/^cmd\+(?:\[|\]|left|right)$/.test(keys) && browser()) show({ ...sceneFor('chrome-article', lang), title: 'before - Chrome' })
  }
  let text = ''
  const note = (what: string): void => { did.push(what); at.push(clock) }
  const execute = async (a: Done): Promise<{ ok: boolean }> => {
    acts += 1
    if (a.type === 'key') note(`key ${(a.keys ?? []).join('+')}`)
    else if (a.type === 'type') note(`type "${a.text}"`)
    else if (a.type === 'open-app') note(`open ${a.app}`)
    else if (a.type === 'scroll') note(`scroll ${a.dy ?? 0}`)
    else if (a.type !== 'done' && a.type !== 'wait') note(`${a.type}${a.label ? ` “${a.label}”` : ''}`)
    if (a.type === 'type') text = a.text ?? ''
    // Written, then Return: what is looked up.
    if (a.type === 'key' && /^(?:enter|return)$/i.test((a.keys ?? []).join('+')) && text) { act({ type: 'type', text, submit: true }); text = '' } else if (a.type !== 'type') act(a)
    return { ok: true }
  }
  const pressed = async (handle: string): Promise<boolean> => {
    acts += 1
    const one = look().elements[Number(handle.slice(1))]
    note(`click “${one?.label}”`)
    press(one)
    return true
  }
  const app = (): { name: string; title: string } => ({ name: look().app, title: look().title })
  return {
    did, at,
    scene: look,
    now: () => clock,
    sleep: async (ms) => { clock += ms },
    platform: {
      driver: { id: 'fake', execute, releaseKeys: async () => undefined },
      activeApp: app,
      refreshActiveApp: async () => app(),
      appBehindFreedive: () => look().app,
      frontWindowBounds: () => display.bounds,
      visibleElements: () => handles(look().elements),
      refreshElements: async () => handles(look().elements),
      focusedField: () => look().field ?? null,
      isSecureFieldFocused: () => false,
      menuCommands: () => look().menu,
      refreshMenu: async () => look().menu,
      pressMenu: async (path: string[]) => { acts += 1; note(`menu ${path.join(' > ')}`); return { ok: true } },
      pressElement: pressed,
      setElement: async (handle: string, value: boolean) => { acts += 1; note(`set “${look().elements[Number(handle.slice(1))]?.label}” ${value}`); return value },
      focusElement: async (handle: string) => {
        const one = look().elements[Number(handle.slice(1))]
        note(`focus “${one?.label}”`)
        if (one && /field|combo|textarea/i.test(one.role)) [scene, into] = [field(one.role, one.label), { handle, gone: false }]
        return true
      },
      placeNow: async (handle: string) => (into.gone && handle === into.handle ? 'gone' : null),
      soundNow: async () => look().sound,
      ...(options.leads ? { pageLinks: async (asked: string[]) => ({ page: options.leads!.page, to: asked.map((handle) => options.leads!.to(look().elements[Number(handle.slice(1))]!)) }) } : {}),
      hasApp: (name: string) => apps.some((one) => one.toLowerCase() === name.toLowerCase()),
      installedApps: () => apps.map((name) => ({ name })),
      resolveApp: async (query: string) => (apps.some((one) => one.toLowerCase() === query.toLowerCase()) || /^https?:|\.\w+$/.test(query) ? { ok: true, name: query } : { ok: false, reason: 'not-found', candidates: [] }),
      defaultBrowser: () => 'Google Chrome',
      refocusTarget: async () => true,
      reachesElement: async () => true,
      pressIfCovered: async () => false
    },
    frames: {
      snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: `f${acts}${look().title}${look().elements.map((one) => one.label).join('').length}`, width: 640, height: 640, display, capturedAt: clock }),
      diffFrames: async (a: { dataBase64: string }, b: { dataBase64: string }) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0 } : { score: 9, changedRatio: 0.2, frameScore: 9, frameChangedRatio: 0.2 })
    }
  }
}
