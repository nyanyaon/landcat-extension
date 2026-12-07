import React from 'react'

type Variant = 'default' | 'primary' | 'danger' | 'ghost'
type Size = 'sm' | 'md'

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: Size
}

const base =
  'inline-flex items-center justify-center gap-1.5 rounded-md border font-medium cursor-pointer transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

const sizes: Record<Size, string> = {
  sm: 'px-2 py-1 text-[11px]',
  md: 'px-2.5 py-1.5 text-xs'
}

const variants: Record<Variant, string> = {
  default: 'border-border bg-surface text-fg hover:bg-surface-2 hover:border-border-strong',
  primary: 'border-accent-fill bg-accent-fill text-white hover:bg-accent-fill-hover hover:border-accent-fill-hover',
  danger: 'border-danger-border bg-surface text-danger hover:bg-[#1c1013]',
  ghost: 'border-transparent bg-transparent text-fg hover:bg-surface-2'
}

const Button = React.forwardRef<HTMLButtonElement, Props>(function Button(
  {variant = 'default', size = 'md', className = '', type = 'button', children, ...rest},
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
export function IconButton({label, className = '', ...rest}: Props & {label: string}) {
  return <Button aria-label={label} title={label} className={`!px-1.5 ${className}`} {...rest} />
}
