import Papa from 'papaparse'

/**
 * Fixed reference time for the seeded demo, so the story is the same every time.
 * All sample feed ages are measured from this moment.
 */
export const SAMPLE_REFERENCE_TIME = new Date('2026-12-01T14:00:00Z')

interface SeedRow {
  sku: string
  product_name: string
  supplier: string
  is_primary: boolean
  quantity: number
  units_sold_7d: number
  /** Hours before the reference time that this feed last synced. */
  hoursAgo: number
  /** Timezone offset used when writing the timestamp, in minutes. */
  tzOffsetMin: number
}

const ET = -5 * 60 // US Eastern (standard time)
const CT = -6 * 60 // US Central
const UTC = 0

// Synthetic data. Supplier and product names are invented.
export const SEED_ROWS: SeedRow[] = [
  // Low stock: 6 units, 21 sold in 7 days = 2.0 days of cover; fresh backup has stock.
  { sku: 'TRL-1042', product_name: 'Trail Running Socks (3-pack)', supplier: 'Harbor Supply', is_primary: true, quantity: 6, units_sold_7d: 21, hoursAgo: 2, tzOffsetMin: ET },
  { sku: 'TRL-1042', product_name: 'Trail Running Socks (3-pack)', supplier: 'Summit Distribution', is_primary: false, quantity: 40, units_sold_7d: 21, hoursAgo: 3, tzOffsetMin: CT },
  // Ambiguous: primary says 0 but is 30 hours old. Verify, not a stockout.
  { sku: 'KIT-2210', product_name: 'Ceramic Pour-Over Kettle', supplier: 'Pinecrest Goods', is_primary: true, quantity: 0, units_sold_7d: 14, hoursAgo: 30, tzOffsetMin: ET },
  { sku: 'KIT-2210', product_name: 'Ceramic Pour-Over Kettle', supplier: 'Bluegate Trading', is_primary: false, quantity: 12, units_sold_7d: 14, hoursAgo: 5, tzOffsetMin: UTC },
  // Healthy: plenty of stock, fresh feed.
  { sku: 'HOM-3305', product_name: 'Linen Throw Blanket', supplier: 'Summit Distribution', is_primary: true, quantity: 180, units_sold_7d: 35, hoursAgo: 1, tzOffsetMin: CT },
  // Confirmed stockout, fresh backup with stock.
  { sku: 'YOG-6120', product_name: 'Cork Yoga Block', supplier: 'Harbor Supply', is_primary: true, quantity: 0, units_sold_7d: 10, hoursAgo: 3, tzOffsetMin: ET },
  { sku: 'YOG-6120', product_name: 'Cork Yoga Block', supplier: 'Summit Distribution', is_primary: false, quantity: 22, units_sold_7d: 10, hoursAgo: 2, tzOffsetMin: CT },
  // Confirmed stockout; the backup has stock but its feed is stale, so it is not suggested.
  { sku: 'BTL-0718', product_name: 'Insulated Water Bottle 24 oz', supplier: 'Bluegate Trading', is_primary: true, quantity: 0, units_sold_7d: 28, hoursAgo: 4, tzOffsetMin: UTC },
  { sku: 'BTL-0718', product_name: 'Insulated Water Bottle 24 oz', supplier: 'Harbor Supply', is_primary: false, quantity: 25, units_sold_7d: 28, hoursAgo: 50, tzOffsetMin: ET },
  // Zero recent sales: healthy, "No recent sales" instead of infinite cover.
  { sku: 'CND-5521', product_name: 'Soy Candle, Cedar', supplier: 'Pinecrest Goods', is_primary: true, quantity: 14, units_sold_7d: 0, hoursAgo: 6, tzOffsetMin: ET },
  // Low stock, no backup: 4 units, 10 sold = 2.8 days.
  { sku: 'LMP-7781', product_name: 'Brass Desk Lamp', supplier: 'Bluegate Trading', is_primary: true, quantity: 4, units_sold_7d: 10, hoursAgo: 20, tzOffsetMin: UTC },
  // Stale with positive stock: still needs verification.
  { sku: 'TOT-9902', product_name: 'Canvas Tote Bag', supplier: 'Harbor Supply', is_primary: true, quantity: 75, units_sold_7d: 21, hoursAgo: 26, tzOffsetMin: ET },
  // Healthy, synced 23 hours ago (just inside the 24-hour window).
  { sku: 'MUG-8840', product_name: 'Stoneware Mug Set', supplier: 'Summit Distribution', is_primary: true, quantity: 60, units_sold_7d: 49, hoursAgo: 23, tzOffsetMin: CT },
]

function pad(n: number, w = 2): string {
  return String(Math.abs(n)).padStart(w, '0')
}

/** Formats epoch ms as ISO 8601 in the given fixed offset, e.g. 2026-12-01T07:00:00-05:00. */
export function toIsoWithOffset(ms: number, offsetMin: number): string {
  const d = new Date(Math.floor(ms / 1000) * 1000 + offsetMin * 60_000)
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
  const tz = offsetMin === 0 ? 'Z' : `${offsetMin < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(offsetMin) / 60))}:${pad(Math.abs(offsetMin) % 60)}`
  return `${date}T${time}${tz}`
}

/**
 * Builds the sample CSV with timestamps relative to `reference`.
 * The seeded demo uses the fixed reference time; the download uses the moment of download,
 * so uploading a freshly downloaded file reproduces the same triage.
 */
export function buildSampleCsv(reference: Date): string {
  const data = SEED_ROWS.map((r) => ({
    sku: r.sku,
    product_name: r.product_name,
    supplier: r.supplier,
    is_primary: r.is_primary ? 'true' : 'false',
    quantity: r.quantity,
    units_sold_7d: r.units_sold_7d,
    last_synced_at: toIsoWithOffset(reference.getTime() - r.hoursAgo * 3_600_000, r.tzOffsetMin),
  }))
  return Papa.unparse(data, {
    columns: ['sku', 'product_name', 'supplier', 'is_primary', 'quantity', 'units_sold_7d', 'last_synced_at'],
    newline: '\n',
  }) + '\n'
}
