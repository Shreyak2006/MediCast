import { Link } from 'react-router-dom'

const FEATURES = [
  {
    number: '01',
    title: 'Forecast with context',
    description: 'State-aware demand signals turn historical patterns into a working stock target.',
  },
  {
    number: '02',
    title: 'Read the ledger',
    description: 'On-hand units, cover estimates, and shortfalls stay visible in one place.',
  },
  {
    number: '03',
    title: 'Keep access clear',
    description: 'Admin-approved membership makes it obvious who can change the record.',
  },
]

function LandingPage() {
  return (
    <main className="min-h-screen px-5 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto w-full max-w-6xl">
        <header className="flex items-center justify-between border-b border-line pb-5">
          <Link to="/" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-sm bg-accent font-mono text-sm font-semibold text-canvas">
              MC
            </span>
            <span className="text-lg font-semibold tracking-tight text-ink">MediCast</span>
          </Link>
          <nav className="flex items-center gap-6 text-sm">
            <Link
              to="/login"
              className="text-muted transition-colors hover:text-accent motion-reduce:transition-none"
            >
              Sign in
            </Link>
            <Link
              to="/signup"
              className="border-b border-accent pb-0.5 font-medium text-accent transition-colors hover:text-ink motion-reduce:transition-none"
            >
              Create account
            </Link>
          </nav>
        </header>

        <div className="grid items-center gap-12 py-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:py-20">
          <div>
            <p className="flex items-center gap-3 font-mono text-xs uppercase tracking-[0.18em] text-accent">
              <span className="h-px w-8 bg-accent" aria-hidden="true" />
              Hospital inventory intelligence
            </p>
            <h1 className="mt-6 max-w-2xl text-4xl font-semibold leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-6xl">
              Forecast demand.
              <br />
              <span className="text-accent">Protect supply.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-muted">
              MediCast helps hospital teams anticipate medicine demand, read stock risk early, and
              keep essential supplies ready before a shortage becomes an emergency.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link
                to="/signup"
                className="inline-flex items-center justify-center rounded-md bg-accent px-5 py-3 text-sm font-medium text-canvas transition-colors hover:bg-accent-dark motion-reduce:transition-none"
              >
                Get started
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center justify-center rounded-md border border-line bg-surface px-5 py-3 text-sm font-medium text-ink transition-colors hover:border-accent motion-reduce:transition-none"
              >
                Sign in
              </Link>
            </div>
            <p className="mt-5 font-mono text-xs text-muted">
              Built for hospital teams managing medicine inventory and planning.
            </p>
          </div>

          <div className="rounded-lg border border-line bg-surface shadow-panel">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-6 py-5">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.16em] text-accent">
                  Planning ledger
                </p>
                <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-ink">
                  Signals for action
                </h2>
              </div>
              <span className="rounded-sm bg-accent-soft px-2.5 py-1 font-mono text-xs text-accent">
                Demo preview
              </span>
            </div>

            <dl className="divide-y divide-line">
              {[
                ['Tracked medicines', '24', 'Items in inventory'],
                ['30-day cover gaps', '03', 'Below target cover'],
                ['Forecast status', 'Ready', 'Baselines reviewed'],
              ].map(([label, value, note]) => (
                <div key={label} className="flex items-center justify-between gap-4 px-6 py-4">
                  <div>
                    <dt className="record-label">{label}</dt>
                    <p className="mt-1 text-xs text-muted">{note}</p>
                  </div>
                  <dd className="tabular-data font-mono text-2xl font-medium text-ink">{value}</dd>
                </div>
              ))}
            </dl>

            <div className="border-t border-line bg-paper px-6 py-4 font-mono text-xs text-muted">
              Illustrative figures · connect your workspace to see live data
            </div>
          </div>
        </div>

        <section className="grid gap-8 border-t border-line py-8 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-line">
          {FEATURES.map((feature) => (
            <div key={feature.number} className="sm:px-6 sm:first:pl-0">
              <p className="font-mono text-xs text-accent">{feature.number}</p>
              <h3 className="mt-2 text-base font-semibold text-ink">{feature.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{feature.description}</p>
            </div>
          ))}
        </section>
      </div>
    </main>
  )
}

export default LandingPage
