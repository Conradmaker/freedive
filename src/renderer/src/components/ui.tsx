import {
  IconAlertTriangle,
  IconCheck,
  IconInfoCircle,
  IconX
} from '@tabler/icons-react'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import { Badge as AuiBadge, type BadgeProps as AuiBadgeProps, type BadgeTone } from '../affectui/Badge'
import { Button as AuiButton } from '../affectui/Button'
import { Card as AuiCard, CardContent, CardHeader } from '../affectui/Card'
import { EmptyState as AuiEmptyState } from '../affectui/EmptyState'
import { FormField, type FormFieldProps } from '../affectui/FormField'
import { IconButton as AuiIconButton } from '../affectui/IconButton'
import { Kbd as AuiKbd, type KbdProps as AuiKbdProps } from '../affectui/Kbd'
import { SegmentedControl } from '../affectui/SegmentedControl'
import { Select as AuiSelect, type SelectOption, type SelectProps } from '../affectui/Select'
import { Switch as AuiSwitch } from '../affectui/Switch'
import { TextField, type TextFieldProps } from '../affectui/TextField'
import { ThinkingLoader as AuiThinkingLoader } from '../affectui/ThinkingLoader'
import { hotkeyParts, isMac } from '../lib/format'

/*
 * Freedive UI surface. Everything that affectUI Clean provides is imported
 * from ../affectui and adapted here with Freedive tokens/heights; only the
 * pieces with no affectUI counterpart (StatusDot, InlineNotice, cx) are kept.
 */

export { Spinner } from '../affectui/Spinner'
export { TextArea, type TextAreaProps } from '../affectui/TextArea'
export { Checkbox } from '../affectui/Checkbox'
export { ProgressTracker, type ProgressStep } from '../affectui/ProgressTracker'

export type Tone = 'neutral' | 'azure' | 'info' | 'success' | 'warning' | 'danger'

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

function badgeTone(tone: Tone): BadgeTone {
  return tone === 'azure' ? 'info' : tone
}

export function StatusDot({ tone = 'neutral' }: { tone?: Tone }): React.JSX.Element {
  return <span className={cx('status-dot', `tone-${tone}`)} aria-hidden="true" />
}

export function Badge({
  tone = 'neutral',
  size = 'md',
  dot = false,
  className,
  children,
  ...rest
}: Omit<AuiBadgeProps, 'tone' | 'size'> & {
  tone?: Tone
  size?: 'sm' | 'md'
}): React.JSX.Element | null {
  return (
    <AuiBadge
      tone={badgeTone(tone)}
      size={size}
      dot={dot}
      className={cx('fd-badge', 'badge', className)}
      {...rest}
    >
      {children}
    </AuiBadge>
  )
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'azure'

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: ButtonVariant
  size?: 'sm' | 'md' | 'lg'
  icon?: ReactNode
  iconRight?: ReactNode
  loading?: boolean
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  iconRight,
  loading = false,
  children,
  className,
  disabled,
  ...rest
}: ButtonProps): React.JSX.Element {
  const mapped = variant === 'danger' ? 'destructive' : variant === 'azure' ? 'primary' : variant
  return (
    <AuiButton
      variant={mapped}
      size={size}
      loading={loading}
      icon={icon}
      iconRight={iconRight}
      className={cx('fd-btn', variant === 'azure' && 'fd-btn-azure', className)}
      disabled={disabled}
      {...rest}
    >
      {children}
    </AuiButton>
  )
}

