import { apiRequest } from './http'

export type DengueStateCase = {
  state: string
  predicted_cases: number
  adjustment_applied: boolean
}

export type DengueSeasonalityPoint = {
  month: number
  label: string
  predicted_cases: number
}

export function getDengueStateCases(month: string): Promise<DengueStateCase[]> {
  return apiRequest<DengueStateCase[]>(`/api/analytics/dengue-states?month=${encodeURIComponent(month)}`)
}

export function getDengueSeasonality(state?: string): Promise<DengueSeasonalityPoint[]> {
  const query = state ? `?state=${encodeURIComponent(state)}` : ''
  return apiRequest<DengueSeasonalityPoint[]>(`/api/analytics/dengue-seasonality${query}`)
}
