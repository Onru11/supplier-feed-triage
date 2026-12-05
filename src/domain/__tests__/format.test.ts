import { describe, expect, it } from 'vitest'
import { formatUtc } from '../../format'

describe('formatUtc', () => {
  it('uses the same wording in every browser', () => {
    expect(formatUtc(Date.UTC(2026, 11, 1, 14, 0))).toBe('Dec 1, 2026, 14:00 UTC')
    expect(formatUtc(Date.UTC(2026, 10, 30, 8, 5))).toBe('Nov 30, 2026, 08:05 UTC')
    expect(formatUtc(Date.UTC(2026, 0, 1, 0, 0))).toBe('Jan 1, 2026, 00:00 UTC')
  })
})
