# Supplier Feed Triage

An independent concept demo, built as a portfolio piece. **It is not an official Flxpoint product**, and the rules below are demo rules, not a description of how Flxpoint works. All sample data is synthetic.

A retail operations manager checks inventory from several suppliers each morning. A zero in an outdated feed is not the same as a confirmed stockout. This one-screen app answers: **"What should I look at first, why, and what should I do next?"**

## Run it

Requires Node.js 20 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (Vitest)
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build at http://localhost:4173
```

Everything runs in the browser. There is no backend, auth, database, paid API, real integration, or AI call.

## What's on the screen

- Opens straight into seeded sample data, labelled **Synthetic demo data**, with an **As of** time (a fixed reference time: Dec 1, 2026, 14:00 UTC).
- Summary counts for **Needs action**, **Needs verification**, and **Healthy**. Click a count to filter the table.
- A prioritized table: SKU, product, primary supplier, stock, estimated days of cover, last update, status, and recommended next action. Statuses use text and an icon, not color alone.
- Select a row (click, or Tab to the SKU and press Enter) to open a detail panel with the inputs, the rule that fired, what to do next, and backup suppliers. Escape closes it and returns focus to the row.
- **Upload CSV**, **Download sample CSV**, and **Reset demo**. An invalid upload shows every problem with row numbers and keeps the current dataset.

## CSV format

```
sku,product_name,supplier,is_primary,quantity,units_sold_7d,last_synced_at
TRL-1042,Trail Running Socks (3-pack),Harbor Supply,true,6,21,2026-12-01T07:00:00-05:00
TRL-1042,Trail Running Socks (3-pack),Summit Distribution,false,40,21,2026-12-01T05:00:00-06:00
```

One row per SKU and supplier. Validation rejects the whole file if any of these fail:

- Missing columns, or rows with the wrong number of values (including unbalanced quotes).
- Empty `sku`, `product_name`, `supplier`, `is_primary`, `quantity`, `units_sold_7d`, or `last_synced_at`.
- `is_primary` not one of true/false (also accepts yes/no, y/n, 1/0, any case).
- Negative or non-integer `quantity` / `units_sold_7d`.
- `last_synced_at` that is not ISO 8601 with a timezone (`Z`, `±hh:mm`, or `±hhmm`), is an impossible date (for example Feb 30), or is in the future relative to the time of import.
- The same supplier listed twice for one SKU (supplier names compared case-insensitively).
- A SKU with no primary supplier or more than one.
- A SKU whose rows disagree on `units_sold_7d`. It is total SKU sales, never summed across suppliers.

Row numbers are line numbers in the file (the header is row 1), so they stay correct with blank lines or quoted multi-line fields. Files are limited to 1 MB and 5,000 data rows.

## Rules and assumptions

The logic lives in pure functions: `src/domain/triage.ts` (rules, sorting, summary) and `src/domain/csv.ts` (parsing, validation). Feed age is measured from a reference time: the fixed demo time for sample data, the moment of import for uploads.

Rules run in order, and the first match wins:

1. **Primary feed older than 24 hours → Needs verification.** Refresh or confirm the feed. The table shows stock as "Unverified (last reported N)" and cover as "Not current". A stale zero is never called a stockout. Exactly 24 hours counts as fresh.
2. **Fresh primary, quantity 0 → Needs action · Out of stock.** If a backup has a fresh feed (24 hours or less) and positive stock, suggest checking its availability. Otherwise, suggest checking replenishment or reviewing the listing.
3. **Fresh primary, positive quantity, days of cover ≤ 3 → Needs action · Low stock.** Days of cover = `quantity / (units_sold_7d / 7)`. The unrounded value is used to classify, so 3.03 days displays as "3.0 days" but is Healthy. With zero sales, cover shows "No recent sales" and low stock is not flagged.
4. **Otherwise → Healthy.**

Sort order: confirmed stockouts (higher 7-day sales first), then low stock (shortest cover first), then stale feeds (oldest first), then healthy (by SKU).

Other decisions:

- Only the primary feed decides the status. Backups are shown for context, and the app never switches suppliers.
- When several backups qualify, the one with the most units is suggested.
- Explanations are plain-language templates filled from the row's inputs. They are rule-based, not AI-generated.
- Times are shown in UTC so everyone viewing the demo sees the same thing.
- **Download sample CSV** rewrites the sample timestamps relative to the moment you download, so uploading that file right away reproduces the seeded triage. If you upload it much later, more feeds will be past 24 hours and move to Needs verification, which is the intended behavior.

## Seed data

| SKU | Situation | Expected status |
| --- | --- | --- |
| TRL-1042 | 6 units, 21 sold in 7 days (2.0 days); fresh backup has 40 | Needs action · Low stock |
| KIT-2210 | Primary says 0 but updated 30 hours ago | Needs verification (not a stockout) |
| HOM-3305 | 180 units, fresh | Healthy |
| YOG-6120 | Fresh 0; fresh backup has 22 | Needs action · Out of stock, check backup |
| BTL-0718 | Fresh 0; backup has stock but its feed is 50 hours old | Needs action · Out of stock, check replenishment |
| CND-5521 | 14 units, 0 sales | Healthy, "No recent sales" |
| LMP-7781 | 4 units, 10 sold (2.8 days), no backup | Needs action · Low stock |
| TOT-9902 | 75 units, 26 hours old | Needs verification |
| MUG-8840 | 60 units, 23 hours old | Healthy |

## Tests

`npm test` runs 40 unit tests in `src/domain/__tests__/`, covering:

- Stale zero vs fresh zero, and stale feeds with positive stock.
- Exactly 24 hours (fresh) vs 24 hours and 1 second (stale).
- Exactly 3.0 days of cover (low) vs 3.03 (healthy, displayed as 3.0).
- Zero sales, including a fresh zero with zero sales.
- Fresh vs stale backups, zero-stock backups, and that the primary never changes.
- Sort order and summary counts.
- Malformed or invalid CSV: empty file, header only, missing columns, non-CSV text, wrong field counts, unbalanced quotes, missing fields, negative and decimal counts, bad `is_primary`, timestamps with no timezone, impossible dates, future timestamps, duplicate SKU/supplier, missing or multiple primaries, and inconsistent `units_sold_7d`. Row numbers are checked with blank lines and multi-line fields.
- The seeded sample and a freshly downloaded sample both validate and give the same triage.
- The "As of" time is worded the same in every browser (Safari normally writes "Dec 1, 2026 at 14:00").

## Browser and accessibility checks (run on 2026-12-05)

These were run with Playwright and WebDriver scripts that are not part of this repo. Each run loads the sample, checks counts and priority order, opens and closes the detail panel from the keyboard, rejects a malformed and a non-CSV upload, uploads the downloaded sample, filters, resets, and checks for overflow at 320 px and for console errors.

| Browser | Result |
| --- | --- |
| Chrome 158 (Linux and macOS) | all checks pass |
| Chromium 159 (macOS) | all checks pass |
| Firefox 159 (macOS) | all checks pass |
| WebKit 27.2 (Playwright, macOS) | all checks pass after the date-wording fix above |
| WebKitGTK 2.52 (Linux) | all checks pass |
| Safari 26.3 | **not run**: Safari's "Allow remote automation" setting was off |

An axe-core scan (WCAG 2.2 AA plus best-practice rules) found 0 violations on the main screen, the detail panel, the rejected-upload state, a filtered view, and phone width. No manual screen-reader testing (VoiceOver, NVDA) has been done.

## Design notes

- **Job of the screen:** triage. The anchor is the **Start here** strip, which names the single most urgent SKU, why, and the next step, with a link to the reasoning.
- **Palette:** a warm off-white background (`#f5f4ef`), white surfaces, slate ink (`#18232a` / `#56636b`), and one accent, deep teal (`#0e5c5f`). Status colors are separate from the accent: red for action, amber for verify, green for healthy. Every status also has an icon and a text label.
- **Type:** Bricolage Grotesque for the title, headings and counts; Public Sans for everything else. Both are bundled locally with `font-display: swap`, so the app never waits on a font.
- **Hierarchy:** three levels: the counts and the Start here strip at a glance, the table when you stop to read, and the detail panel when you need the inputs. Only the Start here strip and the detail panel are raised; everything else sits on the background with hairlines.
- **Supplier marks:** a monogram disc whose color comes from a hash of the supplier name, so each supplier keeps the same color. The hues are muted and kept away from the status reds and greens. The logo is provisional and lives in `src/components/marks.tsx`.
- **Icons:** one family (Lucide), one stroke weight.
- **Small screens:** the table becomes stacked cards and the summary becomes a compact three-up strip. Checked at 390 px and 320 px.
- **Motion:** the detail sheet slides in over 240 ms with an ease-out curve. Motion is turned off when the system asks for reduced motion.
- **Not included:** skeleton loading, because there is no network loading (files are read locally and instantly), and a sticky bottom action bar on mobile, because the screen has no single primary action. The data actions sit at the top.

