import { useEffect, useState } from 'react'
import { acceptRequest, fetchPendingRequests, rejectRequest } from '../api/admin'
import {
  Button,
  IconButton,
  Input,
  Notice,
  PageHeader,
  Panel,
  SearchInput,
  Select,
  StatusBadge,
} from '../components/ui'
import type { AuthMember, PendingRequest } from '../context/auth'
import { useAuth } from '../context/useAuth'
import { filterBySearch } from '../lib/search'

type Draft = { name: string; email: string; role: 'admin' | 'member' }

function UserPlusIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <circle cx="8" cy="7" r="3" />
      <path strokeLinecap="round" d="M2.5 16.5a5.5 5.5 0 0 1 11 0M15 7v6M12 10h6" />
    </svg>
  )
}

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

function TrashIcon() {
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
        d="M4 6h12M8 6V4.5h4V6m-7 0 .7 10h8.6L15 6M9 9v5m2-5v5"
      />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="m4 10.5 4 4 8-9" />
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

function AdminPage() {
  const { organization, user, members, refresh, updateMember, removeMember } = useAuth()

  const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([])
  const [requestQuery, setRequestQuery] = useState('')
  const [memberQuery, setMemberQuery] = useState('')
  const [isRequestsOpen, setIsRequestsOpen] = useState(false)
  const [busyRequestIds, setBusyRequestIds] = useState<string[]>([])
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft>({ name: '', email: '', role: 'member' })
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null)
  const [error, setError] = useState('')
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
      }
    }

    loadPendingRequests()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!isRequestsOpen) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsRequestsOpen(false)
      }
    }

    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isRequestsOpen])

  function isCurrentUser(member: AuthMember) {
    return member.id === user?.id || member.email.toLowerCase() === user?.email.toLowerCase()
  }

  function startEditing(member: AuthMember) {
    setError('')
    setSuccess('')
    setIsRequestsOpen(false)
    setEditingId(member.id)
    setDraft({ name: member.name, email: member.email, role: member.role })
  }

  function cancelEditing() {
    setEditingId(null)
    setError('')
  }

  async function handleUpdateMember(memberId: string) {
    setError('')
    setSuccess('')

    if (!draft.name.trim() || !draft.email.trim()) {
      setError('Name and email are required.')
      return
    }

    setBusyMemberId(memberId)
    try {
      await updateMember(memberId, {
        name: draft.name.trim(),
        email: draft.email.trim(),
        role: draft.role,
      })
      setEditingId(null)
      setSuccess('Member details saved.')
    } catch (updateError) {
      setError(
        updateError instanceof Error ? updateError.message : 'Unable to update member details.',
      )
    } finally {
      setBusyMemberId(null)
    }
  }

  async function handleRemoveMember(member: AuthMember) {
    setError('')
    setSuccess('')

    if (window.confirm(`Remove ${member.name} from the organization?`)) {
      try {
        await removeMember(member.id)
        setSuccess(`${member.name} was removed.`)
      } catch {
        setError(`Unable to remove ${member.name}.`)
      }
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
        title="Members"
        description={`People with access to ${organization?.name ?? 'your organization'}.`}
        actions={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <SearchInput
              id="member-search"
              label="Search members"
              placeholder="Search members…"
              value={memberQuery}
              onChange={setMemberQuery}
            />
            <div className="relative">
              <IconButton
                label={requestCount > 0 ? `${requestLabel} pending` : requestLabel}
                onClick={() => {
                  setError('')
                  setSuccess('')
                  setIsRequestsOpen((current) => !current)
                }}
                aria-expanded={isRequestsOpen}
                aria-controls="join-requests-panel"
              >
                <UserPlusIcon />
              </IconButton>
              {requestCount > 0 && (
                <span
                  aria-hidden="true"
                  className="tabular-data absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-canvas ring-2 ring-paper"
                >
                  {requestCount}
                </span>
              )}
            </div>
          </div>
        }
      />

      {error && <Notice type="error">{error}</Notice>}
      {success && <Notice type="success">{success}</Notice>}

      {isRequestsOpen && (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0 z-40 bg-ink/30 backdrop-blur-sm"
            onClick={() => setIsRequestsOpen(false)}
          />
          <div
            id="join-requests-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Join requests"
            className="fixed left-1/2 top-16 z-50 max-h-[calc(100vh-5rem)] w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2 overflow-y-auto rounded-lg shadow-panel sm:top-20 sm:max-h-[calc(100vh-6rem)]"
          >
            <Panel
              title="Join requests"
              description="People who asked to join using your organization code."
              actions={
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                  <SearchInput
                    id="request-search"
                    label="Search join requests"
                    placeholder="Search requests…"
                    value={requestQuery}
                    onChange={setRequestQuery}
                  />
                  <IconButton
                    label="Close join requests"
                    onClick={() => setIsRequestsOpen(false)}
                    autoFocus
                  >
                    <CloseIcon />
                  </IconButton>
                </div>
              }
            >
              {requestCount === 0 ? (
                <p className="text-sm text-muted">No requests to join right now.</p>
              ) : visibleRequests.length === 0 ? (
                <p className="rounded-md border border-dashed border-line bg-paper px-4 py-6 text-center text-sm text-muted">
                  No requests match “{requestQuery.trim()}”.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Name</th>
                        <th scope="col">Email</th>
                        <th scope="col">Requested</th>
                        <th scope="col" className="text-right">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRequests.map((request) => {
                        const isBusy = busyRequestIds.includes(request.id)

                        return (
                          <tr key={request.id}>
                            <td className="font-medium text-ink">{request.name}</td>
                            <td className="text-muted">{request.email}</td>
                            <td className="tabular-data text-muted">{request.requestedAt}</td>
                            <td className="text-right">
                              <div className="flex justify-end gap-2">
                                <Button
                                  onClick={() => handleRequest(request, 'accept')}
                                  disabled={isBusy}
                                >
                                  Accept
                                </Button>
                                <Button
                                  variant="secondary"
                                  onClick={() => handleRequest(request, 'reject')}
                                  disabled={isBusy}
                                >
                                  Reject
                                </Button>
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
          </div>
        </>
      )}

      <Panel
        title="Member list"
        description={`Use the icons to edit names, email addresses, and roles. Showing ${visibleMembers.length} of ${members.length}.`}
      >
        {members.length === 0 ? (
          <p className="text-sm text-muted">No members in this organization.</p>
        ) : visibleMembers.length === 0 ? (
          <p className="rounded-md border border-dashed border-line bg-paper px-4 py-6 text-center text-sm text-muted">
            No members match “{memberQuery.trim()}”.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                  <th scope="col" className="text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleMembers.map((member) => {
                  const isSelf = isCurrentUser(member)
                  const isEditing = editingId === member.id

                  return (
                    <tr key={member.id}>
                      <td className="font-medium text-ink">
                        {isEditing ? (
                          <Input
                            aria-label={`Name for ${member.name}`}
                            value={draft.name}
                            onChange={(event) =>
                              setDraft((current) => ({ ...current, name: event.target.value }))
                            }
                          />
                        ) : (
                          member.name
                        )}
                      </td>
                      <td className="text-muted">
                        {isEditing ? (
                          <Input
                            aria-label={`Email for ${member.name}`}
                            type="email"
                            value={draft.email}
                            onChange={(event) =>
                              setDraft((current) => ({ ...current, email: event.target.value }))
                            }
                          />
                        ) : (
                          member.email
                        )}
                      </td>
                      <td>
                        {isEditing ? (
                          <Select
                            aria-label={`Role for ${member.name}`}
                            value={draft.role}
                            onChange={(event) =>
                              setDraft((current) => ({
                                ...current,
                                role: event.target.value as Draft['role'],
                              }))
                            }
                            disabled={isSelf}
                          >
                            <option value="member">Member</option>
                            <option value="admin">Admin</option>
                          </Select>
                        ) : (
                          <StatusBadge tone={member.role === 'admin' ? 'positive' : 'neutral'}>
                            {member.role}
                          </StatusBadge>
                        )}
                      </td>
                      <td className="text-right">
                        <div className="flex justify-end gap-2">
                          {isEditing ? (
                            <>
                              <IconButton
                                label={`Save changes for ${member.name}`}
                                onClick={() => handleUpdateMember(member.id)}
                                disabled={busyMemberId === member.id}
                              >
                                <CheckIcon />
                              </IconButton>
                              <IconButton label="Cancel editing" onClick={cancelEditing}>
                                <CloseIcon />
                              </IconButton>
                            </>
                          ) : (
                            <>
                              <IconButton
                                label={`Edit ${member.name}`}
                                onClick={() => startEditing(member)}
                                disabled={busyMemberId !== null}
                              >
                                <PencilIcon />
                              </IconButton>
                              <IconButton
                                label={
                                  isSelf ? 'You cannot remove yourself' : `Remove ${member.name}`
                                }
                                tone="danger"
                                onClick={() => handleRemoveMember(member)}
                                disabled={isSelf || busyMemberId !== null}
                              >
                                <TrashIcon />
                              </IconButton>
                            </>
                          )}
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
    </section>
  )
}

export default AdminPage
