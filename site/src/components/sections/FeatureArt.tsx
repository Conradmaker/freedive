'use client'

import { IconBolt, IconCheck, IconDeviceFloppy, IconFolderOpen, IconRobot, IconShare3 } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { Buddy, type Mood } from '@/components/brand/Buddy'
import { Island, VoiceBars, type Line } from '@/components/demo/Island'
import { Pointer } from '@/components/demo/Pointer'
import type { Dict } from '@/i18n'
import { cx } from '@/lib/cx'
import { useLive, useLoop, useReduced, useTyped } from '@/lib/hooks'

type F = Dict['features']

/** The cloud on its panel, as it sits on the real screen. */
function Panel({ mood, line, size = 62, children }: { mood: Mood; line: Line; size?: number; children?: ReactNode }): React.JSX.Element {
  return (
    <div className="flex w-full flex-col items-center px-4">
      <Buddy mood={mood} size={size} className="z-1 -mb-2" />
      <Island line={line} />
      {children}
    </div>
  )
}

export function SteerArt({ t }: { t: F['steer'] }): React.JSX.Element {
  const [ref, live] = useLive<HTMLDivElement>()
  const reduced = useReduced()
  const step = useLoop(4, (i) => [2200, 2400, 2000, 2600][i] ?? 2000, live && !reduced)
  const said = useTyped(t.lines[1] ?? '', 1500, step === 1)
  const lines: Array<[Mood, Line]> = [
    ['acting', { id: 'a', text: t.lines[0] ?? '', mark: 'press', busy: true }],
    ['listening', { id: 'b', text: said, voice: true }],
    ['acting', { id: 'c', text: t.lines[2] ?? '', mark: 'press', busy: true }],
    ['done', { id: 'd', text: t.lines[3] ?? '', mark: 'good' }]
  ]
  const [mood, line] = lines[step]!
  return (
    <div ref={ref} className="art-in">
      <Panel mood={mood} line={line} size={76} />
      <div className="mt-8 grid w-[250px] gap-2">
        {['sam@work', 'sam@home'].map((name, i) => (
          <span key={name} className="art-row" data-on={(step < 2 ? 0 : 1) === i ? '' : undefined}>
            <span className="avatar" data-tone={i}>
              S
            </span>
            {name}
            <IconCheck size={16} className="art-tick" />
          </span>
        ))}
      </div>
    </div>
  )
}

export function InstantArt({ t }: { t: F['instant'] }): React.JSX.Element {
  const [ref, live] = useLive<HTMLDivElement>()
  const reduced = useReduced()
  const count = t.lines.length
  const step = useLoop(count, 1500, live && !reduced)
  return (
    <div ref={ref} className="art-in">
      <div className="relative h-[250px] w-full">
        {t.lines.map((line, i) => {
          let off = (i - step + count) % count
          if (off > count / 2) off -= count
          return (
            <span
              key={line}
              className="art-command"
              data-on={off === 0 ? '' : undefined}
              style={{ transform: `translate(-50%, calc(-50% + ${off * 56}px)) scale(${off === 0 ? 1 : 0.9})`, opacity: Math.abs(off) > 1 ? 0 : off === 0 ? 1 : 0.45 }}
            >
              {line}
              {off === 0 && (
                <em>
                  <IconBolt size={13} fill="currentColor" />
                  {t.tag}
                </em>
              )}
            </span>
          )
        })}
      </div>
    </div>
  )
}

