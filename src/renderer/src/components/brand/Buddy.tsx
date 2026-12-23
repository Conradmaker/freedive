import { useId } from 'react'
import { cx } from '../ui'
import './buddy.css'

/** How the cloud feels: one face, one tint and one way of moving for each state of a task. */
export type BuddyMood = 'rest' | 'listening' | 'thinking' | 'acting' | 'speaking' | 'asking' | 'paused' | 'done' | 'error'

/**
 * Freedive's cloud: our own outline (a few round puffs, traced from the middle), lit from inside with a white rim and
 * pill eyes, after affectUI's Frost Cloud and Glow Cloud. Every pose has the same points, so one melts into the next.
 */
const POSES = {
  rest: 'M102.9 60.0C102.9 62.6 103.6 65.0 103.9 67.7C104.3 70.5 105.2 73.5 105.0 76.4C104.9 79.2 104.3 82.3 103.0 84.9C101.8 87.4 99.8 89.8 97.6 91.6C95.4 93.3 92.5 94.7 89.8 95.5C87.0 96.3 83.7 95.9 81.1 96.5C78.4 97.0 76.4 97.8 74.1 98.7C71.8 99.7 69.8 101.2 67.4 102.1C65.1 103.1 62.6 104.3 60.0 104.7C57.4 105.1 54.7 105.2 52.1 104.7C49.6 104.2 47.0 103.2 44.8 101.8C42.6 100.5 40.7 98.3 38.9 96.5C37.1 94.8 35.6 92.8 33.7 91.3C31.8 89.8 29.6 88.8 27.3 87.4C24.9 86.1 21.9 85.1 19.6 83.3C17.3 81.5 15.0 79.4 13.5 76.9C11.9 74.5 10.8 71.6 10.3 68.8C9.8 65.9 9.8 62.8 10.5 60.0C11.2 57.2 12.6 54.3 14.2 51.9C15.8 49.5 18.4 47.5 20.2 45.5C21.9 43.5 23.7 41.9 24.9 39.7C26.1 37.6 26.5 35.1 27.4 32.7C28.4 30.2 29.2 27.3 30.6 25.0C32.1 22.6 34.0 20.4 36.1 18.6C38.2 16.8 40.8 15.4 43.4 14.4C46.0 13.5 48.9 12.9 51.7 12.9C54.5 12.9 57.4 13.4 60.0 14.3C62.6 15.2 65.1 16.8 67.4 18.2C69.6 19.7 71.4 21.8 73.5 23.0C75.6 24.2 77.6 24.8 79.9 25.5C82.2 26.3 84.9 26.4 87.4 27.3C90.0 28.1 92.7 29.1 94.9 30.7C97.1 32.2 99.2 34.3 100.6 36.5C102.1 38.8 103.2 41.5 103.7 44.1C104.2 46.7 103.9 49.6 103.7 52.3C103.6 54.9 102.9 57.4 102.9 60.0Z',
  swell: 'M105.2 60.0C105.4 62.7 106.4 65.3 106.9 68.3C107.4 71.2 108.4 74.5 108.3 77.6C108.2 80.6 107.3 83.8 106.0 86.6C104.7 89.3 102.6 91.9 100.3 93.8C98.0 95.7 94.9 97.2 91.9 98.1C89.0 98.9 85.3 98.5 82.5 98.9C79.6 99.3 77.2 99.7 74.7 100.5C72.3 101.3 70.2 102.9 67.7 103.9C65.3 104.9 62.7 106.1 60.0 106.6C57.3 107.1 54.4 107.2 51.8 106.7C49.1 106.2 46.4 105.1 44.1 103.7C41.8 102.3 40.0 99.9 38.0 98.1C36.0 96.3 34.5 94.4 32.4 92.9C30.2 91.5 27.8 90.5 25.2 89.2C22.6 87.9 19.3 86.8 16.8 85.0C14.3 83.1 11.9 80.7 10.3 78.1C8.6 75.5 7.5 72.4 6.9 69.4C6.4 66.3 6.4 63.0 7.1 60.0C7.8 57.0 9.3 53.9 11.0 51.4C12.7 48.8 15.5 46.7 17.3 44.5C19.2 42.3 21.0 40.5 22.2 38.2C23.5 35.9 23.9 33.2 24.9 30.6C25.9 27.9 26.8 24.8 28.4 22.3C29.9 19.8 32.0 17.4 34.3 15.6C36.7 13.7 39.4 12.2 42.2 11.1C45.0 10.1 48.1 9.5 51.1 9.5C54.1 9.4 57.2 9.9 60.0 10.8C62.8 11.7 65.6 13.3 68.0 14.9C70.4 16.5 72.2 19.0 74.4 20.4C76.6 21.9 78.5 22.9 80.9 23.8C83.3 24.7 86.0 25.0 88.6 25.9C91.2 26.8 94.2 27.8 96.5 29.4C98.8 31.0 100.9 33.2 102.4 35.5C104.0 37.8 105.1 40.6 105.7 43.4C106.2 46.1 105.8 49.2 105.7 51.9C105.6 54.7 105.0 57.3 105.2 60.0Z',
  tuck: 'M104.8 60.0C105.1 62.6 105.2 65.2 105.3 68.0C105.4 70.8 105.8 73.7 105.6 76.6C105.3 79.5 105.0 82.6 103.9 85.4C102.8 88.1 101.2 90.8 99.1 92.8C97.1 94.9 94.2 96.4 91.4 97.5C88.7 98.5 85.3 98.5 82.6 99.1C79.9 99.8 77.5 100.4 75.0 101.3C72.5 102.1 70.3 103.3 67.8 104.1C65.3 104.9 62.6 105.8 60.0 106.1C57.4 106.4 54.5 106.3 51.9 105.8C49.3 105.3 46.8 104.1 44.4 102.8C42.0 101.6 40.0 99.8 37.8 98.5C35.6 97.1 33.4 95.8 31.1 94.5C28.7 93.2 26.1 92.1 23.6 90.5C21.1 89.0 18.3 87.4 16.3 85.3C14.2 83.1 12.4 80.5 11.3 77.7C10.3 75.0 9.8 71.8 10.0 68.8C10.2 65.9 11.1 62.7 12.4 60.0C13.7 57.3 16.0 54.8 17.8 52.6C19.5 50.3 21.6 48.5 23.2 46.6C24.7 44.7 26.0 42.9 27.3 41.1C28.6 39.3 29.6 37.4 30.9 35.6C32.2 33.8 33.5 31.9 35.1 30.4C36.8 28.9 38.7 27.6 40.7 26.6C42.7 25.6 44.8 24.7 47.0 24.3C49.2 23.9 51.5 23.8 53.6 24.0C55.8 24.1 58.0 24.6 60.0 25.2C62.0 25.8 63.9 26.9 65.7 27.8C67.5 28.7 69.0 29.7 70.7 30.5C72.4 31.3 74.0 31.9 75.9 32.5C77.7 33.2 79.6 33.6 81.7 34.2C83.8 34.8 86.1 35.2 88.4 36.2C90.7 37.1 93.3 38.1 95.3 39.6C97.4 41.1 99.3 43.1 100.7 45.2C102.1 47.3 102.9 49.8 103.6 52.3C104.3 54.8 104.5 57.4 104.8 60.0Z'
} as const

