import { apiRequest } from './http'

export type InventoryItem = {
  medicine: string
  quantity: number
  yearly_sales?: number | null
}

export type CalculationInput = {
  medicine: string
  current_stock: number
  yearly_sales: number
  /** Planning horizon from 15 days to 365 days. */
  days: number
  /** Organization state; enables the state-month baseline and rainfall lookup. */
  state?: string
}

export type SupplyLine = {
  key: string
  label: string
  unit: string
  quantity: number | null
  applies_to: string
  applies_to_share: number
  per_case: number | null
  provisional: boolean
  note?: string | null
}

export type CalculationResponse = {
  status: string
  daily_average?: number
  seasonal_factor?: number
  expected_daily_use?: number
  target_stock?: number
  shortfall?: number
  baseline_source?: string
  adjustment_applied?: boolean
  capped?: boolean
  predicted_cases?: number
  forecast_cases?: number
  horizon_days?: number
  observations?: number
  coverage_pct?: number
  fallback_reason?: string
  supplies?: SupplyLine[]
}

export type InventoryCoverItem = {
  name: string
  current_stock: number
  target_stock?: number | null
  shortfall?: number | null
  expected_daily_use?: number | null
  days_of_cover?: number | null
  status: string
  reason?: string | null
}

export function getInventory(): Promise<InventoryItem[]> {
  return apiRequest<InventoryItem[]>('/api/inventory')
}

export function getInventoryCover(): Promise<InventoryCoverItem[]> {
  return apiRequest<InventoryCoverItem[]>('/api/inventory/cover')
}

export function addInventory(input: InventoryItem): Promise<InventoryItem> {
  return apiRequest<InventoryItem>('/api/inventory', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function removeInventory(input: InventoryItem): Promise<InventoryItem> {
  return apiRequest<InventoryItem>('/api/inventory/remove', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateYearlySales(input: {
  medicine: string
  yearly_sales: number
}): Promise<InventoryItem> {
  return apiRequest<InventoryItem>('/api/inventory', {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function addMedicine(medicine: string, yearly_sales?: number): Promise<InventoryItem> {
  return apiRequest<InventoryItem>('/api/medicines', {
    method: 'POST',
    body: JSON.stringify(
      yearly_sales === undefined ? { medicine } : { medicine, yearly_sales },
    ),
  })
}

export function sendCalculation(input: CalculationInput): Promise<CalculationResponse> {
  return apiRequest<CalculationResponse>('/api/calculate', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}
