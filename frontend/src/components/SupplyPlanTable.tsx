import { Link } from 'react-router-dom'
import type { SupplyPlanDisease } from '../api/inventory'
import { getCoverInfoFromPlanItem } from '../lib/cover'
import { diseaseLabel, formatAppliesTo } from '../lib/demand'
import { formatNumber } from '../lib/format'
import CoverStatus from './CoverStatus'

type SupplyPlanTableProps = {
  diseases: SupplyPlanDisease[]
  emptyMessage?: string
}

function ExpectedCases({ disease }: { disease: SupplyPlanDisease }) {
  if (disease.expected_cases === null) {
    return (
      <span className="rounded-full bg-paper px-2.5 py-1 text-xs text-muted ring-1 ring-line">
        {disease.reason ?? 'Forecast unavailable'}
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs text-accent">
      <span className="tabular-data font-semibold">
        {formatNumber(disease.expected_cases, 1)}
      </span>
      <span>expected cases</span>
    </span>
  )
}

function SupplyPlanTable({
  diseases,
  emptyMessage = 'No demand rates have been configured yet.',
}: SupplyPlanTableProps) {
  if (diseases.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-paper/70 px-5 py-8 text-center text-sm text-muted">
        {emptyMessage}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {diseases.map((disease) => (
        <section key={disease.disease} aria-labelledby={`plan-${disease.disease}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3
              id={`plan-${disease.disease}`}
              className="text-base font-semibold tracking-tight text-ink"
            >
              {diseaseLabel(disease.disease)}
            </h3>
            <ExpectedCases disease={disease} />
          </div>

          <div className="mt-3 overflow-hidden rounded-xl border border-line bg-surface">
            <div className="overflow-x-auto">
              <table className="data-table min-w-[760px]">
                <thead>
                  <tr>
                    <th scope="col" className="min-w-[220px]">
                      Medicine
                    </th>
                    <th scope="col" className="min-w-[150px]">
                      <span className="inline-flex items-center gap-1">
                        Applies to
                        <span
                          className="inline-flex cursor-help items-center text-muted"
                          title="The group describes which cases the rate covers. The quantity is driven by the share %, not the group name."
                        >
                          <svg
                            viewBox="0 0 20 20"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          >
                            <circle cx="10" cy="10" r="7.25" />
                            <path strokeLinecap="round" d="M10 9v4.5M10 6.5v.01" />
                          </svg>
                          <span className="sr-only">
                            The group describes which cases the rate covers. The
                            quantity is driven by the share %, not the group name.
                          </span>
                        </span>
                      </span>
                    </th>
                    <th scope="col" className="text-right">
                      Per case
                    </th>
                    <th scope="col" className="text-right">
                      Required
                    </th>
                    <th scope="col" className="text-right">
                      On hand
                    </th>
                    <th scope="col" className="text-right">
                      Gap
                    </th>
                    <th scope="col" className="min-w-[190px]">
                      Cover
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {disease.items.map((item) => {
                    const gap = item.gap ?? 0
                    return (
                      <tr key={`${disease.disease}-${item.medicine}`} className="align-top">
                        <td>
                          <p className="font-semibold text-ink">{item.medicine}</p>
                          <p className="mt-0.5 text-xs text-muted">{item.unit}</p>
                        </td>
                        <td className="text-sm text-muted">{formatAppliesTo(item)}</td>
                        <td className="tabular-data text-right text-sm">
                          {item.per_case === null ? (
                            <Link to="/inventory" title="Set this rate in Inventory">
                              <span className="inline-flex rounded-full bg-warn-bg px-2.5 py-0.5 text-[11px] font-medium text-warn-ink ring-1 ring-inset ring-warn-line transition-colors hover:bg-warn-bg/80">
                                Set rate
                              </span>
                            </Link>
                          ) : (
                            <span className="font-medium text-ink">
                              {formatNumber(item.per_case, 2)}
                            </span>
                          )}
                        </td>
                        <td className="tabular-data text-right text-sm font-semibold text-ink">
                          {item.required === null ? '—' : formatNumber(item.required)}
                        </td>
                        <td className="tabular-data text-right text-sm text-ink">
                          {formatNumber(item.on_hand)}
                        </td>
                        <td
                          className={`tabular-data text-right text-sm font-semibold ${
                            gap > 0 ? 'text-warn-ink' : 'text-muted'
                          }`}
                        >
                          {item.gap === null ? '—' : gap > 0 ? `+${formatNumber(gap)}` : '0'}
                        </td>
                        <td>
                          <CoverStatus info={getCoverInfoFromPlanItem(item)} compact showBar />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ))}

      <p className="text-xs leading-5 text-muted">
        Per-case values are provisional planning values. Items marked “Set rate”
        are not estimated until a hospital team member enters a local value.
        Required and Gap use the selected horizon; cover health uses a 30-day
        threshold.
      </p>
    </div>
  )
}

export default SupplyPlanTable
