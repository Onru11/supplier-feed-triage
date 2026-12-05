import type { TriageStatus } from '../domain/types'
import { STATUS_LABEL } from '../domain/triage'
import { STATUS_ICON } from './statusIcons'

export function StatusBadge({ status }: { status: TriageStatus }) {
  const Icon = STATUS_ICON[status]
  return (
    <span className={`badge badge--${status}`}>
      <Icon size={14} strokeWidth={2} aria-hidden="true" />
      {STATUS_LABEL[status]}
    </span>
  )
}
