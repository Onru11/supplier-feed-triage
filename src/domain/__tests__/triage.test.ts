import { describe, expect, it } from 'vitest'
import { daysOfCover, formatCover, sortResults, summarize, triage } from '../triage'
import type { FeedRow } from '../types'

const REF = new Date('2026-12-01T14:00:00Z')
const H = 3_600_000
let line = 2

function row(p: Partial<FeedRow> & { hoursAgo?: number }): FeedRow {
  const { hoursAgo = 1, ...rest } = p
  const ms = REF.getTime() - hoursAgo * H
  return {
    line: line++,
    sku: 'SKU-1',
    productName: 'Test product',
    supplier: 'Primary Co',
    isPrimary: true,
    quantity: 10,
    unitsSold7d: 7,
    lastSyncedAt: new Date(ms).toISOString(),
    lastSyncedMs: ms,
    ...rest,
  }
}

const one = (rows: FeedRow[]) => {
  const r = triage(rows, REF)
  expect(r).toHaveLength(1)
  return r[0]
}

describe('stale zero vs fresh zero', () => {
  it('treats a zero from a feed older than 24 hours as needs verification, not a stockout', () => {
    const r = one([row({ quantity: 0, hoursAgo: 30 })])
    expect(r.status).toBe('stale')
    expect(r.label).toBe('Needs verification')
    expect(r.rule).toBe(1)
    expect(r.nextAction).toMatch(/Refresh the Primary Co feed or confirm stock/)
    expect(r.explanation).toMatch(/not treated as a stockout/)
    expect(r.label).not.toMatch(/Out of stock/)
  })

  it('treats a zero from a fresh feed as a confirmed out of stock', () => {
    const r = one([row({ quantity: 0, hoursAgo: 2 })])
    expect(r.status).toBe('out_of_stock')
    expect(r.label).toBe('Needs action · Out of stock')
    expect(r.rule).toBe(2)
    expect(formatCover(r.daysOfCover)).toBe('0 days')
  })

  it('flags a stale feed with positive stock for verification too', () => {
    expect(one([row({ quantity: 500, hoursAgo: 26 })]).status).toBe('stale')
  })
})

describe('24-hour freshness boundary', () => {
  it('treats exactly 24 hours as fresh', () => {
    const r = one([row({ quantity: 0, hoursAgo: 24 })])
    expect(r.primaryIsFresh).toBe(true)
    expect(r.status).toBe('out_of_stock')
  })

  it('treats one second past 24 hours as stale', () => {
    const ms = REF.getTime() - 24 * H - 1000
    const r = one([row({ quantity: 0, lastSyncedMs: ms })])
    expect(r.primaryIsFresh).toBe(false)
    expect(r.status).toBe('stale')
  })
})

describe('days of cover', () => {
  it('computes quantity / (units_sold_7d / 7)', () => {
    expect(daysOfCover(6, 21)).toBe(2)
  })

  it('flags exactly 3.0 days of cover as low stock', () => {
    const r = one([row({ quantity: 3, unitsSold7d: 7 })])
    expect(r.daysOfCover).toBe(3)
    expect(r.status).toBe('low_stock')
    expect(r.label).toBe('Needs action · Low stock')
  })

  it('uses the unrounded value: 3.04 days displays as 3.0 but is healthy', () => {
    // 13 / (30 / 7) = 3.0333...
    const r = one([row({ quantity: 13, unitsSold7d: 30 })])
    expect(r.daysOfCover).toBeGreaterThan(3)
    expect(formatCover(r.daysOfCover)).toBe('3.0 days')
    expect(r.status).toBe('healthy')
  })

  it('handles the seeded low-stock case: 6 units, 21 sold, 2 days', () => {
    const r = one([row({ quantity: 6, unitsSold7d: 21 })])
    expect(r.status).toBe('low_stock')
    expect(formatCover(r.daysOfCover)).toBe('2.0 days')
  })
})

describe('zero sales', () => {
  it('shows "No recent sales" and does not flag low stock', () => {
    const r = one([row({ quantity: 1, unitsSold7d: 0 })])
    expect(r.daysOfCover).toBeNull()
    expect(formatCover(r.daysOfCover)).toBe('No recent sales')
    expect(r.status).toBe('healthy')
  })

  it('still reports a fresh zero with zero sales as out of stock', () => {
    expect(one([row({ quantity: 0, unitsSold7d: 0 })]).status).toBe('out_of_stock')
  })
})

describe('backup suppliers', () => {
  it('suggests a fresh backup with positive stock for a stockout', () => {
    const r = one([row({ quantity: 0 }), row({ supplier: 'Backup Co', isPrimary: false, quantity: 15, hoursAgo: 3 })])
    expect(r.suggestedBackup?.supplier).toBe('Backup Co')
    expect(r.nextAction).toMatch(/Check availability with backup Backup Co \(15 units\)/)
  })

  it('does not suggest a stale backup, even with stock', () => {
    const r = one([row({ quantity: 0 }), row({ supplier: 'Backup Co', isPrimary: false, quantity: 15, hoursAgo: 25 })])
    expect(r.suggestedBackup).toBeNull()
    expect(r.backups[0].isFresh).toBe(false)
    expect(r.nextAction).toMatch(/Check replenishment with Primary Co or review the listing/)
  })

  it('does not suggest a fresh backup with zero stock', () => {
    const r = one([row({ quantity: 0 }), row({ supplier: 'Backup Co', isPrimary: false, quantity: 0 })])
    expect(r.suggestedBackup).toBeNull()
  })

  it('never changes the primary supplier', () => {
    const r = one([row({ quantity: 0 }), row({ supplier: 'Backup Co', isPrimary: false, quantity: 99 })])
    expect(r.primary.supplier).toBe('Primary Co')
  })

  it('evaluates the primary feed, not backups, for freshness', () => {
    const r = one([row({ quantity: 0, hoursAgo: 30 }), row({ supplier: 'Backup Co', isPrimary: false, quantity: 20, hoursAgo: 1 })])
    expect(r.status).toBe('stale')
  })
})

describe('sorting and summary', () => {
  it('orders stockouts, then low stock by shortest cover, then stale, then healthy', () => {
    const rows = [
      row({ sku: 'HEALTHY', quantity: 100 }),
      row({ sku: 'STALE', quantity: 0, hoursAgo: 40 }),
      row({ sku: 'LOW-2.8', quantity: 4, unitsSold7d: 10 }),
      row({ sku: 'OOS', quantity: 0 }),
      row({ sku: 'LOW-1', quantity: 1, unitsSold7d: 7 }),
    ]
    const result = triage(rows, REF)
    expect(result.map((r) => r.sku)).toEqual(['OOS', 'LOW-1', 'LOW-2.8', 'STALE', 'HEALTHY'])
    expect(summarize(result)).toEqual({ action: 3, verify: 1, healthy: 1 })
    expect(sortResults([...result].reverse()).map((r) => r.sku)).toEqual(result.map((r) => r.sku))
  })
})
