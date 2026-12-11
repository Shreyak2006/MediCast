import { useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import {
  Button,
  CloseIcon,
  Field,
  IconButton,
  Input,
  Notice,
  PageHeader,
  Panel,
  PencilIcon,
  StatusBadge,
} from '../components/ui'
import { useAuth } from '../context/useAuth'
import { useTheme } from '../context/useTheme'
import type { ThemePreference } from '../context/useTheme'

type Status = { type: 'success' | 'error'; message: string }

function MonitorIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className="h-5 w-5"
      aria-hidden="true"
    >
      <rect x="2.5" y="3.5" width="15" height="10" rx="1.5" />
      <path strokeLinecap="round" d="M7.5 16.5h5M10 13.5v3" />
    </svg>
  )
}

function SunIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className="h-5 w-5"
      aria-hidden="true"
    >
      <circle cx="10" cy="10" r="3.25" />
      <path
        strokeLinecap="round"
        d="M10 2.5v1.5M10 16v1.5M2.5 10H4M16 10h1.5M4.7 4.7l1.1 1.1M14.2 14.2l1.1 1.1M15.3 4.7l-1.1 1.1M5.8 14.2l-1.1 1.1"
      />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className="h-5 w-5"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15.8 12.3A6.5 6.5 0 0 1 7.7 4.2a6.5 6.5 0 1 0 8.1 8.1Z"
      />
    </svg>
  )
}

const THEME_OPTIONS: Array<{
  value: ThemePreference
  label: string
  description: string
  swatch: string
  icon: () => ReactElement
}> = [
  {
    value: 'system',
    label: 'System',
    description: 'Matches your operating system preference automatically.',
    swatch: 'from-[#F4F7FA] via-[#FFFFFF] to-[#0B131B]',
    icon: MonitorIcon,
  },
  {
    value: 'light',
    label: 'Light',
    description: 'Crisp porcelain canvas with clinical slate typography.',
    swatch: 'from-[#F4F7FA] to-[#FFFFFF]',
    icon: SunIcon,
  },
  {
    value: 'dark',
    label: 'Dark',
    description: 'Low-glare night-shift console with bright triage accents.',
    swatch: 'from-[#0B131B] to-[#162330]',
    icon: MoonIcon,
  },
]

function SettingsPage() {
  const { changePassword } = useAuth()
  const { theme, resolvedTheme, setTheme } = useTheme()

  const [isEditingPassword, setIsEditingPassword] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordStatus, setPasswordStatus] = useState<Status | null>(null)
  const [isSavingPassword, setIsSavingPassword] = useState(false)

  function startPasswordEdit() {
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setPasswordStatus(null)
    setIsEditingPassword(true)
  }

  function cancelPasswordEdit() {
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setPasswordStatus(null)
    setIsEditingPassword(false)
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPasswordStatus(null)

    if (!currentPassword) {
      setPasswordStatus({ type: 'error', message: 'Enter your current password.' })
      return
    }
    if (newPassword.length < 8) {
      setPasswordStatus({
        type: 'error',
        message: 'New password must be at least 8 characters.',
      })
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordStatus({ type: 'error', message: 'New passwords do not match.' })
      return
    }

    setIsSavingPassword(true)
    try {
      await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPasswordStatus({ type: 'success', message: 'Password updated.' })
      setIsEditingPassword(false)
    } catch (error) {
      setPasswordStatus({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not update password.',
      })
    } finally {
      setIsSavingPassword(false)
    }
  }

  return (
    <section className="space-y-6">
      <PageHeader
        kicker="Preferences"
        title="Settings"
        description="Password security and display preferences for this account."
        actions={
          <StatusBadge tone="accent">
            Appearance: {resolvedTheme === 'dark' ? 'Dark' : 'Light'}
          </StatusBadge>
        }
      />

      <Panel
        title="Password"
        description="Change your sign-in password. The security log records the event, never the password."
        actions={
          <IconButton
            label={isEditingPassword ? 'Cancel editing password' : 'Change password'}
            onClick={isEditingPassword ? cancelPasswordEdit : startPasswordEdit}
            disabled={isSavingPassword}
          >
            {isEditingPassword ? <CloseIcon /> : <PencilIcon />}
          </IconButton>
        }
      >
        {isEditingPassword ? (
          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <Field label="Current password" htmlFor="settings-current-password">
              <Input
                id="settings-current-password"
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="New password"
                htmlFor="settings-new-password"
                hint="At least 8 characters."
              >
                <Input
                  id="settings-new-password"
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                  required
                />
              </Field>
              <Field label="Confirm new password" htmlFor="settings-confirm-password">
                <Input
                  id="settings-confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                  required
                />
              </Field>
            </div>
            {passwordStatus && (
              <Notice type={passwordStatus.type}>{passwordStatus.message}</Notice>
            )}
            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <Button type="button" variant="secondary" onClick={cancelPasswordEdit}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSavingPassword}>
                {isSavingPassword ? 'Updating…' : 'Update password'}
              </Button>
            </div>
          </form>
        ) : (
          <>
            {passwordStatus && (
              <div className="mb-4">
                <Notice type={passwordStatus.type}>{passwordStatus.message}</Notice>
              </div>
            )}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-paper/70 px-4 py-4">
              <div>
                <p className="text-sm font-semibold text-ink">Password is hidden</p>
                <p className="mt-1 text-xs text-muted">Use the edit icon to set a new password.</p>
              </div>
              <Button type="button" variant="secondary" onClick={startPasswordEdit}>
                Change password
              </Button>
            </div>
          </>
        )}
      </Panel>

      <Panel
        title="Appearance"
        description="Choose how MediCast looks on this device."
      >
        <fieldset>
          <legend className="sr-only">Theme preference</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {THEME_OPTIONS.map((option) => {
              const Icon = option.icon
              const isSelected = theme === option.value

              return (
                <label
                  key={option.value}
                  className={`flex cursor-pointer flex-col justify-between rounded-xl border p-4 transition-colors focus-within:ring-2 focus-within:ring-accent/30 motion-reduce:transition-none ${
                    isSelected
                      ? 'border-accent bg-accent-soft/60 ring-1 ring-accent/25'
                      : 'border-line bg-surface hover:bg-paper/80'
                  }`}
                >
                  <input
                    type="radio"
                    name="theme"
                    value={option.value}
                    checked={isSelected}
                    onChange={() => setTheme(option.value)}
                    className="sr-only"
                  />
                  <div>
                    <div
                      className={`mb-3 h-10 w-full rounded-lg border border-line bg-gradient-to-br ${option.swatch}`}
                      aria-hidden="true"
                    />
                    <div className="flex items-center gap-2">
                      <span
                        className={isSelected ? 'text-accent' : 'text-muted'}
                        aria-hidden="true"
                      >
                        <Icon />
                      </span>
                      <span className="text-sm font-semibold text-ink">{option.label}</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-muted">{option.description}</p>
                  </div>
                  {isSelected && (
                    <span className="mt-3 inline-flex w-fit rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-accent ring-1 ring-accent/20">
                      Active
                    </span>
                  )}
                </label>
              )
            })}
          </div>
        </fieldset>
        <p className="mt-4 text-xs text-muted">
          This preference is stored in this browser only. It is not sent to the server or logged in your account history.
        </p>
      </Panel>
    </section>
  )
}

export default SettingsPage
