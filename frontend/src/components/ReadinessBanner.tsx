export type ReadinessLevel = 'ready' | 'watch' | 'setup' | 'risk'

export type ReadinessStat = {
  label: string
  value: string
  note: string
  tone?: 'default' | 'warning' | 'danger'
}

type ReadinessBannerProps = {
  level: ReadinessLevel
  title: string
  summary: string
  stats: ReadinessStat[]
}

const TONES: Record<
  ReadinessLevel,
  { stripe: string; dot: string; ink: string; soft: string; ring: string }
> = {
  ready: {
    stripe: 'bg-signal-ok',
    dot: 'bg-success-ink',
    ink: 'text-success-ink',
    soft: 'bg-success-bg',
    ring: 'ring-success-line',
  },
  watch: {
    stripe: 'bg-warn-strong',
    dot: 'bg-warn-strong',
    ink: 'text-warn-ink',
    soft: 'bg-warn-bg',
    ring: 'ring-warn-line',
  },
  setup: {
    stripe: 'bg-accent',
    dot: 'bg-accent',
    ink: 'text-accent',
    soft: 'bg-accent-soft',
    ring: 'ring-accent/25',
  },
  risk: {
    stripe: 'bg-danger-ink',
    dot: 'bg-danger-ink',
    ink: 'text-danger-ink',
    soft: 'bg-danger-bg',
    ring: 'ring-danger-line',
  },
}

function statCardAccent(tone: ReadinessStat['tone']) {
  if (tone === 'danger') return 'border-danger-line bg-danger-bg/50'
  if (tone === 'warning') return 'border-warn-line bg-warn-bg/50'
  return 'border-line bg-paper/70'
}

function valueTone(tone: ReadinessStat['tone']) {
  if (tone === 'danger') return 'text-danger-ink'
  if (tone === 'warning') return 'text-warn-ink'
  return 'text-ink'
}

function ReadinessBanner({ level, title, summary, stats }: ReadinessBannerProps) {
  const tone = TONES[level]

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-panel">
      <div className="flex">
        <div className={`w-1.5 shrink-0 ${tone.stripe}`} aria-hidden="true" />
        <div className="min-w-0 flex-1 p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${tone.soft} ${tone.ink} ${tone.ring}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} aria-hidden="true" />
                  Supply triage
                </span>
                <span className="text-xs text-muted">30-day cover benchmark</span>
              </div>
              <p
                className={`mt-2.5 font-display text-[1.85rem] font-normal leading-[1.08] sm:text-[2.25rem] ${tone.ink}`}
              >
                {title}
              </p>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">{summary}</p>
            </div>
          </div>

          <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {stats.map((stat) => (
              <div
                key={stat.label}
                className={`rounded-xl border px-4 py-3.5 ${statCardAccent(stat.tone)}`}
              >
                <dt className="record-label">{stat.label}</dt>
                <dd
                  className={`tabular-data mt-1.5 text-2xl font-semibold tracking-tight ${valueTone(stat.tone)}`}
                >
                  {stat.value}
                </dd>
                <dd className="mt-1 text-xs text-muted">{stat.note}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  )
}

export default ReadinessBanner
