import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Field, Input, Notice, PageHeader, Select } from '../components/ui'
import type { HospitalType } from '../context/auth'
import { useAuth } from '../context/useAuth'
import { DISTRICTS } from '../data/districts'

type Mode = 'create' | 'join'

const PINCODE_PATTERN = /^[1-9][0-9]{5}$/

type DetailsErrors = {
  state?: string
  district?: string
  pincode?: string
  hospital_type?: string
}

function OrganizationPage() {
  const { createOrganization, joinOrganization, refresh, organization, pendingJoinCode } = useAuth()
  const navigate = useNavigate()

  const [mode, setMode] = useState<Mode | null>(null)
  const [organizationName, setOrganizationName] = useState('')
  const [joinCode, setJoinCode] = useState(pendingJoinCode ?? '')
  const [createdCode, setCreatedCode] = useState('')
  const [joinRequestSent, setJoinRequestSent] = useState(Boolean(pendingJoinCode))
  const [statusMessage, setStatusMessage] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  const [organizationState, setOrganizationState] = useState('')
  const [district, setDistrict] = useState('')
  const [pincode, setPincode] = useState('')
  const [hospitalType, setHospitalType] = useState<HospitalType | ''>('')
  const [detailsErrors, setDetailsErrors] = useState<DetailsErrors>({})

  const districts = organizationState ? (DISTRICTS[organizationState] ?? []) : []

  useEffect(() => {
    if (organization && !createdCode && !joinRequestSent) {
      navigate('/dashboard', { replace: true })
    }
  }, [organization, createdCode, joinRequestSent, navigate])

  function chooseMode(nextMode: Mode) {
    setMode(nextMode)
    setError('')
    setOrganizationName('')
    setJoinCode('')
    setOrganizationState('')
    setDistrict('')
    setPincode('')
    setHospitalType('')
    setDetailsErrors({})
  }

  function backToChoices() {
    setMode(null)
    setError('')
    setOrganizationName('')
    setJoinCode('')
    setOrganizationState('')
    setDistrict('')
    setPincode('')
    setHospitalType('')
    setDetailsErrors({})
  }

  function handleStateChange(value: string) {
    setOrganizationState(value)
    setDistrict('')
    setDetailsErrors((current) => ({
      ...current,
      state: undefined,
      district: undefined,
    }))
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const name = organizationName.trim()
    const nextDetailsErrors: DetailsErrors = {}

    if (!name) {
      setError('Organization name is required.')
    } else {
      setError('')
    }

    if (!organizationState) {
      nextDetailsErrors.state = 'State is required.'
    }
    if (!district) {
      nextDetailsErrors.district = 'District is required.'
    }
    if (!PINCODE_PATTERN.test(pincode)) {
      nextDetailsErrors.pincode = 'Enter a valid 6-digit pincode.'
    }
    if (!hospitalType) {
      nextDetailsErrors.hospital_type = 'Hospital type is required.'
    }

    setDetailsErrors(nextDetailsErrors)

    if (!name || !hospitalType || Object.keys(nextDetailsErrors).length > 0) {
      return
    }

    try {
      const code = await createOrganization({
        name,
        state: organizationState,
        district,
        pincode,
        hospital_type: hospitalType,
      })
      setCreatedCode(code)
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : 'Unable to create the organization. Please try again.',
      )
    }
  }

  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const code = joinCode.trim()

    if (!code) {
      setError('Organization code is required.')
      return
    }

    setError('')

    try {
      await joinOrganization(code)
      setJoinRequestSent(true)
      setStatusMessage('')
    } catch (joinError) {
      setError(
        joinError instanceof Error
          ? joinError.message
          : 'Unable to send the join request. Please try again.',
      )
    }
  }

  async function handleCheckStatus() {
    setStatusMessage('')

    try {
      const current = await refresh()

      if (current.organization) {
        navigate('/dashboard', { replace: true })
      } else if (current.pendingJoinCode) {
        setStatusMessage('Your request is still pending approval.')
      } else {
        setStatusMessage('This request is no longer pending. You can join another organization.')
        setJoinRequestSent(false)
        setJoinCode('')
      }
    } catch {
      setStatusMessage('Unable to check the request status right now.')
    }
  }

  async function copyCreatedCode() {
    if (!createdCode) return
    try {
      await navigator.clipboard.writeText(createdCode)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      // Clipboard may be unavailable in non-secure contexts.
    }
  }

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      {joinRequestSent ? (
        <div className="mx-auto max-w-md rounded-2xl border border-line bg-surface p-6 shadow-panel sm:p-7">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <svg
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 10.5 8.2 14 15 6.5" />
            </svg>
          </div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-ink">Request sent</h1>
          <p className="mt-2 text-sm leading-6 text-muted">
            Your request to join{' '}
            <span className="tabular-data font-semibold text-ink">
              {pendingJoinCode || joinCode}
            </span>{' '}
            has been sent. You can continue once an administrator approves it.
          </p>

          {statusMessage && (
            <p
              role="status"
              className="mt-4 rounded-xl border border-line bg-paper px-3.5 py-2.5 text-sm text-ink"
            >
              {statusMessage}
            </p>
          )}

          <Button type="button" onClick={handleCheckStatus} className="mt-6 w-full">
            Check approval status
          </Button>
        </div>
      ) : createdCode ? (
        <div className="mx-auto max-w-md rounded-2xl border border-line bg-surface p-6 shadow-panel sm:p-7">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-success-bg text-success-ink">
            <svg
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="m4 10.5 4 4 8-9" />
            </svg>
          </div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-ink">
            Organization created
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted">
            Share this code with your hospital team so they can request access.
          </p>

          <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-accent/25 bg-accent-soft px-4 py-3.5">
            <span className="tabular-data text-xl font-semibold tracking-[0.14em] text-accent">
              {createdCode}
            </span>
            <Button type="button" variant="secondary" onClick={copyCreatedCode} className="px-3 py-1.5 text-xs">
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>

          <Button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="mt-6 w-full"
          >
            Continue to Dashboard
          </Button>
        </div>
      ) : (
        <>
          <PageHeader
            kicker="Facility setup"
            title="Choose your organization"
            description="Create a workspace for your hospital or join an existing team with an invite code."
          />

          {!mode && (
            <div className="grid gap-5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => chooseMode('create')}
                className="group rounded-2xl border border-line bg-surface p-6 text-left shadow-panel transition-all hover:border-accent/50 hover:shadow-elevated focus:ring-2 focus:ring-accent/20 focus:outline-none motion-reduce:transition-none"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <svg
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    className="h-5 w-5"
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" d="M10 4v12M4 10h12" />
                  </svg>
                </div>
                <h2 className="mt-4 text-lg font-semibold text-ink">Create Organization</h2>
                <p className="mt-1.5 text-sm leading-6 text-muted">
                  Register a hospital facility with state and district context, and invite colleagues.
                </p>
                <span className="mt-4 inline-flex items-center text-sm font-semibold text-accent">
                  Create workspace
                </span>
              </button>

              <button
                type="button"
                onClick={() => chooseMode('join')}
                className="group rounded-2xl border border-line bg-surface p-6 text-left shadow-panel transition-all hover:border-accent/50 hover:shadow-elevated focus:ring-2 focus:ring-accent/20 focus:outline-none motion-reduce:transition-none"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-paper text-ink ring-1 ring-line">
                  <svg
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    className="h-5 w-5"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M7 10h6m-3-3 3 3-3 3M4 5.5A1.5 1.5 0 0 1 5.5 4h9A1.5 1.5 0 0 1 16 5.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 4 14.5v-9Z"
                    />
                  </svg>
                </div>
                <h2 className="mt-4 text-lg font-semibold text-ink">Join Organization</h2>
                <p className="mt-1.5 text-sm leading-6 text-muted">
                  Enter an invite code shared by your hospital workspace administrator.
                </p>
                <span className="mt-4 inline-flex items-center text-sm font-semibold text-accent">
                  Join with code
                </span>
              </button>
            </div>
          )}

          {mode && (
            <form
              onSubmit={mode === 'create' ? handleCreate : handleJoin}
              noValidate
              className="max-w-xl rounded-2xl border border-line bg-surface p-6 shadow-panel sm:p-7"
            >
              <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
                <div>
                  <h2 className="text-lg font-semibold text-ink">
                    {mode === 'create' ? 'Create Organization' : 'Join Organization'}
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    {mode === 'create'
                      ? 'Enter your hospital details to create a workspace.'
                      : 'Enter the code provided by your administrator.'}
                  </p>
                </div>
                <Button type="button" variant="secondary" onClick={backToChoices} className="px-3 py-1.5 text-xs">
                  Back
                </Button>
              </div>

              <div className="mt-5">
                <Field
                  label={mode === 'create' ? 'Organization name' : 'Organization code'}
                  htmlFor={mode === 'create' ? 'organization-name' : 'organization-code'}
                  error={error}
                  errorId="organization-error"
                >
                  <Input
                    id={mode === 'create' ? 'organization-name' : 'organization-code'}
                    type="text"
                    value={mode === 'create' ? organizationName : joinCode}
                    onChange={(event) => {
                      if (mode === 'create') setOrganizationName(event.target.value)
                      else setJoinCode(event.target.value)
                      setError('')
                    }}
                    placeholder={mode === 'create' ? 'e.g. City Care Hospital' : 'e.g. ORG-4X7K2'}
                    className={mode === 'join' ? 'tabular-data uppercase' : ''}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? 'organization-error' : undefined}
                  />
                </Field>
              </div>

              {mode === 'create' && (
                <div className="mt-5 space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="State" htmlFor="organization-state" error={detailsErrors.state}>
                      <Select
                        id="organization-state"
                        value={organizationState}
                        onChange={(event) => handleStateChange(event.target.value)}
                      >
                        <option value="">Select state</option>
                        {Object.keys(DISTRICTS).map((state) => (
                          <option key={state} value={state}>
                            {state}
                          </option>
                        ))}
                      </Select>
                    </Field>

                    <Field label="District" htmlFor="organization-district" error={detailsErrors.district}>
                      <Select
                        id="organization-district"
                        value={district}
                        disabled={!organizationState}
                        onChange={(event) => {
                          setDistrict(event.target.value)
                          setDetailsErrors((current) => ({ ...current, district: undefined }))
                        }}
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
                    <Field label="Pincode" htmlFor="organization-pincode" error={detailsErrors.pincode}>
                      <Input
                        id="organization-pincode"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={pincode}
                        className="tabular-data"
                        onChange={(event) => {
                          setPincode(event.target.value.replace(/\D/g, ''))
                          setDetailsErrors((current) => ({ ...current, pincode: undefined }))
                        }}
                      />
                    </Field>

                    <Field
                      label="Hospital type"
                      htmlFor="organization-hospital-type"
                      error={detailsErrors.hospital_type}
                    >
                      <Select
                        id="organization-hospital-type"
                        value={hospitalType}
                        onChange={(event) => {
                          setHospitalType(event.target.value as HospitalType)
                          setDetailsErrors((current) => ({
                            ...current,
                            hospital_type: undefined,
                          }))
                        }}
                      >
                        <option value="">Select type</option>
                        <option value="government">Government</option>
                        <option value="private">Private</option>
                        <option value="clinic">Clinic</option>
                      </Select>
                    </Field>
                  </div>
                </div>
              )}

              {error && mode === 'create' && (
                <div className="mt-5">
                  <Notice type="error">{error}</Notice>
                </div>
              )}

              <div className="mt-6">
                <Button type="submit" className="w-full">
                  {mode === 'create' ? 'Create organization' : 'Request to join'}
                </Button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  )
}

export default OrganizationPage
