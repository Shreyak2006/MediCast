import { useState } from 'react'
import type { FormEvent } from 'react'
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
} from '../components/ui'
import { useAuth } from '../context/useAuth'

type Status = { type: 'success' | 'error'; message: string }

function SettingsPage() {
  const { changePassword } = useAuth()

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
        description="Password security for this account. MediCast uses one calm, high-contrast light theme on every device."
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
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-paper/70 px-4 py-4">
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
    </section>
  )
}

export default SettingsPage
