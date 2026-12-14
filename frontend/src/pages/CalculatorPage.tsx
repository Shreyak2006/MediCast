import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { getSupplyPlan } from '../api/inventory'
import type { SupplyPlan } from '../api/inventory'
import IndiaDengueMap from '../components/IndiaDengueMap'
import SeasonalityChart from '../components/SeasonalityChart'
import SupplyPlanTable from '../components/SupplyPlanTable'
import { Button, Field, Notice, PageHeader, Panel, Select } from '../components/ui'
import { useAuth } from '../context/useAuth'
import { diseaseLabel } from '../lib/demand'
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

function getDisplayStatus(item: { status: string; gap: number | null; required: number | null }): 'short' | 'enough' | 'cant_calculate' {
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

function formatHorizon(days: number) {
  const preset = HORIZONS.find((item) => item.days === days)
  return preset ? preset.label : `${days} days`
}

function CalculatorPage() {
  const { organization } = useAuth()
  const [disease, setDisease] = useState<string>('dengue')
  const [days, setDays] = useState('30')
  const [plan, setPlan] = useState<SupplyPlan | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [showMethod, setShowMethod] = useState(false)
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
  const stateLabel = organization?.state || 'All states'
  const horizonDays = Number(days)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)
    try {
      const data = await getSupplyPlan({ start_date: startDate, days: horizonDays })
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

  const selectedDisease = plan?.diseases.find((entry) => entry.disease === disease)
  const items = useMemo(() => selectedDisease?.items ?? [], [selectedDisease])
  const shortCount = items.filter((item) => (item.gap ?? 0) > 0).length
  const cantCount = items.filter((item) => getDisplayStatus(item) === 'cant_calculate').length
  const calculableCount = items.length - cantCount
  const forecastAvailable = selectedDisease?.status === 'available'

  return (
    <section className="space-y-6">
      <PageHeader
        kicker="Demand forecast"
        title="Supply planner"
        description="See what will run short over the next N days and by how much, using your hospital's demand rates and on-hand stock."
      />

      <Panel title="Plan for">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Disease" htmlFor="calculator-disease" hint="Each disease has its own medicine list.">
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
                  <option key={value} value={value}>{diseaseLabel(value)}</option>
                ))}
              </Select>
            </Field>

            <Field label="Plan ahead for" htmlFor="calculator-days" hint="15 days to one year.">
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
                  <option key={horizon.days} value={horizon.days}>{horizon.label}</option>
                ))}
              </Select>
            </Field>

            <div className="flex items-end">
              <Button type="submit" disabled={isSubmitting} className="w-full">
                {isSubmitting ? 'Calculating.' : 'Show plan'}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
            <p className="text-xs text-muted">From <span className="tabular-data text-ink">{startDate}</span> · {stateLabel}</p>
            <div className="sm:max-w-md">{error && <Notice type="error">{error}</Notice>}</div>
          </div>
        </form>
      </Panel>

      <section
        ref={resultSectionRef}
        aria-labelledby="forecast-result-heading"
        className="rounded-2xl border border-line bg-surface shadow-panel"
      >
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 id="forecast-result-heading" ref={resultHeadingRef} tabIndex={-1} className="text-base font-semibold text-ink outline-none">
            Forecast result
          </h2>
          <p className="mt-1 text-xs text-muted">
            {plan ? `${diseaseLabel(disease)} · ${formatHorizon(horizonDays)}` : 'Choose a disease and horizon above, then show the plan.'}
          </p>
        </div>

        <div className="p-5 sm:p-6">
          {isSubmitting ? (
            <div className="space-y-5" aria-busy="true" aria-live="polite">
              <span className="sr-only">Calculating forecast.</span>
              <div className="h-5 w-2/3 animate-pulse rounded bg-line/60 motion-reduce:animate-none" />
              <div className="grid gap-4 sm:grid-cols-3">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="rounded-xl border border-line bg-paper p-5">
                    <div className="h-3 w-20 animate-pulse rounded bg-line/60 motion-reduce:animate-none" />
                    <div className="mt-3 h-8 w-24 animate-pulse rounded bg-line/60 motion-reduce:animate-none" />
                    <div className="mt-2 h-3 w-32 animate-pulse rounded bg-line/60 motion-reduce:animate-none" />
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-line bg-surface p-4">
                <div className="space-y-3">
                  {Array.from({ length: 5 }).map((_, index) => (
                    <div key={index} className="h-4 w-full animate-pulse rounded bg-paper motion-reduce:animate-none" />
                  ))}
                </div>
              </div>
            </div>
          ) : !plan ? (
            <div className="flex min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-line bg-paper/70 px-6 py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent" aria-hidden="true">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-5 w-5">
                  <path strokeLinecap="round" d="M3.5 16.5V9m4.5 7.5V4.5m4.5 12V7m4 9.5V11" />
                </svg>
              </span>
              <p className="mt-4 text-sm font-semibold text-ink">No forecast calculated yet</p>
              <p className="mt-1 max-w-sm text-sm leading-6 text-muted">
                Select a disease and planning horizon, then click Show plan to inspect expected cases and medicine shortfalls.
              </p>
            </div>
          ) : !selectedDisease ? (
            <div className="rounded-xl border border-dashed border-line bg-paper px-4 py-8 text-sm text-muted">
              No demand rates are configured for {diseaseLabel(disease)} yet. Add them from Inventory.
            </div>
          ) : !forecastAvailable ? (
            <div className="rounded-xl border border-line bg-paper px-4 py-8 text-sm text-muted">
              {selectedDisease.reason || `We don't have a case forecast for ${diseaseLabel(disease)} in ${stateLabel} yet.`}
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-paper px-4 py-8 text-sm text-muted">
              No demand rates are configured for {diseaseLabel(disease)} yet. Add them from Inventory.
            </div>
          ) : (
            <div className="space-y-6">
              <h3 className="text-lg font-semibold tracking-tight text-ink">
                {shortCount} of {calculableCount} medicines will run short in the next {formatHorizon(horizonDays)}
                {cantCount > 0 ? ` (${cantCount} not included)` : ''}.
              </h3>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-line bg-paper/80 p-5">
                  <p className="record-label">Expected cases</p>
                  <p className="tabular-data mt-2 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
                    {selectedDisease.expected_cases === null ? '-' : formatNumber(selectedDisease.expected_cases, 1)}
                  </p>
                  <p className="mt-2 text-xs leading-5 text-muted">Next {formatHorizon(horizonDays)}, {stateLabel}</p>
                </div>

                <div className={`rounded-xl border p-5 ${shortCount > 0 ? 'border-warn-line bg-warn-bg/50' : 'border-line bg-paper/80'}`}>
                  <p className="record-label">Medicines that will run short</p>
                  <p className={`tabular-data mt-2 text-3xl font-semibold tracking-tight ${shortCount > 0 ? 'text-warn-ink' : 'text-ink'}`}>
                    {formatNumber(shortCount)}
                  </p>
                  <p className="mt-2 text-xs text-muted">Of {formatNumber(calculableCount)} medicines we could calculate</p>
                </div>

                <div className="rounded-xl border border-line bg-paper/80 p-5">
                  <p className="record-label">Medicines we can't calculate yet</p>
                  <p className="tabular-data mt-2 text-3xl font-semibold tracking-tight text-ink">{formatNumber(cantCount)}</p>
                  <p className="mt-2 text-xs text-muted">Need an amount per case. Set in Inventory.</p>
                </div>
              </div>

              <SupplyPlanTable
                items={items}
                expectedCases={selectedDisease.expected_cases}
                horizonDays={horizonDays}
                startDate={startDate}
                diseaseLabel={diseaseLabel(disease)}
              />

              {cantCount > 0 && (
                <section aria-labelledby="setup-needed-heading" className="rounded-xl border border-line bg-paper/60 p-5">
                  <h3 id="setup-needed-heading" className="text-sm font-semibold text-ink">
                    Set up needed ({cantCount})
                  </h3>
                  <p className="mt-1 text-xs text-muted">We need an amount per case before these medicines can be included in the plan.</p>
                  <ul className="mt-3 divide-y divide-line/80">
                    {items.filter((item) => getDisplayStatus(item) === 'cant_calculate').map((item) => (
                      <li key={item.medicine} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                        <span>
                          <span className="font-medium text-ink">{item.medicine}</span>
                          <span className="ml-2 text-xs text-muted">{item.unit}</span>
                        </span>
                        <Link to="/inventory" className="text-xs font-medium text-accent underline decoration-line underline-offset-2 hover:text-ink">
                          Set amount per case
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="rounded-xl border border-line bg-paper/60">
                <button
                  type="button"
                  aria-expanded={showMethod}
                  aria-controls="calc-method"
                  onClick={() => setShowMethod((open) => !open)}
                  className="flex w-full items-center justify-between gap-2 px-5 py-3 text-left text-sm font-medium text-ink"
                >
                  How this was calculated
                  <span className={`inline-flex text-muted transition-transform ${showMethod ? 'rotate-90' : ''}`} aria-hidden="true">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-4 w-4">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 4l4 4-4 4" />
                    </svg>
                  </span>
                </button>
                {showMethod && (
                  <div id="calc-method" className="space-y-6 border-t border-line px-5 py-4">
                    <p className="text-xs leading-5 text-muted">
                      We estimate cases from a seasonal model, then multiply by how much of each medicine a typical case uses. Typical seasonal shape, not observed cases.
                    </p>
                    {disease === 'dengue' && (
                      <>
                        <SeasonalityChart
                          state={organization?.state}
                          disease="dengue"
                          highlightMonth={startMonth.key}
                          showMonthSelector={false}
                        />
                        <IndiaDengueMap month={startMonth} selectedState={organization?.state} />
                      </>
                    )}
                  </div>
                )}
              </section>

              <p className="text-xs leading-5 text-muted">Per-case amounts are provisional until your hospital verifies them.</p>
            </div>
          )}
        </div>
      </section>
    </section>
  )
}

export default CalculatorPage
