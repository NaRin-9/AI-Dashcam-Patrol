import { Loader2 } from 'lucide-react'
import './button.css'

/**
 * Reusable button component with theme-aware variants, sizes, icons, and loading state.
 */
export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  type,
  loading = false,
  disabled = false,
  unstyled = false,
  as: Component = 'button',
  icon = null,
  iconRight = null,
  fullWidth = false,
  iconOnly = false,
  className = '',
  ref,
  ...rest
}) {
  const isDisabled = disabled || loading

  if (unstyled || Component !== 'button') {
    return (
      <Component
        ref={ref}
        {...(type === undefined ? {} : { type })}
        {...(Component === 'button' ? {} : { loading, icon })}
        className={className || undefined}
        disabled={isDisabled}
        {...rest}
      >
        {children}
      </Component>
    )
  }

  const classes = [
    'ui-btn',
    `ui-btn--${variant}`,
    `ui-btn--${size}`,
    fullWidth && 'ui-btn--full',
    iconOnly && 'ui-btn--icon-only',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      ref={ref}
      type={type ?? 'button'}
      className={classes}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <span className="ui-btn-icon" aria-hidden="true">
          <Loader2 size={size === 'sm' ? 14 : 16} className="ui-btn-spinner" />
        </span>
      ) : (
        icon && (
          <span className="ui-btn-icon" aria-hidden="true">
            {icon}
          </span>
        )
      )}
      {children}
      {!loading && iconRight && (
        <span className="ui-btn-icon" aria-hidden="true">
          {iconRight}
        </span>
      )}
    </button>
  )
}
