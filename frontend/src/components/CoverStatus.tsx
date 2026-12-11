import type { CoverInfo, CoverLevel } from '../lib/cover'
import { TARGET_DAYS } from '../lib/cover'
import { formatNumber } from '../lib/format'

type CoverStatusProps = {
  info: CoverInfo
  compact?: boolean
  showDetail?: boolean
  showBar?: boolean
  label?: 'status' | 'days'
}

const TONES: Record<CoverLevel, { pill: string; dot: string; bar: string }> = {
  good: {
    pill: 'bg-success-bg text-success-ink ring-success-line',
    dot: 'bg-success-ink',
    bar: 'bg-signal-ok',
  },
  watch: {
    pill: 'bg-warn-bg text-warn-ink ring-warn-line',
    dot: 'bg-warn-strong',
    bar: 'bg-warn-strong',
  },
  critical: {
    pill: 'bg-danger-bg text-danger-ink ring-danger-line',
    dot: 'bg-danger-ink',
    bar: 'bg-danger-ink',
  },
  unknown: {
    pill: 'bg-paper text-muted ring-line',
    dot: 'bg-muted',
    bar: 'bg-line',
  },
}

function CoverStatus({
  info,
  compact = false,
  showDetail = true,
  showBar = false,
  label = 'status',
}: CoverStatusProps) {
  const tone = TONES[info.level]
  const detail =
    info.level === 'unknown' ? (info.reason ?? 'Set a per-case rate') : info.detail
  const pillText =
    label === 'days'
      ? info.days === null
        ? 'No cover data'
        : `${formatNumber(info.days)}d cover`
      : info.title

  const fillPct =
    info.days === null ? 0 : Math.max(4, Math.min(100, Math.round((info.days / TARGET_DAYS) * 100)))

  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5">
      <span
        className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${tone.pill}`}
      >
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
        <span className="truncate">{pillText}</span>
      </span>

      {showBar && info.days !== null && (
        <div
          className="h-1.5 w-28 overflow-hidden rounded-full bg-paper"
          aria-hidden="true"
        >
          <div
            className={`h-full rounded-full ${tone.bar}`}
            style={{ width: `${fillPct}%` }}
          />
        </div>
      )}

      {showDetail && (
        <span className={`tabular-data text-muted ${compact ? 'text-[11px]' : 'text-xs'}`}>
          {detail}
        </span>
      )}
    </div>
  )
}

export default CoverStatus
