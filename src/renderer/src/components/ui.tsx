import {
  IconAlertTriangle,
  IconCheck,
  IconInfoCircle,
  IconLoader2,
  IconX
} from '@tabler/icons-react'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'

export type Tone = 'neutral' | 'azure' | 'info' | 'success' | 'warning' | 'danger'

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

export function Spinner({ size = 16 }: { size?: number }): React.JSX.Element {
  return (
    <IconLoader2
      size={size}
      stroke={2}
      className="spin"
      aria-hidden="true"
    />
  )
}

export function StatusDot({ tone = 'neutral' }: { tone?: Tone }): React.JSX.Element {
  return <span className={cx('status-dot', `tone-${tone}`)} aria-hidden="true" />
}

export function Badge({
  tone = 'neutral',
  children,
  dot = false,
  className
}: {
  tone?: Tone
  children: ReactNode
  dot?: boolean
  className?: string
}): React.JSX.Element {
  return (
    <span className={cx('badge', `tone-${tone}`, className)}>
      {dot && <span className="badge-dot" aria-hidden="true" />}
      {children}
    </span>
  )
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'azure'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: 'sm' | 'md' | 'lg'
  icon?: ReactNode
  loading?: boolean
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  loading = false,
  children,
  className,
  disabled,
  ...rest
}: ButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      className={cx('btn', `btn-${variant}`, `btn-${size}`, className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Spinner size={14} /> : icon}
      {children}
    </button>
  )
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  variant?: 'ghost' | 'solid' | 'azure'
  size?: 'sm' | 'md' | 'lg'
  active?: boolean
}

export function IconButton({
  label,
  variant = 'ghost',
  size = 'md',
  active = false,
  children,
  className,
  ...rest
}: IconButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx('icon-btn', `icon-btn-${variant}`, `icon-btn-${size}`, active && 'is-active', className)}
      {...rest}
    >
      {children}
    </button>
  )
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  className,
  tone
}: {
  title?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  className?: string
  tone?: Tone
}): React.JSX.Element {
  return (
    <section className={cx('card', tone && `card-${tone}`, className)}>
      {(title || actions) && (
        <header className="card-header">
          <div className="card-heading">
            {title && <h3 className="card-title">{title}</h3>}
            {subtitle && <p className="card-subtitle">{subtitle}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      {children !== undefined && <div className="card-body">{children}</div>}
    </section>
  )
}

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: ReactNode
  title?: string
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  size = 'md',
  className
}: {
  value: T
  options: Array<SegmentedOption<T>>
  onChange: (value: T) => void
  ariaLabel: string
  size?: 'sm' | 'md'
  className?: string
}): React.JSX.Element {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cx('segmented', `segmented-${size}`, className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          title={option.title}
          className={cx('segmented-item', option.value === value && 'is-active')}
          onClick={() => onChange(option.value)}
        >
          {option.icon}
          <span>{option.label}</span>
        </button>
      ))}
    </div>
  )
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled = false
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  description?: string
  disabled?: boolean
}): React.JSX.Element {
  return (
    <div className={cx('switch-row', disabled && 'is-disabled')}>
      <div className="switch-text">
        <span className="switch-label" id={`switch-${label.replace(/\s+/g, '-').toLowerCase()}`}>
          {label}
        </span>
        {description && <span className="switch-description">{description}</span>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`switch-${label.replace(/\s+/g, '-').toLowerCase()}`}
        disabled={disabled}
        className={cx('switch', checked && 'is-on')}
        onClick={() => onChange(!checked)}
      >
        <span className="switch-thumb" />
      </button>
    </div>
  )
}

export function Kbd({ children }: { children: ReactNode }): React.JSX.Element {
  return <kbd className="kbd">{children}</kbd>
}

export function Field({
  label,
  hint,
  children,
  htmlFor
}: {
  label: string
  hint?: ReactNode
  children: ReactNode
  htmlFor?: string
}): React.JSX.Element {
  return (
    <label className="field" htmlFor={htmlFor}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

export function TextInput({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>): React.JSX.Element {
  return <input className={cx('text-input', className)} {...rest} />
}

export function Select({
  className,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement>): React.JSX.Element {
  return (
    <select className={cx('select', className)} {...rest}>
      {children}
    </select>
  )
}

export function ThinkingLoader({ label }: { label?: string }): React.JSX.Element {
  return (
    <div className="thinking-loader" role="status" aria-live="polite">
      <span className="thinking-rays" aria-hidden="true">
        {Array.from({ length: 8 }).map((_, index) => (
          <span key={index} style={{ transform: `rotate(${index * 45}deg)` }} />
        ))}
      </span>
      <span className="thinking-label">{label ?? 'Thinking…'}</span>
    </div>
  )
}

export function InlineNotice({
  tone = 'info',
  title,
  children
}: {
  tone?: 'info' | 'warning' | 'danger' | 'success'
  title?: string
  children?: ReactNode
}): React.JSX.Element {
  const Icon =
    tone === 'danger' || tone === 'warning'
      ? IconAlertTriangle
      : tone === 'success'
        ? IconCheck
        : IconInfoCircle
  return (
    <div className={cx('notice', `notice-${tone}`)} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon size={16} stroke={1.8} aria-hidden="true" />
      <div className="notice-content">
        {title && <strong>{title}</strong>}
        {children && <div>{children}</div>}
      </div>
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action
}: {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
}): React.JSX.Element {
  return (
    <div className="empty-state">
      {icon && <div className="empty-icon">{icon}</div>}
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  )
}

export function CloseButton({ onClick, label }: { onClick: () => void; label: string }): React.JSX.Element {
  return (
    <button type="button" className="close-btn" aria-label={label} title={label} onClick={onClick}>
      <IconX size={14} stroke={2} />
    </button>
  )
}
