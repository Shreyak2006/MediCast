import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BrandMark, Button, Field, Input, Notice } from '../components/ui'
import { useAuth } from '../context/useAuth'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type FieldErrors = {
  email?: string
  password?: string
}

const TRIAGE_LEGEND = [
  {
    label: 'Covered (30+ days)',
    detail: 'Stock meets the 30-day supply benchmark.',
    dot: 'bg-signal-ok',
  },
  {
    label: 'Watch (14–29 days)',
    detail: 'Plan a routine restock before cover drops.',
    dot: 'bg-warn-strong',
  },
  {
    label: 'Critical (<14 days)',
    detail: 'Immediate restock priority for upcoming demand.',
    dot: 'bg-danger-ink',
  },
]

function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  function clearError(field: keyof FieldErrors) {
    setErrors((current) => ({ ...current, [field]: undefined }))
    setFormError('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const emailValue = email.trim()
    const nextErrors: FieldErrors = {}

    if (!emailValue) {
      nextErrors.email = 'Email is required.'
    } else if (!EMAIL_PATTERN.test(emailValue)) {
      nextErrors.email = 'Enter a valid email address.'
    }

    if (!password) {
      nextErrors.password = 'Password is required.'
    } else if (password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.'
    }

    setErrors(nextErrors)

    if (Object.keys(nextErrors).length > 0) {
      return
    }

    setIsSubmitting(true)
    try {
      const nextState = await login(emailValue, password)
      navigate(nextState.organization ? '/dashboard' : '/organization')
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Unable to log in. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center bg-canvas px-5 py-10 sm:px-8">
      <div className="mx-auto grid w-full max-w-5xl items-center gap-10 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1fr)]">
        <aside className="relative hidden overflow-hidden rounded-3xl border border-accent/15 bg-gradient-to-br from-accent-soft via-surface to-paper p-8 shadow-panel lg:block">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-16 font-display text-[15rem] leading-none text-accent/[0.07]"
          >
            +
          </span>
          <p className="relative flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.15em] text-accent-dark">
            <span className="h-px w-5 bg-accent/70" aria-hidden="true" />
            Clinical supply workspace
          </p>
          <h2 className="relative mt-4 font-display text-[2rem] font-normal leading-[1.12] text-ink">
            Every stock check backed by seasonal demand.
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted">
            Sign in to review your hospital&apos;s supply readiness, update stock quantities, and
            configure per-case demand rates.
          </p>

          <div className="mt-8 space-y-3 border-t border-line pt-6">
            <p className="text-xs font-semibold text-muted">Cover triage thresholds</p>
            {TRIAGE_LEGEND.map((item) => (
              <div key={item.label} className="flex items-start gap-3">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.dot}`} aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium text-ink">{item.label}</p>
                  <p className="text-xs text-muted">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </aside>

        <div>
          <Link to="/" className="inline-flex items-center gap-2.5">
            <BrandMark size="md" />
            <span className="text-lg font-semibold tracking-tight text-ink">MediCast</span>
          </Link>

          <div className="mt-8">
            <h1 className="display-tight font-display text-[2.7rem] font-normal leading-[1.05] text-ink">
              Sign in
            </h1>
            <p className="mt-1.5 text-sm leading-6 text-muted">
              Enter your hospital account credentials to open your workspace.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            noValidate
            className="mt-6 rounded-2xl border border-line bg-surface p-6 shadow-panel sm:p-7"
          >
            <Field
              label="Email address"
              htmlFor="login-email"
              error={errors.email}
              errorId="login-email-error"
            >
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  clearError('email')
                }}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'login-email-error' : undefined}
              />
            </Field>

            <div className="mt-5">
              <Field
                label="Password"
                htmlFor="login-password"
                error={errors.password}
                errorId="login-password-error"
              >
                <Input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value)
                    clearError('password')
                  }}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'login-password-error' : undefined}
                />
              </Field>
            </div>

            {formError && (
              <div className="mt-5">
                <Notice type="error">{formError}</Notice>
              </div>
            )}

            <div className="mt-7">
              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? 'Signing in…' : 'Sign in'}
              </Button>
            </div>
          </form>

          <p className="mt-6 text-sm text-muted">
            Need an account?{' '}
            <Link
              to="/signup"
              className="font-semibold text-accent underline decoration-accent/30 underline-offset-4 hover:decoration-accent"
            >
              Create account
            </Link>
          </p>
        </div>
      </div>
    </main>
  )
}

export default LoginPage
