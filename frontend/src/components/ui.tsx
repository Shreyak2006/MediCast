import { useEffect, useRef } from 'react'
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from 'react'

export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const dims =
    size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-11 w-11 rounded-xl' : 'h-9 w-9 rounded-xl'
  const iconDims = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-5 w-5' : 'h-4.5 w-4.5'

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-gradient-to-br from-brand-400 via-accent to-accent-dark text-white shadow-sm ring-1 ring-accent/25 ${dims}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="none" className={iconDims}>
        <path
          d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6V4Z"
          fill="currentColor"
          opacity="0.95"
        />
      </svg>
    </span>
  )
}

type PageHeaderProps = {
  title: string
  description: string
  kicker?: string
  actions?: ReactNode
}

export function PageHeader({ title, description, kicker, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
      <div className="min-w-0 max-w-2xl">
        {kicker && (
          <p className="mb-2 flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.15em] text-accent-dark">
            <span className="h-px w-6 bg-accent/70" aria-hidden="true" />
            {kicker}
          </p>
        )}
        <h1 className="display-tight font-display text-[2rem] font-normal leading-[1.1] text-ink sm:text-[2.45rem]">
          {title}
        </h1>
        <p className="mt-1.5 text-sm leading-6 text-muted">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </header>
  )
}

type PanelProps = {
  title: string
  titleId?: string
  description?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
  noPadding?: boolean
}

export function Panel({
  title,
  titleId,
  description,
  actions,
  children,
  className = '',
  noPadding = false,
}: PanelProps) {
  return (
    <section
      className={`rounded-2xl border border-line/90 bg-surface shadow-panel ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line/80 px-5 py-4 sm:px-6 sm:py-5">
        <div className="min-w-0">
          <h2 id={titleId} className="text-[15px] font-semibold tracking-tight text-ink">
            {title}
          </h2>
          {description && <p className="mt-1 text-xs leading-5 text-muted">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <div className={noPadding ? '' : 'p-5 sm:p-6'}>{children}</div>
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
        <p id={errorId} className="mt-1.5 text-xs font-medium text-danger-ink" role="alert">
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

export function Toast({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  const onDismissRef = useRef(onDismiss)

  useEffect(() => {
    onDismissRef.current = onDismiss
  }, [onDismiss])

  useEffect(() => {
    const timer = window.setTimeout(() => onDismissRef.current(), 6000)
    return () => window.clearTimeout(timer)
  }, [message])

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-4 z-50 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-96"
    >
      <div className="flex items-start gap-3 rounded-xl border border-success-line bg-success-bg px-4 py-3.5 shadow-elevated">
        <span
          className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success-ink/15 text-success-ink"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="h-3.5 w-3.5"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="m4 10.5 4 4 8-9" />
          </svg>
        </span>
        <p className="min-w-0 flex-1 text-sm font-medium leading-5 text-success-ink">{message}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="-mr-1 -mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-success-ink/80 transition-colors hover:bg-success-ink/10 hover:text-success-ink focus:ring-2 focus:ring-success-ink/30 focus:outline-none motion-reduce:transition-none"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

export function StatusBadge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode
  tone?: 'neutral' | 'positive' | 'warning' | 'danger' | 'accent'
}) {
  const toneClass =
    tone === 'positive'
      ? 'bg-success-bg text-success-ink ring-success-line'
      : tone === 'warning'
        ? 'bg-warn-bg text-warn-ink ring-warn-line'
        : tone === 'danger'
          ? 'bg-danger-bg text-danger-ink ring-danger-line'
          : tone === 'accent'
            ? 'bg-accent-soft text-accent-dark ring-accent/25'
            : 'bg-paper text-ink ring-line'

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium capitalize ring-1 ring-inset ${toneClass}`}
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

export function PencilIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className={className}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m13.2 3.8 3 3M4 16l.9-3.6L13.9 4a1.4 1.4 0 0 1 2 0l.1.1a1.4 1.4 0 0 1 0 2L7 14.5 3.4 15.5 4 16Z"
      />
    </svg>
  )
}

export function CloseIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className={className}
      aria-hidden="true"
    >
      <path strokeLinecap="round" d="m5 5 10 10M15 5 5 15" />
    </svg>
  )
}

export function RefreshIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      className={className}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16.3 8A6.5 6.5 0 0 0 5 5.8L3.5 7.3M3.7 12A6.5 6.5 0 0 0 15 14.2l1.5-1.5"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 4v3.3h3.3M16.5 16v-3.3h-3.3" />
    </svg>
  )
}

export function MenuIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      className={className}
      aria-hidden="true"
    >
      <path strokeLinecap="round" d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />
    </svg>
  )
}

export function SearchIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      className={className}
      aria-hidden="true"
    >
      <circle cx="9" cy="9" r="5.25" />
      <path strokeLinecap="round" d="m13 13 3.5 3.5" />
    </svg>
  )
}

type SearchInputProps = {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  id?: string
  className?: string
}

export function SearchInput({
  label,
  value,
  onChange,
  placeholder = 'Search…',
  id,
  className = '',
}: SearchInputProps) {
  return (
    <div className={`relative w-full sm:max-w-xs ${className}`}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      <input
        id={id}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="input-control pl-10 pr-9"
      />
      {value && (
        <button
          type="button"
          aria-label={`Clear ${label.toLowerCase()}`}
          onClick={() => onChange('')}
          className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-muted transition-colors hover:bg-paper hover:text-ink focus:ring-2 focus:ring-accent/20 focus:outline-none motion-reduce:transition-none"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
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
      ? 'text-danger-ink hover:border-danger-line hover:bg-danger-bg hover:text-danger-ink'
      : 'text-muted hover:border-accent/50 hover:bg-accent-soft hover:text-accent-dark'

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface transition-colors focus:ring-2 focus:ring-accent/20 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none ${toneClass} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}
