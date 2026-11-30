import type { AuthState } from '../context/auth'

export type BackendUser = {
  id: string
  name: string
  email: string
}

export type BackendOrganization = {
  id: string
  name: string
  code: string
  state: string | null
  district: string | null
  pincode: string | null
  hospital_type: 'government' | 'private' | 'clinic' | null
}

export type BackendMember = {
  id: string
  name: string
  email: string
  role: 'admin' | 'member'
}

export type BackendAuthState = {
  user: BackendUser
  organization: BackendOrganization | null
  role: 'admin' | 'member' | null
  members: BackendMember[]
  pending_join_code: string | null
}

export type BackendAuthResponse = BackendAuthState & { token: string }

export type BackendPendingRequest = {
  id: string
  name: string
  email: string
  requested_at: string
}

export type UpdateLogEntry = {
  id: string
  section: string
  action: string
  actorName: string
  subjectLabel: string | null
  summary: string
  changedFields: string[]
  changedFieldCount: number
  createdAt: string
}

export type SectionCount = {
  section: string
  updates: number
  fieldsChanged: number
}

export type UpdateLogResponse = {
  totalUpdates: number
  totalFieldsChanged: number
  lastUpdatedAt: string | null
  bySection: SectionCount[]
  entries: UpdateLogEntry[]
}

export type BackendUpdateLogEntry = {
  id: string
  section: string
  action: string
  actor_name: string
  subject_label: string | null
  summary: string
  changed_fields: string[]
  changed_field_count: number
  created_at: string
}

export type BackendUpdateLogResponse = {
  total_updates: number
  total_fields_changed: number
  last_updated_at: string | null
  by_section: Array<{
    section: string
    updates: number
    fields_changed: number
  }>
  entries: BackendUpdateLogEntry[]
}

export function mapUpdateLogResponse(payload: BackendUpdateLogResponse): UpdateLogResponse {
  return {
    totalUpdates: payload.total_updates,
    totalFieldsChanged: payload.total_fields_changed,
    lastUpdatedAt: payload.last_updated_at,
    bySection: payload.by_section.map((section) => ({
      section: section.section,
      updates: section.updates,
      fieldsChanged: section.fields_changed,
    })),
    entries: payload.entries.map((entry) => ({
      id: entry.id,
      section: entry.section,
      action: entry.action,
      actorName: entry.actor_name,
      subjectLabel: entry.subject_label,
      summary: entry.summary,
      changedFields: entry.changed_fields ?? [],
      changedFieldCount: entry.changed_field_count,
      createdAt: entry.created_at,
    })),
  }
}

export function mapAuthState(payload: BackendAuthState): AuthState {
  return {
    user: {
      id: payload.user.id,
      name: payload.user.name,
      email: payload.user.email,
    },
    organization: payload.organization
      ? {
          id: payload.organization.id,
          name: payload.organization.name,
          code: payload.organization.code,
          state: payload.organization.state ?? undefined,
          district: payload.organization.district ?? undefined,
          pincode: payload.organization.pincode ?? undefined,
          hospital_type: payload.organization.hospital_type ?? undefined,
        }
      : null,
    role: payload.role,
    members: payload.members.map((member) => ({
      id: member.id,
      name: member.name,
      email: member.email,
      role: member.role,
    })),
    pendingJoinCode: payload.pending_join_code,
  }
}
