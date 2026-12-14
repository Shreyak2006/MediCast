import { Link } from 'react-router-dom'
import { BrandMark } from '../components/ui'

const PILLARS = [
  {
    title: 'State-aware disease forecasts',
    description:
      'Seasonal Dengue and Cholera models estimate expected cases for your hospital state and planning horizon before surges peak.',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-5 w-5" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 14.5 7 9l3.2 3.2L17 5" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M13.4 5H17v3.6" />
      </svg>
    ),
  },
  {
    title: 'Per-case medicine math',
    description:
      'Link physical stock items to one or more diseases using provisional or hospital-verified units per case and normal-use baselines.',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-5 w-5" aria-hidden="true">
        <rect x="3" y="3" width="14" height="14" rx="3" />
        <path strokeLinecap="round" d="M6.5 7.5h7M6.5 12.5h7M10 5.5v9" />
      </svg>
    ),
  },
  {
    title: '30-day cover triage',
    description:
      'See which supplies hold 30+ days of cover, which need restocking soon, and which items could run out within 14 days.',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-5 w-5" aria-hidden="true">
        <circle cx="10" cy="10" r="7" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 5.8V10l2.8 1.8" />
      </svg>
    ),
  },
]

const PREVIEW_ROWS = [
  {
    medicine: 'Paracetamol 500 mg',
    unit: 'tablets',
    diseases: 'Dengue',
    cover: '8d cover',
    tone: 'bg-danger-bg text-danger-ink ring-danger-line',
    dot: 'bg-danger-ink',
    gap: '+1,400',
  },
  {
    medicine: 'ORS sachets',
    unit: 'litres',
    diseases: 'Cholera · Dengue',
    cover: '19d cover',
    tone: 'bg-warn-bg text-warn-ink ring-warn-line',
    dot: 'bg-warn-strong',
    gap: '+320',
  },
  {
    medicine: "Ringer's lactate",
    unit: 'litres',
    diseases: 'Cholera',
    cover: '38d cover',
    tone: 'bg-success-bg text-success-ink ring-success-line',
    dot: 'bg-signal-ok',
    gap: 'Covered',
  },
]

