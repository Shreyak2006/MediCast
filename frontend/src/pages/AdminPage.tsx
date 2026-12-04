import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { acceptRequest, fetchPendingRequests, rejectRequest } from '../api/admin'
import Modal from '../components/Modal'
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
  Select,
  StatusBadge,
  Toast,
} from '../components/ui'
import type { AuthMember, PendingRequest } from '../context/auth'
import { useAuth } from '../context/useAuth'
import { filterBySearch } from '../lib/search'

type Draft = { name: string; email: string; role: 'admin' | 'member' }

function UserPlusIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className={className}
      aria-hidden="true"
    >
      <circle cx="8" cy="7" r="3" />
      <path strokeLinecap="round" d="M2.5 16.5a5.5 5.5 0 0 1 11 0M15 7v6M12 10h6" />
    </svg>
  )
}

function TrashIcon({ className = 'h-4 w-4' }: { className?: string }) {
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
        d="M4 6h12M8 6V4.5h4V6m-7 0 .7 10h8.6L15 6M9 9v5m2-5v5"
      />
    </svg>
  )
}

function UsersIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className={className}
      aria-hidden="true"
    >
      <circle cx="7.5" cy="7" r="2.75" />
      <path strokeLinecap="round" d="M2.5 16.5a5 5 0 0 1 10 0M13 5.2a2.75 2.75 0 0 1 0 5.3M14.5 12a4.5 4.5 0 0 1 3 4.5" />
    </svg>
  )
}

function ShieldIcon({ className = 'h-4 w-4' }: { className?: string }) {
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
        d="M10 2.5 4 4.8v4.4c0 3.6 2.4 6.7 6 8.3 3.6-1.6 6-4.7 6-8.3V4.8L10 2.5Z"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="m7.5 9.8 1.8 1.8 3.4-3.6" />
    </svg>
  )
}

function ClockIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className={className}
      aria-hidden="true"
    >
      <circle cx="10" cy="10" r="6.5" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M10 6.2V10l2.6 1.6" />
    </svg>
  )
}

function getInitials(name: string) {
  const trimmed = name.trim()

  if (!trimmed) return '?'

  return trimmed
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

function Avatar({
  name,
  tone = 'neutral',
}: {
  name: string
  tone?: 'neutral' | 'warning'
}) {
  return (
    <span
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
        tone === 'warning'
          ? 'bg-warn-bg text-signal-low'
          : 'bg-accent-soft text-accent'
      }`}
      aria-hidden="true"
    >
      {getInitials(name)}
    </span>
  )
}

function formatRequestDate(value: string) {
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
}

function SummaryStat({
  label,
  value,
  note,
  tone = 'default',
  icon,
}: {
  label: string
  value: string
  note: string
  tone?: 'default' | 'warning'
  icon: ReactNode
}) {
  const isWarning = tone === 'warning'

  return (
    <div className="flex items-start gap-4 bg-surface px-5 py-5">
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
          isWarning ? 'bg-warn-bg text-signal-low' : 'bg-accent-soft text-accent'
        }`}
        aria-hidden="true"
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="record-label">{label}</p>
        <p
          className={`tabular-data mt-1 text-2xl font-semibold tracking-tight ${
            isWarning ? 'text-signal-low' : 'text-ink'
          }`}
        >
          {value}
        </p>
        <p className="mt-0.5 text-xs text-muted">{note}</p>
      </div>
    </div>
  )
}

function RequestsSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading join requests…</span>
      {Array.from({ length: 3 }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 rounded-md border border-line bg-paper px-4 py-3"
        >
          <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-line/60 motion-reduce:animate-none" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-32 max-w-full animate-pulse rounded bg-line/60 motion-reduce:animate-none" />
            <div className="h-3 w-48 max-w-full animate-pulse rounded bg-line/40 motion-reduce:animate-none" />
          </div>
          <div className="h-8 w-20 shrink-0 animate-pulse rounded bg-line/50 motion-reduce:animate-none" />
        </div>
      ))}
    </div>
  )
}

