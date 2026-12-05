/** One validated CSV row: one supplier's feed for one SKU. */
export interface FeedRow {
  /** 1-based line number in the source file (header is line 1). */
  line: number
  sku: string
  productName: string
  supplier: string
  isPrimary: boolean
  quantity: number
  /** Total units sold for the SKU in the last 7 days (not per supplier). */
  unitsSold7d: number
  /** Original ISO 8601 string, kept for display. */
  lastSyncedAt: string
  /** Parsed epoch milliseconds. */
  lastSyncedMs: number
}

export interface ValidationError {
  /** Line numbers in the file the error refers to; empty for file-level errors. */
  lines: number[]
  message: string
}

export type ParseResult =
  | { ok: true; rows: FeedRow[] }
  | { ok: false; errors: ValidationError[] }

export type TriageStatus = 'out_of_stock' | 'low_stock' | 'stale' | 'healthy'
export type TriageGroup = 'action' | 'verify' | 'healthy'

export interface BackupFeed {
  supplier: string
  quantity: number
  lastSyncedAt: string
  ageHours: number
  isFresh: boolean
  line: number
}

export interface TriageResult {
  sku: string
  productName: string
  primary: FeedRow
  backups: BackupFeed[]
  unitsSold7d: number
  primaryAgeHours: number
  primaryIsFresh: boolean
  /** Unrounded days of cover, or null when there were no sales in 7 days. */
  daysOfCover: number | null
  status: TriageStatus
  group: TriageGroup
  /** Short label such as "Needs action · Low stock". */
  label: string
  /** Which rule (1–4) decided the status. */
  rule: 1 | 2 | 3 | 4
  /** Plain-language statement of the rule that fired. */
  ruleText: string
  /** Why this row got this status, using its actual inputs. */
  explanation: string
  /** Short next step for the table. */
  nextAction: string
  /** The backup the operator could check, if any. Never applied automatically. */
  suggestedBackup: BackupFeed | null
}
