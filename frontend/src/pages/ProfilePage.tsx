import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { getMyUpdateLogs } from '../api/logs'
import type { UpdateLogEntry, UpdateLogResponse } from '../api/types'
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
  RefreshIcon,
  SearchInput,
  StatusBadge,
} from '../components/ui'
import { useAuth } from '../context/useAuth'
import { formatDateTime, formatNumber } from '../lib/format'
import { filterBySearch } from '../lib/search'

type Status = { type: 'success' | 'error'; message: string }

const SECTION_LABELS: Record<string, string> = {
  profile: 'Profile',
  organization: 'Organization',
  members: 'Members',
  join_requests: 'Join requests',
  security: 'Security',
}

function sectionLabel(section: string) {
  return SECTION_LABELS[section] ?? section.replaceAll('_', ' ')
}

function sectionTone(
  section: string,
): 'neutral' | 'positive' | 'warning' | 'danger' {
  if (section === 'security') return 'danger'
  if (section === 'join_requests') return 'positive'
  if (section === 'members') return 'warning'
  return 'neutral'
}

function HistoryMetric({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-line bg-paper/70 px-4 py-4 sm:px-5">
      <p className="record-label">{label}</p>
      <p className="tabular-data mt-1.5 text-2xl font-semibold tracking-tight text-ink">{value}</p>
      <p className="mt-1 text-xs text-muted">{note}</p>
    </div>
  )
}

