import { useMemo, useState } from 'react'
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
import { getRecentMonths, getSeasonality } from '../data/demoAnalytics'
import { formatNumber } from '../lib/format'

type SeasonalityChartProps = {
  state?: string
}

function SeasonalityChart({ state }: SeasonalityChartProps) {
  const months = useMemo(() => getRecentMonths(12), [])
  const [selectedKey, setSelectedKey] = useState(months[months.length - 1].key)
  const series = useMemo(() => getSeasonality(state, months), [state, months])
  const selected = months.find((month) => month.key === selectedKey) ?? months[months.length - 1]
  const selectedValue = series.points.find((point) => point.key === selectedKey)?.cases ?? 0

  return (
    <div className="rounded-lg border border-line bg-surface p-6 shadow-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-accent">Demo data</p>
          <h2 className="mt-2 text-lg font-semibold tracking-tight text-ink">
            Dengue seasonality · {series.label}
          </h2>
          <p className="mt-1 text-sm text-muted">
            Synthetic monthly pattern for planning, not live case reporting.
          </p>
        </div>
        <label className="text-xs font-medium text-muted">
          <span className="sr-only">Highlight month</span>
          <select
            value={selectedKey}
            onChange={(event) => setSelectedKey(event.target.value)}
            className="tabular-data mt-1 rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:ring-2 focus:ring-accent/20 focus:outline-none"
          >
            {months.map((month) => (
              <option key={month.key} value={month.key}>
                {month.fullLabel}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-4 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={series.points} margin={{ top: 12, right: 8, left: -12, bottom: 0 }}>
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
                `${formatNumber(Number(value))} demo cases`,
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

      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 border-t border-line pt-3">
        <p className="text-xs text-muted">{selected.fullLabel} · highlighted month</p>
        <p className="tabular-data text-sm font-medium text-ink">
          {formatNumber(selectedValue)} demo cases
        </p>
      </div>
    </div>
  )
}

export default SeasonalityChart
