import { describe, expect, it } from 'vitest'
import { parseFeedCsv, parseIsoWithTimezone } from '../csv'
import { triage } from '../triage'
import { buildSampleCsv, SAMPLE_REFERENCE_TIME } from '../../data/sample'

const NOW = new Date('2026-12-01T14:00:00Z')
const HEADER = 'sku,product_name,supplier,is_primary,quantity,units_sold_7d,last_synced_at'
const csv = (...lines: string[]) => [HEADER, ...lines].join('\n')
const OK = 'A-1,Widget,Acme,true,5,7,2026-12-01T10:00:00Z'

function errorsOf(text: string): string[] {
  const r = parseFeedCsv(text, NOW)
  if (r.ok) throw new Error('expected validation to fail')
  return r.errors.map((e) => e.message)
}

describe('valid input', () => {
  it('parses a valid file', () => {
    const r = parseFeedCsv(csv(OK, 'A-1,Widget,Beta,false,3,7,2026-12-01T09:00:00-05:00'), NOW)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.rows).toHaveLength(2)
  })

  it('accepts the seeded sample CSV and the downloadable sample', () => {
    expect(parseFeedCsv(buildSampleCsv(SAMPLE_REFERENCE_TIME), SAMPLE_REFERENCE_TIME).ok).toBe(true)
    const now = new Date()
    expect(parseFeedCsv(buildSampleCsv(now), now).ok).toBe(true)
  })

  it('downloaded sample reproduces the seeded triage when uploaded right away', () => {
    const seeded = parseFeedCsv(buildSampleCsv(SAMPLE_REFERENCE_TIME), SAMPLE_REFERENCE_TIME)
    const now = new Date()
    const uploaded = parseFeedCsv(buildSampleCsv(now), now)
    if (!seeded.ok || !uploaded.ok) throw new Error('parse failed')
    const a = triage(seeded.rows, SAMPLE_REFERENCE_TIME).map((r) => [r.sku, r.status])
    const b = triage(uploaded.rows, now).map((r) => [r.sku, r.status])
    expect(b).toEqual(a)
  })

  it('handles Windows line endings, a BOM, blank lines, and quoted commas', () => {
    const text = '﻿' + HEADER + '\r\n"B-2","Socks, 3-pack",Acme,TRUE,1,0,2026-12-01T10:00:00Z\r\n\r\n'
    const r = parseFeedCsv(text, NOW)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.rows[0].productName).toBe('Socks, 3-pack')
  })
})

