import React, {useId} from 'react'

export const inputCls =
  'w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-[13px] text-fg placeholder:text-[#8a93a3] outline-none transition-colors focus:border-accent aria-[invalid=true]:border-err'

const labelCls = 'text-[11px] font-medium text-muted'

type FieldShellProps = {
  label: string
  hint?: React.ReactNode
  error?: string
  children: (ids: {id: string; describedBy: string | undefined; invalid: boolean}) => React.ReactNode
  className?: string
}

/** Label + control + hint/error, wired with id / aria-describedby / aria-invalid. */
export function Field({label, hint, error, children, className = ''}: FieldShellProps) {
  const id = useId()
  const hintId = hint ? id + '-hint' : undefined
  const errId = error ? id + '-err' : undefined
  const describedBy = [errId, hintId].filter(Boolean).join(' ') || undefined
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      {children({id, describedBy, invalid: !!error})}
      {error && (
        <p id={errId} className="m-0 text-[11px] text-err" role="alert">
          {error}
        </p>
      )}
      {hint && !error && (
        <p id={hintId} className="m-0 text-[11px] leading-snug text-muted">
          {hint}
        </p>
      )}
    </div>
  )
}

type TextFieldProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> & {
  label: string
  hint?: React.ReactNode
  error?: string
  onValue: (v: string) => void
  mono?: boolean
}

export function TextField({label, hint, error, onValue, mono, className = '', ...rest}: TextFieldProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {({id, describedBy, invalid}) => (
        <input
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          className={`${inputCls} ${mono ? 'font-mono text-[12px]' : ''} ${className}`}
          onChange={(e) => onValue(e.target.value)}
          {...rest}
        />
      )}
    </Field>
  )
}

type TextAreaProps = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> & {
  label: string
  hint?: React.ReactNode
  error?: string
  onValue: (v: string) => void
}

export function TextAreaField({label, hint, error, onValue, className = '', ...rest}: TextAreaProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {({id, describedBy, invalid}) => (
        <textarea
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          className={`${inputCls} ${className}`}
          onChange={(e) => onValue(e.target.value)}
          {...rest}
        />
      )}
    </Field>
  )
}

type SelectProps = Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> & {
  label: string
  hideLabel?: boolean
  onValue: (v: string) => void
  options: Array<{value: string; label: string}>
}

export function SelectField({label, hideLabel, onValue, options, className = '', ...rest}: SelectProps) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : labelCls}>
        {label}
      </label>
      <select id={id} className={`${inputCls} cursor-pointer py-1 ${className}`} onChange={(e) => onValue(e.target.value)} {...rest}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

type ToggleProps = {
  label: React.ReactNode
  description?: React.ReactNode
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}

/** Checkbox styled as a switch. Native input keeps keyboard and screen-reader semantics. */
export function Toggle({label, description, checked, onChange, disabled}: ToggleProps) {
  const id = useId()
  return (
    <div className="flex items-start gap-2.5">
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          aria-describedby={description ? id + '-d' : undefined}
          onChange={(e) => onChange(e.target.checked)}
          className="peer h-4 w-7 cursor-pointer appearance-none rounded-full border border-border-strong bg-surface-3 transition-colors checked:border-accent-fill checked:bg-accent-fill disabled:cursor-not-allowed disabled:opacity-50"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[3px] left-[3px] size-2.5 rounded-full bg-muted transition-transform duration-150 peer-checked:translate-x-3 peer-checked:bg-white"
        />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <label htmlFor={id} className="cursor-pointer text-[13px] leading-tight text-fg">
          {label}
        </label>
        {description && (
          <span id={id + '-d'} className="text-[11px] leading-snug text-muted">
            {description}
          </span>
        )}
      </span>
    </div>
  )
}
