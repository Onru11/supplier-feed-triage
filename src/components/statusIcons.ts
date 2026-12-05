import { CircleCheck, Clock, PackageX, TrendingDown, type LucideIcon } from 'lucide-react'
import type { TriageStatus } from '../domain/types'

export const STATUS_ICON: Record<TriageStatus, LucideIcon> = {
  out_of_stock: PackageX,
  low_stock: TrendingDown,
  stale: Clock,
  healthy: CircleCheck,
}
