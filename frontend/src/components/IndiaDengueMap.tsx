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

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-muted">Model estimate</p>
          <h3 className="mt-1 text-base font-semibold text-ink">Dengue signal across India</h3>
          <p className="mt-1 text-xs text-muted">
            {month.fullLabel} · predicted from trained seasonal model, not a surveillance feed.
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted">Highest</p>
          <p className="tabular-data mt-1 text-sm font-medium text-ink">
            {top[0]?.state ?? '—'} · {formatNumber(top[0]?.cases ?? 0)}
          </p>
        </div>
      </div>

      <div className="mt-3 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(150px,0.45fr)] sm:items-start">
        <div className="mx-auto w-full max-w-[340px]">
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

        <div>
          <p className="text-xs font-medium text-muted">Top states</p>
          <ol className="mt-2 space-y-1.5">
            {top.map((item, index) => {
              const canonical = canonicalState(item.state)
              const isActive = canonical === activeState
              return (
                <li key={item.state}>
                  <button
                    type="button"
                    onClick={() => setActiveState(canonical)}
                    className={`flex w-full items-baseline justify-between gap-2 rounded px-1.5 py-1 text-left text-xs transition-colors focus:ring-2 focus:ring-accent/20 focus:outline-none motion-reduce:transition-none ${
                      isActive
                        ? 'bg-accent-soft text-accent'
                        : 'text-ink hover:bg-canvas'
                    }`}
                  >
                    <span className="flex min-w-0 items-baseline gap-1.5">
                      <span className="tabular-data w-3 text-muted">{index + 1}</span>
                      <span className="truncate">{item.state}</span>
                    </span>
                    <span className="tabular-data font-medium">{formatNumber(item.cases)}</span>
                  </button>
                </li>
              )
            })}
          </ol>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <div className="flex items-center gap-2 text-xs text-muted">
          <span>Low</span>
          <span className="flex" aria-hidden="true">
            {SCALE.map((color) => (
              <span
                key={color}
                className="h-2.5 w-5 first:rounded-l-sm last:rounded-r-sm"
                style={{ backgroundColor: color }}
              />
            ))}
          </span>
          <span>High</span>
        </div>
        <p className="tabular-data text-xs text-ink">
          {top.find((item) => canonicalState(item.state) === activeState)?.state ?? selectedState ?? '—'}: {formatNumber(activeCases)} model-estimated cases
        </p>
      </div>

      <p className="mt-2 text-[11px] text-muted">
        {error ? error : 'Model estimate from trained seasonal model, not a surveillance feed.'} Outlines:{' '}
        <a
          href="https://mapsvg.com/maps/india"
          target="_blank"
          rel="noreferrer"
          className="underline decoration-slate-300 underline-offset-2 hover:text-ink"
        >
          MapSVG
        </a>
        , CC BY 4.0.
      </p>
    </div>
  )
}

export default IndiaDengueMap
