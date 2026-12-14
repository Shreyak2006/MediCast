import { Fragment, useState } from 'react'
import type { SupplyPlanItem } from '../api/inventory'
import { formatNumber } from '../lib/format'

type DisplayStatus = 'short' | 'enough' | 'cant_calculate'

type SupplyPlanTableProps = {
  items: SupplyPlanItem[]
  expectedCases: number | null
  horizonDays: number
  startDate: string
  diseaseLabel: string
}

function getDisplayStatus(item: SupplyPlanItem): DisplayStatus {
  if (item.required === 0) return 'enough'
  if (
    item.status === 'needs_rate' ||
    item.status === 'no_forecast' ||
    item.required === null
  ) {
    return 'cant_calculate'
  }
  return (item.gap ?? 0) > 0 ? 'short' : 'enough'
}

function stockLastsDays(item: SupplyPlanItem, horizonDays: number): number | null {
  if (item.required === 0) return horizonDays
  if (item.days_of_cover === null || item.days_of_cover === undefined) return null
  return Math.min(Math.max(0, Math.floor(item.days_of_cover)), horizonDays)
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(d.getTime())) return ''
  d.setDate(d.getDate() + Math.max(0, Math.floor(days)))
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function appliesToLabel(item: SupplyPlanItem): string {
  const labels: Record<string, string> = {
    all: 'All cases',
    severe: 'Severe',
    antibiotic: 'Antibiotic',
    under5: 'Under 5',
    group_a: 'Group A',
    group_bc: 'Group B/C',
  }
  const name = labels[item.applies_to] ?? item.applies_to
  const pct = Math.round(item.applies_to_share * 100)
  if (item.applies_to_share >= 1) return 'All cases'
  return `${pct}% of cases · ${name.toLowerCase()}`
}

function StockBar({
  item,
  horizonDays,
  startDate,
}: {
  item: SupplyPlanItem
  horizonDays: number
  startDate: string
}) {
  const days = stockLastsDays(item, horizonDays)
  if (days === null) {
    return <span className="text-xs text-muted">-</span>
  }
  const pct = horizonDays > 0 ? Math.max(0, Math.min(100, (days / horizonDays) * 100)) : 0
  const isShort = (item.gap ?? 0) > 0
  const barColor = !isShort ? 'bg-accent' : days < 14 ? 'bg-danger-ink/70' : 'bg-warn-ink/70'
  const runout =
    item.days_of_cover !== null && item.days_of_cover !== undefined
      ? addDays(startDate, Math.floor(item.days_of_cover))
      : null
  return (
    <div title={runout ? `Runs out around ${runout}` : undefined}>
      <div className="flex items-baseline justify-between gap-2">
        <span className={`tabular-data text-sm font-medium ${isShort ? 'text-ink' : 'text-muted'}`}>
          {formatNumber(days)} of {formatNumber(horizonDays)} days
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-paper" aria-hidden="true">
        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
      </div>
      {runout && isShort && (
        <p className="mt-1 text-[11px] text-muted">Runs out around {runout}</p>
      )}
    </div>
  )
}

function CalcPanel({
  item,
  expectedCases,
  horizonDays,
}: {
  item: SupplyPlanItem
  expectedCases: number | null
  horizonDays: number
}) {
  const cases = expectedCases ?? null
  const pct = Math.round(item.applies_to_share * 100)
  const appliesName = appliesToLabel(item)
  return (
    <div className="rounded-lg bg-paper/80 px-4 py-3 text-xs leading-6 text-muted">
      <p>
        <span className="tabular-data font-medium text-ink">
          {cases === null ? '-' : formatNumber(cases, 1)}
        </span>{' '}
        expected cases
      </p>
      <p>
        <span className="tabular-data font-medium text-ink">× {pct}%</span> of cases need it{' '}
        <span className="text-muted">({appliesName === 'All cases' ? 'all cases' : appliesName})</span>
      </p>
      <p>
        <span className="tabular-data font-medium text-ink">
          × {item.per_case === null ? '-' : formatNumber(item.per_case, 2)} {item.unit}
        </span>{' '}
        per case
      </p>
      <p className="border-t border-line/70 mt-1 pt-1">
        <span className="tabular-data font-semibold text-ink">
          = {item.required === null ? '-' : formatNumber(item.required)} {item.unit}
        </span>{' '}
        needed over {formatNumber(horizonDays)} days (rounded up)
      </p>
      <p>
        <span className="tabular-data font-medium text-ink">− {formatNumber(item.on_hand)} {item.unit}</span> in stock
      </p>
      <p>
        <span className="tabular-data font-semibold text-ink">
          = {item.gap === null ? '-' : item.gap > 0 ? `${formatNumber(Math.ceil(item.gap))} ${item.unit}` : `0 ${item.unit}`}
        </span>{' '}
        short by
      </p>
    </div>
  )
}

