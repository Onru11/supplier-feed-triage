import type { BackupFeed, FeedRow, TriageResult, TriageStatus } from './types'

export const STALE_AFTER_HOURS = 24
export const LOW_COVER_DAYS = 3
const HOUR_MS = 3_600_000

export const STATUS_LABEL: Record<TriageStatus, string> = {
  out_of_stock: 'Needs action · Out of stock',
  low_stock: 'Needs action · Low stock',
  stale: 'Needs verification',
  healthy: 'Healthy',
}

const RULE_TEXT = {
  1: `Rule 1: the primary feed is older than ${STALE_AFTER_HOURS} hours, so its numbers cannot be treated as current.`,
  2: 'Rule 2: the primary feed is fresh and reports zero units.',
  3: `Rule 3: the primary feed is fresh, stock is positive, and days of cover are ${LOW_COVER_DAYS} or fewer.`,
  4: 'Rule 4: none of the rules above applied.',
} as const

/** A feed is fresh when it is at most 24 hours old (exactly 24 hours counts as fresh). */
export function isFresh(ageHours: number): boolean {
  return ageHours <= STALE_AFTER_HOURS
}

/** Days of cover = quantity / (units_sold_7d / 7). Null when there were no sales. */
export function daysOfCover(quantity: number, unitsSold7d: number): number | null {
  if (unitsSold7d <= 0) return null
  return quantity / (unitsSold7d / 7)
}

export function formatCover(days: number | null): string {
  if (days === null) return 'No recent sales'
  if (days === 0) return '0 days'
  const r = days.toFixed(1)
  return `${r} ${r === '1.0' ? 'day' : 'days'}`
}

export function formatAge(hours: number): string {
  if (hours < 1) return `${Math.max(0, Math.round(hours * 60))} min ago`
  if (hours < 48) return `${Math.floor(hours)} h ago`
  return `${Math.floor(hours / 24)} days ago`
}

/** Best backup to point at: fresh with positive stock, most units first. */
function pickBackup(backups: BackupFeed[]): BackupFeed | null {
  const usable = backups.filter((b) => b.isFresh && b.quantity > 0)
  usable.sort((a, b) => b.quantity - a.quantity || a.supplier.localeCompare(b.supplier))
  return usable[0] ?? null
}

/**
 * Pure triage function. Groups feed rows by SKU and applies the demo rules in order.
 * `referenceTime` is the moment feed age is measured from.
 * Rows must already be validated (exactly one primary per SKU).
 */
