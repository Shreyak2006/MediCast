import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { getInventory, sendCalculation } from '../api/inventory'
import type { CalculationResponse, InventoryItem, SupplyLine } from '../api/inventory'
import CoverageMeter from '../components/CoverageMeter'
import SeasonalityChart from '../components/SeasonalityChart'
import {
  Button,
  Field,
  Input,
  Notice,
  PageHeader,
  Panel,
  Select,
  StatusBadge,
} from '../components/ui'
import { useAuth } from '../context/useAuth'
import { formatNumber } from '../lib/format'

const WHOLE_NUMBER = /^\d+$/
const MIN_HORIZON_DAYS = 15
const MAX_HORIZON_DAYS = 365

const HORIZON_PRESETS = [
  { days: 15, label: '15 days' },
  { days: 30, label: '1 month' },
  { days: 90, label: '3 months' },
  { days: 180, label: '6 months' },
  { days: 365, label: '1 year' },
] as const

function formatSource(source?: string) {
  if (source === 'state_month') return 'state and month pattern'
  if (source === 'month_fallback') return 'month pattern'
  if (source === 'overall') return 'overall pattern'
  if (source === 'cholera_state_month_mean') return 'Cholera state-month mean'
  return 'annual average'
}

function formatHorizon(days: number | string | undefined) {
  if (days === undefined || days === '') return '—'

  const value = Number(days)
  if (!Number.isFinite(value)) return '—'

  const preset = HORIZON_PRESETS.find((item) => item.days === value)
  if (!preset) return `${value} days`
  return preset.label === `${value} days` ? preset.label : `${preset.label} (${value} days)`
}

function statusTone(status: string): 'positive' | 'warning' {
  const positive = status === 'available' || status.toLowerCase().includes('sufficient')
  return positive ? 'positive' : 'warning'
}

const APPLIES_TO_LABELS: Record<string, string> = {
  all: 'All cases',
  severe: 'Severe',
  antibiotic: 'Antibiotic',
  under5: 'Under 5',
  group_a: 'Group A',
  group_bc: 'Group B/C',
}

function formatAppliesTo(line: SupplyLine) {
  const label = APPLIES_TO_LABELS[line.applies_to] ?? line.applies_to
  return `${label} (${formatNumber(line.applies_to_share * 100, 0)}%)`
}

