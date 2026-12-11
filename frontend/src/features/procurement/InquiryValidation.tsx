import React, { useState, useEffect } from 'react'
import RollingNumber from '../../components/ui/RollingNumber'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge, ChipPIC } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import type { Screen, BadgeStatus } from '../../app/types'
import { useInquiryBoard } from '../../hooks/useInquiryBoard'
import { useCatalogList } from '../../hooks/useCatalogList'
import { useInventorySummary } from '../../hooks/useInventory'
import type { AlternativeOffer } from '../../app/types'
import { Skeleton } from '../../components/ui/SkeletonLoader'
import { useAppSettings } from '../../hooks/useAppSettings'
import Money, { MoneyHint } from '../../components/ui/Money'

const RejectTicketModal = ({ ticketRef, onClose, onReject }: {
  ticketRef: string
  onClose: () => void
  onReject: (reason: string, alternative: AlternativeOffer) => Promise<void>
}) => {
  const sizes = useCatalogList('/catalog/sizes')
  const conditions = useCatalogList('/catalog/conditions')
  const [reason, setReason] = useState('')
  // Loss reasons from System settings: picked from a list so the Loss reasons
  // chart groups them, with "Other" for anything not on it.
  const lossReasons = useAppSettings()?.reasons.loss ?? []
  const [picked, setPicked] = useState('')
  const [altSize, setAltSize] = useState('')
  const [altCondition, setAltCondition] = useState('')
  const [altQuantity, setAltQuantity] = useState('')
  const [altPrice, setAltPrice] = useState('')
  const [altNotes, setAltNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')

  const submit = async () => {
    setSubmitting(true)
    setSubmitError('')
    try {
      await onReject(reason.trim(), {
        containerSizeId: altSize || undefined,
        containerConditionId: altCondition || undefined,
        quantity: altQuantity ? Number(altQuantity) : undefined,
        askingPrice: altPrice ? Number(altPrice) : undefined,
        notes: altNotes.trim() || undefined,
      })
    } catch (error: any) {
      setSubmitError(error.response?.data?.error?.message ?? 'Could not reject this ticket. Please try again.')
      setSubmitting(false)
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" style={{ width: 500 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">Reject {ticketRef}</div>
          <Btn variant="ghost" sm onClick={onClose} ariaLabel="Close"><Ic n={I.x} size={16} /></Btn>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label htmlFor="reject-reason" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Reason (required)</label>
            {lossReasons.length > 0 && (
              <select
                id="reject-reason" className="inp" value={picked}
                style={{ marginBottom: picked === 'other' ? 8 : 0 }}
                onChange={e => { setPicked(e.target.value); setReason(e.target.value === 'other' ? '' : e.target.value) }}
              >
                <option value="">Choose a reason…</option>
                {lossReasons.map(r => <option key={r} value={r}>{r}</option>)}
                <option value="other">Other…</option>
              </select>
            )}
            {(lossReasons.length === 0 || picked === 'other') && (
              <textarea id={lossReasons.length ? undefined : 'reject-reason'} className="inp" rows={3} value={reason} onChange={e => setReason(e.target.value)} placeholder="Why isn't this ticket viable as-is?" style={{ height: 'auto', padding: '8px 12px' }} />
            )}
          </div>
          <div style={{ borderTop: '1px solid var(--border-s)', paddingTop: 12 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--t1)', marginBottom: 8 }}>Alternative changes (optional)</div>
            <div style={{ fontSize: 11.5, color: 'var(--t4)', marginBottom: 10 }}>Change at least one size, condition, quantity, or price field to give Sales an alternative they can apply. Notes alone are context only.</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 4 }}>Size</label>
                <select className="inp" value={altSize} onChange={e => setAltSize(e.target.value)}>
                  <option value="">Unchanged</option>
                  {sizes.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 4 }}>Condition</label>
                <select className="inp" value={altCondition} onChange={e => setAltCondition(e.target.value)}>
                  <option value="">Unchanged</option>
                  {conditions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 4 }}>Quantity</label>
                <input className="inp" type="number" min={1} value={altQuantity} onChange={e => setAltQuantity(e.target.value)} placeholder="Unchanged" />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 4 }}>Asking price (USD)</label>
                <input className="inp" type="number" min={0} value={altPrice} onChange={e => setAltPrice(e.target.value)} placeholder="Unchanged" />
                <MoneyHint value={altPrice} />
              </div>
            </div>
            <div style={{ marginTop: 10 }}>
              <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 4 }}>Notes</label>
              <textarea className="inp" rows={2} value={altNotes} onChange={e => setAltNotes(e.target.value)} placeholder="Any context that doesn't fit the fields above" style={{ height: 'auto', padding: '8px 12px' }} />
            </div>
          </div>
          {submitError && <div className="validation-error" role="alert"><Ic n={I.warning} size={14} /> {submitError}</div>}
        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>Cancel</button>
          <button className="btn btn-danger" disabled={!reason.trim() || submitting} onClick={submit}>
            {submitting ? 'Rejecting…' : 'Reject Ticket'}
          </button>
        </div>
      </div>
    </div>
  )
}

