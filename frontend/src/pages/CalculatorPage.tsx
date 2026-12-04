import { useEffect, useRef, useState } from 'react'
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

const HORIZONS = [
  { days: 15, label: '15 days' },
  { days: 30, label: '1 month' },
  { days: 60, label: '2 months' },
  { days: 90, label: '3 months' },
  { days: 180, label: '6 months' },
  { days: 365, label: '1 year' },
]

const DISEASES = ['dengue', 'cholera'] as const

function formatHorizon(days: number) {
  const preset = HORIZONS.find((item) => item.days === days)
  return preset ? preset.label : `${days} days`
}

function statusTone(status: string): 'positive' | 'warning' {
  return status === 'available' ? 'positive' : 'warning'
}

function CalculatorPage() {
  const { organization } = useAuth()
  const [disease, setDisease] = useState<string>('dengue')
  const [days, setDays] = useState('30')
  const [plan, setPlan] = useState<SupplyPlan | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const resultSectionRef = useRef<HTMLElement | null>(null)
  const resultHeadingRef = useRef<HTMLHeadingElement | null>(null)
  const startDate = new Date().toLocaleDateString('en-CA')
  const startMonth = {
    key: startDate.slice(0, 7),
    label: new Date().toLocaleDateString('en-US', { month: 'short' }),
    fullLabel: new Date().toLocaleDateString('en-US', {
      month: 'short',
      year: 'numeric',
    }),
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)
    try {
      const data = await getSupplyPlan({ start_date: startDate, days: Number(days) })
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

  return (
    <section className="space-y-6">
      <PageHeader
        kicker="Demand forecast"
        title="Calculator"
        description="Estimate the medicine needed for a disease over any planning horizon, using the same demand rates and on-hand stock as the Dashboard."
      />

      <Panel
        title="Forecast inputs"
        description="Choose a disease and planning horizon."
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

          <p className="text-xs text-muted">Planning from {startDate}</p>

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
              ? `${diseaseLabel(disease)} · ${formatHorizon(Number(days))}`
              : 'Choose a disease and horizon, then calculate'}
          </p>
        </div>

        <div className="p-5">
          {isSubmitting ? (
            <div className="space-y-5" aria-busy="true" aria-live="polite">
              <span className="sr-only">Calculating forecast…</span>
              <div className="grid gap-4 sm:grid-cols-3">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div
                    key={index}
                    className="rounded-md border border-line bg-paper p-5"
                  >
                    <div className="h-3 w-20 animate-pulse rounded bg-line/60 motion-reduce:animate-none" />
                    <div className="mt-3 h-8 w-24 animate-pulse rounded bg-line/60 motion-reduce:animate-none" />
                    <div className="mt-2 h-3 w-32 animate-pulse rounded bg-line/60 motion-reduce:animate-none" />
                  </div>
                ))}
              </div>
              <div className="rounded-md border border-line bg-surface p-4">
                <div className="space-y-3">
                  {Array.from({ length: 5 }).map((_, index) => (
                    <div
                      key={index}
                      className="h-4 w-full animate-pulse rounded bg-paper motion-reduce:animate-none"
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : !plan ? (
            <div className="flex min-h-[260px] flex-col items-center justify-center rounded-md border border-dashed border-line bg-paper px-6 py-12 text-center">
              <span
                className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent"
                aria-hidden="true"
              >
                <svg
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  className="h-5 w-5"
                >
                  <path strokeLinecap="round" d="M3.5 16.5V9m4.5 7.5V4.5m4.5 12V7m4 9.5V11" />
                </svg>
              </span>
              <p className="mt-4 text-sm font-medium text-ink">
                No forecast calculated yet
              </p>
              <p className="mt-1 max-w-sm text-sm leading-6 text-muted">
                Choose a disease, month, and horizon above, then select Calculate to
                see expected cases and the medicines you may need.
              </p>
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
                      : `${formatHorizon(Number(days))} horizon`}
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
                    highlightMonth={startMonth.key}
                    showMonthSelector={false}
                  />
                  <div className="rounded-md border border-line bg-surface p-5">
                    <IndiaDengueMap
                      month={startMonth}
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
