import {
  Bar,
  BarChart,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { InventoryCoverItem } from '../api/inventory'
import { formatNumber } from '../lib/format'

type MonthlyUseChartProps = {
  coverItems: InventoryCoverItem[]
}

function MonthlyUseChart({ coverItems }: MonthlyUseChartProps) {
  const data = coverItems.map((item) => ({
    medicine: item.name,
    onHand: item.current_stock,
    target: item.target_stock ?? null,
  }))
  const hasTargets = data.some((item) => item.target !== null)

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-muted">Model estimate</p>
          <h3 className="mt-1 text-base font-semibold text-ink">On hand vs target stock</h3>
          <p className="mt-1 text-xs text-muted">
            Target stock uses the same 30-day backend calculation as Calculator.
          </p>
        </div>
      </div>

      <div className="mt-4 h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 12, right: 8, left: -18, bottom: 0 }}>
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
              formatter={(value, name) => [
                value === null ? 'Add yearly sales to estimate' : `${formatNumber(Number(value))} units`,
                name === 'target' ? 'Target stock' : 'On hand',
              ]}
              contentStyle={{
                borderRadius: 10,
                border: '1px solid rgb(var(--line-rgb))',
                fontSize: 12,
                boxShadow: '0 8px 24px rgb(var(--shadow-rgb) / 0.10)',
              }}
            />
            <Legend
              formatter={(value) => (value === 'target' ? 'Target stock' : 'On hand')}
              wrapperStyle={{ fontSize: 12 }}
            />
            <Bar dataKey="onHand" fill="rgb(var(--accent-rgb))" radius={[6, 6, 0, 0]} maxBarSize={56} />
            <Bar dataKey="target" fill="rgb(var(--warn-strong-rgb))" radius={[6, 6, 0, 0]} maxBarSize={56} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {!hasTargets && (
        <p className="mt-4 border-t border-line pt-4 text-sm text-muted">
          Add yearly sales to estimate target stock.
        </p>
      )}
    </div>
  )
}

export default MonthlyUseChart