export function PointArt({ t }: { t: F['point'] }): React.JSX.Element {
  const [ref, live] = useLive<HTMLDivElement>()
  const reduced = useReduced()
  const step = useLoop(2, (i) => (i === 0 ? 2000 : 3000), live && !reduced)
  const shown = reduced || step === 1
  const said = useTyped(t.ask, 1300, !shown)
  const icons = [IconFolderOpen, IconShare3, IconDeviceFloppy]
  return (
    <div ref={ref} className="art-in">
      <Panel mood={shown ? 'speaking' : 'listening'} line={shown ? { id: 'b', text: t.found, mark: 'look' } : { id: 'a', text: said, voice: true }} />
      <div className="art-bar mt-14">
        {t.buttons.map((name, i) => {
          const Icon = icons[i] ?? IconShare3
          return (
            <span key={name} className="relative">
              <Icon size={20} stroke={1.7} />
              {name}
              {i === 2 && shown && (
                <span className="ring" style={{ left: '50%', top: '50%' }}>
                  <i style={{ transform: 'scale(1.35)', animationName: reduced ? 'none' : undefined }} />
                </span>
              )}
            </span>
          )
        })}
      </div>
    </div>
  )
}

export function DictateArt({ t }: { t: F['dictate'] }): React.JSX.Element {
  const [ref, live] = useLive<HTMLDivElement>()
  const reduced = useReduced()
  const step = useLoop(2, (i) => (i === 0 ? 5200 : 500), live && !reduced)
  const text = useTyped(t.typed, 3400, step === 0 && (live || reduced))
  return (
    <div ref={ref} className="art-in">
      <div className="art-sheet">
        <i />
        <p className="caret">{text}</p>
      </div>
      <span className="art-voice">
        <VoiceBars count={22} />
      </span>
    </div>
  )
}

export function HabitsArt({ t }: { t: F['habits'] }): React.JSX.Element {
  const [ref, live] = useLive<HTMLDivElement>()
  const reduced = useReduced()
  const step = useLoop(t.rules.length + 2, 1100, live && !reduced)
  const kept = reduced ? t.rules.length : step
  return (
    <div ref={ref} className="art-in">
      <div className="grid w-[270px] gap-2.5">
        {t.rules.map((rule, i) => (
          <span key={rule} className="art-rule" data-on={i < kept ? '' : undefined}>
            {rule}
            <em>
              <IconCheck size={13} stroke={2.6} />
              {t.keep}
            </em>
          </span>
        ))}
      </div>
    </div>
  )
}

export function RehearseArt({ t }: { t: F['rehearse'] }): React.JSX.Element {
  const [ref, live] = useLive<HTMLDivElement>()
  const reduced = useReduced()
  const step = useLoop(2, 1900, live && !reduced)
  return (
    <div ref={ref} className="art-in">
      <div className="art-dialog">
        <i />
        <i />
        <div>
          {t.buttons.map((name, i) => (
            <span key={name} data-danger={i === 1 ? '' : undefined} data-aim={i === 1 && (step === 1 || reduced) ? '' : undefined}>
              {name}
            </span>
          ))}
        </div>
      </div>
      <span className="art-ghost" data-at={reduced ? 1 : step}>
        <Pointer tone="quiet" />
        <b>{t.tag}</b>
      </span>
    </div>
  )
}

export function AgentsArt({ t }: { t: F['agents'] }): React.JSX.Element {
  const [ref, live] = useLive<HTMLDivElement>()
  const reduced = useReduced()
  const loop = useLoop(3, (i) => [2900, 1700, 2600][i] ?? 2000, live && !reduced)
  const step = reduced ? 2 : loop
  const typed = useTyped(t.command, 2200, step === 0 && live)
  const command = step === 0 ? typed : t.command
  return (
    <div ref={ref} className="art-in">
      <div className="art-term">
        <span className="flex items-center gap-2 text-white/60">
          <IconRobot size={16} />
          Claude Code
        </span>
        <code className={cx(step === 0 && 'caret')}>
          <span className="text-white/40">$ </span>
          {command}
        </code>
      </div>
      {/* The panel comes up when the command arrives, not before. */}
      <div className="art-called mt-6" data-idle={step === 0 ? '' : undefined}>
        <Panel
          mood={step === 0 ? 'rest' : step === 1 ? 'acting' : 'done'}
          size={54}
          line={step === 2 ? { id: 'c', text: t.lines[1] ?? '', mark: 'good' } : { id: 'b', text: t.lines[0] ?? '', mark: 'open', busy: step === 1 }}
        />
      </div>
    </div>
  )
}