const ticketAge = (createdAt: string) => {
  const hours = Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 36e5))
  if (hours < 1) return 'Just arrived'
  if (hours < 24) return `${hours}h waiting`
  return `${Math.floor(hours / 24)}d waiting`
}

const validationStatusLabel = (status: string) => status === 'Under Review' ? 'Approved / Ready to Quote' : status

const validationStatusTone = (status: string) => ({
  'Under Review': 'ok',
  'Validation Rejected': 'bad',
  'Quotation Rejected': 'bad',
  'Quotation Created': 'info',
  'Converted to Sale': 'ok',
}[status] || '')

const ValidationQueueItem = ({ ticket, active, onSelect }: { ticket: any; active: boolean; onSelect: () => void }) => (
  <button className={`validation-queue-item${active ? ' active' : ''}`} onClick={onSelect} type="button">
    <div className="validation-queue-topline">
      <span className="ref-id">{ticket.ref}</span>
      <span className={`validation-age${ticketAge(ticket.createdAt).includes('d waiting') ? ' overdue' : ''}`}>{ticketAge(ticket.createdAt)}</span>
    </div>
    <div className="validation-company">{ticket.company || 'Unnamed company'}</div>
    <div className="validation-contact">{ticket.contact || 'No contact'} · {ticket.pic}</div>
    <div className="validation-spec-line">
      <span>{ticket.size}</span><span>{ticket.condition}</span><span>{ticket.quantity} unit{ticket.quantity === 1 ? '' : 's'}</span>
    </div>
    <div className="validation-location"><Ic n={I.map} size={12} /> {ticket.location}</div>
  </button>
)

const InfoBox = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="field">
    <div className="field-label">{label}</div>
    <div className="field-value">{children}</div>
  </div>
)

// Live sellable stock for a spec. Lifted out of the widget so the decision
// buttons can react to it (no sellable stock = approving needs a second look).
const useStockCheck = (size: string, condition: string) => {
  const [stock, setStock] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    setStock(null)
    if (!size || !condition || size === '—' || condition === '—') {
      setLoading(false)
      return
    }
    setLoading(true)
    api.get('/inventory/stock-check', { params: { size, condition } })
      .then(res => { if (res.data.success) setStock(res.data.data) })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [size, condition])
  const physical = Number(stock?.total_available || 0)
  const reserved = Number(stock?.total_reserved || 0)
  const sellable = stock ? Number(stock.total_sellable ?? Math.max(0, physical - reserved)) : null
  return { stock, loading, physical, reserved, sellable }
}

const LiveStockWidget = ({ check }: { check: ReturnType<typeof useStockCheck> }) => {
  const { stock, loading, physical, reserved, sellable } = check
  if (loading) return <div className="stock-panel"><span className="empty-line">Checking yard stock…</span></div>
  if (!stock || sellable == null) return null
  const tone = sellable === 0 ? 'bad' : sellable <= 2 ? 'warn' : 'ok'
  const verdict = sellable === 0 ? 'No sellable stock' : sellable <= 2 ? 'Low stock' : 'In stock'

  return (
    <div className="stock-panel">
      <div className="stock-head">
        <span className="field-label" style={{ margin: 0 }}>Yard stock for this spec</span>
        <span className={`status ${tone}`}>{verdict}</span>
      </div>
      <div className="stock-nums">
        <div><span className="stat-value"><RollingNumber value={sellable} /></span><span className="stat-sub">sellable</span></div>
        <div><span className="stat-value"><RollingNumber value={reserved} /></span><span className="stat-sub">reserved</span></div>
        <div><span className="stat-value"><RollingNumber value={physical} /></span><span className="stat-sub">physical</span></div>
      </div>
      {stock.depots && stock.depots.length > 0 ? (
        <div className="depot-list">
          {stock.depots.map((d: any, idx: number) => (
            <span key={idx} className="depot-chip">
              <b>{d.depot}</b> {d.sellable ?? Math.max(0, Number(d.available || 0) - Number(d.reserved || 0))} sellable · {d.reserved} reserved
            </span>
          ))}
        </div>
      ) : (
        <div className="empty-line" style={{ marginTop: 10 }}>No depot holds this exact size and condition.</div>
      )}
    </div>
  )
}

