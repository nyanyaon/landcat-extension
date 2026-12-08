import React from 'react'

/**
 * primary   — the one action a screen is for (Run, Save, Continue). Teal.
 * secondary — everything else that deserves a button.
 * ghost     — low-emphasis actions in toolbars and rows.
 * change    — confirms an action that changes website data. Amber.
 * danger    — destructive (delete, clear).
 */
type Variant = 'primary' | 'secondary' | 'ghost' | 'change' | 'danger' | 'default'
type Size = 'sm' | 'md' | 'lg'

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: Size
}

const base =
  'inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border font-medium cursor-pointer transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45 disabled:active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&_svg]:shrink-0'

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[12.5px] [&_svg]:size-3.5',
  md: 'h-10 px-3.5 text-[13px] [&_svg]:size-4',
  lg: 'h-11 px-4 text-[14px] [&_svg]:size-4'
}

const variants: Record<Variant, string> = {
  primary: 'border-accent-fill bg-accent-fill text-white shadow-[0_1px_0_rgb(0_0_0/0.08)] hover:border-accent-fill-hover hover:bg-accent-fill-hover',
  secondary: 'border-border-strong bg-surface text-fg hover:bg-surface-2',
  default: 'border-border-strong bg-surface text-fg hover:bg-surface-2',
  ghost: 'border-transparent bg-transparent text-fg hover:bg-surface-3/70',
  change: 'border-change-fill bg-change-fill text-white shadow-[0_1px_0_rgb(0_0_0/0.08)] hover:brightness-95',
  danger: 'border-err-border bg-surface text-err hover:bg-err-soft'
}

const Button = React.forwardRef<HTMLButtonElement, Props>(function Button(
  {variant = 'secondary', size = 'md', className = '', type = 'button', children, ...rest},
  ref
) {
  return (
    <button ref={ref} type={type} className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} {...rest}>
      {children}
    </button>
  )
})

export default Button

/** Square icon-only button. `label` is required and becomes the accessible name and tooltip. */
export function IconButton({label, className = '', size = 'md', variant = 'ghost', ...rest}: Props & {label: string}) {
  const square = size === 'sm' ? '!w-8 !px-0' : size === 'lg' ? '!w-11 !px-0' : '!w-10 !px-0'
  return <Button aria-label={label} title={label} size={size} variant={variant} className={`${square} ${className}`} {...rest} />
}

/** Inline text action, for links inside sentences and quiet row actions. */
export function TextButton({className = '', type = 'button', ...rest}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={`cursor-pointer rounded font-medium text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      {...rest}
    />
  )
}
