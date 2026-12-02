import type { SupplyPlanItem, SupplyPlanMedicine } from '../api/inventory'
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
  if (days >= TARGET_DAYS) return 'good'
  if (days >= 14) return 'watch'
  return 'critical'
}

function statusLevel(status: string): CoverLevel {
  if (status === 'good' || status === 'watch' || status === 'critical') return status
  return 'unknown'
}

function unknownReason(status: string, fallback: string): string {
  if (status === 'needs_rate') return 'Set a per-case rate'
  if (status === 'no_forecast') return 'Forecast unavailable'
  return fallback
}

function knownCover(
  level: CoverLevel,
  days: number | null,
  targetUnits: number | null,
  neededUnits: number | null,
  surplusUnits: number | null,
  unit: string,
): CoverInfo {
  const needText =
    neededUnits !== null && neededUnits > 0
      ? `Need ${formatNumber(neededUnits)} ${unit} to meet demand`
      : `${formatNumber(surplusUnits ?? 0)} ${unit} above demand`

  if (level === 'good') {
    return {
      level,
      days,
      title: days === null ? 'No demand in this horizon' : `Good for ${TARGET_DAYS}+ days`,
      detail: needText,
      basis: 'Disease demand plan',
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
      basis: 'Disease demand plan',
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
    basis: 'Disease demand plan',
    targetUnits,
    neededUnits,
    surplusUnits,
  }
}

export function getCoverInfoFromPlanItem(item: SupplyPlanItem): CoverInfo {
  const days =
    item.days_of_cover === null || item.days_of_cover === undefined
      ? null
      : Math.max(0, Math.floor(item.days_of_cover))
  const level = statusLevel(item.status)
  const targetUnits = item.required
  const neededUnits = item.gap
  const surplusUnits =
    targetUnits === null ? null : Math.max(0, item.on_hand - targetUnits)

  if (level === 'unknown') {
    const reason = unknownReason(item.status, 'No demand estimate')
    return {
      level,
      days,
      title: reason,
      detail: reason,
      basis: reason,
      targetUnits,
      neededUnits,
      surplusUnits,
      reason,
    }
  }

  return knownCover(level, days, targetUnits, neededUnits, surplusUnits, item.unit)
}

export function getCoverInfoFromPlanMedicine(item: SupplyPlanMedicine): CoverInfo {
  const days =
    item.days_of_cover === null || item.days_of_cover === undefined
      ? null
      : Math.max(0, Math.floor(item.days_of_cover))
  const level = statusLevel(item.status)
  const targetUnits = item.required
  const neededUnits = item.gap
  const surplusUnits =
    targetUnits === null ? null : Math.max(0, item.on_hand - targetUnits)

  if (level === 'unknown') {
    const reason = item.has_unrated
      ? 'Set a per-case rate'
      : item.has_no_forecast
        ? 'Forecast unavailable'
        : 'No demand estimate'
    return {
      level,
      days,
      title: reason,
      detail: reason,
      basis: reason,
      targetUnits,
      neededUnits,
      surplusUnits,
      reason,
    }
  }

  return knownCover(level, days, targetUnits, neededUnits, surplusUnits, item.unit)
}

export function getCoverInfoFromDays({
  days,
  targetUnits,
  currentStock,
  unit,
}: {
  days: number | null
  targetUnits: number | null
  currentStock: number
  unit: string
}): CoverInfo {
  const level = getCoverLevel(days)
  const neededUnits =
    targetUnits === null ? null : Math.max(0, targetUnits - currentStock)
  const surplusUnits =
    targetUnits === null ? null : Math.max(0, currentStock - targetUnits)
  if (level === 'unknown') {
    const reason = 'Add a demand rate to estimate cover'
    return {
      level,
      days,
      title: reason,
      detail: reason,
      basis: reason,
      targetUnits,
      neededUnits,
      surplusUnits,
      reason,
    }
  }
  return knownCover(level, days, targetUnits, neededUnits, surplusUnits, unit)
}