function SuppliesTable({
  supplies,
  expectedCases,
}: {
  supplies: SupplyLine[]
  expectedCases?: number
}) {
  return (
    <div className="mt-5 border-t border-line pt-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="record-label">Supplies needed</p>
          <p className="mt-1 text-xs text-muted">
            Per-item estimate for the selected planning horizon.
          </p>
        </div>
        {expectedCases !== undefined && (
          <div className="rounded-md bg-paper px-3 py-2 ring-1 ring-line">
            <p className="text-[11px] font-medium tracking-wide text-muted uppercase">Expected cases</p>
            <p className="tabular-data mt-0.5 text-sm font-semibold text-ink">
              {formatNumber(expectedCases, 1)}
            </p>
          </div>
        )}
      </div>

      <div className="mt-3 overflow-hidden rounded-md border border-line">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr className="bg-paper/70">
                <th scope="col" className="min-w-[180px]">Item</th>
                <th scope="col" className="w-[120px] text-right">Quantity</th>
                <th scope="col" className="w-[90px]">Unit</th>
                <th scope="col" className="min-w-[140px]">Applies to</th>
              </tr>
            </thead>
            <tbody>
              {supplies.map((line) => (
                <tr key={line.key} className="align-top">
                  <td className="text-sm text-ink">
                    <div className="font-medium">{line.label}</div>
                    {line.note && (
                      <div className="mt-0.5 text-[11px] leading-4 text-muted">{line.note}</div>
                    )}
                  </td>
                  <td className="tabular-data text-right text-sm">
                    {line.quantity == null ? (
                      <span className="inline-flex rounded-full bg-paper px-2 py-0.5 text-[11px] font-medium text-muted ring-1 ring-inset ring-line">
                        Set locally
                      </span>
                    ) : (
                      <span className="font-semibold text-ink">{formatNumber(line.quantity)}</span>
                    )}
                  </td>
                  <td className="text-sm text-muted">{line.unit}</td>
                  <td className="text-sm text-muted">
                    <span className="inline-flex rounded-full bg-accent-soft/60 px-2 py-0.5 text-[11px] font-medium text-accent ring-1 ring-inset ring-accent/15">
                      {formatAppliesTo(line)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <p className="mt-3 text-[11px] leading-5 text-muted">
        Provisional planning values from WHO/MSF-style guidance. Verify against your hospital protocol.
      </p>
    </div>
  )
}

function Derivation({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tabular-data mt-1 text-sm font-medium text-ink">{value}</dd>
    </div>
  )
}

type FieldErrors = {
  currentStock?: string
  yearlySales?: string
  days?: string
}

type Status = {
  type: 'success' | 'error'
  message: string
}

function CalculatorPage() {
  const { organization } = useAuth()
  const [medicines, setMedicines] = useState<InventoryItem[]>([])
  const [medicine, setMedicine] = useState('')
  const [isLoadingMedicines, setIsLoadingMedicines] = useState(true)
  const [medicinesError, setMedicinesError] = useState('')

  const [currentStock, setCurrentStock] = useState('')
  const [yearlySales, setYearlySales] = useState('')
  const [days, setDays] = useState('30')
  const [errors, setErrors] = useState<FieldErrors>({})

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [status, setStatus] = useState<Status | null>(null)
  const [result, setResult] = useState<CalculationResponse | null>(null)
  const resultSectionRef = useRef<HTMLElement | null>(null)
  const resultHeadingRef = useRef<HTMLHeadingElement | null>(null)

  useEffect(() => {
    let cancelled = false

    async function loadMedicines() {
      try {
        const items = await getInventory()
        if (!cancelled) {
          setMedicines(items)
          const first = items[0]
          setMedicine(first?.medicine ?? '')
          setCurrentStock(first ? String(first.quantity) : '')
          setYearlySales(
            first?.yearly_sales !== null && first?.yearly_sales !== undefined
              ? String(first.yearly_sales)
              : '',
          )
        }
      } catch {
        if (!cancelled) {
          setMedicinesError('Could not load medicines. Please try again later.')
        }
      } finally {
        if (!cancelled) {
          setIsLoadingMedicines(false)
        }
      }
    }

    loadMedicines()

    return () => {
      cancelled = true
    }
  }, [])

  function clearError(field: keyof FieldErrors) {
    setErrors((current) => ({ ...current, [field]: undefined }))
  }

  function clearResult() {
    setStatus(null)
    setResult(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    clearResult()

    const stockValue = currentStock.trim()
    const salesValue = yearlySales.trim()
    const daysValue = days.trim()

    const nextErrors: FieldErrors = {}

    if (!WHOLE_NUMBER.test(stockValue)) {
      nextErrors.currentStock = 'Current stock must be a whole number, 0 or greater.'
    }

    if (!WHOLE_NUMBER.test(salesValue) || Number(salesValue) <= 0) {
      nextErrors.yearlySales = 'Average sold per year must be a positive whole number.'
    }

    const horizon = Number(daysValue)
    if (
      !WHOLE_NUMBER.test(daysValue) ||
      horizon < MIN_HORIZON_DAYS ||
      horizon > MAX_HORIZON_DAYS
    ) {
      nextErrors.days = 'Choose a horizon between 15 days and 1 year (365 days).'
    }

    setErrors(nextErrors)

    if (Object.keys(nextErrors).length > 0) {
      return
    }

    setIsSubmitting(true)

    try {
      const val = await sendCalculation({
        medicine,
        current_stock: Number(stockValue),
        yearly_sales: Number(salesValue),
        days: horizon,
        state: organization?.state,
      })
      setResult(val)
      setStatus({
        type: 'success',
        message: `Calculation ready for ${formatHorizon(horizon)}.`,
      })
    } catch (error) {
      setStatus({
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not send data. Please try again.',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const hasMedicines = medicines.length > 0
  const formDisabled = isLoadingMedicines || !hasMedicines
  const isCholera = medicine === 'Cholera medicines'
  const daysValue = Number(days)
  const selectedPreset = HORIZON_PRESETS.find((preset) => preset.days === daysValue)?.days

  useEffect(() => {
    if (!result) return
    const section = resultSectionRef.current
    const heading = resultHeadingRef.current
    if (!section || !heading) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    section.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
    heading.focus({ preventScroll: true })
  }, [result])

  function selectPreset(presetDays: number) {
    setDays(String(presetDays))
    clearError('days')
    clearResult()
  }

  function handlePresetKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    event.preventDefault()
    const direction = event.key === 'ArrowRight' ? 1 : -1
    const nextIndex = (index + direction + HORIZON_PRESETS.length) % HORIZON_PRESETS.length
    const next = HORIZON_PRESETS[nextIndex]
    selectPreset(next.days)
    const el = document.getElementById(`horizon-preset-${next.days}`)
    if (el instanceof HTMLButtonElement) el.focus()
  }

  const validationError = errors.currentStock || errors.yearlySales || errors.days
  const resultStatus = status?.type === 'error' ? status : null

  return (
    <section className="space-y-6">
      <PageHeader
        kicker="Demand forecast"
        title="Calculator"
        description="Estimate target stock for any planning horizon from 15 days up to one year, using current inventory, yearly sales, and your organization's state pattern."
      />

      <Panel
        title="Forecast inputs"
        description="Set the stock position and how far ahead to plan."
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <Field
                label="Medicine"
                htmlFor="calculator-medicine"
                error={medicinesError}
                errorId="medicines-error"
              >
                <Select
                  id="calculator-medicine"
                  value={medicine}
                  onChange={(event) => {
                    const nextMedicine = event.target.value
                    setMedicine(nextMedicine)
                    const selected = medicines.find((item) => item.medicine === nextMedicine)
                    setCurrentStock(selected ? String(selected.quantity) : '')
                    setYearlySales(
                      selected?.yearly_sales !== null && selected?.yearly_sales !== undefined
                        ? String(selected.yearly_sales)
                        : '',
                    )
                    setErrors({})
                    clearResult()
                  }}
                  disabled={formDisabled}
                >
                  {isLoadingMedicines && <option value="">Loading medicines…</option>}
                  {!isLoadingMedicines && !hasMedicines && (
                    <option value="">No medicines yet</option>
                  )}
                  {medicines.map((item) => (
                    <option key={item.medicine} value={item.medicine}>
                      {item.medicine}
                    </option>
                  ))}
                </Select>
              </Field>
              {isCholera && (
                <p className="mt-2 text-xs leading-5 text-muted">
                  Cholera uses your state and the current month's case baseline, projected across
                  the selected horizon. Current stock is used for shortfall; yearly sales is
                  ignored.
                </p>
              )}
            </div>

            <Field
              label="Current stock"
              htmlFor="current-stock"
              error={errors.currentStock}
              errorId="current-stock-error"
            >
              <Input
                id="current-stock"
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                placeholder="e.g. 100"
                value={currentStock}
                onChange={(event) => {
                  setCurrentStock(event.target.value)
                  clearError('currentStock')
                  clearResult()
                }}
                disabled={formDisabled}
                aria-invalid={Boolean(errors.currentStock)}
              />
            </Field>

            <Field
              label="Average sold per year"
              htmlFor="yearly-sales"
              error={errors.yearlySales}
              errorId="yearly-sales-error"
            >
              <Input
                id="yearly-sales"
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                placeholder="e.g. 1200"
                value={yearlySales}
                onChange={(event) => {
                  setYearlySales(event.target.value)
                  clearError('yearlySales')
                  clearResult()
                }}
                disabled={formDisabled}
                aria-invalid={Boolean(errors.yearlySales)}
              />
            </Field>
          </div>

          <div>
            <p id="planning-horizon-label" className="mb-2 block text-sm font-medium text-ink">
              Planning horizon
            </p>
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
              <div
                role="radiogroup"
                aria-labelledby="planning-horizon-label"
                className="inline-flex flex-wrap rounded-md border border-line bg-paper p-1"
              >
                {HORIZON_PRESETS.map((preset, index) => {
                  const isSelected = selectedPreset === preset.days
                  return (
                    <button
                      key={preset.days}
                      id={`horizon-preset-${preset.days}`}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      tabIndex={isSelected || (!selectedPreset && index === 0) ? 0 : -1}
                      onClick={() => selectPreset(preset.days)}
                      onKeyDown={(event) => handlePresetKeyDown(event, index)}
                      disabled={formDisabled}
                      className={`rounded-[5px] px-3 py-2 text-sm font-medium transition-colors focus:ring-2 focus:ring-accent/30 focus:outline-none motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50 ${
                        isSelected
                          ? 'bg-surface text-ink shadow-sm ring-1 ring-line'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      <span className="tabular-data">{preset.label}</span>
                    </button>
                  )
                })}
              </div>

              <div className="w-full sm:max-w-[220px]">
                <label htmlFor="days" className="sr-only">
                  Custom horizon in days
                </label>
                <div className="flex items-center rounded-md border border-line bg-surface focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/30">
                  <input
                    id="days"
                    type="number"
                    min={MIN_HORIZON_DAYS}
                    max={MAX_HORIZON_DAYS}
                    step="1"
                    inputMode="numeric"
                    value={days}
                    onChange={(event) => {
                      setDays(event.target.value)
                      clearError('days')
                      clearResult()
                    }}
                    disabled={formDisabled}
                    aria-invalid={Boolean(errors.days)}
                    aria-describedby={errors.days ? 'days-error' : 'days-hint'}
                    className="tabular-data w-full bg-transparent px-3 py-2 text-sm text-ink outline-none"
                  />
                  <span className="shrink-0 border-l border-line px-3 py-2 text-xs text-muted">
                    days
                  </span>
                </div>
                {errors.days ? (
                  <p id="days-error" className="mt-1.5 text-xs text-danger-ink" role="alert">
                    {errors.days}
                  </p>
                ) : (
                  <p id="days-hint" className="mt-1.5 text-xs text-muted">
                    15 to 365
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-end sm:justify-end">
            <div className="sm:mr-auto sm:max-w-md space-y-2">
              {validationError && <Notice type="error">{validationError}</Notice>}
              {!validationError && resultStatus && <Notice type="error">{resultStatus.message}</Notice>}
            </div>
            <Button type="submit" disabled={isSubmitting || formDisabled} className="w-full sm:w-auto">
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
            {medicine ? `${medicine} · ${formatHorizon(days)}` : 'Select a medicine and calculate'}
          </p>
        </div>

        <div className="p-5">
          {isSubmitting ? (
            <div className="flex min-h-[260px] items-center rounded-md border border-dashed border-line bg-paper px-4 py-10 text-sm text-muted">
              Calculating…
            </div>
          ) : !result ? (
            <div className="flex min-h-[260px] items-center rounded-md border border-dashed border-line bg-paper px-4 py-10 text-sm text-muted">
              Enter stock and sales figures, then calculate to see the target.
            </div>
          ) : isCholera ? (
            <div className="space-y-5">
              <div className="grid gap-5 lg:grid-cols-2">
                <div>
                  {result.predicted_cases !== undefined ? (
                    <div className="rounded-md bg-paper p-5 ring-1 ring-line">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <p className="record-label">Forecast cases</p>
                        <StatusBadge tone={statusTone(result.status)}>{result.status}</StatusBadge>
                      </div>
                      <p className="tabular-data mt-2 text-4xl font-semibold tracking-tight text-ink">
                        {formatNumber(result.forecast_cases ?? result.predicted_cases, 1)}
                      </p>
                      <p className="mt-2 text-sm text-muted">
                        {result.horizon_days
                          ? `Projected across ${formatHorizon(result.horizon_days)}`
                          : 'Monthly reported burden'}
                        {organization?.state ? ` in ${organization.state}` : ''}.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-md border border-dashed border-line bg-paper px-4 py-8 text-sm text-muted">
                      {result.fallback_reason ??
                        'No cholera baseline is available for this selection.'}
                    </div>
                  )}
                </div>

                <div className="space-y-4">
                  {result.predicted_cases !== undefined && (
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-4 rounded-md border border-line bg-paper p-4">
                      <Derivation
                        label="Monthly baseline"
                        value={`${formatNumber(result.predicted_cases, 1)} cases`}
                      />
                      <Derivation
                        label="Planning horizon"
                        value={formatHorizon(result.horizon_days ?? days)}
                      />
                      <Derivation
                        label="Observed months"
                        value={formatNumber(result.observations ?? 0)}
                      />
                      <Derivation
                        label="Coverage score"
                        value={formatNumber(result.coverage_pct ?? 0, 1)}
                      />
                      {result.target_stock !== undefined && (
                        <Derivation
                          label="Medicine target"
                          value={`${formatNumber(result.target_stock)} units`}
                        />
                      )}
                      {result.shortfall !== undefined && (
                        <Derivation
                          label="Shortfall"
                          value={`${formatNumber(result.shortfall)} units`}
                        />
                      )}
                    </dl>
                  )}
                  <div className="space-y-1.5 rounded-md bg-paper px-4 py-3 text-xs text-muted ring-1 ring-line">
                    <p>Baseline: {formatSource(result.baseline_source)}</p>
                    <p>
                      {result.horizon_days
                        ? "The selected month's case rate is projected across the horizon; no rainfall adjustment is applied."
                        : 'Cholera uses the state-month case baseline; no rainfall adjustment is applied.'}
                    </p>
                    {result.target_stock !== undefined && (
                      <p>Medicine target uses a placeholder units-per-case factor.</p>
                    )}
                  </div>
                </div>
              </div>

              {result.supplies && result.supplies.length > 0 && (
                <SuppliesTable
                  supplies={result.supplies}
                  expectedCases={result.forecast_cases ?? result.predicted_cases}
                />
              )}
              <SeasonalityChart state={organization?.state} medicine={medicine} />
            </div>
          ) : result.target_stock !== undefined ? (
            <div className="space-y-5">
              <div className="grid gap-5 lg:grid-cols-2">
                <div>
                  <div className="rounded-md bg-paper p-5 ring-1 ring-line">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <p className="record-label">Target stock</p>
                      <StatusBadge tone={statusTone(result.status)}>{result.status}</StatusBadge>
                    </div>
                    <p className="tabular-data mt-2 text-4xl font-semibold tracking-tight text-ink">
                      {formatNumber(result.target_stock)}
                      <span className="ml-2 text-sm font-normal text-muted">units</span>
                    </p>
                    <p className="mt-2 text-sm text-muted">
                      Planning horizon: {formatHorizon(days)}
                      {organization?.state ? ` · ${organization.state}` : ''}.
                    </p>
                  </div>
                  <div className="mt-5 border-t border-line pt-5">
                    <CoverageMeter
                      current={Number(currentStock)}
                      target={result.target_stock}
                      shortfall={result.shortfall ?? 0}
                    />
                  </div>
                </div>

                <div className="space-y-4">
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-4 rounded-md border border-line bg-paper p-4">
                    <Derivation
                      label="Daily average"
                      value={formatNumber(result.daily_average ?? 0, 1)}
                    />
                    <Derivation
                      label="Seasonal factor"
                      value={`×${formatNumber(result.seasonal_factor ?? 0, 2)}`}
                    />
                    <Derivation
                      label="Expected daily use"
                      value={formatNumber(result.expected_daily_use ?? 0, 2)}
                    />
                    <Derivation label="Cover period" value={formatHorizon(days)} />
                  </dl>
                  <div className="space-y-1.5 rounded-md bg-paper px-4 py-3 text-xs text-muted ring-1 ring-line">
                    <p>Baseline: {formatSource(result.baseline_source)}</p>
                    <p>
                      Rainfall adjustment {result.adjustment_applied ? 'applied' : 'not applied'}
                      {result.capped ? ' · seasonal factor capped' : ''}
                    </p>
                  </div>
                </div>
              </div>

              {result.supplies && result.supplies.length > 0 && (
                <SuppliesTable supplies={result.supplies} expectedCases={result.forecast_cases} />
              )}
              <SeasonalityChart state={organization?.state} medicine={medicine} />
            </div>
          ) : (
            <div className="rounded-md border border-dashed border-line bg-paper px-4 py-10 text-sm text-muted">
              Request received. No calculation details were returned.
            </div>
          )}
        </div>
      </section>
    </section>
  )
}

export default CalculatorPage