function LandingPage() {
  return (
    <div className="relative min-h-screen overflow-hidden text-ink">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[36rem] bg-[radial-gradient(62rem_30rem_at_80%_-12%,rgb(19_122_69_/_0.16),transparent_62%)]"
      />

      <div className="relative mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 sm:py-8">
        <header className="flex items-center justify-between border-b border-line/80 pb-5">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandMark size="md" />
            <span className="flex flex-col leading-tight">
              <span className="text-lg font-bold tracking-tight text-ink">MediCast</span>
              <span className="text-[10px] font-semibold tracking-wide text-muted">
                Hospital supply forecasting
              </span>
            </span>
          </Link>
          <nav aria-label="Public" className="flex shrink-0 items-center gap-2 sm:gap-4">
            <Link
              to="/login"
              className="whitespace-nowrap rounded-xl px-2.5 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-accent-soft hover:text-accent-dark sm:px-3.5 sm:py-2 motion-reduce:transition-none"
            >
              Sign in
            </Link>
            <Link to="/signup" className="btn-primary whitespace-nowrap px-3 py-1.5 text-sm sm:px-4 sm:py-2.5">
              Create account
            </Link>
          </nav>
        </header>

        <main className="py-12 lg:py-20">
          <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-accent/15 bg-accent-soft px-3 py-1 text-xs font-semibold text-accent-dark">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                Hospital medicine supply planning
              </p>

              <h1 className="display-tight mt-6 max-w-2xl font-display text-[2.9rem] font-normal leading-[1.02] text-ink sm:text-6xl lg:text-[4.3rem]">
                Forecast seasonal demand before wards{' '}
                <em className="italic text-accent-dark">run short.</em>
              </h1>

              <p className="mt-5 max-w-xl text-base leading-7 text-muted">
                MediCast connects state-level Dengue and Cholera forecasts with your hospital
                stock ledger so pharmacy teams can spot 14-day runout risks early and plan
                restocks with clarity.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <Link to="/signup" className="btn-primary w-full px-5 py-3 sm:w-auto">
                  Set up hospital workspace
                </Link>
                <Link to="/login" className="btn-secondary w-full px-5 py-3 sm:w-auto">
                  Sign in to workspace
                </Link>
              </div>

              <div className="mt-10 grid grid-cols-3 gap-4 border-t border-line pt-6">
                <div>
                  <p className="tabular-data text-lg font-semibold text-ink">30 days</p>
                  <p className="mt-0.5 text-xs text-muted">Target cover benchmark</p>
                </div>
                <div className="border-l border-line pl-4">
                  <p className="tabular-data text-lg font-semibold text-ink">15–365d</p>
                  <p className="mt-0.5 text-xs text-muted">Planning horizons</p>
                </div>
                <div className="border-l border-line pl-4">
                  <p className="tabular-data text-lg font-semibold text-ink">Per item</p>
                  <p className="mt-0.5 text-xs text-muted">Never sums mixed units</p>
                </div>
              </div>
            </div>

            <div className="relative">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-4 rounded-[2.25rem] bg-gradient-to-br from-accent/12 via-transparent to-transparent blur-2xl"
              />
              <div className="relative overflow-hidden rounded-2xl border border-line bg-surface shadow-elevated">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-accent to-accent-dark px-6 py-4 text-white">
                  <div>
                    <p className="text-[11px] font-semibold text-white/70">Supply triage preview</p>
                    <h2 className="mt-0.5 text-base font-semibold">30-day stock readiness</h2>
                  </div>
                  <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-medium ring-1 ring-white/20">
                    Illustrative sample
                  </span>
                </div>

                <div className="grid grid-cols-3 divide-x divide-line border-b border-line bg-paper/70">
                  <div className="flex flex-col justify-between px-3.5 py-3 sm:px-5 sm:py-3.5">
                    <p className="text-[11px] text-muted sm:text-xs">Forecast cases</p>
                    <p className="tabular-data mt-1 text-lg font-semibold text-ink sm:text-xl">184.5</p>
                  </div>
                  <div className="flex flex-col justify-between px-3.5 py-3 sm:px-5 sm:py-3.5">
                    <p className="text-[11px] text-muted sm:text-xs">Short items</p>
                    <p className="tabular-data mt-1 text-lg font-semibold text-warn-ink sm:text-xl">2</p>
                  </div>
                  <div className="flex flex-col justify-between px-3.5 py-3 sm:px-5 sm:py-3.5">
                    <p className="text-[11px] text-muted sm:text-xs">Runout risk</p>
                    <p className="tabular-data mt-1 text-lg font-semibold text-danger-ink sm:text-xl">1</p>
                  </div>
                </div>

                <ul className="divide-y divide-line px-5 sm:px-6">
                  {PREVIEW_ROWS.map((row) => (
                    <li
                      key={row.medicine}
                      className="flex flex-col gap-2.5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink">{row.medicine}</p>
                        <p className="mt-0.5 text-xs text-muted">
                          {row.diseases} · {row.unit}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${row.tone}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${row.dot}`} aria-hidden="true" />
                          {row.cover}
                        </span>
                        <span className="tabular-data w-16 text-right text-xs font-semibold text-ink">
                          {row.gap}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="border-t border-line bg-paper/70 px-6 py-3.5 text-xs text-muted">
                  Illustrative values only. Connect your hospital workspace to calculate live plans from your inventory.
                </div>
              </div>
            </div>
          </div>

          <section aria-label="How MediCast works" className="mt-16 border-t border-line pt-12">
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.15em] text-accent-dark">
                  <span className="h-px w-6 bg-accent/70" aria-hidden="true" />
                  Inside the workspace
                </p>
                <h2 className="display-tight mt-2 font-display text-[2.1rem] font-normal leading-[1.1] text-ink">
                  Built around your stock ledger.
                </h2>
              </div>
              <p className="max-w-sm text-sm leading-6 text-muted">
                Forecasts only matter when they connect to what is already on the shelf.
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-3">
              {PILLARS.map((pillar, index) => (
                <div
                  key={pillar.title}
                  className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-6 shadow-panel transition-colors hover:border-accent/30 motion-reduce:transition-none"
                >
                  <span
                    className="absolute right-5 top-5 font-mono text-[11px] font-medium text-muted/60"
                    aria-hidden="true"
                  >
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span
                    className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-dark ring-1 ring-inset ring-accent/10"
                    aria-hidden="true"
                  >
                    {pillar.icon}
                  </span>
                  <h3 className="mt-4 font-display text-xl font-normal leading-snug text-ink">
                    {pillar.title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-muted">{pillar.description}</p>
                </div>
              ))}
            </div>
          </section>

          <footer className="mt-16 flex flex-col gap-3 border-t border-line pt-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              MediCast · hospital supply forecasting
            </p>
            <p>Forecasts are planning estimates, not clinical guidance.</p>
          </footer>
        </main>
      </div>
    </div>
  )
}

export default LandingPage
