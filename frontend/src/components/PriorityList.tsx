import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export type PriorityItem = {
  key: string
  title: string
  subtitle: string
  meta?: string
  unit?: string
  metaTone?: 'default' | 'warning'
  badge?: ReactNode
}

type PriorityListProps = {
  items: PriorityItem[]
  emptyTitle: string
  emptyBody: string
  linkTo?: string
}

function PriorityList({
  items,
  emptyTitle,
  emptyBody,
  linkTo = '/inventory',
}: PriorityListProps) {
  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-paper/70 px-4 py-7 text-center">
        <p className="text-sm font-medium text-ink">{emptyTitle}</p>
        <p className="mt-1 text-xs text-muted">{emptyBody}</p>
      </div>
    )
  }

  return (
    <ul className="divide-y divide-line">
      {items.map((item) => (
        <li
          key={item.key}
          className="flex items-start justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
        >
          <div className="min-w-0">
            <Link
              to={linkTo}
              className="rounded text-sm font-semibold text-ink transition-colors hover:text-accent focus:ring-2 focus:ring-accent/20 focus:outline-none motion-reduce:transition-none"
            >
              {item.title}
            </Link>
            <p className="mt-1 text-xs leading-5 text-muted">{item.subtitle}</p>
          </div>

          <div className="flex min-w-0 max-w-[52%] shrink-0 flex-col items-end gap-1.5">
            {item.meta && (
              <p
                className={`tabular-data text-sm font-semibold ${
                  item.metaTone === 'warning' ? 'text-warn-ink' : 'text-ink'
                }`}
              >
                {item.meta}
                {item.unit && (
                  <span className="ml-1 text-[11px] font-normal text-muted">{item.unit}</span>
                )}
              </p>
            )}
            {item.badge}
          </div>
        </li>
      ))}
    </ul>
  )
}

export default PriorityList
