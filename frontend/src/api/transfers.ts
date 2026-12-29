import { apiRequest } from './http'

export type TransferStatus =
  | 'requested'
  | 'accepted'
  | 'dispatched'
  | 'received'
  | 'rejected'
  | 'cancelled'

export type SurplusOffer = {
  supplier_hospital_id: number
  supplier_hospital_name: string
  supplier_state: string
  supplier_district: string | null
  supplier_medicine_id: number
  supplier_medicine: string
  supplier_unit: string
  requester_medicine_id: number
  requester_medicine: string
  requester_unit: string
  requester_shortfall: number
  available_surplus: number
}

export type TransferRecord = {
  id: number
  from_hospital_id: number
  from_hospital_name: string
  from_hospital_state: string | null
  from_hospital_district: string | null
  to_hospital_id: number
  to_hospital_name: string
  to_hospital_state: string | null
  to_hospital_district: string | null
  from_medicine_id: number
  to_medicine_id: number
  medicine: string
  unit: string
  quantity: number
  status: TransferStatus
  created_at: string
  accepted_at: string | null
  dispatched_at: string | null
  received_at: string | null
  rejected_at: string | null
  cancelled_at: string | null
}

export type TransfersOverview = {
  incoming: TransferRecord[]
  outgoing: TransferRecord[]
}

export function getAvailableSurplus(): Promise<SurplusOffer[]> {
  return apiRequest<SurplusOffer[]>('/api/transfers/surplus')
}

export function getTransfers(): Promise<TransfersOverview> {
  return apiRequest<TransfersOverview>('/api/transfers')
}

export function createTransfer(input: {
  from_hospital_id: number
  from_medicine_id: number
  to_medicine_id: number
  quantity: number
}): Promise<TransferRecord> {
  return apiRequest<TransferRecord>('/api/transfers', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function acceptTransfer(transferId: number): Promise<TransferRecord> {
  return apiRequest<TransferRecord>(`/api/transfers/${transferId}/accept`, {
    method: 'POST',
  })
}

export function rejectTransfer(transferId: number): Promise<TransferRecord> {
  return apiRequest<TransferRecord>(`/api/transfers/${transferId}/reject`, {
    method: 'POST',
  })
}

export function cancelTransfer(transferId: number): Promise<TransferRecord> {
  return apiRequest<TransferRecord>(`/api/transfers/${transferId}/cancel`, {
    method: 'POST',
  })
}

export function dispatchTransfer(transferId: number): Promise<TransferRecord> {
  return apiRequest<TransferRecord>(`/api/transfers/${transferId}/dispatch`, {
    method: 'POST',
  })
}

export function receiveTransfer(transferId: number): Promise<TransferRecord> {
  return apiRequest<TransferRecord>(`/api/transfers/${transferId}/receive`, {
    method: 'POST',
  })
}
