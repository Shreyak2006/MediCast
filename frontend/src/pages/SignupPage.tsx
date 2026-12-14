import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BrandMark, Button, Field, Input, Notice } from '../components/ui'
import { useAuth } from '../context/useAuth'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type FieldErrors = {
  name?: string
  email?: string
  password?: string
}

const ONBOARDING_STEPS = [
  'Create your staff account with your work email.',
  'Register a new hospital workspace or enter your team join code.',
  'Track on-hand medicines, set per-case usage rates, and review forecasts.',
]

function SignupPage() {
  const { signup } = useAuth()
  const navigate = useNavigate()

  const [name, setName] = useState('')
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

    const nameValue = name.trim()
    const emailValue = email.trim()
    const nextErrors: FieldErrors = {}

    if (!nameValue) {
      nextErrors.name = 'Name is required.'
    }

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
      const nextState = await signup(nameValue, emailValue, password)
      navigate(nextState.organization ? '/dashboard' : '/organization')
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Unable to create your account. Please try again.',
      )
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
            Facility onboarding
          </p>
          <h2 className="relative mt-4 font-display text-[2rem] font-normal leading-[1.12] text-ink">
            Set up your hospital supply workspace.
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted">
            Admin-approved join codes keep each facility&apos;s stock ledger and demand rates
            private to its verified team.
          </p>

          <ol className="mt-8 space-y-3.5 border-t border-line pt-6">
            {ONBOARDING_STEPS.map((step, index) => (
              <li key={step} className="flex items-start gap-3">
                <span className="tabular-data flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent">
                  {index + 1}
                </span>
                <p className="pt-0.5 text-sm leading-5 text-ink">{step}</p>
              </li>
            ))}
          </ol>
        </aside>

        <div>
          <Link to="/" className="inline-flex items-center gap-2.5">
            <BrandMark size="md" />
            <span className="text-lg font-semibold tracking-tight text-ink">MediCast</span>
          </Link>

          <div className="mt-8">
            <h1 className="display-tight font-display text-[2.7rem] font-normal leading-[1.05] text-ink">
              Create account
            </h1>
            <p className="mt-1.5 text-sm leading-6 text-muted">
              Use your work email so colleagues and administrators can recognize your record.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            noValidate
            className="mt-6 rounded-2xl border border-line bg-surface p-6 shadow-panel sm:p-7"
          >
            <Field
              label="Full name"
              htmlFor="signup-name"
              error={errors.name}
              errorId="signup-name-error"
            >
              <Input
                id="signup-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  clearError('name')
                }}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'signup-name-error' : undefined}
              />
            </Field>

            <div className="mt-5">
              <Field
                label="Email address"
                htmlFor="signup-email"
                error={errors.email}
                errorId="signup-email-error"
              >
                <Input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value)
                    clearError('email')
                  }}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? 'signup-email-error' : undefined}
                />
              </Field>
            </div>

            <div className="mt-5">
              <Field
                label="Password"
                htmlFor="signup-password"
                hint="At least 8 characters."
                error={errors.password}
                errorId="signup-password-error"
              >
                <Input
                  id="signup-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value)
                    clearError('password')
                  }}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'signup-password-error' : undefined}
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
                {isSubmitting ? 'Creating account…' : 'Create account'}
              </Button>
            </div>
          </form>

          <p className="mt-6 text-sm text-muted">
            Already have an account?{' '}
            <Link
              to="/login"
              className="font-semibold text-accent underline decoration-accent/30 underline-offset-4 hover:decoration-accent"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  )
}

export default SignupPage