function SupplyPlanTable({
  items,
  expectedCases,
  horizonDays,
  startDate,
  diseaseLabel,
}: SupplyPlanTableProps) {
  const [open, setOpen] = useState<Record<string, boolean>>({})

  const calculable = items
    .filter((item) => getDisplayStatus(item) !== 'cant_calculate')
    .sort((a, b) => (b.gap ?? 0) - (a.gap ?? 0) || a.medicine.localeCompare(b.medicine))

  if (calculable.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-paper/70 px-5 py-8 text-center text-sm text-muted">
        No medicines can be calculated yet. Set an amount per case for each medicine to see the plan.
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="overflow-x-auto">
        <table className="data-table min-w-[720px]">
          <thead>
            <tr>
              <th scope="col" className="min-w-[220px]">Medicine</th>
              <th scope="col" className="text-right min-w-[120px]">Needed ({formatNumber(horizonDays)} days)</th>
              <th scope="col" className="text-right min-w-[100px]">In stock</th>
              <th scope="col" className="min-w-[200px]">Stock lasts</th>
              <th scope="col" className="text-right min-w-[110px]">Short by</th>
            </tr>
          </thead>
          <tbody>
            {calculable.map((item) => {
              const isOpen = !!open[item.medicine]
              const isShort = (item.gap ?? 0) > 0
              const shortBy = isShort ? Math.ceil(item.gap ?? 0) : null
              return (
                <Fragment key={item.medicine}>
                  <tr className="align-top">
                    <td>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={`calc-${item.medicine}`}
                        onClick={() => setOpen((s) => ({ ...s, [item.medicine]: !s[item.medicine] }))}
                        className="group flex items-start gap-2 text-left"
                      >
                        <span
                          className={`mt-0.5 inline-flex h-4 w-4 flex-none items-center justify-center rounded text-muted transition-transform ${isOpen ? 'rotate-90' : ''}`}
                          aria-hidden="true"
                        >
                          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-3.5 w-3.5">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 4l4 4-4 4" />
                          </svg>
                        </span>
                        <span>
                          <span className="block font-semibold text-ink group-hover:text-accent">{item.medicine}</span>
                          <span className="mt-0.5 block text-xs text-muted">{item.unit}</span>
                        </span>
                      </button>
                    </td>
                    <td className="text-right">
                      <span className="tabular-data text-sm font-semibold text-ink">
                        {item.required === null ? '-' : formatNumber(item.required)}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-muted">
                        {appliesToLabel(item)}
                      </span>
                    </td>
                    <td className="tabular-data text-right text-sm text-ink">
                      {formatNumber(item.on_hand)}
                    </td>
                    <td>
                      <StockBar item={item} horizonDays={horizonDays} startDate={startDate} />
                    </td>
                    <td className="text-right">
                      {shortBy !== null ? (
                        <span className="tabular-data text-sm font-semibold text-ink">
                          {formatNumber(shortBy)} <span className="font-normal text-muted">{item.unit}</span>
                        </span>
                      ) : (
                        <span className="text-sm font-medium text-accent">Enough</span>
                      )}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr id={`calc-${item.medicine}`}>
                      <td colSpan={5} className="bg-paper/30 px-4 py-3">
                        <CalcPanel item={item} expectedCases={expectedCases} horizonDays={horizonDays} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="border-t border-line px-4 py-3 space-y-1">
        <p className="text-xs leading-5 text-muted">
          "Short by" is the shortfall for the selected horizon. "Stock lasts" shows how much of that horizon your current stock covers.
        </p>
        <p className="text-xs leading-5 text-muted">
          Based on {diseaseLabel} only. Medicines shared with other diseases may need more. See Dashboard for combined totals.
        </p>
      </div>
    </div>
  )
}

export default SupplyPlanTable
