import { useEffect, useMemo, useState } from 'react'
import indiaMap from '@svg-maps/india'
import { getDengueStateCases } from '../api/analytics'
import { formatNumber } from '../lib/format'

type MonthOption = { key: string; label: string; fullLabel: string }

type IndiaDengueMapProps = {
  month: MonthOption
  selectedState?: string
}

const SCALE = [
  'rgb(var(--map-1-rgb))',
  'rgb(var(--map-2-rgb))',
  'rgb(var(--map-3-rgb))',
  'rgb(var(--map-4-rgb))',
  'rgb(var(--map-5-rgb))',
]

function fillFor(cases: number, max: number) {
  const ratio = max > 0 ? cases / max : 0
  if (ratio >= 0.75) return SCALE[4]
  if (ratio >= 0.5) return SCALE[3]
  if (ratio >= 0.3) return SCALE[2]
  if (ratio >= 0.12) return SCALE[1]
  return SCALE[0]
}

function normalizeStateName(state: string) {
  return state.trim().toLowerCase().replace(/&/g, 'and').replace(/\s+/g, ' ')
}

const STATE_ALIASES: Record<string, string> = {
  'andaman and nicobar': 'andaman and nicobar islands',
  'dadra and nagar haveli': 'the dadra and nagar haveli and daman and diu',
  'daman and diu': 'the dadra and nagar haveli and daman and diu',
  'the dadra and nagar haveli and daman and diu':
    'the dadra and nagar haveli and daman and diu',
}

function canonicalState(state?: string) {
  if (!state) return undefined
  const normalized = normalizeStateName(state)
  return STATE_ALIASES[normalized] ?? normalized
}

