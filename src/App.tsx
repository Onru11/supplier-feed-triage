import { useMemo, useRef, useState } from 'react'
import { ArrowRight, CircleX, Download, FileSpreadsheet, FlaskConical, Inbox, RotateCcw, Upload, X } from 'lucide-react'
import { parseFeedCsv } from './domain/csv'
import { formatAge, formatCover, summarize, triage } from './domain/triage'
import type { FeedRow, TriageGroup, TriageResult, ValidationError } from './domain/types'
import { buildSampleCsv, SAMPLE_REFERENCE_TIME } from './data/sample'
import { formatUtc } from './format'
import { StatusBadge } from './components/StatusBadge'
import { STATUS_ICON } from './components/statusIcons'
import { DetailPanel } from './components/DetailPanel'
import { Logo, Supplier } from './components/marks'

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

const EMPTY_COPY: Record<TriageGroup, { title: string; body: string }> = {
  action: {
    title: 'Nothing needs action',
    body: 'No fresh feed reports a stockout or 3 days of cover or less. New issues appear here as soon as a feed shows them.',
  },
  verify: {
    title: 'Every primary feed is current',
    body: 'All primary feeds updated in the last 24 hours. A feed that goes quiet longer than that shows up here.',
  },
  healthy: {
    title: 'No healthy SKUs yet',
    body: 'Every SKU needs action or verification. Work through those first; they move here once resolved.',
  },
}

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
  const first: TriageResult | undefined = results[0]

  function openDetails(sku: string, trigger: HTMLElement | null) {
    lastTrigger.current = trigger
    setSelectedSku(sku)
  }

  function closeDetails() {
    setSelectedSku(null)
    // Return focus to the control the user came from.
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
  const sourceName = dataset.source.kind === 'upload' ? dataset.source.fileName : 'the sample data'

  const segments: { key: TriageGroup; title: string; count: number; hint: string }[] = [
    { key: 'action', title: 'Needs action', count: counts.action, hint: 'Confirmed stockouts and low stock' },
    { key: 'verify', title: 'Needs verification', count: counts.verify, hint: 'Primary feed older than 24 hours' },
    { key: 'healthy', title: 'Healthy', count: counts.healthy, hint: 'Fresh feed, enough cover' },
  ]

  const StartIcon = first ? STATUS_ICON[first.status] : null

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo />
          <div>
            <h1>Supplier Feed Triage</h1>
            <p className="subtitle">What to look at first, why, and what to do next.</p>
          </div>
        </div>
        <div className="topbar__meta">
          <span className={isSample ? 'source source--demo' : 'source source--upload'}>
            {isSample ? <FlaskConical size={14} aria-hidden="true" /> : <FileSpreadsheet size={14} aria-hidden="true" />}
            {isSample ? 'Synthetic demo data' : `Uploaded file: ${sourceName}`}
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
            <Upload size={16} aria-hidden="true" />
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
            <Download size={16} aria-hidden="true" />
            Download sample CSV
          </button>
          <button type="button" className="btn btn--ghost" onClick={resetDemo}>
            <RotateCcw size={16} aria-hidden="true" />
            Reset demo
          </button>
          <p className="toolbar__schema">
            <span className="muted">Columns</span> <code>sku, product_name, supplier, is_primary, quantity, units_sold_7d, last_synced_at</code>
          </p>
        </div>

        <div aria-live="polite" className="live">
          {notice && !uploadErrors && <p className="notice">{notice}</p>}
        </div>

        {uploadErrors && (
          <section className="errors" role="alert" aria-labelledby="errors-title">
            <CircleX className="errors__icon" size={20} aria-hidden="true" />
            <div className="errors__body">
              <div className="errors__head">
                <h2 id="errors-title">Upload rejected: {uploadErrors.fileName}</h2>
                <button type="button" className="icon-btn" onClick={() => setUploadErrors(null)} aria-label="Dismiss upload errors">
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
              <p>
                Nothing was changed. You are still viewing {sourceName}. Fix the{' '}
                {uploadErrors.errors.length === 1 ? 'issue' : `${uploadErrors.errors.length} issues`} below and upload again.
              </p>
              <ul>
                {uploadErrors.errors.slice(0, MAX_ERRORS_SHOWN).map((e, i) => (
                  <li key={i}>{e.message}</li>
                ))}
              </ul>
              {uploadErrors.errors.length > MAX_ERRORS_SHOWN && (
                <p className="muted">…and {uploadErrors.errors.length - MAX_ERRORS_SHOWN} more.</p>
              )}
            </div>
          </section>
        )}

        <section className="summary" aria-label="Summary">
          {segments.map((c) => (
            <button
              key={c.key}
              type="button"
              className={`card card--${c.key}${filter === c.key ? ' card--active' : ''}`}
              aria-pressed={filter === c.key}
              onClick={() => setFilter(filter === c.key ? 'all' : c.key)}
            >
              <span className="card__count">{c.count}</span>
              <span className="card__text">
                <span className="card__title">{c.title}</span>
                <span className="card__hint">{c.hint}</span>
              </span>
            </button>
          ))}
        </section>

        {first && StartIcon && first.group !== 'healthy' && (
          <section className={`start start--${first.group}`} aria-labelledby="start-title">
            <span className="start__icon" aria-hidden="true">
              <StartIcon size={20} />
            </span>
            <div className="start__text">
              <h2 className="start__eyebrow" id="start-title">
                Start here
              </h2>
              <p className="start__title">
                <span className="mono">{first.sku}</span> {first.productName}
                <span className="start__label"> · {first.label}</span>
              </p>
              <p className="start__action">{first.nextAction}</p>
            </div>
            <button type="button" className="btn btn--quiet" onClick={(e) => openDetails(first.sku, e.currentTarget)}>
              Why this first
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </section>
        )}

        <section className="list" aria-labelledby="table-title">
          <div className="table-head">
            <div>
              <h2 id="table-title">
                {filter === 'all' ? 'All SKUs, most urgent first' : `${segments.find((c) => c.key === filter)?.title} only`}
                <span className="count-chip">{visible.length}</span>
              </h2>
              <p className="muted small">Select a row for the inputs, the rule that fired, and backup options.</p>
            </div>
            {filter !== 'all' && (
              <button type="button" className="btn btn--ghost btn--small" onClick={() => setFilter('all')}>
                Show all
              </button>
            )}
          </div>
          {visible.length === 0 && filter !== 'all' ? (
            <div className="empty">
              <Inbox size={28} aria-hidden="true" />
              <p className="empty__title">{EMPTY_COPY[filter].title}</p>
              <p className="muted">{EMPTY_COPY[filter].body}</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">SKU</th>
                    <th scope="col">Product</th>
                    <th scope="col">Primary supplier</th>
                    <th scope="col" className="num">
                      Stock
                    </th>
                    <th scope="col" className="num">
                      Est. days of cover
                    </th>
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
                      <td data-label="Product" className="product">
                        {r.productName}
                      </td>
                      <td data-label="Primary supplier">
                        <Supplier name={r.primary.supplier} />
                      </td>
                      <td className="num" data-label="Stock">
                        {r.primaryIsFresh ? (
                          r.primary.quantity
                        ) : (
                          <span className="unverified">
                            Unverified
                            <span className="unverified__sub">last reported {r.primary.quantity}</span>
                          </span>
                        )}
                      </td>
                      <td className="num" data-label="Est. days of cover">
                        {r.primaryIsFresh ? (
                          <span className={r.daysOfCover === null ? 'muted' : undefined}>{formatCover(r.daysOfCover)}</span>
                        ) : (
                          <span className="muted">Not current</span>
                        )}
                      </td>
                      <td data-label="Last update">
                        <span title={r.primary.lastSyncedAt} className={r.primaryIsFresh ? undefined : 'age--stale'}>
                          {formatAge(r.primaryAgeHours)}
                        </span>
                      </td>
                      <td data-label="Status">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="action" data-label="Next action">
                        {r.nextAction}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      <footer className="footer">
        Independent concept demo, not an official Flxpoint product. The triage rules are illustrative demo rules, not a description of how
        Flxpoint works. All sample data is synthetic. Everything runs in your browser; nothing is uploaded to a server.
      </footer>

      <DetailPanel result={selected} onClose={closeDetails} />
    </div>
  )
}
