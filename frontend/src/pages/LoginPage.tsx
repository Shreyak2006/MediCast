import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, Field, Input, Notice } from '../components/ui'
import { useAuth } from '../context/useAuth'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type FieldErrors = {
  email?: string
  password?: string
}

function AuthAside({ title, copy }: { title: string; copy: string }) {
  return (
    <aside className="hidden border-r border-line pr-12 lg:block">
      <p className="font-mono text-xs uppercase tracking-[0.18em] text-accent">
        MediCast · Clinical supply
      </p>
      <h2 className="mt-8 max-w-sm text-3xl font-semibold leading-tight tracking-tight text-ink">
        {title}
      </h2>
      <p className="mt-4 max-w-sm text-sm leading-6 text-muted">{copy}</p>
      <div className="mt-12 max-w-sm border-t border-line pt-5 font-mono text-xs text-muted">
        Forecast demand. Protect supply.
      </div>
    </aside>
  )
}

function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState('')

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

    try {
      const nextState = await login(emailValue, password)
      navigate(nextState.organization ? '/dashboard' : '/organization')
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Unable to log in. Please try again.')
    }
  }

  return (
    <main className="flex min-h-screen items-center px-5 py-10 sm:px-8">
      <div className="mx-auto grid w-full max-w-5xl items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <AuthAside
          title="Your inventory, in one clear record."
          copy="Sign in to review forecasts, update stock, and manage your hospital workspace."
        />

        <div>
          <Link to="/" className="inline-flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-sm bg-accent font-mono text-xs font-semibold text-canvas">
              MC
            </span>
            <span className="font-semibold tracking-tight text-ink">MediCast</span>
          </Link>

          <div className="mt-10">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-accent">
              Account access
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink">Welcome back</h1>
            <p className="mt-2 text-sm leading-6 text-muted">
              Sign in to continue to your workspace.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            noValidate
            className="mt-7 rounded-lg border border-line bg-surface p-6 shadow-panel sm:p-7"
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
              <Button type="submit" className="w-full">
                Sign in
              </Button>
            </div>
          </form>

          <p className="mt-6 text-sm text-muted">
            Don&apos;t have an account?{' '}
            <Link
              to="/signup"
              className="font-medium text-accent underline decoration-accent/30 underline-offset-4 hover:decoration-accent"
            >
              Create one
            </Link>
          </p>
        </div>
      </div>
    </main>
  )
}

export default LoginPage
