import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { MonthOption } from '../data/demoAnalytics'
import { getMedicineUse } from '../data/demoAnalytics'
import { formatNumber } from '../lib/format'

type MonthlyUseChartProps = {
  month: MonthOption
  medicines: string[]
}

const COLORS = ['rgb(var(--accent-rgb))', 'rgb(var(--warn-strong-rgb))']

function formatDelta(delta: number) {
  if (delta === 0) return 'No change'
  return `${delta > 0 ? '+' : '−'}${formatNumber(Math.abs(delta))} vs last month`
}

function MonthlyUseChart({ month, medicines }: MonthlyUseChartProps) {
  const data = getMedicineUse(month.key, medicines)

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-muted">Demo data</p>
          <h3 className="mt-1 text-base font-semibold text-ink">
            Medicine use · {month.fullLabel}
          </h3>
        </div>
        <span className="mt-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent ring-1 ring-inset ring-accent/20">
          Last month
        </span>
      </div>

      <div className="mt-4 h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 24, right: 8, left: -18, bottom: 0 }}>
            <XAxis
              dataKey="medicine"
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'rgb(var(--muted-rgb))', fontSize: 12 }}
              interval={0}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'rgb(var(--muted-rgb))', fontSize: 11 }}
              width={48}
              allowDecimals={false}
            />
            <Tooltip
              cursor={{ fill: 'rgb(var(--paper-rgb))' }}
              formatter={(value) => [`${formatNumber(Number(value))} units`, 'Used']}
              contentStyle={{
                borderRadius: 10,
                border: '1px solid rgb(var(--line-rgb))',
                fontSize: 12,
                boxShadow: '0 8px 24px rgb(var(--shadow-rgb) / 0.10)',
              }}
            />
            <Bar dataKey="units" radius={[6, 6, 0, 0]} maxBarSize={72}>
              {data.map((entry, index) => (
                <Cell key={entry.medicine} fill={COLORS[index % COLORS.length]} />
              ))}
              <LabelList
                dataKey="units"
                position="top"
                formatter={(value) => formatNumber(Number(value))}
                style={{ fill: 'rgb(var(--ink-rgb))', fontSize: 12, fontWeight: 600 }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <ul className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
        {data.map((item, index) => (
          <li key={item.medicine} className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2 text-ink">
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: COLORS[index % COLORS.length] }}
              />
              <span className="truncate">{item.medicine}</span>
            </span>
            <span className="tabular-data shrink-0 text-muted">
              {formatNumber(item.units)} units · {formatDelta(item.delta)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default MonthlyUseChart
