import { IconCheck } from '@tabler/icons-react'
import { motion } from 'motion/react'
import { cx } from './ui'

export interface StepperStep {
  id: string
  label: string
}

/**
 * affectUI Stepper Form–inspired progress header (Freedive-owned pattern):
 * numbered steps fill and check off, with a sliding underline under the
 * active step. Motion respects reduced-motion via the global CSS tokens.
 */
export function Stepper({
  steps,
  current,
  onSelect,
  ariaLabel
}: {
  steps: StepperStep[]
  current: number
  onSelect?: (index: number) => void
  ariaLabel?: string
}): React.JSX.Element {
  const progress = steps.length > 1 ? (current / (steps.length - 1)) * 100 : 100
  return (
    <div className="stepper" role="navigation" aria-label={ariaLabel ?? 'Setup steps'}>
      <div className="stepper-track" aria-hidden="true">
        <motion.div
          className="stepper-fill"
          initial={false}
          animate={{ width: `${progress}%` }}
          transition={{ type: 'spring', stiffness: 260, damping: 30 }}
        />
      </div>
      <ol className="stepper-list">
        {steps.map((step, index) => {
          const done = index < current
          const active = index === current
          return (
            <li key={step.id} className={cx('stepper-item', active && 'is-active', done && 'is-done')}>
              <button
                type="button"
                className="stepper-button"
                aria-current={active ? 'step' : undefined}
                // No aria-label: the accessible name comes from content
                // (index chip is aria-hidden, so the name is just the
                // label). axe's label-content-name-mismatch requires the
                // name to contain the visible text; aria-hidden index
                // text ("1") is not part of the name, so an explicit
                // aria-label including it still mismatches.
                disabled={!onSelect}
                onClick={() => onSelect?.(index)}
              >
                <span className="stepper-index" aria-hidden="true">
                  {done ? <IconCheck size={13} stroke={2.4} /> : index + 1}
                </span>
                <span className="stepper-label">{step.label}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
