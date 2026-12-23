import { useEffect, useRef, useState } from 'react'
import { IconMinus, IconPlus } from '../icons'
import { useT } from '../i18n'

const HOLD_MS = 400
const REPEAT_MS = 70

/**
 * One number, as affectUI's Number Input: its unit beside it inside the field, − and + that repeat while held, arrow keys
 * and Page Up / Down. What is typed counts on Enter or on leaving; a held button counts when it is let go.
 */
export function NumberField({
  value,
  min,
  max,
  step = 1,
  unit,
  label,
  onCommit,
  ...field
}: {
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  label: string
  onCommit: (value: number) => void
  id?: string
  'aria-describedby'?: string
}): React.JSX.Element {
  const t = useT()
  const input = useRef<HTMLInputElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [draft, setDraft] = useState(String(value))
  const latest = useRef(draft)
  const show = (next: string): void => {
    latest.current = next
    setDraft(next)
  }
  useEffect(() => show(String(value)), [value])
  useEffect(() => () => clearTimeout(timer.current), [])

  const fit = (number: number): number => Number(Math.min(max, Math.max(min, number)).toFixed(String(step).split('.')[1]?.length ?? 0))
  const commit = (): void => {
    const typed = latest.current.trim()
    const next = typed && Number.isFinite(Number(typed)) ? Math.min(max, Math.max(min, Number(typed))) : value
    show(String(next))
    if (next !== value) onCommit(next)
  }
  const move = (by: number): void => show(String(fit((Number(latest.current) || 0) + by)))
  const hold = (by: number) => (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    const again = (): void => {
      move(by)
      timer.current = setTimeout(again, REPEAT_MS)
    }
    move(by)
    timer.current = setTimeout(again, HOLD_MS)
  }
  const letGo = (): void => {
    if (timer.current === undefined) return
    clearTimeout(timer.current)
    timer.current = undefined
    commit()
  }
  const at = Number(draft)
  const button = (by: number, name: string, end: boolean, icon: React.ReactNode): React.JSX.Element => (
    // The arrow keys do the same in the field, so Tab passes the buttons by.
    <button
      type="button"
      tabIndex={-1}
      aria-label={name}
      disabled={end}
      onPointerDown={hold(by)}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onLostPointerCapture={letGo}
      onClick={(event) => {
        // A screen reader's press comes as a click with no pointer before it.
        if (event.detail !== 0) return
        move(by)
        commit()
      }}
    >
      {icon}
    </button>
  )

  return (
    <div className="number-field" onPointerDown={(event) => event.target === event.currentTarget && (event.preventDefault(), input.current?.focus())}>
      <input
        ref={input}
        {...field}
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={draft}
        aria-label={label}
        style={{ width: `${Math.max(1, draft.length) + 0.4}ch` }}
        onChange={(event) => show(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit()
          else if (event.key === 'PageUp') move(step * 10)
          else if (event.key === 'PageDown') move(step * -10)
          else return
          event.preventDefault()
        }}
      />
      {unit && <span className="number-unit">{unit}</span>}
      <span className="number-acts">
        {button(-step, t('common', 'decrease', { name: label }), at <= min, <IconMinus size={14} aria-hidden="true" />)}
        {button(step, t('common', 'increase', { name: label }), at >= max, <IconPlus size={14} aria-hidden="true" />)}
      </span>
    </div>
  )
}
