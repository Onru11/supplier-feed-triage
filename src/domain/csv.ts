import Papa from 'papaparse'
import type { FeedRow, ParseResult, ValidationError } from './types'

export const REQUIRED_COLUMNS = [
  'sku',
  'product_name',
  'supplier',
  'is_primary',
  'quantity',
  'units_sold_7d',
  'last_synced_at',
] as const

export const MAX_FILE_BYTES = 1_000_000
export const MAX_DATA_ROWS = 5_000

// ISO 8601 date-time with an explicit timezone (Z or ±hh:mm / ±hhmm).
const ISO_WITH_TZ =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})$/

const TRUE_VALUES = new Set(['true', 'yes', 'y', '1'])
const FALSE_VALUES = new Set(['false', 'no', 'n', '0'])

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** Parses an ISO 8601 timestamp that must include a timezone. Returns epoch ms or null. */
export function parseIsoWithTimezone(value: string): number | null {
  const m = ISO_WITH_TZ.exec(value)
  if (!m) return null
  const [, y, mo, d, h, mi, s, tz] = m
  const year = Number(y)
  const month = Number(mo)
  const day = Number(d)
  if (month < 1 || month > 12) return null
  if (day < 1 || day > daysInMonth(year, month)) return null
  if (Number(h) > 23 || Number(mi) > 59 || (s !== undefined && Number(s) > 59)) return null
  if (tz !== 'Z') {
    const digits = tz.replace(':', '')
    if (Number(digits.slice(1, 3)) > 23 || Number(digits.slice(3, 5)) > 59) return null
  }
  const ms = Date.parse(value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'))
  return Number.isNaN(ms) ? null : ms
}

function parseCount(raw: string, column: string, line: number, errors: ValidationError[]): number | null {
  if (raw === '') {
    errors.push({ lines: [line], message: `Row ${line}: ${column} is required.` })
    return null
  }
  if (/^-\s*\d+(\.\d+)?$/.test(raw)) {
    errors.push({ lines: [line], message: `Row ${line}: ${column} cannot be negative (got "${raw}").` })
    return null
  }
  if (!/^\d+$/.test(raw)) {
    errors.push({ lines: [line], message: `Row ${line}: ${column} must be a whole number (got "${raw}").` })
    return null
  }
  const n = Number(raw)
  if (!Number.isSafeInteger(n)) {
    errors.push({ lines: [line], message: `Row ${line}: ${column} is too large (got "${raw}").` })
    return null
  }
  return n
}

interface RawRecord {
  line: number
  fields: string[]
}

/** Splits CSV text into records, keeping the real starting line of each record. */
function readRecords(text: string): { records: RawRecord[]; errors: ValidationError[] } {
  const normalized = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n')
  const records: RawRecord[] = []
  const errors: ValidationError[] = []
  let start = 0
  Papa.parse<string[]>(normalized, {
    delimiter: ',',
    newline: '\n',
    step: (result) => {
      const line = 1 + countNewlines(normalized, start)
      start = result.meta.cursor + 1
      for (const e of result.errors) {
        errors.push({ lines: [line], message: `Row ${line}: could not read this row (${e.message}).` })
      }
      const fields = result.data
      const isBlank = fields.length === 1 && fields[0].trim() === ''
      if (!isBlank) records.push({ line, fields })
    },
  })
  return { records, errors }
}

function countNewlines(text: string, end: number): number {
  let n = 0
  for (let i = 0; i < end && i < text.length; i++) if (text.charCodeAt(i) === 10) n++
  return n
}

/**
 * Parses and validates a supplier feed CSV.
 * `now` is used to reject timestamps in the future.
 * Returns every validation error found, or the validated rows.
 */
export function parseFeedCsv(text: string, now: Date): ParseResult {
  if (text.length > MAX_FILE_BYTES) {
    return { ok: false, errors: [{ lines: [], message: 'File is larger than 1 MB. Please upload a smaller file.' }] }
  }
  const { records, errors } = readRecords(text)
  if (records.length === 0) {
    return { ok: false, errors: [{ lines: [], message: 'File is empty. Expected a header row and at least one data row.' }] }
  }
  if (errors.length > 0) return { ok: false, errors }

  const [header, ...data] = records
  const columns = header.fields.map((c) => c.trim().toLowerCase())
  const missing = REQUIRED_COLUMNS.filter((c) => !columns.includes(c))
  if (missing.length > 0) {
    return {
      ok: false,
      errors: [
        {
          lines: [header.line],
          message: `Missing required column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. Expected header: ${REQUIRED_COLUMNS.join(', ')}.`,
        },
      ],
    }
  }
  const dupCols = columns.filter((c, i) => (REQUIRED_COLUMNS as readonly string[]).includes(c) && columns.indexOf(c) !== i)
  if (dupCols.length > 0) {
    return { ok: false, errors: [{ lines: [header.line], message: `Column listed more than once: ${[...new Set(dupCols)].join(', ')}.` }] }
  }
  if (data.length === 0) {
    return { ok: false, errors: [{ lines: [], message: 'File has a header but no data rows.' }] }
  }
  if (data.length > MAX_DATA_ROWS) {
    return { ok: false, errors: [{ lines: [], message: `File has ${data.length} data rows; the demo accepts up to ${MAX_DATA_ROWS}.` }] }
  }

  const idx = Object.fromEntries(REQUIRED_COLUMNS.map((c) => [c, columns.indexOf(c)])) as Record<
    (typeof REQUIRED_COLUMNS)[number],
    number
  >
  const nowMs = now.getTime()
  const rows: FeedRow[] = []

  for (const rec of data) {
    const { line, fields } = rec
    if (fields.length !== columns.length) {
      errors.push({
        lines: [line],
        message: `Row ${line}: expected ${columns.length} values but found ${fields.length}. Check for missing or extra commas.`,
      })
      continue
    }
    const get = (c: (typeof REQUIRED_COLUMNS)[number]) => (fields[idx[c]] ?? '').trim()
    const before = errors.length

    const sku = get('sku')
    const productName = get('product_name')
    const supplier = get('supplier')
    if (!sku) errors.push({ lines: [line], message: `Row ${line}: sku is required.` })
    if (!productName) errors.push({ lines: [line], message: `Row ${line}: product_name is required.` })
    if (!supplier) errors.push({ lines: [line], message: `Row ${line}: supplier is required.` })

    const primaryRaw = get('is_primary').toLowerCase()
    let isPrimary = false
    if (primaryRaw === '') {
      errors.push({ lines: [line], message: `Row ${line}: is_primary is required (true or false).` })
    } else if (TRUE_VALUES.has(primaryRaw)) {
      isPrimary = true
    } else if (!FALSE_VALUES.has(primaryRaw)) {
      errors.push({ lines: [line], message: `Row ${line}: is_primary must be true or false (got "${get('is_primary')}").` })
    }

    const quantity = parseCount(get('quantity'), 'quantity', line, errors)
    const unitsSold7d = parseCount(get('units_sold_7d'), 'units_sold_7d', line, errors)

    const tsRaw = get('last_synced_at')
    let lastSyncedMs: number | null = null
    if (tsRaw === '') {
      errors.push({ lines: [line], message: `Row ${line}: last_synced_at is required.` })
    } else {
      lastSyncedMs = parseIsoWithTimezone(tsRaw)
      if (lastSyncedMs === null) {
        errors.push({
          lines: [line],
          message: `Row ${line}: last_synced_at "${tsRaw}" is not a valid ISO 8601 timestamp with a timezone (example: 2026-12-01T08:30:00Z).`,
        })
      } else if (lastSyncedMs > nowMs) {
        errors.push({ lines: [line], message: `Row ${line}: last_synced_at "${tsRaw}" is in the future.` })
        lastSyncedMs = null
      }
    }

    if (errors.length === before && quantity !== null && unitsSold7d !== null && lastSyncedMs !== null) {
      rows.push({ line, sku, productName, supplier, isPrimary, quantity, unitsSold7d, lastSyncedAt: tsRaw, lastSyncedMs })
    }
  }

  // Cross-row checks only make sense on rows that passed field validation.
  const bySku = new Map<string, FeedRow[]>()
  for (const r of rows) {
    const list = bySku.get(r.sku) ?? []
    list.push(r)
    bySku.set(r.sku, list)
  }
  for (const [sku, list] of bySku) {
    const seen = new Map<string, FeedRow>()
    for (const r of list) {
      const key = r.supplier.toLowerCase()
      const prev = seen.get(key)
      if (prev) {
        errors.push({
          lines: [prev.line, r.line],
          message: `Rows ${prev.line} and ${r.line}: SKU ${sku} lists supplier "${r.supplier}" twice. Use one row per SKU and supplier.`,
        })
      } else seen.set(key, r)
    }
    const primaries = list.filter((r) => r.isPrimary)
    const lines = list.map((r) => r.line)
    if (primaries.length === 0) {
      errors.push({ lines, message: `SKU ${sku} (rows ${lines.join(', ')}): no primary supplier. Mark exactly one row is_primary = true.` })
    } else if (primaries.length > 1) {
      const pl = primaries.map((r) => r.line)
      errors.push({ lines: pl, message: `SKU ${sku} (rows ${pl.join(', ')}): more than one primary supplier. Mark exactly one row is_primary = true.` })
    }
    const sales = new Set(list.map((r) => r.unitsSold7d))
    if (sales.size > 1) {
      errors.push({
        lines,
        message: `SKU ${sku} (rows ${lines.join(', ')}): units_sold_7d differs between rows (${[...sales].join(' vs ')}). It is total SKU sales, so every row for a SKU must use the same value.`,
      })
    }
  }

  if (errors.length > 0) {
    errors.sort((a, b) => (a.lines[0] ?? 0) - (b.lines[0] ?? 0))
    return { ok: false, errors }
  }
  return { ok: true, rows }
}
