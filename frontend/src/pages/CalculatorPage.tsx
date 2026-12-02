import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { getSupplyPlan } from '../api/inventory'
import type { SupplyPlan } from '../api/inventory'
import IndiaDengueMap from '../components/IndiaDengueMap'
import SeasonalityChart from '../components/SeasonalityChart'
import SupplyPlanTable from '../components/SupplyPlanTable'
import {
  Button,
  Field,
  Notice,
  PageHeader,
  Panel,
  Select,
  StatusBadge,
} from '../components/ui'
import { useAuth } from '../context/useAuth'
import { diseaseLabel, formatPlanStatus } from '../lib/demand'
import { formatNumber } from '../lib/format'

type MonthOption = { key: string; label: string; fullLabel: string }

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

const HORIZONS = [
  { days: 15, label: '15 days' },
  { days: 30, label: '1 month' },
  { days: 60, label: '2 months' },
  { days: 90, label: '3 months' },
  { days: 180, label: '6 months' },
  { days: 365, label: '1 year' },
]

const DISEASES = ['dengue', 'cholera'] as const

function getRecentMonths(count = 12): MonthOption[] {
  const today = new Date()
  const lastFullMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1)
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(
      lastFullMonth.getFullYear(),
      lastFullMonth.getMonth() - count + 1 + index,
      1,
    )
    const month = date.getMonth()
    return {
      key: `${date.getFullYear()}-${String(month + 1).padStart(2, '0')}`,
      label: MONTH_LABELS[month],
      fullLabel: `${MONTH_LABELS[month]} ${date.getFullYear()}`,
    }
  })
}

function formatHorizon(days: number) {
  const preset = HORIZONS.find((item) => item.days === days)
  return preset ? preset.label : `${days} days`
}

function statusTone(status: string): 'positive' | 'warning' {
  return status === 'available' ? 'positive' : 'warning'
}

