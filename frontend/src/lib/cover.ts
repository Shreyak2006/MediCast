import type { InventoryCoverItem } from '../api/inventory'
import { formatNumber } from './format'

export type CoverLevel = 'good' | 'watch' | 'critical' | 'unknown'

export type CoverInfo = {
  level: CoverLevel
  days: number | null
  title: string
  detail: string
  basis: string
  targetUnits: number | null
  neededUnits: number | null
  surplusUnits: number | null
  reason?: string | null
}

export const TARGET_DAYS = 30

export function getCoverLevel(days: number | null | undefined): CoverLevel {
  if (days === null || days === undefined || !Number.isFinite(days)) return 'unknown'
  if (days >= 30) return 'good'
  if (days >= 14) return 'watch'
  return 'critical'
}

export function getCoverInfoFromCover(item: InventoryCoverItem): CoverInfo {
  const days =
    item.days_of_cover === null || item.days_of_cover === undefined
      ? null
      : Math.max(0, Math.floor(item.days_of_cover))
  const level = getCoverLevel(days)
  const targetUnits = item.target_stock ?? null
  const neededUnits = item.shortfall ?? null
  const surplusUnits =
    targetUnits === null ? null : Math.max(0, item.current_stock - targetUnits)

  if (level === 'unknown') {
    const reason = item.reason ?? 'Add yearly sales to estimate'
    return {
      level,
      days,
      title: reason,
      detail: 'Add yearly sales to estimate',
      basis: reason,
      targetUnits,
      neededUnits,
      surplusUnits,
      reason,
    }
  }

  const needText =
    neededUnits !== null && neededUnits > 0
      ? `Need ${formatNumber(neededUnits)} units for ${TARGET_DAYS} days`
      : `${formatNumber(surplusUnits ?? 0)} units above ${TARGET_DAYS}-day target`

  if (level === 'good') {
    return {
      level,
      days,
      title: 'Good for next 30 days',
      detail: needText,
      basis: '30-day backend calculation',
      targetUnits,
      neededUnits,
      surplusUnits,
    }
  }

  if (level === 'watch') {
    return {
      level,
      days,
      title: `Plan restock in ${formatNumber(days ?? 0)} days`,
      detail: needText,
      basis: '30-day backend calculation',
      targetUnits,
      neededUnits,
      surplusUnits,
    }
  }

  return {
    level,
    days,
    title: `Possible runout in ${formatNumber(days ?? 0)} days`,
    detail: needText,
    basis: '30-day backend calculation',
    targetUnits,
    neededUnits,
    surplusUnits,
  }
}