export interface IconButtonProps extends Omit<ComponentPropsWithRef<'button'>, 'children'> {
  label: string
  variant?: 'ghost' | 'solid' | 'azure'
  size?: 'sm' | 'md' | 'lg'
  active?: boolean
  children?: ReactNode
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
    <AuiIconButton
      icon={children}
      label={label}
      variant={variant === 'ghost' ? 'ghost' : 'primary'}
      size={size === 'sm' ? 'sm' : 'md'}
      pressed={active ? true : undefined}
      className={cx(
        'fd-icon-btn',
        size === 'lg' && 'fd-icon-btn-lg',
        variant === 'azure' && 'fd-icon-btn-azure',
        variant === 'solid' && 'fd-icon-btn-solid',
        className
      )}
      {...rest}
    />
  )
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  className,
  tone,
  ...rest
}: Omit<ComponentPropsWithRef<'div'>, 'title'> & {
  title?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  className?: string
  tone?: Tone
}): React.JSX.Element {
  return (
    <AuiCard as="section" className={cx('fd-card', tone && `card-${tone}`, className)} {...rest}>
      {(title || actions) && <CardHeader title={title} description={subtitle} action={actions} />}
      {children !== undefined && <CardContent>{children}</CardContent>}
    </AuiCard>
  )
}

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: ReactNode
  title?: string
  disabled?: boolean
  controls?: string
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  size = 'md',
  variant = 'tray',
  className,
  fullWidth = false,
  kind = 'radio',
  disabled = false
}: {
  value: T
  options: Array<SegmentedOption<T>>
  onChange: (value: T) => void
  ariaLabel: string
  size?: 'sm' | 'md'
  variant?: 'tray' | 'buttons' | 'underline'
  className?: string
  fullWidth?: boolean
  kind?: 'radio' | 'tabs'
  disabled?: boolean
}): React.JSX.Element {
  return (
    <SegmentedControl<T>
      aria-label={ariaLabel}
      value={value}
      onChange={onChange}
      size={size}
      variant={variant}
      fullWidth={fullWidth}
      kind={kind}
      disabled={disabled}
      options={options.map((option) => ({
        value: option.value,
        label: option.label,
        icon: option.icon,
        disabled: option.disabled,
        controls: option.controls
      }))}
      className={cx('fd-segmented', className)}
    />
  )
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  className
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  description?: React.ReactNode
  disabled?: boolean
  className?: string
}): React.JSX.Element {
  return (
    <AuiSwitch
      placement="end"
      checked={checked}
      aria-checked={checked}
      aria-label={label}
      label={label}
      description={description}
      disabled={disabled}
      className={cx('fd-switch', className)}
      onChange={(event) => onChange(event.target.checked)}
    />
  )
}

export { type SelectOption, type SelectProps }

export function Select({ className, ...rest }: SelectProps): React.JSX.Element {
  return <AuiSelect className={cx('fd-select', className)} {...rest} />
}

export function Kbd({ children, className, ...rest }: AuiKbdProps): React.JSX.Element | null {
  return (
    <AuiKbd size="md" className={cx('fd-kbd', className)} {...rest}>
      {/* The font draws ⌃ at the top of its line. */}
      {children === '⌃' ? <span className="kbd-ctrl">⌃</span> : children}
    </AuiKbd>
  )
}

/** Keys pressed together are one cap, as in affectUI's Command Menu; two presses in a row are two caps. */
export function KeyCombo({ hotkey }: { hotkey: string }): React.JSX.Element | null {
  const parts = hotkeyParts(hotkey)
  if (!isMac()) return <Kbd>{parts.join('+')}</Kbd>
  return (
    <Kbd>
      <span className="ui-kbdc__keys">
        {parts.map((part) => (
          <span key={part} className={cx('ui-kbdc__key', part === '⌃' && 'kbd-ctrl')}>
            {part}
          </span>
        ))}
      </span>
    </Kbd>
  )
}

export function Field({
  label,
  hint,
  children,
  htmlFor,
  className
}: {
  label: string
  hint?: ReactNode
  children: FormFieldProps['children']
  htmlFor?: string
  className?: string
}): React.JSX.Element {
  return (
    <FormField label={label} hint={hint} htmlFor={htmlFor} className={cx('fd-field', className)}>
      {children}
    </FormField>
  )
}

export function TextInput({
  className,
  ...rest
}: TextFieldProps & { className?: string }): React.JSX.Element {
  return <TextField {...rest} className={cx('fd-text-input', className)} />
}

export function ThinkingLoader({
  label,
  variant = 'pill',
  className
}: {
  label: string
  variant?: 'pill' | 'plain'
  className?: string
}): React.JSX.Element {
  return <AuiThinkingLoader phases={[label]} variant={variant} className={cx('fd-thinking', className)} />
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
      <Icon size={16} aria-hidden="true" />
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
  action,
  bare = false,
  className
}: {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
  bare?: boolean
  className?: string
}): React.JSX.Element {
  return (
    <AuiEmptyState
      title={title}
      text={description}
      action={action}
      icon={icon}
      bare={bare}
      className={cx('fd-empty-state', className)}
    />
  )
}

export function CloseButton({ onClick, label, title }: { onClick: () => void; label: string; title?: string }): React.JSX.Element {
  return (
    <AuiIconButton
      icon={<IconX size={14} aria-hidden="true" />}
      label={label}
      title={title}
      variant="ghost"
      size="sm"
      className="fd-close-btn"
      onClick={onClick}
    />
  )
}
