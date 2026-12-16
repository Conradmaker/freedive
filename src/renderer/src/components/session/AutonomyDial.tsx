import { IconLock, IconShieldCheck, IconShieldExclamation, IconShieldQuestion } from '@tabler/icons-react'
import type { ApprovalMode } from '@shared/events'
import { useT } from '../../i18n'
import { APPROVAL_MODE_HINT_KEY, APPROVAL_MODE_KEY } from '../../lib/format'
import { cx } from '../ui'

const MODES: ApprovalMode[] = ['ask', 'risky-only', 'full-access']

const ICONS: Record<ApprovalMode, React.JSX.Element> = {
  ask: <IconShieldQuestion size={14} aria-hidden="true" />,
  'risky-only': <IconShieldCheck size={14} aria-hidden="true" />,
  'full-access': <IconShieldExclamation size={14} aria-hidden="true" />
}

/** Three-stop autonomy dial (own implementation from the public Autonomy Dial preview). */
export function AutonomyDial({
  value,
  onChange,
  disabled = false
}: {
  value: ApprovalMode
  onChange: (mode: ApprovalMode) => void
  disabled?: boolean
}): React.JSX.Element {
  const t = useT()
  const index = MODES.indexOf(value)
  return (
    <div className="autonomy-dial" data-testid="autonomy-dial">
      <div className="autonomy-dial-track" role="radiogroup" aria-label={t('session', 'autonomyLabel')}>
        {MODES.map((mode, i) => (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={mode === value}
            title={t('session', APPROVAL_MODE_HINT_KEY[mode] as never)}
            className={cx('autonomy-stop', mode === value && 'is-active')}
            disabled={disabled}
            onClick={() => onChange(mode)}
          >
            {ICONS[mode]}
            <span>{t('session', APPROVAL_MODE_KEY[mode] as never)}</span>
            {i === MODES.length - 1 && <IconLock size={12} aria-hidden="true" className="autonomy-lock" />}
          </button>
        ))}
        <span className="autonomy-needle" style={{ transform: `translateX(${index * 100}%)` }} aria-hidden="true" />
      </div>
      <span className="autonomy-hint">{t('session', APPROVAL_MODE_HINT_KEY[value] as never)}</span>
    </div>
  )
}