describe('malformed or invalid CSV', () => {
  it('rejects an empty file', () => {
    expect(errorsOf('')[0]).toMatch(/empty/)
  })

  it('rejects a header with no data rows', () => {
    expect(errorsOf(HEADER)[0]).toMatch(/no data rows/)
  })

  it('names missing columns', () => {
    expect(errorsOf('sku,product_name\nA,B')[0]).toMatch(/Missing required columns: supplier, is_primary/)
  })

  it('rejects a file that is not CSV-shaped', () => {
    expect(errorsOf('this is not a csv file at all')[0]).toMatch(/Missing required columns/)
  })

  it('reports rows with the wrong number of values, with the row number', () => {
    expect(errorsOf(csv(OK, 'A-2,Widget,Acme,true,5'))).toEqual([expect.stringMatching(/^Row 3: expected 7 values but found 5/)])
  })

  it('reports an unterminated quote', () => {
    expect(errorsOf(csv(OK, 'A-2,"Widget,Acme,true,5,7,2026-12-01T10:00:00Z')).join(' ')).toMatch(/Row 3/)
  })

  it('reports missing required fields', () => {
    const errs = errorsOf(csv(',,,true,5,7,2026-12-01T10:00:00Z'))
    expect(errs).toContain('Row 2: sku is required.')
    expect(errs).toContain('Row 2: product_name is required.')
    expect(errs).toContain('Row 2: supplier is required.')
  })

  it('rejects negative and non-integer counts', () => {
    const errs = errorsOf(csv('A-1,Widget,Acme,true,-3,7,2026-12-01T10:00:00Z', 'B-1,Widget,Acme,true,2.5,7,2026-12-01T10:00:00Z', 'C-1,Widget,Acme,true,4,abc,2026-12-01T10:00:00Z'))
    expect(errs).toContain('Row 2: quantity cannot be negative (got "-3").')
    expect(errs).toContain('Row 3: quantity must be a whole number (got "2.5").')
    expect(errs).toContain('Row 4: units_sold_7d must be a whole number (got "abc").')
  })

  it('rejects an invalid is_primary value', () => {
    expect(errorsOf(csv('A-1,Widget,Acme,maybe,5,7,2026-12-01T10:00:00Z'))[0]).toMatch(/Row 2: is_primary must be true or false/)
  })

  it('rejects timestamps without a timezone, impossible dates, and garbage', () => {
    const errs = errorsOf(csv('A-1,W,Acme,true,1,7,2026-12-01T10:00:00', 'B-1,W,Acme,true,1,7,2026-02-30T10:00:00Z', 'C-1,W,Acme,true,1,7,yesterday'))
    expect(errs).toHaveLength(3)
    errs.forEach((e, i) => expect(e).toMatch(new RegExp(`^Row ${i + 2}: last_synced_at .* not a valid ISO 8601 timestamp with a timezone`)))
  })

  it('rejects timestamps in the future', () => {
    expect(errorsOf(csv('A-1,W,Acme,true,1,7,2026-12-01T14:00:01Z'))[0]).toMatch(/Row 2: last_synced_at .* is in the future/)
  })

  it('rejects duplicate SKU/supplier pairs', () => {
    expect(errorsOf(csv(OK, 'A-1,Widget,acme,false,2,7,2026-12-01T10:00:00Z'))[0]).toMatch(/Rows 2 and 3: SKU A-1 lists supplier "acme" twice/)
  })

  it('rejects a SKU with no primary supplier', () => {
    expect(errorsOf(csv('A-1,Widget,Acme,false,5,7,2026-12-01T10:00:00Z'))[0]).toMatch(/SKU A-1 \(rows 2\): no primary supplier/)
  })

  it('rejects a SKU with more than one primary supplier', () => {
    expect(errorsOf(csv(OK, 'A-1,Widget,Beta,true,5,7,2026-12-01T10:00:00Z'))[0]).toMatch(/SKU A-1 \(rows 2, 3\): more than one primary/)
  })

  it('rejects different units_sold_7d values for the same SKU', () => {
    expect(errorsOf(csv(OK, 'A-1,Widget,Beta,false,5,9,2026-12-01T10:00:00Z'))[0]).toMatch(/SKU A-1 \(rows 2, 3\): units_sold_7d differs between rows \(7 vs 9\)/)
  })

  it('counts row numbers by file line, including blank lines and multi-line quoted fields', () => {
    const text = csv(OK, '', 'B-1,"Two\nline name",Acme,true,1,7,2026-12-01T10:00:00Z', 'C-1,Widget,Acme,true,-1,7,2026-12-01T10:00:00Z')
    expect(errorsOf(text)).toEqual(['Row 6: quantity cannot be negative (got "-1").'])
  })
})

describe('parseIsoWithTimezone', () => {
  it('accepts Z, ±hh:mm and ±hhmm offsets', () => {
    expect(parseIsoWithTimezone('2026-12-01T10:00:00Z')).toBe(Date.UTC(2026, 11, 1, 10))
    expect(parseIsoWithTimezone('2026-12-01T05:00:00-05:00')).toBe(Date.UTC(2026, 11, 1, 10))
    expect(parseIsoWithTimezone('2026-12-01T05:00-0500')).toBe(Date.UTC(2026, 11, 1, 10))
  })
  it('rejects dates without a timezone or out of range', () => {
    expect(parseIsoWithTimezone('2026-12-01')).toBeNull()
    expect(parseIsoWithTimezone('2026-13-01T00:00:00Z')).toBeNull()
    expect(parseIsoWithTimezone('2026-12-01T24:00:00Z')).toBeNull()
  })
})
