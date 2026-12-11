import { Link } from 'react-router-dom'
import { BrandMark } from '../components/ui'

const PILLARS = [
  {
    title: 'State-aware disease forecasts',
    description:
      'Seasonal Dengue and Cholera models estimate expected cases for your hospital state and planning horizon before surges peak.',
  },
  {
    title: 'Per-case medicine math',
    description:
      'Link physical stock items to one or more diseases using provisional or hospital-verified units per case and normal-use baselines.',
  },
  {
    title: '30-day cover triage',
    description:
      'See which supplies hold 30+ days of cover, which need restocking soon, and which items could run out within 14 days.',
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
    <div className="min-h-screen bg-canvas text-ink">
      <div className="mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 sm:py-8">
        <header className="flex items-center justify-between border-b border-line pb-5">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandMark size="md" />
            <span className="text-lg font-semibold tracking-tight text-ink">MediCast</span>
          </Link>
          <nav aria-label="Public" className="flex shrink-0 items-center gap-2 sm:gap-4">
            <Link
              to="/login"
              className="whitespace-nowrap rounded-xl px-2.5 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-ink sm:px-3.5 sm:py-2 motion-reduce:transition-none"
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
              <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-semibold text-accent shadow-xs">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                Hospital medicine supply planning
              </p>

              <h1 className="mt-6 max-w-2xl text-4xl font-semibold leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-[3.4rem]">
                Forecast seasonal demand before wards run short.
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
                <div>
                  <p className="tabular-data text-lg font-semibold text-ink">15–365d</p>
                  <p className="mt-0.5 text-xs text-muted">Planning horizons</p>
                </div>
                <div>
                  <p className="tabular-data text-lg font-semibold text-ink">Per item</p>
                  <p className="mt-0.5 text-xs text-muted">Never sums mixed units</p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-line bg-surface shadow-elevated">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4">
                <div>
                  <p className="text-xs font-semibold text-accent">Supply triage preview</p>
                  <h2 className="mt-0.5 text-base font-semibold text-ink">
                    30-day stock readiness
                  </h2>
                </div>
                <span className="rounded-full bg-paper px-2.5 py-1 text-xs font-medium text-muted ring-1 ring-line">
                  Illustrative sample
                </span>
              </div>

              <div className="grid grid-cols-3 divide-x divide-line border-b border-line bg-paper/60">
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

              <div className="border-t border-line bg-paper/60 px-6 py-3.5 text-xs text-muted">
                Illustrative values only. Connect your hospital workspace to calculate live plans from your inventory.
              </div>
            </div>
          </div>

          <section
            aria-label="How MediCast works"
            className="mt-16 grid gap-5 border-t border-line pt-12 md:grid-cols-3"
          >
            {PILLARS.map((pillar) => (
              <div
                key={pillar.title}
                className="rounded-2xl border border-line bg-surface p-6 shadow-panel"
              >
                <h2 className="text-base font-semibold text-ink">{pillar.title}</h2>
                <p className="mt-2 text-sm leading-6 text-muted">{pillar.description}</p>
              </div>
            ))}
          </section>
        </main>
      </div>
    </div>
  )
}

export default LandingPage
