import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { getInventory, sendCalculation } from '../api/inventory'
import type { CalculationResponse, InventoryItem } from '../api/inventory'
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

  useEffect(() => {
    let cancelled = false

    async function loadMedicines() {
      try {
        const items = await getInventory()
        if (!cancelled) {
          setMedicines(items)
          setMedicine(items[0]?.medicine ?? '')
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

  return (
    <section className="space-y-6">
      <PageHeader
        kicker="Demand forecast"
        title="Calculator"
        description="Estimate target stock for any planning horizon from 15 days up to one year, using current inventory, yearly sales, and your organization's state pattern."
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <Panel
          title="Forecast inputs"
          description="Set the stock position and how far ahead to plan."
        >
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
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
                    setMedicine(event.target.value)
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
                <p className="mt-2 text-xs text-muted">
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

            <fieldset disabled={formDisabled}>
              <legend className="mb-2 block text-sm font-medium text-ink">
                Planning horizon
              </legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {HORIZON_PRESETS.map((preset) => {
                  const isSelected = Number(days) === preset.days

                  return (
                    <label
                      key={preset.days}
                      className={`cursor-pointer rounded-md border px-3 py-2.5 text-center transition-colors focus-within:ring-2 focus-within:ring-accent/30 motion-reduce:transition-none ${
                        isSelected
                          ? 'border-accent bg-accent-soft'
                          : 'border-line bg-surface hover:bg-paper'
                      }`}
                    >
                      <input
                        type="radio"
                        name="horizon"
                        value={preset.days}
                        checked={isSelected}
                        onChange={() => {
                          setDays(String(preset.days))
                          clearError('days')
                          clearResult()
                        }}
                        className="sr-only"
                      />
                      <span className="tabular-data block text-sm font-medium text-ink">
                        {preset.label}
                      </span>
                      <span className="tabular-data mt-0.5 block text-[11px] text-muted">
                        {preset.days} days
                      </span>
                    </label>
                  )
                })}
              </div>
            </fieldset>

            <Field
              label="Custom horizon"
              htmlFor="days"
              hint={`Any whole number from ${MIN_HORIZON_DAYS} to ${MAX_HORIZON_DAYS} days.`}
              error={errors.days}
              errorId="days-error"
            >
              <Input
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
              />
            </Field>

            <Button type="submit" disabled={isSubmitting || formDisabled} className="w-full">
              {isSubmitting ? 'Calculating…' : 'Calculate'}
            </Button>

            {status && <Notice type={status.type}>{status.message}</Notice>}
          </form>
        </Panel>

        <Panel
          title={medicine || 'Select a medicine'}
          description="Forecast result"
          actions={
            result ? (
              <StatusBadge tone={statusTone(result.status)}>{result.status}</StatusBadge>
            ) : undefined
          }
        >
          {isCholera ? (
            result ? (
              <>
                {result.predicted_cases !== undefined ? (
                  <>
                    <div className="mt-1 rounded-md bg-paper p-5 ring-1 ring-line">
                      <p className="record-label">Forecast cases</p>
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

                    <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-line pt-5">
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
                  </>
                ) : (
                  <div className="mt-1 rounded-md border border-dashed border-line bg-paper px-4 py-8 text-sm text-muted">
                    {result.fallback_reason ??
                      'No cholera baseline is available for this selection.'}
                  </div>
                )}

                <div className="mt-5 space-y-1.5 rounded-md bg-paper px-4 py-3 text-xs text-muted ring-1 ring-line">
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
              </>
            ) : (
              <div className="mt-1 rounded-md border border-dashed border-line bg-paper px-4 py-8 text-sm text-muted">
                Enter your state figures and calculate to see the projected cholera burden.
              </div>
            )
          ) : result && result.target_stock !== undefined ? (
            <>
              <div className="mt-1 rounded-md bg-paper p-5 ring-1 ring-line">
                <p className="record-label">Target stock</p>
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

              <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-line pt-5">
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

              <div className="mt-5 space-y-1.5 rounded-md bg-paper px-4 py-3 text-xs text-muted ring-1 ring-line">
                <p>Baseline: {formatSource(result.baseline_source)}</p>
                <p>
                  Rainfall adjustment {result.adjustment_applied ? 'applied' : 'not applied'}
                  {result.capped ? ' · seasonal factor capped' : ''}
                </p>
              </div>
            </>
          ) : (
            <div className="mt-1 rounded-md border border-dashed border-line bg-paper px-4 py-8 text-sm text-muted">
              {result
                ? 'Request received. No calculation details were returned.'
                : 'Enter stock and sales figures, then calculate to see the target.'}
            </div>
          )}
        </Panel>
      </div>

      <div>
        <SeasonalityChart state={organization?.state} />
      </div>
    </section>
  )
}

export default CalculatorPage
