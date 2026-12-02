import type { CoverInfo, CoverLevel } from '../lib/cover'
import { formatNumber } from '../lib/format'

type CoverStatusProps = {
  info: CoverInfo
  compact?: boolean
  showDetail?: boolean
  label?: 'status' | 'days'
}

const TONES: Record<CoverLevel, string> = {
  good: 'bg-success-bg text-success-ink ring-success-line',
  watch: 'bg-warn-bg text-signal-low ring-signal-low/30',
  critical: 'bg-danger-bg text-danger-ink ring-danger-line',
  unknown: 'bg-paper text-ink ring-line',
}

function CoverStatus({
  info,
  compact = false,
  showDetail = true,
  label = 'status',
}: CoverStatusProps) {
  const detail =
    info.level === 'unknown' ? info.reason ?? 'Set a per-case rate' : info.detail
  const pillText =
    label === 'days'
      ? info.days === null
        ? 'No cover data'
        : `${formatNumber(info.days)}d cover`
      : info.title

  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <span
        className={`inline-flex max-w-full rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${TONES[info.level]}`}
      >
        <span className="truncate">{pillText}</span>
      </span>
      {showDetail && (
        <span className={`tabular-data text-muted ${compact ? 'text-[11px]' : 'text-xs'}`}>
          {detail}
        </span>
      )}
    </div>
  )
}

export default CoverStatus
