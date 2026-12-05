import { useEffect, useRef } from 'react'
import type { TriageResult } from '../domain/types'
import { formatAge, formatCover, STALE_AFTER_HOURS } from '../domain/triage'
import { formatUtc } from '../format'
import { X } from 'lucide-react'
import { StatusBadge } from './StatusBadge'
import { SupplierMark, Supplier } from './marks'

interface Props {
  result: TriageResult | null
  onClose: () => void
}

export function DetailPanel({ result, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (result && !dialog.open) dialog.showModal()
    if (!result && dialog.open) dialog.close()
  }, [result])

  const r = result
  return (
    <dialog
      ref={ref}
      className="panel"
      aria-labelledby="panel-title"
      onClose={onClose}
      onClick={(e) => {
        // Click on the backdrop (outside the panel content) closes it.
        if (e.target === e.currentTarget) onClose()
      }}
    >
      {r && (
        <div className="panel__inner">
          <header className="panel__header">
            <div>
              <p className="panel__sku">{r.sku}</p>
              <h2 id="panel-title">{r.productName}</h2>
              <StatusBadge status={r.status} />
            </div>
            <button type="button" className="icon-btn panel__close" onClick={onClose} autoFocus>
              <X size={20} aria-hidden="true" />
              <span className="visually-hidden">Close details for {r.sku}</span>
            </button>
          </header>

          <section className={`callout callout--${r.group}`} aria-labelledby="next-step">
            <h3 id="next-step">What to do next</h3>
            <p className="callout__action">{r.nextAction}</p>
            {r.status === 'stale' && (
              <p>Until the feed is refreshed, treat the reported numbers as unconfirmed. This is not a confirmed stockout.</p>
            )}
          </section>

          <section aria-labelledby="why">
            <h3 id="why">Why</h3>
            <p className="rule">{r.ruleText}</p>
            <p>{r.explanation}</p>
          </section>

          <section aria-labelledby="inputs">
            <h3 id="inputs">Inputs</h3>
            <dl className="facts">
              <dt>Primary supplier</dt>
              <dd>
                <Supplier name={r.primary.supplier} />
              </dd>
              <dt>Reported stock</dt>
              <dd>
                {r.primary.quantity} units
                {!r.primaryIsFresh && <span className="muted"> (last reported, not current)</span>}
              </dd>
              <dt>Units sold, last 7 days</dt>
              <dd>
                {r.unitsSold7d} <span className="muted">(total for this SKU across suppliers)</span>
              </dd>
              <dt>Primary feed last updated</dt>
              <dd>
                {formatUtc(r.primary.lastSyncedMs)} <span className="muted">({formatAge(r.primaryAgeHours)})</span>
                <br />
                <span className="muted mono">{r.primary.lastSyncedAt}</span>
              </dd>
              <dt>Feed freshness</dt>
              <dd>
                {r.primaryIsFresh ? 'Fresh' : 'Stale'}{' '}
                <span className="muted">
                  ({r.primaryAgeHours.toFixed(1)} h old; stale after {STALE_AFTER_HOURS} h)
                </span>
              </dd>
              <dt>Days of cover</dt>
              <dd>
                {!r.primaryIsFresh ? (
                  <>Not shown, the feed is stale</>
                ) : r.daysOfCover === null ? (
                  <>No recent sales, so cover cannot be estimated</>
                ) : (
                  <>
                    {formatCover(r.daysOfCover)}{' '}
                    <span className="muted">
                      ({r.primary.quantity} ÷ ({r.unitsSold7d} ÷ 7) = {r.daysOfCover.toFixed(2)})
                    </span>
                  </>
                )}
              </dd>
              <dt>Source row</dt>
              <dd>Row {r.primary.line} of the CSV</dd>
            </dl>
          </section>

          <section aria-labelledby="backups">
            <h3 id="backups">Backup suppliers</h3>
            {r.backups.length === 0 ? (
              <p className="muted">No backup supplier on file for this SKU.</p>
            ) : (
              <ul className="backups">
                {r.backups.map((b) => (
                  <li key={b.supplier} className="backup">
                    <SupplierMark name={b.supplier} size={32} />
                    <div className="backup__body">
                    <div className="backup__top">
                      <strong>{b.supplier}</strong>
                      {r.suggestedBackup?.supplier === b.supplier && <span className="tag tag--suggest">Worth checking</span>}
                    </div>
                    <div>
                      {b.quantity} units ·{' '}
                      <span className={b.isFresh ? 'tag tag--fresh' : 'tag tag--stale'}>{b.isFresh ? 'Fresh feed' : 'Stale feed'}</span>{' '}
                      <span className="muted">updated {formatAge(b.ageHours)}</span>
                    </div>
                    {!b.isFresh && b.quantity > 0 && (
                      <p className="muted small">Its stock is not suggested because the feed is older than {STALE_AFTER_HOURS} hours.</p>
                    )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="note small">The app never switches suppliers. Any change is your decision.</p>
          </section>
        </div>
      )}
    </dialog>
  )
}