function CalculatorPage() {
  const { organization } = useAuth()
  const months = useMemo(() => getRecentMonths(12), [])
  const [disease, setDisease] = useState<string>('dengue')
  const [monthKey, setMonthKey] = useState(months[months.length - 1].key)
  const [days, setDays] = useState('30')
  const [plan, setPlan] = useState<SupplyPlan | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const resultSectionRef = useRef<HTMLElement | null>(null)
  const resultHeadingRef = useRef<HTMLHeadingElement | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)
    try {
      const data = await getSupplyPlan({ month: monthKey, days: Number(days) })
      setPlan(data)
    } catch (submitError) {
      setPlan(null)
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Could not load the supply plan. Please try again.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  useEffect(() => {
    if (!plan) return
    const section = resultSectionRef.current
    const heading = resultHeadingRef.current
    if (!section || !heading) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    section.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'start',
    })
    heading.focus({ preventScroll: true })
  }, [plan])

  const selectedDisease = plan?.diseases.find(
    (entry) => entry.disease === disease,
  )
  const items = selectedDisease?.items ?? []
  const belowTarget = items.filter((item) => (item.gap ?? 0) > 0).length
  const needsRate = items.filter((item) => item.status === 'needs_rate').length
  const selectedMonth =
    months.find((month) => month.key === monthKey) ?? months[months.length - 1]

  return (
    <section className="space-y-6">
      <PageHeader
        kicker="Demand forecast"
        title="Calculator"
        description="Estimate the medicine needed for a disease over any planning horizon, using the same demand rates and on-hand stock as the Dashboard."
      />

      <Panel
        title="Forecast inputs"
        description="Choose a disease, month, and planning horizon."
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-3">
            <Field
              label="Disease"
              htmlFor="calculator-disease"
              hint="Each disease has its own list of medicines."
            >
              <Select
                id="calculator-disease"
                value={disease}
                onChange={(event) => {
                  setDisease(event.target.value)
                  setPlan(null)
                  setError('')
                }}
                disabled={isSubmitting}
              >
                {DISEASES.map((value) => (
                  <option key={value} value={value}>
                    {diseaseLabel(value)}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              label="Month"
              htmlFor="calculator-month"
              hint="Uses the model baseline for this month."
            >
              <Select
                id="calculator-month"
                value={monthKey}
                onChange={(event) => {
                  setMonthKey(event.target.value)
                  setPlan(null)
                  setError('')
                }}
                disabled={isSubmitting}
                className="tabular-data"
              >
                {months.map((month) => (
                  <option key={month.key} value={month.key}>
                    {month.fullLabel}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              label="Planning horizon"
              htmlFor="calculator-days"
              hint="15 days to one year."
            >
              <Select
                id="calculator-days"
                value={days}
                onChange={(event) => {
                  setDays(event.target.value)
                  setPlan(null)
                  setError('')
                }}
                disabled={isSubmitting}
                className="tabular-data"
              >
                {HORIZONS.map((horizon) => (
                  <option key={horizon.days} value={horizon.days}>
                    {horizon.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-end sm:justify-end">
            <div className="space-y-2 sm:mr-auto sm:max-w-md">
              {error && <Notice type="error">{error}</Notice>}
            </div>
            <Button type="submit" disabled={isSubmitting} className="w-full sm:w-auto">
              {isSubmitting ? 'Calculating…' : 'Calculate'}
            </Button>
          </div>
        </form>
      </Panel>

      <section
        ref={resultSectionRef}
        aria-labelledby="forecast-result-heading"
        className="rounded-md border border-line bg-surface shadow-panel"
      >
        <div className="border-b border-line px-5 py-4">
          <h2
            id="forecast-result-heading"
            ref={resultHeadingRef}
            tabIndex={-1}
            className="text-base font-semibold text-ink outline-none"
          >
            Forecast result
          </h2>
          <p className="mt-1 text-xs text-muted">
            {plan
              ? `${diseaseLabel(disease)} · ${selectedMonth.fullLabel} · ${formatHorizon(Number(days))}`
              : 'Choose a disease and horizon, then calculate'}
          </p>
        </div>

        <div className="p-5">
          {isSubmitting ? (
            <div className="flex min-h-[220px] items-center rounded-md border border-dashed border-line bg-paper px-4 py-10 text-sm text-muted">
              Calculating…
            </div>
          ) : !plan ? (
            <div className="flex min-h-[220px] items-center rounded-md border border-dashed border-line bg-paper px-4 py-10 text-sm text-muted">
              The result shows expected cases and the per-medicine gap for the
              selected disease.
            </div>
          ) : !selectedDisease ? (
            <div className="rounded-md border border-dashed border-line bg-paper px-4 py-8 text-sm text-muted">
              No demand rates are configured for {diseaseLabel(disease)} yet. Add
              them from Inventory.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-md bg-paper p-5 ring-1 ring-line sm:col-span-1">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="record-label">Expected cases</p>
                    <StatusBadge tone={statusTone(selectedDisease.status)}>
                      {selectedDisease.status}
                    </StatusBadge>
                  </div>
                  <p className="tabular-data mt-2 text-4xl font-semibold tracking-tight text-ink">
                    {selectedDisease.expected_cases === null
                      ? '—'
                      : formatNumber(selectedDisease.expected_cases, 1)}
                  </p>
                  <p className="mt-2 text-sm text-muted">
                    {selectedDisease.expected_cases === null
                      ? selectedDisease.reason ?? 'Forecast unavailable'
                      : `${selectedMonth.fullLabel} baseline projected across ${formatHorizon(Number(days))}`}
                    {organization?.state ? ` in ${organization.state}` : ''}.
                  </p>
                </div>

                <div className="rounded-md border border-line bg-paper p-5">
                  <p className="record-label">Items below target</p>
                  <p className="tabular-data mt-2 text-3xl font-semibold tracking-tight text-ink">
                    {formatNumber(belowTarget)}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Of {formatNumber(items.length)} medicines in this plan
                  </p>
                </div>

                <div className="rounded-md border border-line bg-paper p-5">
                  <p className="record-label">Items needing a rate</p>
                  <p className="tabular-data mt-2 text-3xl font-semibold tracking-tight text-ink">
                    {formatNumber(needsRate)}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Set locally in Inventory before they can be estimated
                  </p>
                </div>
              </div>

              <SupplyPlanTable diseases={[selectedDisease]} />

              {disease === 'dengue' && (
                <div className="space-y-5">
                  <SeasonalityChart
                    state={organization?.state}
                    disease="dengue"
                    highlightMonth={monthKey}
                    showMonthSelector={false}
                  />
                  <div className="rounded-md border border-line bg-surface p-5">
                    <IndiaDengueMap
                      month={selectedMonth}
                      selectedState={organization?.state}
                    />
                  </div>
                </div>
              )}

              <p className="text-[11px] leading-5 text-muted">
                On-hand quantities come from Inventory. Forecast status:{' '}
                {formatPlanStatus(selectedDisease.status)}. Per-case values are
                provisional until your hospital verifies them.
              </p>
            </div>
          )}
        </div>
      </section>
    </section>
  )
}

export default CalculatorPage