function ProfilePage() {
  const { user, organization, role, updateProfile } = useAuth()

  const [isEditingProfile, setIsEditingProfile] = useState(false)
  const [name, setName] = useState(user?.name ?? '')
  const [profileStatus, setProfileStatus] = useState<Status | null>(null)
  const [isSavingProfile, setIsSavingProfile] = useState(false)

  const [logs, setLogs] = useState<UpdateLogResponse | null>(null)
  const [logsLoading, setLogsLoading] = useState(true)
  const [logsError, setLogsError] = useState('')
  const [logQuery, setLogQuery] = useState('')

  useEffect(() => {
    let cancelled = false

    getMyUpdateLogs()
      .then((nextLogs) => {
        if (!cancelled) {
          setLogs(nextLogs)
          setLogsError('')
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLogsError(error instanceof Error ? error.message : 'Could not load update history.')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLogsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

  const refreshLogs = useCallback(async () => {
    setLogsLoading(true)
    setLogsError('')
    try {
      setLogs(await getMyUpdateLogs())
    } catch (error) {
      setLogsError(error instanceof Error ? error.message : 'Could not load update history.')
    } finally {
      setLogsLoading(false)
    }
  }, [])

  function startProfileEdit() {
    setName(user?.name ?? '')
    setProfileStatus(null)
    setIsEditingProfile(true)
  }

  function cancelProfileEdit() {
    setProfileStatus(null)
    setIsEditingProfile(false)
  }

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setProfileStatus(null)

    if (!name.trim()) {
      setProfileStatus({ type: 'error', message: 'Name is required.' })
      return
    }

    setIsSavingProfile(true)
    try {
      await updateProfile({ name: name.trim() })
      setProfileStatus({ type: 'success', message: 'Profile saved.' })
      setIsEditingProfile(false)
      await refreshLogs()
    } catch (error) {
      setProfileStatus({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not save profile.',
      })
    } finally {
      setIsSavingProfile(false)
    }
  }

  const profileRows = [
    { label: 'Full name', value: user?.name ?? '—' },
    { label: 'Email address', value: user?.email ?? '—' },
    { label: 'Organization', value: organization?.name ?? '—' },
    { label: 'User ID', value: user?.id ?? '—', mono: true },
  ]

  const visibleEntries = filterBySearch(
    logs?.entries ?? [],
    logQuery,
    (entry: UpdateLogEntry) => [
      entry.summary,
      sectionLabel(entry.section),
      entry.action,
      entry.subjectLabel ?? '',
      entry.actorName,
      ...entry.changedFields,
    ],
  )

  return (
    <section className="space-y-6">
      <PageHeader
        kicker="Account"
        title="Profile"
        description="Your account record and an audit timeline of updates you have made."
        actions={<StatusBadge tone="accent">{role ?? 'No role'}</StatusBadge>}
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
              <Field
                label="Email address"
                htmlFor="profile-email"
                hint="Email address cannot be changed."
              >
                <Input
                  id="profile-email"
                  type="email"
                  value={user?.email ?? ''}
                  autoComplete="email"
                  readOnly
                  disabled
                  className="cursor-not-allowed bg-paper text-muted"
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
            <dl className="grid gap-4 sm:grid-cols-2">
              {profileRows.map((row) => (
                <div
                  key={row.label}
                  className="rounded-xl border border-line bg-paper/70 px-4 py-3.5"
                >
                  <dt className="record-label">{row.label}</dt>
                  <dd
                    className={`mt-1 truncate text-sm font-semibold text-ink ${
                      row.mono ? 'tabular-data' : ''
                    }`}
                    title={row.value}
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
        title="Update history"
        description="Changes you made to your profile, organization, members, and password."
        actions={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <SearchInput
              id="update-history-search"
              label="Search update history"
              placeholder="Search history…"
              value={logQuery}
              onChange={setLogQuery}
            />
            <IconButton
              label="Refresh update history"
              onClick={() => void refreshLogs()}
              disabled={logsLoading}
            >
              <RefreshIcon />
            </IconButton>
          </div>
        }
      >
        {logsError && <Notice type="error">{logsError}</Notice>}

        {logsLoading && !logs ? (
          <p className="text-sm text-muted">Loading update history…</p>
        ) : !logs ? (
          <p className="text-sm text-muted">Update history is unavailable right now.</p>
        ) : (
          <div className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-3">
              <HistoryMetric
                label="Updates recorded"
                value={formatNumber(logs.totalUpdates)}
                note="Changes made by you"
              />
              <HistoryMetric
                label="Fields changed"
                value={formatNumber(logs.totalFieldsChanged)}
                note="Across recorded updates"
              />
              <HistoryMetric
                label="Last update"
                value={
                  logs.lastUpdatedAt ? formatDateTime(logs.lastUpdatedAt) : 'No updates yet'
                }
                note="Most recent activity"
              />
            </div>

            {logs.bySection.length > 0 && (
              <div>
                <p className="record-label mb-3">By section</p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {logs.bySection.map((section) => (
                    <div
                      key={section.section}
                      className="rounded-xl border border-line bg-surface px-4 py-3.5"
                    >
                      <p className="text-xs font-semibold text-ink">{sectionLabel(section.section)}</p>
                      <p className="tabular-data mt-1.5 text-xl font-semibold text-ink">
                        {formatNumber(section.updates)}
                        <span className="ml-1 text-xs font-normal text-muted">updates</span>
                      </p>
                      <p className="tabular-data mt-1 text-xs text-muted">
                        {formatNumber(section.fieldsChanged)} fields changed
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="record-label">Timeline</p>
                <p className="text-xs text-muted">Latest 50 updates</p>
              </div>

              {logs.entries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line bg-paper/70 px-5 py-10 text-center">
                  <p className="text-sm font-medium text-ink">No updates recorded yet.</p>
                  <p className="mt-1 text-xs text-muted">
                    Saving changes to your profile or organization will appear here.
                  </p>
                </div>
              ) : visibleEntries.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line bg-paper/70 px-5 py-8 text-center text-sm text-muted">
                  No updates match “{logQuery}”.
                </p>
              ) : (
                <ol className="divide-y divide-line rounded-xl border border-line bg-surface">
                  {visibleEntries.map((entry) => (
                    <li
                      key={entry.id}
                      className="grid gap-3 px-4 py-4 sm:grid-cols-[10.5rem_minmax(0,1fr)_auto] sm:items-start"
                    >
                      <div>
                        <StatusBadge tone={sectionTone(entry.section)}>
                          {sectionLabel(entry.section)}
                        </StatusBadge>
                        <p className="tabular-data mt-2 text-[11px] text-muted">
                          {formatDateTime(entry.createdAt)}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink">{entry.summary}</p>
                        <p className="mt-1 text-xs text-muted">
                          {entry.subjectLabel
                            ? `Record: ${entry.subjectLabel}`
                            : `By ${entry.actorName}`}
                        </p>
                        {entry.changedFields.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {entry.changedFields.map((field) => (
                              <span
                                key={field}
                                className="rounded-md border border-line bg-paper px-2 py-0.5 text-[11px] text-muted"
                              >
                                {field}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="text-left sm:text-right">
                        <p className="tabular-data text-lg font-semibold text-ink">
                          {formatNumber(entry.changedFieldCount)}
                        </p>
                        <p className="record-label">fields</p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        )}
      </Panel>
    </section>
  )
}

export default ProfilePage
