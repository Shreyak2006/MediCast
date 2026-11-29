import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from 'react'

type PageHeaderProps = {
  title: string
  description: string
  kicker?: string
  actions?: ReactNode
}

export function PageHeader({ title, description, kicker, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
      <div className="max-w-2xl">
        {kicker && (
          <p className="mb-2 flex items-center gap-2 text-xs font-medium text-accent">
            <span className="h-px w-5 bg-accent" aria-hidden="true" />
            {kicker}
          </p>
        )}
        <h1 className="text-3xl font-semibold tracking-tight text-ink">{title}</h1>
        <p className="mt-2 text-sm leading-6 text-muted">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

type PanelProps = {
  title: string
  description?: string
  actions?: ReactNode
  children: ReactNode
}

export function Panel({ title, description, actions, children }: PanelProps) {
  return (
    <section className="rounded-md border border-line bg-white shadow-panel">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          {description && <p className="mt-1 text-xs text-muted">{description}</p>}
        </div>
        {actions}
      </div>
      <div className="p-5">{children}</div>
    </section>
  )
}

type FieldProps = {
  label: string
  htmlFor: string
  hint?: string
  error?: string
  errorId?: string
  children: ReactNode
}

export function Field({ label, htmlFor, hint, error, errorId, children }: FieldProps) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p id={errorId} className="mt-1.5 text-xs text-red-700" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  )
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger'
}

export function Button({ variant = 'primary', className = '', children, ...props }: ButtonProps) {
  const variantClass =
    variant === 'primary' ? 'btn-primary' : variant === 'danger' ? 'btn-danger' : 'btn-secondary'

  return (
    <button className={`${variantClass} ${className}`} {...props}>
      {children}
    </button>
  )
}

export function Notice({ type, children }: { type: 'error' | 'success'; children: ReactNode }) {
  return (
    <p
      role={type === 'error' ? 'alert' : 'status'}
      className={type === 'error' ? 'notice-error' : 'notice-success'}
    >
      {children}
    </p>
  )
}

export function StatusBadge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode
  tone?: 'neutral' | 'positive' | 'warning' | 'danger'
}) {
  const toneClass =
    tone === 'positive'
      ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
      : tone === 'warning'
        ? 'bg-amber-50 text-signal-low ring-signal-low/30'
        : tone === 'danger'
          ? 'bg-red-50 text-red-700 ring-red-200'
          : 'bg-paper text-ink ring-line'

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium capitalize ring-1 ring-inset ${toneClass}`}
    >
      {children}
    </span>
  )
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`input-control ${props.className ?? ''}`} />
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`input-control ${props.className ?? ''}`} />
}

export function PlusIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
      aria-hidden="true"
    >
      <path strokeLinecap="round" d="M10 4v12M4 10h12" />
    </svg>
  )
}

export function MinusIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
      aria-hidden="true"
    >
      <path strokeLinecap="round" d="M4 10h12" />
    </svg>
  )
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string
  children: ReactNode
  tone?: 'default' | 'danger'
}

export function IconButton({
  label,
  className = '',
  tone = 'default',
  children,
  ...props
}: IconButtonProps) {
  const toneClass =
    tone === 'danger'
      ? 'text-red-700 hover:border-red-200 hover:bg-red-50 hover:text-red-700'
      : 'text-muted hover:border-accent hover:text-accent'

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-white transition-colors focus:ring-2 focus:ring-accent/20 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none ${toneClass} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}