function AdminPage() {
  const { organization, user, members, refresh, updateMember, removeMember } = useAuth()

  const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([])
  const [isLoadingRequests, setIsLoadingRequests] = useState(true)
  const [isRequestsOpen, setIsRequestsOpen] = useState(false)
  const [requestQuery, setRequestQuery] = useState('')
  const [memberQuery, setMemberQuery] = useState('')
  const [busyRequestIds, setBusyRequestIds] = useState<string[]>([])
  const [editingMember, setEditingMember] = useState<AuthMember | null>(null)
  const [draft, setDraft] = useState<Draft>({ name: '', email: '', role: 'member' })
  const [isSavingMember, setIsSavingMember] = useState(false)
  const [removingMember, setRemovingMember] = useState<AuthMember | null>(null)
  const [isRemovingMember, setIsRemovingMember] = useState(false)
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [editError, setEditError] = useState('')
  const [removeError, setRemoveError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let cancelled = false

    async function loadPendingRequests() {
      try {
        const requests = await fetchPendingRequests()
        if (!cancelled) {
          setPendingRequests(requests)
        }
      } catch {
        if (!cancelled) {
          setError('Unable to load join requests.')
        }
      } finally {
        if (!cancelled) {
          setIsLoadingRequests(false)
        }
      }
    }

    loadPendingRequests()

    return () => {
      cancelled = true
    }
  }, [])

  async function refreshRequests() {
    setIsLoadingRequests(true)

    try {
      const requests = await fetchPendingRequests()
      setPendingRequests(requests)
    } catch {
      setError('Unable to load join requests.')
    } finally {
      setIsLoadingRequests(false)
    }
  }

  function isCurrentUser(member: AuthMember) {
    return member.id === user?.id || member.email.toLowerCase() === user?.email.toLowerCase()
  }

  function openRequests() {
    setError('')
    setSuccess('')
    setIsRequestsOpen(true)
  }

  function closeRequests() {
    setIsRequestsOpen(false)
  }

  function startEditing(member: AuthMember) {
    setError('')
    setEditError('')
    setSuccess('')
    setEditingMember(member)
    setDraft({ name: member.name, email: member.email, role: member.role })
  }

  function closeEditor() {
    if (isSavingMember) return
    setEditingMember(null)
    setEditError('')
  }

  async function handleUpdateMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!editingMember) return

    setEditError('')

    if (!draft.name.trim() || !draft.email.trim()) {
      setEditError('Name and email are required.')
      return
    }

    setIsSavingMember(true)
    setBusyMemberId(editingMember.id)
    try {
      await updateMember(editingMember.id, {
        name: draft.name.trim(),
        email: draft.email.trim(),
        role: draft.role,
      })
      setEditingMember(null)
      setSuccess(`Saved details for ${draft.name.trim()}.`)
    } catch (updateError) {
      setEditError(
        updateError instanceof Error
          ? updateError.message
          : 'Unable to update member details.',
      )
    } finally {
      setIsSavingMember(false)
      setBusyMemberId(null)
    }
  }

  function requestRemoval(member: AuthMember) {
    setError('')
    setSuccess('')
    setRemoveError('')
    setRemovingMember(member)
  }

  function closeRemoveDialog() {
    if (isRemovingMember) return
    setRemovingMember(null)
    setRemoveError('')
  }

  async function confirmRemoveMember() {
    if (!removingMember) return

    setRemoveError('')
    setIsRemovingMember(true)
    setBusyMemberId(removingMember.id)
    try {
      await removeMember(removingMember.id)
      setSuccess(`${removingMember.name} was removed from the organization.`)
      setRemovingMember(null)
    } catch {
      setRemoveError(`Unable to remove ${removingMember.name}. Please try again.`)
    } finally {
      setIsRemovingMember(false)
      setBusyMemberId(null)
    }
  }

  async function handleRequest(request: PendingRequest, action: 'accept' | 'reject') {
    setError('')
    setBusyRequestIds((current) => [...current, request.id])

    try {
      if (action === 'accept') {
        await acceptRequest(request.id)
        await refresh()
      } else {
        await rejectRequest(request.id)
      }

      setPendingRequests((current) => current.filter((item) => item.id !== request.id))
      setSuccess(
        action === 'accept'
          ? `${request.name} joined the organization.`
          : `Request from ${request.name} rejected.`,
      )
    } catch {
      setError(`Unable to ${action} the request from ${request.name}.`)
    } finally {
      setBusyRequestIds((current) => current.filter((id) => id !== request.id))
    }
  }

  const requestCount = pendingRequests.length
  const requestLabel = requestCount === 1 ? '1 join request' : `${requestCount} join requests`
  const adminCount = members.filter((member) => member.role === 'admin').length
  const visibleRequests = filterBySearch(
    pendingRequests,
    requestQuery,
    (request) => [request.name, request.email],
  )
  const visibleMembers = filterBySearch(members, memberQuery, (member) => [
    member.name,
    member.email,
    member.role,
  ])

  return (
    <section className="space-y-6">
      <PageHeader
        kicker="Administration"
        title="Team access"
        description={`Manage who can access ${organization?.name ?? 'your organization'}, and review requests to join.`}
        actions={
          <div className="relative">
            <IconButton
              label={requestCount > 0 ? `${requestLabel} pending` : 'Join requests'}
              onClick={openRequests}
              aria-haspopup="dialog"
              aria-expanded={isRequestsOpen}
              aria-controls="join-requests-panel"
            >
              <UserPlusIcon />
            </IconButton>
            {requestCount > 0 && (
              <span
                aria-hidden="true"
                className="tabular-data absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-canvas ring-2 ring-canvas"
              >
                {requestCount}
              </span>
            )}
          </div>
        }
      />

      {error && <Notice type="error">{error}</Notice>}

      <div className="grid gap-px overflow-hidden rounded-md border border-line bg-line shadow-panel sm:grid-cols-3">
        <SummaryStat
          label="Members"
          value={String(members.length)}
          note="People with access"
          icon={<UsersIcon className="h-5 w-5" />}
        />
        <SummaryStat
          label="Admins"
          value={String(adminCount)}
          note="Can manage the team"
          icon={<ShieldIcon className="h-5 w-5" />}
        />
        <SummaryStat
          label="Pending requests"
          value={isLoadingRequests ? '—' : String(requestCount)}
          note={
            isLoadingRequests
              ? 'Checking for requests…'
              : requestCount > 0
                ? 'Waiting for review'
                : 'You are all caught up'
          }
          tone={!isLoadingRequests && requestCount > 0 ? 'warning' : 'default'}
          icon={<ClockIcon className="h-5 w-5" />}
        />
      </div>

      <Panel
        title="Members"
        description={`${visibleMembers.length} of ${members.length} ${
          members.length === 1 ? 'person' : 'people'
        } shown.`}
        actions={
          <SearchInput
            id="member-search"
            label="Search members"
            placeholder="Search members…"
            value={memberQuery}
            onChange={setMemberQuery}
          />
        }
      >
        {members.length === 0 ? (
          <p className="rounded-md border border-dashed border-line bg-paper px-4 py-6 text-center text-sm text-muted">
            No members in this organization.
          </p>
        ) : visibleMembers.length === 0 ? (
          <p className="rounded-md border border-dashed border-line bg-paper px-4 py-6 text-center text-sm text-muted">
            No members match “{memberQuery.trim()}”.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Member</th>
                  <th scope="col">Role</th>
                  <th scope="col" className="text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleMembers.map((member) => {
                  const isSelf = isCurrentUser(member)
                  const isBusy = busyMemberId === member.id

                  return (
                    <tr key={member.id}>
                      <td>
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar name={member.name} />
                          <div className="min-w-0">
                            <p className="flex items-center gap-2 font-medium text-ink">
                              <span className="truncate">{member.name}</span>
                              {isSelf && (
                                <span className="shrink-0 rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-accent uppercase">
                                  You
                                </span>
                              )}
                            </p>
                            <p className="truncate text-xs text-muted">{member.email}</p>
                          </div>
                        </div>
                      </td>
                      <td>
                        <StatusBadge tone={member.role === 'admin' ? 'positive' : 'neutral'}>
                          {member.role}
                        </StatusBadge>
                      </td>
                      <td className="text-right">
                        <div className="flex justify-end gap-2">
                          <IconButton
                            label={`Edit ${member.name}`}
                            onClick={() => startEditing(member)}
                            disabled={isBusy || isSavingMember || isRemovingMember}
                          >
                            <PencilIcon />
                          </IconButton>
                          <IconButton
                            label={
                              isSelf ? 'You cannot remove yourself' : `Remove ${member.name}`
                            }
                            tone="danger"
                            onClick={() => requestRemoval(member)}
                            disabled={isSelf || isBusy || isSavingMember || isRemovingMember}
                          >
                            <TrashIcon />
                          </IconButton>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Modal
        open={isRequestsOpen}
        onClose={closeRequests}
        labelledBy="join-requests-title"
        id="join-requests-panel"
        size="lg"
      >
        <Panel
          titleId="join-requests-title"
          title="Join requests"
          description={
            isLoadingRequests
              ? 'Checking for new requests…'
              : requestCount === 0
                ? 'People who use your organization code to request access appear here.'
                : `${requestLabel} waiting for review.`
          }
          actions={
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              {requestCount > 0 && (
                <SearchInput
                  id="request-search"
                  label="Search join requests"
                  placeholder="Search requests…"
                  value={requestQuery}
                  onChange={setRequestQuery}
                />
              )}
              <IconButton
                label="Refresh join requests"
                onClick={() => void refreshRequests()}
                disabled={isLoadingRequests}
              >
                <RefreshIcon
                  className={`h-4 w-4 ${isLoadingRequests ? 'animate-spin motion-reduce:animate-none' : ''}`}
                />
              </IconButton>
              <IconButton label="Close join requests" onClick={closeRequests}>
                <CloseIcon />
              </IconButton>
            </div>
          }
        >
          {isLoadingRequests ? (
            <RequestsSkeleton />
          ) : requestCount === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-line bg-paper px-6 py-10 text-center">
              <span
                className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent"
                aria-hidden="true"
              >
                <UserPlusIcon className="h-5 w-5" />
              </span>
              <p className="mt-4 text-sm font-medium text-ink">No one is waiting to join</p>
              <p className="mt-1 max-w-sm text-sm leading-6 text-muted">
                Share your organization code with colleagues so they can request access.
              </p>
              <Link
                to="/organization-info"
                onClick={closeRequests}
                className="mt-4 rounded text-xs font-medium text-accent underline decoration-accent/30 underline-offset-4 transition-colors hover:decoration-accent focus:ring-2 focus:ring-accent/20 focus:outline-none motion-reduce:transition-none"
              >
                View organization code
              </Link>
            </div>
          ) : visibleRequests.length === 0 ? (
            <p className="rounded-md border border-dashed border-line bg-paper px-4 py-6 text-center text-sm text-muted">
              No requests match “{requestQuery.trim()}”.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {visibleRequests.map((request) => {
                const isBusy = busyRequestIds.includes(request.id)

                return (
                  <li
                    key={request.id}
                    className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0 sm:gap-4"
                  >
                    <Avatar name={request.name} tone="warning" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{request.name}</p>
                      <p className="truncate text-xs text-muted">{request.email}</p>
                    </div>
                    <p className="tabular-data w-full text-xs text-muted sm:w-auto">
                      Requested {formatRequestDate(request.requestedAt)}
                    </p>
                    <div className="flex w-full gap-2 sm:w-auto">
                      <Button
                        className="flex-1 sm:flex-none"
                        onClick={() => handleRequest(request, 'accept')}
                        disabled={isBusy}
                      >
                        {isBusy ? 'Working…' : 'Accept'}
                      </Button>
                      <Button
                        variant="secondary"
                        className="flex-1 sm:flex-none"
                        onClick={() => handleRequest(request, 'reject')}
                        disabled={isBusy}
                      >
                        Reject
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      </Modal>

      <Modal
        open={editingMember !== null}
        onClose={closeEditor}
        labelledBy="edit-member-title"
        size="md"
      >
        <Panel
          titleId="edit-member-title"
          title="Edit member"
          description={
            editingMember
              ? `Update the details and access for ${editingMember.name}.`
              : undefined
          }
          actions={
            <IconButton
              label="Close edit member"
              onClick={closeEditor}
              disabled={isSavingMember}
            >
              <CloseIcon />
            </IconButton>
          }
        >
          <form className="space-y-4" onSubmit={handleUpdateMember}>
            {editError && <Notice type="error">{editError}</Notice>}

            <Field label="Full name" htmlFor="edit-member-name">
              <Input
                id="edit-member-name"
                value={draft.name}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, name: event.target.value }))
                }
                autoComplete="name"
                required
              />
            </Field>

            <Field label="Email address" htmlFor="edit-member-email">
              <Input
                id="edit-member-email"
                type="email"
                value={draft.email}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, email: event.target.value }))
                }
                autoComplete="email"
                required
              />
            </Field>

            <Field
              label="Role"
              htmlFor="edit-member-role"
              hint={
                editingMember && isCurrentUser(editingMember)
                  ? 'You cannot change your own role.'
                  : 'Admins can manage members and join requests.'
              }
            >
              <Select
                id="edit-member-role"
                value={draft.role}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    role: event.target.value as Draft['role'],
                  }))
                }
                disabled={editingMember ? isCurrentUser(editingMember) : false}
              >
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </Select>
            </Field>

            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
              <Button
                type="button"
                variant="secondary"
                onClick={closeEditor}
                disabled={isSavingMember}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSavingMember}>
                {isSavingMember ? 'Saving…' : 'Save changes'}
              </Button>
            </div>
          </form>
        </Panel>
      </Modal>

      <Modal
        open={removingMember !== null}
        onClose={closeRemoveDialog}
        labelledBy="remove-member-title"
        size="md"
      >
        <Panel
          titleId="remove-member-title"
          title="Remove member"
          description={
            removingMember
              ? `${removingMember.name} will lose access to ${
                  organization?.name ?? 'this organization'
                }.`
              : undefined
          }
        >
          <p className="text-sm leading-6 text-muted">
            Their account will stay active, but they will need a new invitation to
            rejoin. This action cannot be undone.
          </p>
          {removeError && (
            <div className="mt-4">
              <Notice type="error">{removeError}</Notice>
            </div>
          )}
          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-line pt-4">
            <Button
              variant="secondary"
              onClick={closeRemoveDialog}
              disabled={isRemovingMember}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={confirmRemoveMember}
              disabled={isRemovingMember}
            >
              {isRemovingMember ? 'Removing…' : 'Remove member'}
            </Button>
          </div>
        </Panel>
      </Modal>

      {success && <Toast message={success} onDismiss={() => setSuccess('')} />}
    </section>
  )
}

export default AdminPage
