import { useMemo, useRef, useState } from 'react'
import { parseFeedCsv } from './domain/csv'
import { formatAge, formatCover, summarize, triage } from './domain/triage'
import type { FeedRow, TriageGroup, ValidationError } from './domain/types'
import { buildSampleCsv, SAMPLE_REFERENCE_TIME } from './data/sample'
import { formatUtc } from './format'
import { StatusBadge } from './components/StatusBadge'
import { DetailPanel } from './components/DetailPanel'

interface Dataset {
  rows: FeedRow[]
  referenceTime: Date
  source: { kind: 'sample' } | { kind: 'upload'; fileName: string }
}

function loadSample(): Dataset {
  const parsed = parseFeedCsv(buildSampleCsv(SAMPLE_REFERENCE_TIME), SAMPLE_REFERENCE_TIME)
  if (!parsed.ok) throw new Error('Sample data failed validation: ' + parsed.errors[0]?.message)
  return { rows: parsed.rows, referenceTime: SAMPLE_REFERENCE_TIME, source: { kind: 'sample' } }
}

type Filter = 'all' | TriageGroup
const MAX_ERRORS_SHOWN = 25

export default function App() {
  const [dataset, setDataset] = useState<Dataset>(loadSample)
  const [uploadErrors, setUploadErrors] = useState<{ fileName: string; errors: ValidationError[] } | null>(null)
  const [notice, setNotice] = useState<string>('')
  const [selectedSku, setSelectedSku] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const fileInput = useRef<HTMLInputElement>(null)
  const lastTrigger = useRef<HTMLElement | null>(null)

  const results = useMemo(() => triage(dataset.rows, dataset.referenceTime), [dataset])
  const counts = useMemo(() => summarize(results), [results])
  const visible = filter === 'all' ? results : results.filter((r) => r.group === filter)
  const selected = results.find((r) => r.sku === selectedSku) ?? null

  function openDetails(sku: string, trigger: HTMLElement | null) {
    lastTrigger.current = trigger
    setSelectedSku(sku)
  }

  function closeDetails() {
    setSelectedSku(null)
    // Return focus to the row the user came from.
    requestAnimationFrame(() => lastTrigger.current?.focus())
  }

  async function handleFile(file: File) {
    const importTime = new Date()
    let text: string
    try {
      text = await file.text()
    } catch {
      setUploadErrors({ fileName: file.name, errors: [{ lines: [], message: 'The file could not be read.' }] })
      setNotice('')
      return
    }
    const parsed = parseFeedCsv(text, importTime)
    if (!parsed.ok) {
      setUploadErrors({ fileName: file.name, errors: parsed.errors })
      setNotice('')
      return
    }
    setDataset({ rows: parsed.rows, referenceTime: importTime, source: { kind: 'upload', fileName: file.name } })
    setUploadErrors(null)
    setSelectedSku(null)
    setFilter('all')
    const skus = new Set(parsed.rows.map((r) => r.sku)).size
    setNotice(`Loaded ${file.name}: ${parsed.rows.length} rows, ${skus} SKUs. Feed ages are measured from the time of import.`)
  }

  function downloadSample() {
    const blob = new Blob([buildSampleCsv(new Date())], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'supplier-feed-sample.csv'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  function resetDemo() {
    setDataset(loadSample())
    setUploadErrors(null)
    setSelectedSku(null)
    setFilter('all')
    setNotice('Demo reset to the sample data.')
  }

  const isSample = dataset.source.kind === 'sample'

  const cards: { key: TriageGroup; title: string; count: number; hint: string }[] = [
    { key: 'action', title: 'Needs action', count: counts.action, hint: 'Confirmed stockouts and low stock' },
    { key: 'verify', title: 'Needs verification', count: counts.verify, hint: 'Primary feed older than 24 hours' },
    { key: 'healthy', title: 'Healthy', count: counts.healthy, hint: 'Fresh feed, enough cover' },
  ]

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar__title">
          <h1>Supplier Feed Triage</h1>
          <p className="subtitle">What should I look at first, why, and what should I do next?</p>
        </div>
        <div className="topbar__meta">
          <span className={isSample ? 'pill pill--demo' : 'pill pill--upload'}>
            {isSample ? 'Synthetic demo data' : `Uploaded file: ${dataset.source.kind === 'upload' ? dataset.source.fileName : ''}`}
          </span>
          <span className="asof">
            As of <time dateTime={dataset.referenceTime.toISOString()}>{formatUtc(dataset.referenceTime.getTime())}</time>
            <span className="muted"> · {isSample ? 'fixed demo reference time' : 'time of import'}</span>
          </span>
        </div>
      </header>

      <main className="main">
        <div className="toolbar" role="group" aria-label="Data">
          <button type="button" className="btn btn--primary" onClick={() => fileInput.current?.click()}>
            Upload CSV
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            className="visually-hidden"
            tabIndex={-1}
            aria-hidden="true"
            data-testid="csv-input"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void handleFile(f)
              e.target.value = ''
            }}
          />
          <button type="button" className="btn" onClick={downloadSample}>
            Download sample CSV
          </button>
          <button type="button" className="btn btn--ghost" onClick={resetDemo}>
            Reset demo
          </button>
          <p className="toolbar__schema muted small">
            Columns: <code>sku, product_name, supplier, is_primary, quantity, units_sold_7d, last_synced_at</code>
          </p>
        </div>

        <div aria-live="polite" className="live">
          {notice && !uploadErrors && <p className="notice">{notice}</p>}
        </div>

        {uploadErrors && (
          <section className="errors" role="alert" aria-labelledby="errors-title">
            <div className="errors__head">
              <h2 id="errors-title">
                Upload rejected: {uploadErrors.fileName}
              </h2>
              <button type="button" className="btn btn--ghost" onClick={() => setUploadErrors(null)}>
                Dismiss
              </button>
            </div>
            <p>
              Nothing was changed. You are still viewing {isSample ? 'the sample data' : dataset.source.kind === 'upload' ? dataset.source.fileName : ''}. Fix
              the {uploadErrors.errors.length === 1 ? 'issue' : `${uploadErrors.errors.length} issues`} below and upload again.
            </p>
            <ul>
              {uploadErrors.errors.slice(0, MAX_ERRORS_SHOWN).map((e, i) => (
                <li key={i}>{e.message}</li>
              ))}
            </ul>
            {uploadErrors.errors.length > MAX_ERRORS_SHOWN && (
              <p className="muted">…and {uploadErrors.errors.length - MAX_ERRORS_SHOWN} more.</p>
            )}
          </section>
        )}

        <section className="summary" aria-label="Summary">
          {cards.map((c) => (
            <button
              key={c.key}
              type="button"
              className={`card card--${c.key}${filter === c.key ? ' card--active' : ''}`}
              aria-pressed={filter === c.key}
              onClick={() => setFilter(filter === c.key ? 'all' : c.key)}
            >
              <span className="card__count">{c.count}</span>
              <span className="card__title">{c.title}</span>
              <span className="card__hint">{c.hint}</span>
            </button>
          ))}
        </section>

        <section aria-labelledby="table-title">
          <div className="table-head">
            <h2 id="table-title">
              {filter === 'all' ? 'All SKUs, most urgent first' : `${cards.find((c) => c.key === filter)?.title} only`}
              <span className="muted"> ({visible.length})</span>
            </h2>
            {filter !== 'all' && (
              <button type="button" className="btn btn--ghost btn--small" onClick={() => setFilter('all')}>
                Show all
              </button>
            )}
          </div>
          <p className="muted small">Select a row for the inputs, the rule that fired, and backup options.</p>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">SKU</th>
                  <th scope="col">Product</th>
                  <th scope="col">Primary supplier</th>
                  <th scope="col" className="num">Stock</th>
                  <th scope="col" className="num">Est. days of cover</th>
                  <th scope="col">Last update</th>
                  <th scope="col">Status</th>
                  <th scope="col">Recommended next action</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr
                    key={r.sku}
                    className={`row row--${r.group}${selectedSku === r.sku ? ' row--selected' : ''}`}
                    onClick={(e) => openDetails(r.sku, e.currentTarget.querySelector('button'))}
                  >
                    <th scope="row">
                      <button type="button" className="row__btn" aria-label={`${r.sku}, ${r.productName}: view details`}>
                        {r.sku}
                      </button>
                    </th>
                    <td data-label="Product">{r.productName}</td>
                    <td data-label="Primary supplier">{r.primary.supplier}</td>
                    <td className="num" data-label="Stock">
                      {r.primaryIsFresh ? (
                        r.primary.quantity
                      ) : (
                        <span className="unverified">
                          Unverified
                          <span className="muted small">last reported {r.primary.quantity}</span>
                        </span>
                      )}
                    </td>
                    <td className="num" data-label="Est. days of cover">{r.primaryIsFresh ? formatCover(r.daysOfCover) : <span className="muted">Not current</span>}</td>
                    <td data-label="Last update">
                      <span title={r.primary.lastSyncedAt}>{formatAge(r.primaryAgeHours)}</span>
                    </td>
                    <td data-label="Status">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="action" data-label="Next action">{r.nextAction}</td>
                  </tr>
                ))}
                {visible.length === 0 && (
                  <tr>
                    <td colSpan={8} className="empty">
                      No SKUs in this group.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <footer className="footer muted small">
        Independent concept demo, not an official Flxpoint product. The triage rules are illustrative demo rules, not a description of
        how Flxpoint works. All sample data is synthetic. Everything runs in your browser; nothing is uploaded to a server.
      </footer>

      <DetailPanel result={selected} onClose={closeDetails} />
    </div>
  )
}
