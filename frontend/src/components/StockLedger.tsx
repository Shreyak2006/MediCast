import type { KeyboardEvent } from 'react'
import type { InventoryItem } from '../api/inventory'
import type { CoverInfo } from '../lib/cover'
import { diseaseLabel } from '../lib/demand'
import { formatNumber } from '../lib/format'
import CoverStatus from './CoverStatus'

export type StockAction = 'add' | 'remove'

type StockLedgerProps = {
  items: InventoryItem[]
  emptyMessage?: string
  onSetRate?: (medicine: string) => void
  showCoverage?: boolean
  coverByMedicine?: Record<string, CoverInfo | undefined>
}

function Serves({ item }: { item: InventoryItem }) {
  if (item.rates.length === 0) {
    return <span className="text-xs text-muted">No demand rate</span>
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {item.rates.map((rate) => (
        <span
          key={rate.disease}
          className="inline-flex items-center rounded-md bg-accent-soft/80 px-2 py-0.5 text-[11px] font-medium text-accent ring-1 ring-inset ring-accent/15"
        >
          {diseaseLabel(rate.disease)}
        </span>
      ))}
    </div>
  )
}

function InactiveBadge() {
  return (
    <span className="inline-flex rounded-full bg-warn-bg px-2 py-0.5 text-[11px] font-medium text-warn-ink ring-1 ring-inset ring-warn-line">
      Retired
    </span>
  )
}

function rowClasses(setRate: (() => void) | undefined) {
  return `transition-colors motion-reduce:transition-none ${
    setRate
      ? 'cursor-pointer hover:bg-paper/80 focus-visible:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/30'
      : ''
  }`
}

function rowKeyDown(
  setRate: (() => void) | undefined,
  event: KeyboardEvent<HTMLElement>,
) {
  if (!setRate) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    setRate()
  }
}

function StockLedger({
  items,
  emptyMessage = 'No medicines yet',
  onSetRate,
  showCoverage = false,
  coverByMedicine,
}: StockLedgerProps) {
  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-paper/70 px-5 py-10 text-center">
        <p className="text-sm font-medium text-ink">{emptyMessage}</p>
        <p className="mt-1 text-xs text-muted">
          {onSetRate ? 'Use Add stock to create the first record.' : 'No records to display.'}
        </p>
      </div>
    )
  }

  return (
    <>
      <div className="hidden overflow-hidden rounded-xl border border-line bg-surface sm:block">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Medicine</th>
                <th scope="col" className="text-right">
                  On hand
                </th>
                <th scope="col">Serves</th>
                {showCoverage && <th scope="col">Cover estimate</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const setRate =
                  onSetRate && item.is_active
                    ? () => onSetRate(item.medicine)
                    : undefined
                return (
                  <tr
                    key={item.medicine}
                    onClick={setRate}
                    onKeyDown={(event) => rowKeyDown(setRate, event)}
                    tabIndex={setRate ? 0 : undefined}
                    title={setRate ? `Set usage rate for ${item.medicine}` : undefined}
                    className={rowClasses(setRate)}
                  >
                    <td>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink">{item.medicine}</span>
                        {!item.is_active && <InactiveBadge />}
                      </div>
                    </td>
                    <td className="tabular-data text-right font-semibold text-ink">
                      {formatNumber(item.quantity)}
                      <span className="ml-1.5 text-xs font-normal text-muted">
                        {item.unit}
                      </span>
                    </td>
                    <td>
                      <Serves item={item} />
                    </td>
                    {showCoverage && (
                      <td>
                        {coverByMedicine?.[item.medicine] ? (
                          <CoverStatus
                            info={coverByMedicine[item.medicine]!}
                            compact
                            showBar
                          />
                        ) : (
                          <span className="text-xs text-muted">
                            {item.is_active ? 'No demand rate' : 'Retired item'}
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ul className="divide-y divide-line rounded-xl border border-line bg-surface sm:hidden">
        {items.map((item) => {
          const setRate =
            onSetRate && item.is_active
              ? () => onSetRate(item.medicine)
              : undefined
          return (
            <li
              key={item.medicine}
              onClick={setRate}
              onKeyDown={(event) => rowKeyDown(setRate, event)}
              tabIndex={setRate ? 0 : undefined}
              title={setRate ? `Set usage rate for ${item.medicine}` : undefined}
              className={`px-4 py-4 ${rowClasses(setRate)}`}
            >
              <div className="flex items-baseline justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink">{item.medicine}</span>
                  {!item.is_active && <InactiveBadge />}
                </div>
                <span className="tabular-data text-sm font-semibold text-ink">
                  {formatNumber(item.quantity)}
                  <span className="ml-1 text-xs font-normal text-muted">{item.unit}</span>
                </span>
              </div>
              <div className="mt-2.5">
                <Serves item={item} />
              </div>
              {showCoverage && (
                <div className="mt-3 border-t border-line/60 pt-3">
                  {coverByMedicine?.[item.medicine] ? (
                    <CoverStatus info={coverByMedicine[item.medicine]!} compact showBar />
                  ) : (
                    <span className="text-xs text-muted">
                      {item.is_active ? 'No demand rate' : 'Retired item'}
                    </span>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

export default StockLedger