export function triage(rows: FeedRow[], referenceTime: Date): TriageResult[] {
  const ref = referenceTime.getTime()
  const bySku = new Map<string, FeedRow[]>()
  for (const r of rows) {
    const list = bySku.get(r.sku) ?? []
    list.push(r)
    bySku.set(r.sku, list)
  }

  const results: TriageResult[] = []
  for (const [sku, list] of bySku) {
    const primary = list.find((r) => r.isPrimary)
    if (!primary) throw new Error(`SKU ${sku} has no primary supplier`)
    const ageHours = (ref - primary.lastSyncedMs) / HOUR_MS
    const fresh = isFresh(ageHours)
    const backups: BackupFeed[] = list
      .filter((r) => !r.isPrimary)
      .map((r) => {
        const age = (ref - r.lastSyncedMs) / HOUR_MS
        return { supplier: r.supplier, quantity: r.quantity, lastSyncedAt: r.lastSyncedAt, ageHours: age, isFresh: isFresh(age), line: r.line }
      })
      .sort((a, b) => a.supplier.localeCompare(b.supplier))
    const cover = daysOfCover(primary.quantity, primary.unitsSold7d)
    const freshBackup = pickBackup(backups)
    const base = {
      sku,
      productName: primary.productName,
      primary,
      backups,
      unitsSold7d: primary.unitsSold7d,
      primaryAgeHours: ageHours,
      primaryIsFresh: fresh,
      daysOfCover: cover,
    }
    const p = primary.supplier
    const ageText = formatAge(ageHours)

    let status: TriageStatus
    let rule: 1 | 2 | 3 | 4
    let explanation: string
    let nextAction: string
    let suggestedBackup: BackupFeed | null = null

    if (!fresh) {
      status = 'stale'
      rule = 1
      explanation =
        `${p} last updated ${ageText}. Its reported ${primary.quantity} units may no longer be accurate, ` +
        `so stock and days of cover are not shown as current.` +
        (primary.quantity === 0 ? ' The zero is unconfirmed and is not treated as a stockout.' : '')
      nextAction = `Refresh the ${p} feed or confirm stock with ${p}.`
    } else if (primary.quantity === 0) {
      status = 'out_of_stock'
      rule = 2
      if (freshBackup) {
        suggestedBackup = freshBackup
        explanation = `${p} updated ${ageText} and reports 0 units. Backup ${freshBackup.supplier} reports ${freshBackup.quantity} units in a fresh feed.`
        nextAction = `Check availability with backup ${freshBackup.supplier} (${freshBackup.quantity} units).`
      } else {
        explanation =
          `${p} updated ${ageText} and reports 0 units. ` +
          (backups.length > 0 ? 'No backup supplier has fresh, positive stock.' : 'There is no backup supplier on file.')
        nextAction = `Check replenishment with ${p} or review the listing.`
      }
    } else if (cover !== null && cover <= LOW_COVER_DAYS) {
      status = 'low_stock'
      rule = 3
      suggestedBackup = freshBackup
      explanation =
        `${p} updated ${ageText} and reports ${primary.quantity} units. ` +
        `${primary.unitsSold7d} units sold in 7 days is about ${(primary.unitsSold7d / 7).toFixed(1)} per day, ` +
        `which gives ${formatCover(cover)} of cover.`
      nextAction = freshBackup
        ? `Plan replenishment with ${p}; backup ${freshBackup.supplier} has ${freshBackup.quantity} units.`
        : `Plan replenishment with ${p}.`
    } else {
      status = 'healthy'
      rule = 4
      explanation =
        cover === null
          ? `${p} updated ${ageText} and reports ${primary.quantity} units. No units sold in the last 7 days, so days of cover cannot be estimated and low stock is not flagged.`
          : `${p} updated ${ageText} and reports ${primary.quantity} units, about ${formatCover(cover)} of cover.`
      nextAction = 'No action needed.'
    }

    results.push({
      ...base,
      status,
      group: status === 'stale' ? 'verify' : status === 'healthy' ? 'healthy' : 'action',
      label: STATUS_LABEL[status],
      rule,
      ruleText: RULE_TEXT[rule],
      explanation,
      nextAction,
      suggestedBackup,
    })
  }

  return sortResults(results)
}

const RANK: Record<TriageStatus, number> = { out_of_stock: 0, low_stock: 1, stale: 2, healthy: 3 }

/**
 * Stockouts first (higher sales first), then low stock by shortest cover,
 * then stale feeds (oldest first), then healthy rows (by SKU).
 */
export function sortResults(results: TriageResult[]): TriageResult[] {
  return [...results].sort((a, b) => {
    const r = RANK[a.status] - RANK[b.status]
    if (r !== 0) return r
    if (a.status === 'out_of_stock' && a.unitsSold7d !== b.unitsSold7d) return b.unitsSold7d - a.unitsSold7d
    if (a.status === 'low_stock') {
      const d = (a.daysOfCover ?? Infinity) - (b.daysOfCover ?? Infinity)
      if (d !== 0) return d
    }
    if (a.status === 'stale' && a.primaryAgeHours !== b.primaryAgeHours) return b.primaryAgeHours - a.primaryAgeHours
    return a.sku.localeCompare(b.sku)
  })
}

export function summarize(results: TriageResult[]) {
  return {
    action: results.filter((r) => r.group === 'action').length,
    verify: results.filter((r) => r.group === 'verify').length,
    healthy: results.filter((r) => r.group === 'healthy').length,
  }
}
