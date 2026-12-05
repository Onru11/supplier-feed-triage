import type { TriageStatus } from '../domain/types'
import { STATUS_LABEL } from '../domain/triage'

const ICON: Record<TriageStatus, string> = {
  out_of_stock: '■',
  low_stock: '▲',
  stale: '?',
  healthy: '✓',
}

export function StatusBadge({ status }: { status: TriageStatus }) {
  return (
    <span className={`badge badge--${status}`}>
      <span className="badge__icon" aria-hidden="true">
        {ICON[status]}
      </span>
      {STATUS_LABEL[status]}
    </span>
  )
}
