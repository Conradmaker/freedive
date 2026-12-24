import type { Mood } from '@/components/brand/Buddy'
import type { Dict } from '@/i18n'

/** Parts of the drawn desktop the pointer can go to: each carries `data-t` with this name. */
export type Target = 'rest' | 'row' | 'slot' | 'field' | 'send' | 'archive'
export type Mark = 'press' | 'write' | 'open' | 'good' | 'look' | 'hand'

export interface Scene {
  open: boolean
  front: 'mail' | 'cal'
  event: boolean
  typed: boolean
  sent: boolean
  ring: boolean
}

export interface Frame {
  ms: number
  mood: Mood
  text: string
  mark?: Mark
  /** Said by the visitor: comes in a word at a time beside the voice bars. */
  voice?: boolean
  busy?: boolean
  to?: Target
  press?: boolean
  ask?: boolean
  /** Nobody answered: the button is seen being pressed, so nothing goes out by itself. */
  given?: boolean
  set?: Partial<Scene>
}

export type Answer = 'allow' | 'deny' | null

const START: Scene = { open: false, front: 'mail', event: false, typed: false, sent: false, ring: false }

export function script(t: Dict['demo'], tab: number, answer: Answer): { start: Scene; frames: Frame[] } {
  const ask = t.tabs[tab]?.ask ?? ''
  if (tab === 0) {
    return {
      start: START,
      frames: [
        { ms: 700, mood: 'rest', text: t.idle, to: 'rest' },
        { ms: 2500, mood: 'listening', text: ask, voice: true },
        { ms: 900, mood: 'thinking', text: t.look, mark: 'look', busy: true },
        { ms: 900, mood: 'acting', text: t.openMail, mark: 'press', busy: true, to: 'row' },
        { ms: 1100, mood: 'acting', text: t.openMail, mark: 'press', press: true, set: { open: true } },
        { ms: 1200, mood: 'acting', text: t.openCal, mark: 'open', busy: true, set: { front: 'cal' } },
        { ms: 900, mood: 'acting', text: t.addEvent, mark: 'write', busy: true, to: 'slot' },
        { ms: 900, mood: 'acting', text: t.addEvent, mark: 'write', press: true, set: { event: true } },
        { ms: 2800, mood: 'done', text: t.doneMeeting, mark: 'good' }
      ]
    }
  }
  if (tab === 1) {
    const end: Frame[] =
      answer === 'deny'
        ? [{ ms: 3000, mood: 'paused', text: t.denied, mark: 'hand' }]
        : [
            { ms: 900, mood: 'acting', text: t.sending, mark: 'press', press: true, set: { sent: true } },
            { ms: 2800, mood: 'done', text: t.doneSent, mark: 'good' }
          ]
    return {
      start: { ...START, open: true },
      frames: [
        { ms: 600, mood: 'rest', text: t.idle, to: 'rest' },
        { ms: 1900, mood: 'listening', text: ask, voice: true },
        { ms: 800, mood: 'thinking', text: t.look, mark: 'look', busy: true },
        { ms: 900, mood: 'acting', text: t.typing, mark: 'write', busy: true, to: 'field' },
        { ms: 2500, mood: 'acting', text: t.typing, mark: 'write', busy: true, press: true, set: { typed: true } },
        { ms: 5200, mood: 'asking', text: t.askTitle, ask: true, to: 'send' },
        { ms: 560, mood: 'asking', text: t.askTitle, ask: true, given: true },
        ...end
      ]
    }
  }
  return {
    start: { ...START, open: true },
    frames: [
      { ms: 600, mood: 'rest', text: t.idle, to: 'rest' },
      { ms: 1800, mood: 'listening', text: ask, voice: true },
      { ms: 1000, mood: 'acting', text: t.look, mark: 'look', busy: true, to: 'archive' },
      { ms: 4200, mood: 'speaking', text: t.here, mark: 'look', set: { ring: true } }
    ]
  }
}

/** Everything that has happened by this frame. */
export function sceneAt(start: Scene, frames: Frame[], index: number): Scene {
  return frames.slice(0, index + 1).reduce<Scene>((scene, frame) => ({ ...scene, ...frame.set }), start)
}

export function targetAt(frames: Frame[], index: number): Target {
  for (let i = Math.min(index, frames.length - 1); i >= 0; i--) {
    const to = frames[i]?.to
    if (to) return to
  }
  return 'rest'
}
