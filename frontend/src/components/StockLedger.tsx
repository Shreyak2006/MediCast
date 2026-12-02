import type { InventoryItem } from '../api/inventory'
import type { CoverInfo } from '../lib/cover'
import { formatNumber } from '../lib/format'
import { IconButton, MinusIcon, PlusIcon } from './ui'
import CoverStatus from './CoverStatus'

export type StockAction = 'add' | 'remove'

type StockLedgerProps = {
  items: InventoryItem[]
  emptyMessage?: string
  onAction?: (medicine: string, action: StockAction) => void
  showCoverage?: boolean
  coverByMedicine?: Record<string, CoverInfo | undefined>
}

function MedicineLabel({
  medicine,
  onAction,
}: {
  medicine: string
  onAction?: (medicine: string, action: StockAction) => void
}) {
  if (!onAction) return <span className="font-medium text-ink">{medicine}</span>

  return (
    <button
      type="button"
      onClick={() => onAction(medicine, 'add')}
      aria-label={`Add stock for ${medicine}`}
      className="rounded text-left font-medium text-accent underline decoration-accent/30 underline-offset-4 transition-colors hover:decoration-accent focus:ring-2 focus:ring-accent/20 focus:outline-none motion-reduce:transition-none"
    >
      {medicine}
    </button>
  )
}

function RowActions({
  medicine,
  onAction,
}: {
  medicine: string
  onAction: (medicine: string, action: StockAction) => void
}) {
  return (
    <div className="flex justify-end gap-2">
      <IconButton
        label={`Remove stock for ${medicine}`}
        onClick={() => onAction(medicine, 'remove')}
      >
        <MinusIcon />
      </IconButton>
      <IconButton label={`Add stock for ${medicine}`} onClick={() => onAction(medicine, 'add')}>
        <PlusIcon />
      </IconButton>
    </div>
  )
}

function StockLedger({
  items,
  emptyMessage = 'No medicines yet',
  onAction,
  showCoverage = false,
  coverByMedicine,
}: StockLedgerProps) {
  if (items.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-line bg-paper px-5 py-10 text-center">
        <p className="text-sm font-medium text-ink">{emptyMessage}</p>
        <p className="mt-1 text-xs text-muted">
          {onAction ? 'Use Add stock to create the first record.' : 'No records to display.'}
        </p>
      </div>
    )
  }

  return (
    <>
      <div className="hidden overflow-hidden rounded-md border border-line bg-surface sm:block">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Medicine</th>
              <th scope="col" className="text-right">
                On hand
              </th>
              {showCoverage && <th scope="col">Cover estimate</th>}
              {onAction && (
                <th scope="col" className="text-right">
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                key={item.medicine}
                className="transition-colors hover:bg-paper motion-reduce:transition-none"
              >
                <td className="font-medium text-ink">
                  <MedicineLabel medicine={item.medicine} onAction={onAction} />
                </td>
                <td className="tabular-data text-right font-medium text-ink">
                  {formatNumber(item.quantity)}
                  <span className="ml-1 text-xs font-normal text-muted">units</span>
                </td>
                {showCoverage && (
                  <td>
                    {coverByMedicine?.[item.medicine] ? (
                      <CoverStatus info={coverByMedicine[item.medicine]!} compact />
                    ) : (
                      <span className="text-xs text-muted">Add yearly sales to estimate</span>
                    )}
                  </td>
                )}
                {onAction && (
                  <td className="text-right">
                    <RowActions medicine={item.medicine} onAction={onAction} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-line rounded-md border border-line bg-surface sm:hidden">
        {items.map((item) => (
          <li key={item.medicine} className="px-4 py-4">
            <div className="flex items-baseline justify-between gap-3">
              <MedicineLabel medicine={item.medicine} onAction={onAction} />
              <span className="tabular-data text-sm font-medium text-ink">
                {formatNumber(item.quantity)}
                <span className="ml-1 text-xs font-normal text-muted">units</span>
              </span>
            </div>
            {showCoverage && (
              <div className="mt-3 border-t border-line/60 pt-3">
                {coverByMedicine?.[item.medicine] ? (
                  <CoverStatus info={coverByMedicine[item.medicine]!} compact />
                ) : (
                  <span className="text-xs text-muted">Add yearly sales to estimate</span>
                )}
              </div>
            )}
            {onAction && (
              <div className="mt-3 border-t border-line/60 pt-3">
                <RowActions medicine={item.medicine} onAction={onAction} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

export default StockLedger
