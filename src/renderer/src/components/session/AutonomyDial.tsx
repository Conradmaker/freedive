import { IconLock, IconShieldCheck, IconShieldExclamation, IconShieldQuestion } from '@tabler/icons-react'
import type { ApprovalMode } from '@shared/events'
import { APPROVAL_MODE_HINT, APPROVAL_MODE_LABEL } from '../../lib/format'
import { cx } from '../ui'

const MODES: ApprovalMode[] = ['ask', 'risky-only', 'full-access']

const ICONS: Record<ApprovalMode, React.JSX.Element> = {
  ask: <IconShieldQuestion size={14} stroke={1.9} aria-hidden="true" />,
  'risky-only': <IconShieldCheck size={14} stroke={1.9} aria-hidden="true" />,
  'full-access': <IconShieldExclamation size={14} stroke={1.9} aria-hidden="true" />
}

/** Three-stop autonomy dial (own implementation from the public Autonomy Dial preview). */
export function AutonomyDial({
  value,
  onChange
}: {
  value: ApprovalMode
  onChange: (mode: ApprovalMode) => void
}): React.JSX.Element {
  const index = MODES.indexOf(value)
  return (
    <div className="autonomy-dial" data-testid="autonomy-dial">
      <div className="autonomy-dial-track" role="radiogroup" aria-label="Autonomy">
        {MODES.map((mode, i) => (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={mode === value}
            title={APPROVAL_MODE_HINT[mode]}
            className={cx('autonomy-stop', mode === value && 'is-active')}
            onClick={() => onChange(mode)}
          >
            {ICONS[mode]}
            <span>{APPROVAL_MODE_LABEL[mode]}</span>
            {i === MODES.length - 1 && <IconLock size={11} stroke={2} aria-hidden="true" className="autonomy-lock" />}
          </button>
        ))}
        <span className="autonomy-needle" style={{ transform: `translateX(${index * 100}%)` }} aria-hidden="true" />
      </div>
      <span className="autonomy-hint">{APPROVAL_MODE_HINT[value]}</span>
    </div>
  )
}