## Limitations

- It's a demo: the rules, the 24-hour and 3-day thresholds, and the data are illustrative.
- There are no real supplier integrations, no persistence (a page reload returns to the sample), and no user accounts.
- Days of cover assumes sales are evenly spread over the last 7 days. It ignores lead times, seasonality, open purchase orders, and stock held by backups.
- Only the primary feed is triaged. A stale backup is flagged in the detail panel but doesn't change the SKU's status.
- Future-timestamp checks use the browser's clock, with no tolerance for clock skew.
- Accessibility was checked with axe-core and keyboard tests, not with a real screen reader or a formal audit.
- No user research has been done. The metric below is proposed, not measured.

## 90-second demo script

> **(0:00) Problem.** Every morning, a retail ops manager opens feeds from several suppliers. Some are fresh, some haven't updated since yesterday. If the screen shows a zero, the instinct is "we're out," but a zero in a 30-hour-old feed isn't a stockout. It's a question. This prototype answers: what should I look at first, why, and what should I do next?
>
> **(0:15) Overview.** It opens straight into synthetic data, labelled as such, as of a fixed time. Up top: four SKUs need action, two need verification, three are healthy. The table is already sorted: confirmed stockouts first, then low stock by shortest cover, then stale feeds, then healthy.
>
> **(0:30) The ambiguous SKU.** Look at the pour-over kettle, KIT-2210. The primary supplier reports zero. A naive dashboard would call it out of stock and maybe trigger a supplier switch. Here it says "Needs verification." Stock reads "Unverified, last reported 0," and cover reads "Not current." I open it: Rule 1 fired, because the feed is 30 hours old against a 24-hour threshold. The next step is to refresh or confirm with Pinecrest. A backup has 12 units, shown for context, and the app never switches suppliers by itself.
>
> **(0:55) Design decision.** The key decision was to separate stale data from true stockouts. Compare the water bottle: a fresh zero, so it's a confirmed stockout. Its backup has stock, but that feed is two days old, so the app doesn't suggest it. Each status comes with its rule and inputs, so the operator can trust it or challenge it.
>
> **(1:10) Metric.** The metric I'd track is time to correctly triage the first inventory issue: from opening the screen to taking the right first action on the top issue. "Correctly" matters. A fast wrong call on a stale zero is the failure this design prevents. I haven't measured this; it's the metric I'd instrument first.
>
> **(1:25) Close.** Upload works with any CSV in this schema. Bad files get row-level errors, and your current data stays put.
