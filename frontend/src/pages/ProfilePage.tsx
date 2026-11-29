import { useState } from 'react'
import type { FormEvent } from 'react'
import {
  Button,
  Field,
  IconButton,
  Input,
  Notice,
  PageHeader,
  Panel,
  StatusBadge,
} from '../components/ui'
import { useAuth } from '../context/useAuth'

type Status = { type: 'success' | 'error'; message: string }

function PencilIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className="h-4 w-4"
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

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path strokeLinecap="round" d="m5 5 10 10M15 5 5 15" />
    </svg>
  )
}

function ProfilePage() {
  const { user, organization, role, updateProfile, changePassword } = useAuth()

  const [isEditingProfile, setIsEditingProfile] = useState(false)
  const [name, setName] = useState(user?.name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [profileStatus, setProfileStatus] = useState<Status | null>(null)
  const [isSavingProfile, setIsSavingProfile] = useState(false)

  const [isEditingPassword, setIsEditingPassword] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordStatus, setPasswordStatus] = useState<Status | null>(null)
  const [isSavingPassword, setIsSavingPassword] = useState(false)

  function startProfileEdit() {
    setName(user?.name ?? '')
    setEmail(user?.email ?? '')
    setProfileStatus(null)
    setIsEditingProfile(true)
  }

  function cancelProfileEdit() {
    setProfileStatus(null)
    setIsEditingProfile(false)
  }

  function startPasswordEdit() {
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setPasswordStatus(null)
    setIsEditingPassword(true)
  }

  function cancelPasswordEdit() {
    setPasswordStatus(null)
    setIsEditingPassword(false)
  }

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setProfileStatus(null)

    if (!name.trim() || !email.trim()) {
      setProfileStatus({ type: 'error', message: 'Name and email are required.' })
      return
    }

    setIsSavingProfile(true)
    try {
      await updateProfile({ name: name.trim(), email: email.trim() })
      setProfileStatus({ type: 'success', message: 'Profile saved.' })
      setIsEditingProfile(false)
    } catch (error) {
      setProfileStatus({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not save profile.',
      })
    } finally {
      setIsSavingProfile(false)
    }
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

  const profileRows = [
    { label: 'Full name', value: user?.name ?? '—' },
    { label: 'Email address', value: user?.email ?? '—' },
    { label: 'Organization', value: organization?.name ?? '—' },
    { label: 'User ID', value: user?.id ?? '—', mono: true },
  ]

  return (
    <section className="space-y-6">
      <PageHeader
        kicker="Account"
        title="Profile"
        description="Your account details and sign-in settings."
        actions={<StatusBadge tone="neutral">{role ?? 'No role'}</StatusBadge>}
      />

      <Panel
        title="Personal details"
        description="The name and email used for this account."
        actions={
          <IconButton
            label={isEditingProfile ? 'Cancel editing profile' : 'Edit profile'}
            onClick={isEditingProfile ? cancelProfileEdit : startProfileEdit}
            disabled={isSavingProfile}
          >
            {isEditingProfile ? <CloseIcon /> : <PencilIcon />}
          </IconButton>
        }
      >
        {isEditingProfile ? (
          <form onSubmit={handleProfileSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" htmlFor="profile-name">
                <Input
                  id="profile-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="name"
                  required
                />
              </Field>
              <Field label="Email address" htmlFor="profile-email">
                <Input
                  id="profile-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  required
                />
              </Field>
            </div>
            {profileStatus && <Notice type={profileStatus.type}>{profileStatus.message}</Notice>}
            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <Button type="button" variant="secondary" onClick={cancelProfileEdit}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSavingProfile}>
                {isSavingProfile ? 'Saving…' : 'Save details'}
              </Button>
            </div>
          </form>
        ) : (
          <>
            {profileStatus && (
              <div className="mb-4">
                <Notice type={profileStatus.type}>{profileStatus.message}</Notice>
              </div>
            )}
            <dl className="divide-y divide-line">
              {profileRows.map((row) => (
                <div
                  key={row.label}
                  className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4"
                >
                  <dt className="record-label">{row.label}</dt>
                  <dd
                    className={`text-sm font-medium text-ink ${row.mono ? 'tabular-data font-mono' : ''}`}
                  >
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </Panel>

      <Panel
        title="Password"
        description="Hidden for security. Change it with your current password."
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
            <Field label="Current password" htmlFor="current-password">
              <Input
                id="current-password"
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="New password" htmlFor="new-password" hint="At least 8 characters.">
                <Input
                  id="new-password"
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                  required
                />
              </Field>
              <Field label="Confirm new password" htmlFor="confirm-password">
                <Input
                  id="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                  required
                />
              </Field>
            </div>
            {passwordStatus && <Notice type={passwordStatus.type}>{passwordStatus.message}</Notice>}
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
    </section>
  )
}

export default ProfilePage
