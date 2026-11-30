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
  PencilIcon,
  Panel,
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
  icon: () => ReactElement
}> = [
  {
    value: 'system',
    label: 'System',
    description: 'Follows your device setting.',
    icon: MonitorIcon,
  },
  {
    value: 'light',
    label: 'Light',
    description: 'Paper background, pine ink.',
    icon: SunIcon,
  },
  {
    value: 'dark',
    label: 'Dark',
    description: 'Deep pine, muted teal ink.',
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
        description="Password and display preferences for this account."
        actions={
          <StatusBadge tone="neutral">
            Appearance: {resolvedTheme === 'dark' ? 'Dark' : 'Light'}
          </StatusBadge>
        }
      />

      <Panel
        title="Password"
        description="Change your sign-in password. The security log records the change, never the value."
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
            <div className="rounded-md border border-line bg-paper px-4 py-4">
              <p className="text-sm font-medium text-ink">Password is hidden</p>
              <p className="mt-1 text-xs text-muted">Use the edit icon to set a new password.</p>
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
                  className={`flex cursor-pointer items-start gap-3 rounded-md border p-4 transition-colors focus-within:ring-2 focus-within:ring-accent/30 motion-reduce:transition-none ${
                    isSelected
                      ? 'border-accent bg-accent-soft'
                      : 'border-line bg-surface hover:bg-paper'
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
                  <span
                    className={`mt-0.5 ${isSelected ? 'text-accent' : 'text-muted'}`}
                    aria-hidden="true"
                  >
                    <Icon />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{option.label}</span>
                    <span className="mt-1 block text-xs text-muted">{option.description}</span>
                    {isSelected && (
                      <span className="tabular-data mt-2 block text-[11px] font-medium text-accent">
                        Selected
                      </span>
                    )}
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>
        <p className="mt-4 text-xs text-muted">
          This preference is stored in this browser only. It is not part of your account history.
        </p>
      </Panel>
    </section>
  )
}

export default SettingsPage
