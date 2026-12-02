import type { CoverInfo, CoverLevel } from '../lib/cover'

type CoverStatusProps = {
  info: CoverInfo
  compact?: boolean
}

const TONES: Record<CoverLevel, string> = {
  good: 'bg-success-bg text-success-ink ring-success-line',
  watch: 'bg-warn-bg text-signal-low ring-signal-low/30',
  critical: 'bg-danger-bg text-danger-ink ring-danger-line',
  unknown: 'bg-paper text-ink ring-line',
}

function CoverStatus({ info, compact = false }: CoverStatusProps) {
  const detail =
    info.level === 'unknown' ? info.reason ?? 'Add yearly sales to estimate' : info.detail

  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <span
        className={`inline-flex max-w-full rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${TONES[info.level]}`}
      >
        <span className="truncate">{info.title}</span>
      </span>
      <span className={`tabular-data text-muted ${compact ? 'text-[11px]' : 'text-xs'}`}>
        {detail}
      </span>
    </div>
  )
}

export default CoverStatus
