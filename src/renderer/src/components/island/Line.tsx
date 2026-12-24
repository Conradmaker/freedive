import type { Action } from '@shared/actions'
import {
  IconApps,
  IconArrowsMove,
  IconCheck,
  IconClick,
  IconClock,
  IconCursorText,
  IconDownload,
  IconEye,
  IconHandStop,
  IconInfoCircle,
  IconKeyboard,
  IconMessageCircle,
  IconPlayerStop,
  IconX
} from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { VoiceTrace } from '../session/VoiceTrace'
import { cx } from '../ui'

/** What the folded island says: one short line, one mark. */
export interface Line {
  /** The same id: the words change in place (speech as it is heard). A new id: the old line melts into the new one. */
  id: string
  text: string
  mark?: Action['type'] | 'voice' | 'hand' | 'check' | 'stopped' | 'info' | 'failed' | 'question'
  /** Light runs over it while it works. */
  busy?: boolean
  /** What it did last, for a line that says it is thinking: shown first if it was not on screen yet. */
  after?: Line
  /** Speech as it comes: when it is too long, its newest words stay in view. */
  live?: boolean
}

/** A step stays readable at least this long, however fast the steps come; then the island shows the newest one. */
const READ_MS = 420
/** Between two steps it thinks for a moment: the last step stays up through that instead of blinking to "Thinking". */
const PAUSE_MS = 900
const MELT_MS = 260

/**
 * The line to show now: no faster than it can be read, and quiet through the short gaps between steps. Steps can come and
 * go faster than that; the last one is always shown before it says it is thinking again.
 * `seen`: the island is a line now; until then nothing was read, so it starts with what is true at that moment.
 */
export function useSteadyLine(line: Line, seen: boolean): Line {
  const [state, setState] = useState({ shown: line, seen })
  if (state.seen !== seen) setState({ shown: line, seen })
  const shown = state.seen === seen ? state.shown : line
  const since = useRef(0)
  const lastStep = useRef('')
  if (shown.id.startsWith('step:')) lastStep.current = shown.id
  const next = line.after && line.after.id !== lastStep.current ? line.after : line
  const latest = useRef(next)
  latest.current = next
  useEffect(() => {
    if (!seen || next.id === shown.id) return
    const gap = next.id === 'thinking' && shown.id.startsWith('step:') ? PAUSE_MS : READ_MS
    const show = (): void => {
      since.current = Date.now()
      setState({ shown: latest.current, seen: true })
    }
    const left = since.current + gap - Date.now()
    if (left <= 0) {
      show()
      return
    }
    const timer = setTimeout(show, left)
    return () => clearTimeout(timer)
  }, [next.id, shown.id, seen])
  return next.id === shown.id ? next : shown
}

const MARKS = {
  click: [IconClick, 'press'],
  'double-click': [IconClick, 'press'],
  'triple-click': [IconClick, 'press'],
  'right-click': [IconClick, 'press'],
  move: [IconClick, 'press'],
  drag: [IconArrowsMove, 'move'],
  scroll: [IconArrowsMove, 'move'],
  type: [IconCursorText, 'write'],
  key: [IconKeyboard, 'write'],
  'open-app': [IconApps, 'open'],
  'install-app': [IconDownload, 'open'],
  wait: [IconClock, 'look'],
  inspect: [IconEye, 'look'],
  read: [IconEye, 'look'],
  say: [IconMessageCircle, 'look'],
  annotate: [IconEye, 'look'],
  check: [IconCheck, 'good'],
  hand: [IconHandStop, 'look'],
  stopped: [IconPlayerStop, 'look'],
  info: [IconInfoCircle, 'open'],
  failed: [IconX, 'bad'],
  question: [IconMessageCircle, 'write']
} as const

/** affectUI Agent Island gives each kind of step its own small colored icon. */
export function StepMark({ mark }: { mark: Line['mark'] }): React.JSX.Element | null {
  const found = mark ? (MARKS as Record<string, (typeof MARKS)[keyof typeof MARKS] | undefined>)[mark] : undefined
  if (!found) return null
  const [Icon, tone] = found
  return <Icon size={16} className={`fl-mark is-${tone}`} aria-hidden="true" />
}

function Words({ line, gone, level }: { line: Line; gone?: boolean; level: number }): React.JSX.Element {
  const size = gone ? {} : { 'data-size': 'words' }
  return (
    <span className={cx('fl-line', gone && 'is-gone', line.live && 'is-live', line.live && line.id === 'ask' && 'has-words')} aria-hidden={gone || undefined}>
      <span className="fl-natural">
        {line.mark === 'voice' ? <VoiceTrace level={gone ? 0 : level} /> : <StepMark mark={line.mark} />}
        <span className="fl-slide">
          <span className={cx('fl-text', line.busy && 'shimmer')} data-text={line.text} {...size}>
            {line.text}
          </span>
        </span>
      </span>
    </span>
  )
}

/** How wide the line on top wants to be: its mark, all of its words, and the room around them (panel.css). */
export function lineWidth(inside: HTMLElement): number | undefined {
  const text = inside.querySelector<HTMLElement>('.fl-line:not(.is-gone) .fl-text')
  const mark = text?.closest('.fl-natural')?.firstElementChild
  if (!text || !mark) return undefined
  return 22 + text.offsetWidth + (mark.contains(text) ? 0 : 8 + mark.getBoundingClientRect().width)
}

/** One line melting into the next: the old one blurs away while the new one comes into focus over it. */
export function LineRoll({ line, level }: { line: Line; level: number }): React.JSX.Element {
  const [old, setOld] = useState<Line | null>(null)
  const before = useRef(line)
  useEffect(() => {
    const was = before.current
    before.current = line
    if (was.id === line.id) return
    setOld(was)
    const timer = setTimeout(() => setOld(null), MELT_MS)
    return () => clearTimeout(timer)
  }, [line])
  return (
    <span className="fl-say">
      {old && old.id !== line.id && <Words key={`old:${old.id}`} line={old} level={level} gone />}
      <Words key={line.id} line={line} level={level} />
    </span>
  )
}