const TicketDecisionPanel = ({ t, onApprove, onReject, processing }: {
  t: any
  onApprove?: () => void
  onReject?: () => void
  processing?: boolean
}) => {
  const check = useStockCheck(t.size, t.condition)
  const noStock = check.sellable === 0
  const approve = async () => {
    if (!onApprove) return
    if (noStock) {
      const { confirmed } = await askConfirm({
        title: `Approve ${t.ref} without stock?`,
        message: `There is no sellable ${t.size} ${t.condition} in the yard right now. Sales will be able to quote it anyway.`,
        confirmLabel: 'Approve anyway',
      })
      if (!confirmed) return
    }
    onApprove()
  }
  return (
  <section className="validation-detail-card">
      <div className="validation-detail-header">
        <div style={{ minWidth: 0 }}>
          <h2 className="validation-detail-title">{t.company}</h2>
          <div className="validation-detail-meta">{t.contact || 'No contact'} · <span className="ref-id">{t.ref}</span> · requested by {t.pic || 'no PIC'}</div>
        </div>
        <Badge status={t.status as BadgeStatus} />
      </div>
      <div className="validation-detail-body">
        <div className="validation-info-grid">
          <InfoBox label="Location">{t.location}</InfoBox>
          <InfoBox label="Size">{t.size}</InfoBox>
          <InfoBox label="Condition">{t.condition}</InfoBox>
          <InfoBox label="Quantity">{t.quantity}</InfoBox>
          <InfoBox label="Needed by">{t.neededBy}</InfoBox>
          <InfoBox label="Target price">{t.price != null ? <Money value={t.price} /> : '—'}</InfoBox>
        </div>

        <LiveStockWidget check={check} />

        <div className="validation-info-grid two">
          <InfoBox label="Received">{t.date}</InfoBox>
          <InfoBox label="Status">{t.status}</InfoBox>
        </div>

        <div className="validation-note-box">
          <div className="field-label">Description</div>
          <div style={{ fontSize: 13, color: 'var(--t2)', lineHeight: 1.55 }}>{t.description || 'No description.'}</div>
        </div>

        {t.rejectionReason && (
          <div className="validation-note-box">
            <div className="field-label"><span className="status bad">Rejection reason</span></div>
            <div style={{ fontSize: 13, color: 'var(--t2)', lineHeight: 1.55 }}>{t.rejectionReason}</div>
          </div>
        )}

        {(t.altSize || t.altCondition || t.altQuantity != null || t.altAskingPrice != null || t.altNotes) && (
          <div className="validation-note-box">
            <div className="field-label"><span className="status warn">Alternative offer</span></div>
            <div className="depot-list" style={{ marginTop: 0, marginBottom: t.altNotes ? 8 : 0 }}>
              {t.altSize && <span className="depot-chip">{t.altSize}</span>}
              {t.altCondition && <span className="depot-chip">{t.altCondition}</span>}
              {t.altQuantity != null && <span className="depot-chip">Qty {t.altQuantity}</span>}
              {t.altAskingPrice != null && <span className="depot-chip"><Money value={t.altAskingPrice} /></span>}
            </div>
            {t.altNotes && <div style={{ fontSize: 13, color: 'var(--t2)', lineHeight: 1.55 }}>{t.altNotes}</div>}
          </div>
        )}
      </div>
      <div className="validation-detail-footer">
        <div className={`validation-decision-hint${noStock ? ' alert' : ''}`} role={noStock ? 'status' : undefined}>
          {noStock
            ? <span className="status bad">No sellable stock for this spec. Rejecting with an alternative is usually the right call.</span>
            : 'Check the spec and sellable stock before deciding.'}
        </div>
        <div className="validation-decision-actions">
          {onReject && <button type="button" className={`btn ${noStock ? 'btn-primary' : 'btn-secondary'}`} onClick={onReject} disabled={processing}>Reject with reason</button>}
          {onApprove && <button type="button" className={`btn ${noStock ? 'btn-secondary' : 'btn-primary'}`} onClick={approve} disabled={processing}><Ic n={I.check} size={14} /> {processing ? 'Approving…' : noStock ? 'Approve anyway' : 'Approve'}</button>}
        </div>
      </div>
  </section>
  )
}

