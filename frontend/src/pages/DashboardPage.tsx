import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getSupplyPlan } from '../api/inventory'
import type { SupplyPlan, SupplyPlanMedicine } from '../api/inventory'
import CoverStatus from '../components/CoverStatus'
import PriorityList from '../components/PriorityList'
import ReadinessBanner from '../components/ReadinessBanner'
import type { ReadinessLevel, ReadinessStat } from '../components/ReadinessBanner'
import SeasonalityChart from '../components/SeasonalityChart'
import { Button, PageHeader, Panel, Select, StatusBadge } from '../components/ui'
import { useAuth } from '../context/useAuth'
import { getCoverInfoFromPlanMedicine } from '../lib/cover'
import { diseaseLabel } from '../lib/demand'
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
  { days: 30, label: '30 days' },
  { days: 60, label: '60 days' },
  { days: 90, label: '90 days' },
]

function getRecentMonths(count = 12): MonthOption[] {
  const today = new Date()
  // Past months, plus the current month and the next three.
  const thisMonth = new Date(today.getFullYear(), today.getMonth(), 1)
  return Array.from({ length: count + 4 }, (_, index) => {
    const date = new Date(
      thisMonth.getFullYear(),
      thisMonth.getMonth() + index - count,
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

function countLabel(count: number, singular: string) {
  return `${formatNumber(count)} ${count === 1 ? singular : `${singular}s`}`
}

function ViewAllLink() {
  return (
    <Link
      to="/inventory"
      className="rounded text-xs font-medium text-accent underline decoration-accent/30 underline-offset-4 transition-colors hover:decoration-accent focus:ring-2 focus:ring-accent/20 focus:outline-none motion-reduce:transition-none"
    >
      View all
    </Link>
  )
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading supply briefing…</span>

      <div className="rounded-md border border-line bg-surface p-5 shadow-panel sm:p-6">
        <div className="h-4 w-32 animate-pulse rounded bg-paper motion-reduce:animate-none" />
        <div className="mt-4 h-7 w-44 animate-pulse rounded bg-paper motion-reduce:animate-none" />
        <div className="mt-2 h-4 w-full max-w-md animate-pulse rounded bg-paper motion-reduce:animate-none" />
        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index}>
              <div className="h-3 w-16 animate-pulse rounded bg-paper motion-reduce:animate-none" />
              <div className="mt-2 h-6 w-12 animate-pulse rounded bg-paper motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, panelIndex) => (
          <div
            key={panelIndex}
            className="rounded-md border border-line bg-surface p-5 shadow-panel"
          >
            <div className="h-5 w-36 animate-pulse rounded bg-paper motion-reduce:animate-none" />
            <div className="mt-5 space-y-4">
              {Array.from({ length: 4 }).map((_, rowIndex) => (
                <div key={rowIndex}>
                  <div className="h-4 w-40 animate-pulse rounded bg-paper motion-reduce:animate-none" />
                  <div className="mt-2 h-3 w-24 animate-pulse rounded bg-paper motion-reduce:animate-none" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function DashboardPage() {
  const { organization } = useAuth()
  const [plan, setPlan] = useState<SupplyPlan | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryCount, setRetryCount] = useState(0)

  const months = useMemo(() => getRecentMonths(12), [])
  const currentMonthKey = useMemo(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  }, [])
  const [monthKey, setMonthKey] = useState(currentMonthKey)
  const [horizonDays, setHorizonDays] = useState('30')
  const selectedMonth =
    months.find((month) => month.key === monthKey) ??
    months.find((month) => month.key === currentMonthKey) ??
    months[months.length - 1]
  const horizonLabel =
    HORIZONS.find((horizon) => String(horizon.days) === horizonDays)?.label ??
    `${horizonDays} days`

  useEffect(() => {
    let cancelled = false

    async function loadPlan() {
      setIsLoading(true)
      setError('')
      try {
        const data = await getSupplyPlan({
          start_date: `${monthKey}-01`,
          days: Number(horizonDays),
        })
        if (!cancelled) {
          setPlan(data)
        }
      } catch {
        if (!cancelled) {
          setError('Could not load the supply briefing. Please try again.')
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false)
        }
      }
    }

    loadPlan()

    return () => {
      cancelled = true
    }
  }, [monthKey, horizonDays, retryCount])

  const medicines = plan?.medicines ?? []
  const availableDiseases =
    plan?.diseases.filter((disease) => disease.expected_cases !== null) ?? []
  const expectedCases = availableDiseases.reduce(
    (sum, disease) => sum + (disease.expected_cases ?? 0),
    0,
  )
  const shortMedicines = medicines.filter((item) => (item.gap ?? 0) > 0)
  const criticalMedicines = medicines.filter((item) => item.status === 'critical')
  const watchMedicines = medicines.filter((item) => item.status === 'watch')
  const setupMedicines = medicines.filter(
    (item) => item.has_unrated || item.has_no_forecast,
  )

  const diseaseNames = plan?.diseases.map((disease) => diseaseLabel(disease.disease)) ?? []
  let expectedNote = 'No forecast for this period'
  if (availableDiseases.length > 0) {
    expectedNote =
      availableDiseases.length === plan?.diseases.length
        ? `Model estimate for ${diseaseNames.join(' and ')}`
        : `${availableDiseases.length} of ${plan?.diseases.length} forecasts available`
  }

  let readinessLevel: ReadinessLevel = 'ready'
  let readinessTitle = 'Ready'
  let readinessSummary = ''

  if (medicines.length === 0) {
    readinessLevel = 'setup'
    readinessTitle = 'No stock tracked'
    readinessSummary =
      'Add medicines in Inventory to build a supply plan for this horizon.'
  } else if (criticalMedicines.length > 0) {
    readinessLevel = 'risk'
    readinessTitle = 'At risk'
  } else if (setupMedicines.length > 0) {
    readinessLevel = 'setup'
    readinessTitle = 'Needs setup'
  } else if (shortMedicines.length > 0 || watchMedicines.length > 0) {
    readinessLevel = 'watch'
    readinessTitle = 'Watch'
  }

  if (medicines.length > 0) {
    const summaryParts: string[] = []

    if (criticalMedicines.length > 0) {
      summaryParts.push(
        `${countLabel(criticalMedicines.length, 'medicine')} could run out within 14 days.`,
      )
    } else if (shortMedicines.length > 0) {
      summaryParts.push(
        `${formatNumber(shortMedicines.length)} of ${formatNumber(medicines.length)} medicines ${
          shortMedicines.length === 1 ? 'falls' : 'fall'
        } short of the ${horizonDays}-day target.`,
      )
    } else {
      if (setupMedicines.length === 0) {
        summaryParts.push(
          medicines.length === 1
            ? `The 1 planned medicine meets the ${horizonDays}-day target.`
            : `All ${formatNumber(medicines.length)} planned medicines meet the ${horizonDays}-day target.`,
        )
      }
    }

    if (setupMedicines.length > 0) {
      summaryParts.push(
        `${countLabel(setupMedicines.length, 'medicine')} ${
          setupMedicines.length === 1 ? 'needs' : 'need'
        } a usage rate or forecast before ${
          setupMedicines.length === 1 ? 'it' : 'they'
        } can be estimated.`,
      )
    }

    readinessSummary = summaryParts.join(' ')
  }

  const readinessStats: ReadinessStat[] = [
    {
      label: 'Forecast cases',
      value:
        availableDiseases.length > 0 ? formatNumber(expectedCases, 1) : '—',
      note: expectedNote,
    },
    {
      label: 'Short items',
      value: formatNumber(shortMedicines.length),
      note:
        shortMedicines.length > 0
          ? `Next ${formatNumber(Number(horizonDays))} days`
          : 'All meet target',
      tone: shortMedicines.length > 0 ? 'warning' : 'default',
    },
    {
      label: 'Runout risk',
      value: formatNumber(criticalMedicines.length),
      note:
        criticalMedicines.length > 0
          ? 'Under 14 days of cover'
          : 'No critical items',
      tone: criticalMedicines.length > 0 ? 'danger' : 'default',
    },
    {
      label: 'Setup gaps',
      value: formatNumber(setupMedicines.length),
      note:
        setupMedicines.length > 0
          ? 'Rate or forecast missing'
          : 'All can be estimated',
      tone: setupMedicines.length > 0 ? 'warning' : 'default',
    },
  ]

  const restockItems = [...shortMedicines]
    .sort((a, b) => {
      const aDays = a.days_of_cover ?? Number.POSITIVE_INFINITY
      const bDays = b.days_of_cover ?? Number.POSITIVE_INFINITY
      if (aDays !== bDays) return aDays - bDays
      return (b.gap ?? 0) - (a.gap ?? 0)
    })
    .slice(0, 5)
    .map((item: SupplyPlanMedicine) => {
      // Dashboard text on medicine rows
      let subtitle = item.diseases.map(diseaseLabel).join(', ') || 'No disease linked'
      if (item.has_no_baseline) {
        subtitle += ' · Excludes normal usage'
      } else if (item.baseline !== null && item.outbreak !== null) {
        subtitle += ` · Normal use ${item.baseline} + outbreak ${item.outbreak}`
      }
      return {
        key: item.medicine,
        title: item.medicine,
        subtitle,
        meta: `+${formatNumber(item.gap ?? 0)}`,
        unit: item.unit,
        metaTone: 'warning' as const,
        badge: (
          <CoverStatus
            info={getCoverInfoFromPlanMedicine(item)}
            compact
            showDetail={false}
            label="days"
          />
        ),
      }
    })

  const setupItems = [...setupMedicines]
    .sort(
      (a, b) =>
        Number(b.has_unrated) - Number(a.has_unrated) ||
        a.medicine.localeCompare(b.medicine),
    )
    .slice(0, 5)
    .map((item) => {
      // Dashboard text on medicine rows
      let subtitle = item.diseases.map(diseaseLabel).join(', ') || 'No disease linked'
      if (item.has_no_baseline) {
        subtitle += ' · Excludes normal usage'
      } else if (item.baseline !== null && item.outbreak !== null) {
        subtitle += ` · Normal use ${item.baseline} + outbreak ${item.outbreak}`
      } else if (item.outbreak === null) {
        // show nothing extra for that part — do not append
      }
      const reasons: string[] = []
      if (item.has_unrated) reasons.push('needs a usage rate')
      if (item.has_no_forecast) reasons.push('forecast unavailable')

      return {
        key: item.medicine,
        title: item.medicine,
        subtitle,
        badge: (
          <StatusBadge tone="warning">
            {item.has_unrated ? 'Set rate' : 'No forecast'}
          </StatusBadge>
        ),
      }
    })

  const location = [organization?.district, organization?.state]
    .filter(Boolean)
    .join(', ')
  const description = organization?.name
    ? `Supply briefing for ${organization.name}${location ? `, ${location}` : ''}.`
    : 'Expected cases and supply gaps for the selected month and planning horizon.'

  return (
    <section className="space-y-6">
      <PageHeader
        kicker="Operations overview"
        title="Dashboard"
        description={description}
        actions={
          <div className="flex flex-wrap items-end gap-3">
            <label className="block w-40">
              <span className="mb-1.5 block text-xs font-medium text-muted">
                Plan start month
              </span>
              <Select
                value={monthKey}
                onChange={(event) => setMonthKey(event.target.value)}
                className="tabular-data"
              >
                {months.map((month) => (
                  <option key={month.key} value={month.key}>
                    {month.fullLabel}
                  </option>
                ))}
              </Select>
            </label>
            <label className="block w-32">
              <span className="mb-1.5 block text-xs font-medium text-muted">
                Plan length
              </span>
              <Select
                value={horizonDays}
                onChange={(event) => setHorizonDays(event.target.value)}
                className="tabular-data"
              >
                {HORIZONS.map((horizon) => (
                  <option key={horizon.days} value={horizon.days}>
                    {horizon.label}
                  </option>
                ))}
              </Select>
            </label>
            {isLoading && plan && (
              <p className="pb-2.5 text-xs text-muted" aria-live="polite">
                Refreshing…
              </p>
            )}
          </div>
        }
      />

      {isLoading && !plan && <DashboardSkeleton />}

      {!isLoading && error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-danger-line bg-danger-bg px-4 py-3">
          <p className="text-sm text-danger-ink" role="alert">
            {error}
          </p>
          <Button
            variant="secondary"
            onClick={() => setRetryCount((count) => count + 1)}
          >
            Try again
          </Button>
        </div>
      )}

      {plan && (
        <>
          <ReadinessBanner
            level={readinessLevel}
            title={readinessTitle}
            summary={readinessSummary}
            stats={readinessStats}
          />

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel
              title="Restock priorities"
              description={`Medicines with a gap in the ${horizonLabel} plan.`}
              actions={<ViewAllLink />}
            >
              <PriorityList
                items={restockItems}
                emptyTitle="All planned medicines meet the target."
                emptyBody="No restock action is needed for this horizon."
              />
            </Panel>

            <Panel
              title="Needs setup"
              description="Medicines that cannot be estimated yet."
              actions={<ViewAllLink />}
            >
              <PriorityList
                items={setupItems}
                emptyTitle="No setup gaps."
                emptyBody="Every medicine has a usage rate and a forecast."
              />
            </Panel>
          </div>

          <section aria-labelledby="demand-outlook-heading" className="space-y-4">
            <div>
              <h2
                id="demand-outlook-heading"
                className="text-lg font-semibold tracking-tight text-ink"
              >
                Demand outlook
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-muted">
                Model estimates for {selectedMonth.fullLabel}. The seasonality chart
                follows the month selected above.
              </p>
            </div>

            {plan.diseases.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {plan.diseases.map((disease) => (
                  <div
                    key={disease.disease}
                    className="rounded-md border border-line bg-surface px-4 py-3"
                  >
                    <p className="record-label">{diseaseLabel(disease.disease)}</p>
                    <p className="tabular-data mt-1 text-xl font-semibold text-ink">
                      {disease.expected_cases === null
                        ? '—'
                        : formatNumber(disease.expected_cases, 1)}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {disease.expected_cases === null
                        ? disease.reason ?? 'Forecast unavailable'
                        : 'expected cases'}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <SeasonalityChart
              state={organization?.state}
              disease="dengue"
              highlightMonth={monthKey}
              showMonthSelector={false}
            />
          </section>
        </>
      )}
    </section>
  )
}

export default DashboardPage
