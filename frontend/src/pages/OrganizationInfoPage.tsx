import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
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
  Select,
  StatusBadge,
} from '../components/ui'
import type { HospitalType } from '../context/auth'
import { useAuth } from '../context/useAuth'
import { DISTRICTS } from '../data/districts'

const PINCODE_PATTERN = /^[1-9][0-9]{5}$/

type Status = { type: 'success' | 'error'; message: string }

function OrganizationInfoPage() {
  const { organization, role, members, leaveOrganization, updateOrganization } = useAuth()
  const navigate = useNavigate()

  const [isEditing, setIsEditing] = useState(false)
  const [name, setName] = useState(organization?.name ?? '')
  const [state, setState] = useState(organization?.state ?? '')
  const [district, setDistrict] = useState(organization?.district ?? '')
  const [pincode, setPincode] = useState(organization?.pincode ?? '')
  const [hospitalType, setHospitalType] = useState<HospitalType | ''>(
    organization?.hospital_type ?? '',
  )
  const [status, setStatus] = useState<Status | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [copied, setCopied] = useState(false)

  const districts = state ? (DISTRICTS[state] ?? []) : []

  function startEditing() {
    setName(organization?.name ?? '')
    setState(organization?.state ?? '')
    setDistrict(organization?.district ?? '')
    setPincode(organization?.pincode ?? '')
    setHospitalType(organization?.hospital_type ?? '')
    setStatus(null)
    setIsEditing(true)
  }

  function cancelEditing() {
    setStatus(null)
    setIsEditing(false)
  }

  async function handleLeave() {
    await leaveOrganization()
    navigate('/organization', { replace: true })
  }

  function handleStateChange(value: string) {
    setState(value)
    setDistrict('')
  }

  async function copyCode() {
    if (!organization?.code) return
    try {
      await navigator.clipboard.writeText(organization.code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      // Ignore clipboard failure.
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setStatus(null)

    if (!name.trim() || !state || !district) {
      setStatus({ type: 'error', message: 'Complete all required fields.' })
      return
    }
    if (!PINCODE_PATTERN.test(pincode)) {
      setStatus({ type: 'error', message: 'Enter a valid 6-digit pincode.' })
      return
    }
    if (!hospitalType) {
      setStatus({ type: 'error', message: 'Select a hospital type.' })
      return
    }

    setIsSaving(true)
    try {
      await updateOrganization({
        name: name.trim(),
        state,
        district,
        pincode,
        hospital_type: hospitalType,
      })
      setIsEditing(false)
      setStatus({ type: 'success', message: 'Organization details saved.' })
    } catch (error) {
      setStatus({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not save organization details.',
      })
    } finally {
      setIsSaving(false)
    }
  }

  const recordRows = [
    { label: 'Organization name', value: organization?.name ?? '—' },
    { label: 'Workspace code', value: organization?.code ?? '—', mono: true },
    { label: 'Record ID', value: organization?.id ?? '—', mono: true },
    { label: 'State', value: organization?.state ?? '—' },
    { label: 'District', value: organization?.district ?? '—' },
    { label: 'Pincode', value: organization?.pincode ?? '—', mono: true },
    {
      label: 'Hospital type',
      value: organization?.hospital_type
        ? organization.hospital_type.charAt(0).toUpperCase() + organization.hospital_type.slice(1)
        : '—',
    },
  ]

  return (
    <section className="space-y-6">
      <PageHeader
        kicker="Workspace"
        title="Organization"
        description="The facility record for your hospital workspace and the colleagues who can access it."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {organization?.code && (
              <button
                type="button"
                onClick={copyCode}
                className="tabular-data inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-accent transition-colors hover:border-accent/40 hover:bg-paper"
                title="Copy workspace code"
              >
                <span>{organization.code}</span>
                <span className="text-[11px] font-medium text-muted">
                  {copied ? 'Copied' : 'Copy'}
                </span>
              </button>
            )}
            {role === 'member' ? (
              <Button variant="danger" onClick={handleLeave}>
                Leave organization
              </Button>
            ) : (
              <StatusBadge tone="accent">{members.length} members</StatusBadge>
            )}
          </div>
        }
      />

      {status && <Notice type={status.type}>{status.message}</Notice>}

      <Panel
        title={isEditing ? 'Edit organization details' : 'Organization record'}
        description={
          isEditing
            ? 'Changes apply to everyone in this workspace.'
            : 'Core details and regional forecast context for this facility.'
        }
        actions={
          role === 'admin' ? (
            <IconButton
              label={isEditing ? 'Cancel editing' : 'Edit organization details'}
              onClick={isEditing ? cancelEditing : startEditing}
              disabled={isSaving}
            >
              {isEditing ? <CloseIcon /> : <PencilIcon />}
            </IconButton>
          ) : undefined
        }
      >
        {isEditing ? (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Organization name" htmlFor="org-name">
                <Input
                  id="org-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              </Field>
              <Field
                label="Organization code"
                htmlFor="org-code"
                hint="Organization code cannot be changed."
              >
                <Input
                  id="org-code"
                  value={organization?.code ?? ''}
                  className="tabular-data cursor-not-allowed bg-paper tracking-widest text-muted"
                  readOnly
                  disabled
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="State" htmlFor="org-state">
                <Select
                  id="org-state"
                  value={state}
                  onChange={(event) => handleStateChange(event.target.value)}
                  required
                >
                  <option value="">Select state</option>
                  {Object.keys(DISTRICTS).map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="District" htmlFor="org-district">
                <Select
                  id="org-district"
                  value={district}
                  onChange={(event) => setDistrict(event.target.value)}
                  disabled={!state}
                  required
                >
                  <option value="">Select district</option>
                  {districts.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Pincode" htmlFor="org-pincode">
                <Input
                  id="org-pincode"
                  inputMode="numeric"
                  maxLength={6}
                  value={pincode}
                  onChange={(event) => setPincode(event.target.value.replace(/\D/g, ''))}
                  className="tabular-data"
                  required
                />
              </Field>
              <Field label="Hospital type" htmlFor="org-type">
                <Select
                  id="org-type"
                  value={hospitalType}
                  onChange={(event) => setHospitalType(event.target.value as HospitalType)}
                  required
                >
                  <option value="">Select type</option>
                  <option value="government">Government</option>
                  <option value="private">Private</option>
                  <option value="clinic">Clinic</option>
                </Select>
              </Field>
            </div>

            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <Button type="button" variant="secondary" onClick={cancelEditing}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving ? 'Saving…' : 'Save organization'}
              </Button>
            </div>
          </form>
        ) : (
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recordRows.map((row) => (
              <div
                key={row.label}
                className="rounded-xl border border-line bg-paper/70 px-4 py-3.5"
              >
                <dt className="record-label">{row.label}</dt>
                <dd
                  className={`mt-1 truncate text-sm font-semibold text-ink ${
                    row.mono ? 'tabular-data tracking-wide' : ''
                  }`}
                  title={row.value}
                >
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </Panel>

      <Panel
        title="Members"
        description="Admins can edit member details and roles from the Admin view."
        noPadding
      >
        {members.length === 0 ? (
          <p className="p-6 text-sm text-muted">No members in this organization.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id}>
                    <td className="font-semibold text-ink">{member.name}</td>
                    <td className="text-muted">{member.email}</td>
                    <td>
                      <StatusBadge tone={member.role === 'admin' ? 'positive' : 'neutral'}>
                        {member.role}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </section>
  )
}

export default OrganizationInfoPage
