import { useEffect, useMemo, useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { getDengueSeasonality } from '../api/analytics'
import { formatNumber } from '../lib/format'

type SeasonalityChartProps = {
  state?: string
  medicine?: string
  disease?: string
  highlightMonth?: string
  showMonthSelector?: boolean
}

type MonthOption = { key: string; label: string; fullLabel: string }
type SeasonPoint = MonthOption & { cases: number }

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function getRecentMonths(count = 12): MonthOption[] {
  const today = new Date()
  const lastFullMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1)
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(lastFullMonth.getFullYear(), lastFullMonth.getMonth() - count + 1 + index, 1)
    const month = date.getMonth()
    return {
      key: `${date.getFullYear()}-${String(month + 1).padStart(2, '0')}`,
      label: MONTH_LABELS[month],
      fullLabel: `${MONTH_LABELS[month]} ${date.getFullYear()}`,
    }
  })
}

function SeasonalityChart({
  state,
  medicine,
  disease,
  highlightMonth,
  showMonthSelector = true,
}: SeasonalityChartProps) {
  const selectedDisease = disease ?? (medicine === 'Dengue medicines' ? 'dengue' : medicine)
  const isDengue = !selectedDisease || selectedDisease === 'dengue'
  const months = useMemo(() => getRecentMonths(12), [])
  const [internalKey, setInternalKey] = useState(months[months.length - 1].key)
  const selectedKey = highlightMonth ?? internalKey
  const [points, setPoints] = useState<SeasonPoint[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isDengue) {
      setPoints([])
      setError('')
      return
    }
    let cancelled = false
    getDengueSeasonality(state)
      .then((rows) => {
        if (cancelled) return
        const byMonth = new Map(rows.map((row) => [row.month, row.predicted_cases]))
        setPoints(months.map((month, index) => ({ ...month, cases: byMonth.get(index + 1) ?? 0 })))
        setError('')
      })
      .catch(() => {
        if (!cancelled) setError('Could not load seasonality estimate.')
      })
    return () => {
      cancelled = true
    }
  }, [state, months, isDengue])

  const selected = months.find((month) => month.key === selectedKey) ?? months[months.length - 1]
  const selectedValue = points.find((point) => point.key === selectedKey)?.cases ?? 0
  const peak = points.reduce<SeasonPoint | null>(
    (best, point) => (!best || point.cases > best.cases ? point : best),
    null,
  )
  const title = isDengue ? `Dengue seasonality · ${state ?? 'All states'}` : `Seasonality · ${selectedDisease}`

  return (
    <div className="rounded-md border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-accent">Model estimate</p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-ink">{title}</h2>
          <p className="mt-1 text-sm text-muted">
            {isDengue
              ? 'Predicted from the trained seasonal model, not a surveillance feed.'
              : 'Seasonality chart is currently available for dengue model estimates.'}
          </p>
        </div>
        {isDengue && showMonthSelector && (
          <label className="block w-full sm:w-44">
            <span className="sr-only">Highlight month</span>
            <select
              value={selectedKey}
              onChange={(event) => setInternalKey(event.target.value)}
              className="tabular-data input-control text-sm"
            >
              {months.map((month) => (
                <option key={month.key} value={month.key}>
                  {month.fullLabel}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {!isDengue ? (
        <div className="mt-4 rounded-md border border-dashed border-line bg-paper px-4 py-8 text-sm text-muted">
          No seasonality model chart is available for {medicine} yet.
        </div>
      ) : (
        <>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points} margin={{ top: 12, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="rgb(var(--line-rgb))" strokeDasharray="3 5" />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'rgb(var(--muted-rgb))', fontSize: 11 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'rgb(var(--muted-rgb))', fontSize: 11 }}
                  width={52}
                  tickFormatter={(value) => formatNumber(Number(value))}
                />
                <Tooltip
                  formatter={(value) => [
                    `${formatNumber(Number(value))} model-estimated cases`,
                    'Seasonal baseline',
                  ]}
                  contentStyle={{
                    borderRadius: 10,
                    border: '1px solid rgb(var(--line-rgb))',
                    fontSize: 12,
                    boxShadow: '0 8px 24px rgb(var(--shadow-rgb) / 0.10)',
                  }}
                />
                <ReferenceLine
                  x={selected.label}
                  stroke="rgb(var(--warn-strong-rgb))"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                />
                <Line
                  type="monotone"
                  dataKey="cases"
                  stroke="rgb(var(--accent-rgb))"
                  strokeWidth={2.5}
                  dot={{ r: 2.5, fill: 'rgb(var(--accent-rgb))', strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: 'rgb(var(--warn-strong-rgb))', stroke: 'rgb(var(--surface-rgb))', strokeWidth: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {error && <p className="mt-3 text-xs text-danger-ink">{error}</p>}
          <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 border-t border-line pt-3">
            <p className="text-xs text-muted">
              {selected.fullLabel} highlighted
              {peak && peak.cases > 0 ? ` · peak in ${peak.label}` : ''}
            </p>
            <p className="tabular-data text-sm font-medium text-ink">
              {formatNumber(selectedValue)} model-estimated cases
            </p>
          </div>
        </>
      )}
    </div>
  )
}

export default SeasonalityChart