const POSE: Record<BuddyMood, keyof typeof POSES> = {
  rest: 'rest',
  listening: 'swell',
  thinking: 'rest',
  acting: 'rest',
  speaking: 'swell',
  asking: 'swell',
  paused: 'tuck',
  done: 'swell',
  error: 'tuck'
}

/**
 * @param level the voice being heard, 0-1: the cloud swells with it
 * @param look  where it looks, -1..1 each way: at its own pointer while it works
 */
export function Buddy({
  mood,
  level = 0,
  look,
  size = 72,
  className
}: {
  mood: BuddyMood
  level?: number
  look?: { x: number; y: number }
  size?: number
  className?: string
}): React.JSX.Element {
  const id = useId()
  const url = (name: string): string => `url(#${id}${name})`
  const pose = { d: `path('${POSES[POSE[mood]]}')` } as React.CSSProperties
  return (
    <span
      className={cx('buddy', className)}
      data-mood={mood}
      aria-hidden="true"
      style={
        {
          width: size,
          height: size,
          '--buddy-level': Math.min(1, Math.max(0, level)).toFixed(2),
          '--buddy-x': (look?.x ?? 0).toFixed(2),
          '--buddy-y': (look?.y ?? 0).toFixed(2)
        } as React.CSSProperties
      }
    >
      <svg viewBox="0 0 120 120" width={size} height={size} overflow="visible">
        <defs>
          <radialGradient id={`${id}core`} cx="0.5" cy="0.6" r="0.6">
            <stop offset="0.05" className="buddy-core" />
            <stop offset="0.6" className="buddy-mid" />
            <stop offset="1" className="buddy-edge" />
          </radialGradient>
          <filter id={`${id}rim`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3.8" />
          </filter>
          <filter id={`${id}shine`} x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
          <clipPath id={`${id}clip`}>
            <path className="buddy-shape" style={pose} />
          </clipPath>
        </defs>
        <g className="buddy-float">
          <g className="buddy-body">
            <path className="buddy-shape" style={pose} fill={url('core')} />
            <g clipPath={url('clip')}>
              <ellipse className="buddy-shine" cx="52" cy="28" rx="21" ry="9" filter={url('shine')} />
              <path className="buddy-shape buddy-rim" style={pose} filter={url('rim')} />
            </g>
          </g>
          <g className="buddy-face">
            <g className="buddy-eyes">
              <rect className="buddy-eye" x="43" y="50" width="11" height="21" rx="5.5" />
              <rect className="buddy-eye" x="66" y="50" width="11" height="21" rx="5.5" />
            </g>
            {/* Glad and sorry eyes are lines: they take the pills' place. */}
            <path className="buddy-line is-glad" d="M41.5 63.5Q48.5 52 55.5 63.5M64.5 63.5Q71.5 52 78.5 63.5" />
            <path className="buddy-line is-sorry" d="M42.5 54L54 60.5L42.5 67M77.5 54L66 60.5L77.5 67" />
            <path className="buddy-line is-shut" d="M42 61Q48.5 66.5 55 61M65 61Q71.5 66.5 78 61" />
            <ellipse className="buddy-mouth" cx="60" cy="79" rx="5" ry="4" />
          </g>
        </g>
      </svg>
    </span>
  )
}
