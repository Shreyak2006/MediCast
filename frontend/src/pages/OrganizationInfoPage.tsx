import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Button,
  Field,
  IconButton,
  Input,
  Notice,
  PageHeader,
  Panel,
  Select,
  StatusBadge,
} from '../components/ui'
import type { HospitalType } from '../context/auth'
import { useAuth } from '../context/useAuth'
import { DISTRICTS } from '../data/districts'

const PINCODE_PATTERN = /^[1-9][0-9]{5}$/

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

function OrganizationInfoPage() {
  const { organization, role, members, leaveOrganization, updateOrganization } = useAuth()
  const navigate = useNavigate()

  const [isEditing, setIsEditing] = useState(false)
  const [name, setName] = useState(organization?.name ?? '')
  const [code, setCode] = useState(organization?.code ?? '')
  const [state, setState] = useState(organization?.state ?? '')
  const [district, setDistrict] = useState(organization?.district ?? '')
  const [pincode, setPincode] = useState(organization?.pincode ?? '')
  const [hospitalType, setHospitalType] = useState<HospitalType | ''>(
    organization?.hospital_type ?? '',
  )
  const [status, setStatus] = useState<Status | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const districts = state ? (DISTRICTS[state] ?? []) : []

  function startEditing() {
    setName(organization?.name ?? '')
    setCode(organization?.code ?? '')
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setStatus(null)

    if (!name.trim() || !code.trim() || !state || !district) {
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
        code: code.trim().toUpperCase(),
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
        description="The record for your hospital workspace and the people who can access it."
        actions={
          role === 'member' ? (
            <Button variant="danger" onClick={handleLeave}>
              Leave organization
            </Button>
          ) : (
            <StatusBadge tone="neutral">{members.length} members</StatusBadge>
          )
        }
      />

      {status && <Notice type={status.type}>{status.message}</Notice>}

      <Panel
        title={isEditing ? 'Edit organization details' : 'Organization record'}
        description={
          isEditing
            ? 'Changes apply to everyone in this workspace.'
            : 'Core details for this workspace.'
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
                hint="Shared with team members when they join."
              >
                <Input
                  id="org-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                  className="font-mono tracking-widest"
                  required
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
                  className="font-mono"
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
          <dl className="divide-y divide-line">
            {recordRows.map((row) => (
              <div
                key={row.label}
                className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4"
              >
                <dt className="record-label">{row.label}</dt>
                <dd
                  className={`text-sm font-medium text-ink ${row.mono ? 'tabular-data font-mono tracking-wide' : ''}`}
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
        description="Admins can edit member details and roles from the admin panel."
      >
        {members.length === 0 ? (
          <p className="text-sm text-muted">No members in this organization.</p>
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
                    <td className="font-medium text-ink">{member.name}</td>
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
