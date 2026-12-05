import type { AppliesTo, DemandRate, SupplyPlanItem } from '../api/inventory'

export const APPLIES_TO_LABELS: Record<AppliesTo, string> = {
  all: 'All cases',
  severe: 'Severe',
  antibiotic: 'Antibiotic',
  under5: 'Under 5',
  group_a: 'Group A',
  group_bc: 'Group B/C',
}

export const DEFAULT_SHARES: Record<AppliesTo, number> = {
  all: 1,
  severe: 0.2,
  antibiotic: 0.6,
  under5: 0.2,
  group_a: 0.8,
  group_bc: 0.2,
}

export const APPLIES_TO_HELP: Record<AppliesTo, string> = {
  all: 'Applies to every confirmed case.',
  severe: 'Only cases with severe disease.',
  antibiotic: 'Cases where antibiotics are part of treatment.',
  under5: 'Only children under 5 years old.',
  group_a: 'Dengue without warning signs, managed at home.',
  group_bc: 'Dengue with warning signs or severe dengue, needing hospital care.',
}

export const DISEASE_LABELS: Record<string, string> = {
  dengue: 'Dengue',
  cholera: 'Cholera',
}

export const DISEASES = ['dengue', 'cholera'] as const

export function diseaseLabel(disease: string) {
  return DISEASE_LABELS[disease] ?? disease
}

export function formatAppliesTo(
  rate: Pick<DemandRate, 'applies_to' | 'applies_to_share'> | Pick<SupplyPlanItem, 'applies_to' | 'applies_to_share'>,
) {
  const label = APPLIES_TO_LABELS[rate.applies_to as AppliesTo] ?? rate.applies_to
  return `${label} (${Math.round(rate.applies_to_share * 100)}%)`
}

export function formatPlanStatus(status: string) {
  if (status === 'needs_rate') return 'Needs rate'
  if (status === 'no_forecast' || status === 'no_model') return 'No forecast'
  if (status === 'good') return 'Covered'
  if (status === 'watch') return 'Watch'
  if (status === 'critical') return 'Critical'
  return status
}