function IndiaDengueMap({ month, selectedState }: IndiaDengueMapProps) {
  const [data, setData] = useState<{ state: string; cases: number }[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    getDengueStateCases(month.key)
      .then((rows) => {
        if (cancelled) return
        setData(rows.map((row) => ({ state: row.state, cases: row.predicted_cases })))
        setError('')
      })
      .catch(() => {
        if (!cancelled) setError('Could not load dengue model estimates.')
      })
    return () => {
      cancelled = true
    }
  }, [month.key])

  const casesByState = useMemo(() => {
    const map = new Map<string, number>()
    for (const item of data) map.set(canonicalState(item.state) ?? item.state, item.cases)
    return map
  }, [data])
  const max = Math.max(...data.map((item) => item.cases), 1)
  const top = useMemo(() => [...data].sort((a, b) => b.cases - a.cases).slice(0, 5), [data])
  const selectedCanonical = canonicalState(selectedState)
  const [activeState, setActiveState] = useState<string | undefined>()

  useEffect(() => {
    if (selectedCanonical && casesByState.has(selectedCanonical)) {
      setActiveState(selectedCanonical)
      return
    }
    const topCanonical = canonicalState(top[0]?.state)
    if (topCanonical) setActiveState((current) => current ?? topCanonical)
  }, [selectedCanonical, casesByState, top])

  const activeCases = activeState ? (casesByState.get(activeState) ?? 0) : 0
  const activeLabel =
    data.find((item) => canonicalState(item.state) === activeState)?.state ??
    selectedState ??
    '—'

  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-panel sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-accent">
            Model estimate
          </span>
          <h3 className="mt-2 text-base font-semibold tracking-tight text-ink sm:text-lg">
            Dengue signal across India
          </h3>
          <p className="mt-1 text-xs leading-5 text-muted">
            {month.fullLabel} · predicted from trained seasonal model, not a live surveillance feed.
          </p>
        </div>
        <div className="rounded-xl border border-line bg-paper/80 px-3.5 py-2 text-right">
          <p className="text-[11px] font-medium text-muted">Highest state</p>
          <p className="tabular-data mt-0.5 text-sm font-semibold text-ink">
            {top[0]?.state ?? '—'} · {formatNumber(top[0]?.cases ?? 0)}
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(200px,0.55fr)] lg:items-start">
        <div className="mx-auto w-full max-w-[340px] rounded-xl bg-paper/50 p-3">
          <svg
            viewBox={indiaMap.viewBox}
            role="img"
            aria-label={`Model-estimated dengue cases by state for ${month.fullLabel}`}
            className="h-auto w-full"
          >
            {indiaMap.locations.map((location) => {
              const canonical = canonicalState(location.name)
              const cases = casesByState.get(canonical ?? '') ?? 0
              const isSelected = canonical === selectedCanonical
              const isActive = canonical === activeState

              return (
                <path
                  key={location.id}
                  d={location.path}
                  fill={fillFor(cases, max)}
                  stroke={
                    isSelected || isActive
                      ? 'rgb(var(--warn-strong-rgb))'
                      : 'rgb(var(--surface-rgb))'
                  }
                  strokeWidth={isSelected || isActive ? 2.4 : 0.8}
                  tabIndex={0}
                  role="button"
                  aria-label={`${location.name}: ${formatNumber(cases)} model-estimated cases`}
                  className="cursor-pointer outline-none transition-[stroke-width,fill] focus-visible:stroke-[rgb(var(--warn-strong-rgb))] motion-reduce:transition-none"
                  onMouseEnter={() => setActiveState(canonical)}
                  onFocus={() => setActiveState(canonical)}
                  onClick={() => setActiveState(canonical)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      setActiveState(canonical)
                    }
                  }}
                >
                  <title>{`${location.name}: ${formatNumber(cases)} model-estimated cases`}</title>
                </path>
              )
            })}
          </svg>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-line bg-paper/70 p-4">
            <p className="text-xs font-medium text-muted">Selected state</p>
            <p className="mt-1 text-base font-semibold text-ink">{activeLabel}</p>
            <p className="tabular-data mt-0.5 text-sm font-medium text-accent">
              {formatNumber(activeCases)} model-estimated cases
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold text-muted">Top states</p>
            <ol className="mt-2.5 space-y-2">
              {top.map((item, index) => {
                const canonical = canonicalState(item.state)
                const isActive = canonical === activeState
                const pct = Math.max(8, Math.round((item.cases / max) * 100))
                return (
                  <li key={item.state}>
                    <button
                      type="button"
                      onClick={() => setActiveState(canonical)}
                      className={`w-full rounded-xl border px-3 py-2 text-left text-xs transition-colors focus:ring-2 focus:ring-accent/20 focus:outline-none motion-reduce:transition-none ${
                        isActive
                          ? 'border-accent/40 bg-accent-soft text-accent'
                          : 'border-line bg-surface text-ink hover:bg-paper'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="flex min-w-0 items-baseline gap-2">
                          <span className="tabular-data text-muted">{index + 1}.</span>
                          <span className="truncate font-medium">{item.state}</span>
                        </span>
                        <span className="tabular-data font-semibold">{formatNumber(item.cases)}</span>
                      </div>
                      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-paper">
                        <div
                          className="h-full rounded-full bg-accent"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  </li>
                )
              })}
            </ol>
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <div className="flex items-center gap-2 text-xs text-muted">
          <span>Low</span>
          <span className="flex" aria-hidden="true">
            {SCALE.map((color) => (
              <span
                key={color}
                className="h-2.5 w-6 first:rounded-l-sm last:rounded-r-sm"
                style={{ backgroundColor: color }}
              />
            ))}
          </span>
          <span>High</span>
        </div>
        {selectedState && (
          <span className="inline-flex items-center gap-1.5 text-xs text-muted">
            <span
              className="inline-block h-2.5 w-2.5 rounded-sm border-2"
              style={{ borderColor: 'rgb(var(--warn-strong-rgb))' }}
              aria-hidden="true"
            />
            Hospital state outlined
          </span>
        )}
      </div>

      <p className="mt-2.5 text-[11px] text-muted">
        {error ? error : 'Model estimate from trained seasonal model, not a surveillance feed.'} Outlines:{' '}
        <a
          href="https://mapsvg.com/maps/india"
          target="_blank"
          rel="noreferrer"
          className="underline decoration-line underline-offset-2 hover:text-ink"
        >
          MapSVG
        </a>
        , CC BY 4.0.
      </p>
    </div>
  )
}

export default IndiaDengueMap
