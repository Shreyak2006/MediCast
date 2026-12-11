import { apiRequest } from './http'

export type AppliesTo = 'all' | 'severe' | 'antibiotic' | 'under5' | 'group_a' | 'group_bc'

export type DemandRate = {
  disease: string
  per_case: number | null
  applies_to: AppliesTo
  applies_to_share: number
  note?: string | null
}

export type InventoryItem = {
  medicine: string
  unit: string
  quantity: number
  is_active: boolean
  rates: DemandRate[]
  yearly_sales?: number | null
}

export type SupplyPlanItem = {
  medicine: string
  unit: string
  per_case: number | null
  applies_to: AppliesTo
  applies_to_share: number
  required: number | null
  on_hand: number
  gap: number | null
  days_of_cover: number | null
  status: string
  note?: string | null
}

export type SupplyPlanDisease = {
  disease: string
  expected_cases: number | null
  status: string
  reason?: string | null
  items: SupplyPlanItem[]
}

export type SupplyPlanMedicine = {
  medicine: string
  unit: string
  on_hand: number
  required: number | null
  gap: number | null
  days_of_cover: number | null
  status: string
  diseases: string[]
  has_unrated: boolean
  has_no_forecast: boolean
  baseline: number | null
  outbreak: number | null
  has_no_baseline: boolean
}

export type SupplyPlan = {
  year: number
  month: number
  days: number
  state: string | null
  diseases: SupplyPlanDisease[]
  medicines: SupplyPlanMedicine[]
}

export function getInventory(): Promise<InventoryItem[]> {
  return apiRequest<InventoryItem[]>('/api/inventory')
}

export function getSupplyPlan(input: {
  start_date: string
  days: number
}): Promise<SupplyPlan> {
  const params = new URLSearchParams({
    start_date: input.start_date,
    days: String(input.days),
  })
  return apiRequest<SupplyPlan>(`/api/supply-plan?${params.toString()}`)
}

export function addInventory(input: {
  medicine: string
  quantity: number
  unit?: string
}): Promise<InventoryItem> {
  return apiRequest<InventoryItem>('/api/inventory', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function removeInventory(input: {
  medicine: string
  quantity: number
}): Promise<InventoryItem> {
  return apiRequest<InventoryItem>('/api/inventory/remove', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateDemandRate(input: {
  medicine: string
  disease: string
  per_case: number | null
  applies_to: AppliesTo
  applies_to_share: number
  yearly_sales: number | null
}): Promise<InventoryItem> {
  return apiRequest<InventoryItem>('/api/inventory/rates', {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export function addMedicine(medicine: string, unit?: string): Promise<InventoryItem> {
  return apiRequest<InventoryItem>('/api/medicines', {
    method: 'POST',
    body: JSON.stringify(unit === undefined ? { medicine } : { medicine, unit }),
  })
}

export function retireMedicine(medicine: string): Promise<InventoryItem> {
  return apiRequest<InventoryItem>('/api/medicines/retire', {
    method: 'POST',
    body: JSON.stringify({ medicine }),
  })
}
