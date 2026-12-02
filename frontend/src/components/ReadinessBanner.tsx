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
  { stripe: string; dot: string; ink: string; soft: string }
> = {
  ready: {
    stripe: 'bg-success-ink',
    dot: 'bg-success-ink',
    ink: 'text-success-ink',
    soft: 'bg-success-bg',
  },
  watch: {
    stripe: 'bg-signal-low',
    dot: 'bg-signal-low',
    ink: 'text-signal-low',
    soft: 'bg-warn-bg',
  },
  setup: {
    stripe: 'bg-accent',
    dot: 'bg-accent',
    ink: 'text-accent',
    soft: 'bg-accent-soft',
  },
  risk: {
    stripe: 'bg-danger-ink',
    dot: 'bg-danger-ink',
    ink: 'text-danger-ink',
    soft: 'bg-danger-bg',
  },
}

function valueTone(tone: ReadinessStat['tone']) {
  if (tone === 'danger') return 'text-danger-ink'
  if (tone === 'warning') return 'text-signal-low'
  return 'text-ink'
}

function ReadinessBanner({ level, title, summary, stats }: ReadinessBannerProps) {
  const tone = TONES[level]

  return (
    <section className="overflow-hidden rounded-md border border-line bg-surface shadow-panel">
      <div className="flex">
        <div className={`w-1.5 shrink-0 ${tone.stripe}`} aria-hidden="true" />
        <div className="min-w-0 flex-1 px-5 py-5 sm:px-6">
          <span
            className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-medium ${tone.soft} ${tone.ink}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} aria-hidden="true" />
            Supply readiness
          </span>

          <p className={`mt-3 text-2xl font-semibold tracking-tight ${tone.ink}`}>
            {title}
          </p>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">{summary}</p>

          <dl className="mt-5 grid grid-cols-2 gap-y-5 border-t border-line pt-4 sm:grid-cols-4 sm:divide-x sm:divide-line">
            {stats.map((stat) => (
              <div key={stat.label} className="sm:px-4 sm:first:pl-0 sm:last:pr-0">
                <dt className="record-label">{stat.label}</dt>
                <dd
                  className={`tabular-data mt-1.5 text-2xl font-semibold tracking-tight ${valueTone(stat.tone)}`}
                >
                  {stat.value}
                </dd>
                <dd className="mt-0.5 text-xs text-muted">{stat.note}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  )
}

export default ReadinessBanner