const InquiryValidation = ({ onNav }: { onNav?: (s: Screen) => void }) => {
  const [revision, setRevision] = useState(0)
  // With no inventory loaded every ticket reads "Out of stock", which looks like a
  // stock problem rather than missing data. Flag it once at the top instead.
  const inventorySummary = useInventorySummary()
  const noInventory = inventorySummary != null && Number(inventorySummary.total_records ?? 0) === 0
  const { data: tickets, loading, loadError } = useInquiryBoard(revision)
  const [rejectingId, setRejectingId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [view, setView] = useState<'queue' | 'history'>('queue')
  const [historyStatus, setHistoryStatus] = useState('All history')
  const [processingId, setProcessingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [picFilter, setPicFilter] = useState('')

  const pics = [...new Set(tickets.map((t: any) => t.pic).filter(Boolean))].sort() as string[]
  const term = search.trim().toLowerCase()
  const searched = tickets.filter((t: any) =>
    (!picFilter || t.pic === picFilter) &&
    (!term || [t.company, t.contact, t.ref, t.size, t.condition, t.location].some(v => String(v).toLowerCase().includes(term)))
  )
  const queue = searched.filter((t: any) => t.status === 'Pending Validation')
    .sort((a: any, b: any) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
  const history = searched.filter((t: any) => t.status !== 'Pending Validation')
    .filter((t: any) => historyStatus === 'All history' || t.status === historyStatus)
  const selected = tickets.find((t: any) => t.id === selectedId)
  const queueIds = queue.map((ticket: any) => ticket.id).join(',')
  const approvedCount = tickets.filter((t: any) => t.status === 'Under Review').length
  const validationRejectedCount = tickets.filter((t: any) => t.status === 'Validation Rejected').length

  useEffect(() => {
    if (view !== 'queue') return
    if (!queue.some((ticket: any) => ticket.id === selectedId)) setSelectedId(queue[0]?.id ?? null)
  }, [view, selectedId, queueIds])

  const approve = async (id: string) => {
    setError('')
    setProcessingId(id)
    try {
      await api.post(`/leads/inquiries/${id}/validate`, { approved: true })
      toast('Inquiry approved and released to Sales for quotation.', 'success')
      setRevision(v => v + 1)
    } catch (err: any) {
      setError(err.response?.data?.error?.message ?? 'Could not approve this ticket.')
    } finally {
      setProcessingId(null)
    }
  }

  const reject = async (id: string, reason: string, alternative: AlternativeOffer) => {
    setError('')
    try {
      await api.post(`/leads/inquiries/${id}/validate`, {
        approved: false,
        rejectionReason: reason,
        altContainerSizeId: alternative.containerSizeId,
        altContainerConditionId: alternative.containerConditionId,
        altQuantity: alternative.quantity,
        altAskingPrice: alternative.askingPrice,
        altNotes: alternative.notes,
      })
      setRejectingId(null)
      toast('Inquiry returned to Sales with your feedback.', 'success')
      setRevision(v => v + 1)
    } catch (err: any) {
      setError(err.response?.data?.error?.message ?? 'Could not reject this ticket.')
      throw err
    }
  }

  const rejectingTicket = tickets.find((t: any) => t.id === rejectingId)

  return (
    <div className="page-scroll fill">
      <div className="page-header">
        <div>
          <h1 className="page-title">Inquiry validation</h1>
          <div className="page-desc">Check each request against sellable yard stock, then approve it for quoting or return it to Sales.</div>
        </div>
      </div>
      <div className="page-content validation-page">
        {noInventory && (
          <div role="status" className="notice notice-action">
            <span><b>No inventory loaded.</b> Every spec will read as out of stock until depot inventory is imported.</span>
            {onNav && <Btn variant="secondary" sm onClick={() => onNav('inventory-management')}>Import stock</Btn>}
          </div>
        )}

        <div className="stat-strip" aria-label="Validation counts">
          <div><div className="stat-label">Waiting for a decision</div><div className="stat-value"><RollingNumber value={queue.length} /></div><div className="stat-sub"><span className="status warn">with Procurement</span></div></div>
          <div><div className="stat-label">Approved, ready to quote</div><div className="stat-value"><RollingNumber value={approvedCount} /></div><div className="stat-sub"><span className="status ok">with Sales</span></div></div>
          <div><div className="stat-label">Returned to Sales</div><div className="stat-value"><RollingNumber value={validationRejectedCount} /></div><div className="stat-sub"><span className="status bad">rejected with a reason</span></div></div>
        </div>

        <div className="validation-controls">
          <div className="validation-view-switch" role="tablist" aria-label="Validation views">
            <button type="button" role="tab" aria-selected={view === 'queue'} className={view === 'queue' ? 'active' : ''} onClick={() => setView('queue')}>Needs validation <span>{queue.length}</span></button>
            <button type="button" role="tab" aria-selected={view === 'history'} className={view === 'history' ? 'active' : ''} onClick={() => setView('history')}>History</button>
          </div>
          <div className="validation-filters">
            <select className="sel" value={picFilter} onChange={e => setPicFilter(e.target.value)} aria-label="Filter by PIC"><option value="">All PICs</option>{pics.map(p => <option key={p} value={p}>{p}</option>)}</select>
            <div className="search-field"><Ic n={I.search} size={13} /><input placeholder="Search company, spec, location…" value={search} onChange={e => setSearch(e.target.value)} /></div>
          </div>
        </div>

        {(error || loadError) && <div className="validation-error"><Ic n={I.warning} size={14} /> {error || loadError}</div>}

        {view === 'queue' ? (
          <div className="validation-workspace">
            <aside className="validation-queue-panel">
              <div className="validation-panel-heading">
                <div><strong>Decision queue</strong><span>Oldest requests appear first</span></div>
                <span className="count-pill">{queue.length}</span>
              </div>
              <div className="validation-queue-list">
                {loading && tickets.length === 0 ? Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="validation-queue-item" aria-hidden="true" style={{ cursor: 'default' }}>
                    <div className="validation-queue-topline"><Skeleton width={84} height={10} /><Skeleton width={56} height={10} /></div>
                    <Skeleton width={`${54 + (i * 13) % 30}%`} height={13} style={{ marginBottom: 8 }} />
                    <Skeleton width={`${40 + (i * 17) % 30}%`} height={10} style={{ marginBottom: 8 }} />
                    <Skeleton width="62%" height={10} />
                  </div>
                )) : queue.map((ticket: any) => (
                  <ValidationQueueItem key={ticket.id} ticket={ticket} active={ticket.id === selectedId} onSelect={() => setSelectedId(ticket.id)} />
                ))}
                {!loading && queue.length === 0 && (
                  <div className="validation-empty success"><span><Ic n={I.check} size={22} /></span><strong>Queue cleared</strong><p>There are no inquiries waiting for Procurement.</p></div>
                )}
              </div>
            </aside>
            <div className="validation-detail-panel">
              {selected && selected.status === 'Pending Validation' ? (
                <TicketDecisionPanel t={selected} onApprove={() => approve(selected.id)} onReject={() => setRejectingId(selected.id)} processing={processingId === selected.id} />
              ) : (
                <div className="validation-empty"><Ic n={I.inquiry} size={26} /><strong>Select an inquiry</strong><p>Choose a ticket from the queue to inspect its requirements and live stock.</p></div>
              )}
            </div>
          </div>
        ) : (
          <section className="validation-history-card">
            <div className="validation-history-toolbar">
              <div><strong>Decision history</strong><span>Validation outcomes and downstream progress</span></div>
              <select className="sel" aria-label="Filter by outcome" value={historyStatus} onChange={e => setHistoryStatus(e.target.value)}>
                {['All history', 'Under Review', 'Validation Rejected', 'Quotation Created', 'Quotation Rejected', 'Converted to Sale'].map(status => <option key={status} value={status}>{validationStatusLabel(status)}</option>)}
              </select>
            </div>
            <div className="validation-history-table-wrap">
              <table className="crm validation-history-table">
                <thead><tr><th>Inquiry</th><th>Company</th><th>Request</th><th>PIC</th><th>Received</th><th>Outcome</th></tr></thead>
                <tbody>
                  {history.map((ticket: any) => (
                    <tr key={ticket.id}>
                      <td><span className="ref-id">{ticket.ref}</span></td>
                      <td><strong>{ticket.company}</strong><small>{ticket.contact}</small></td>
                      <td>{ticket.size} · {ticket.condition}<small>{ticket.quantity} unit{ticket.quantity === 1 ? '' : 's'} · {ticket.location}</small></td>
                      <td><ChipPIC label={ticket.pic} /></td>
                      <td>{ticket.date}</td>
                      <td><span className={`status ${validationStatusTone(ticket.status)}`}>{validationStatusLabel(ticket.status)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!loading && history.length === 0 && <div className="validation-empty"><Ic n={I.search} size={22} /><strong>No matching history</strong><p>Try a different PIC, status, or search term.</p></div>}
            </div>
          </section>
        )}
      </div>
      {rejectingTicket && (
        <RejectTicketModal
          ticketRef={rejectingTicket.ref}
          onClose={() => setRejectingId(null)}
          onReject={(reason, alternative) => reject(rejectingTicket.id, reason, alternative)}
        />
      )}
    </div>
  )
}


export default InquiryValidation
