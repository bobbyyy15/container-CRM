import React, { useState, useEffect, useRef } from 'react'
import RollingNumber from '../../components/ui/RollingNumber'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge, ChipPIC } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import { exportColumns } from '../../lib/exporters'
import RecordDetailModal from '../../components/ui/RecordDetailModal'
import EmptyTableState from '../../components/ui/EmptyTableState'
import { TableSkeleton } from '../../components/ui/SkeletonLoader'
import RefreshButton from '../../components/ui/RefreshButton'
import { confirmDelete, confirmBulkDelete } from '../../lib/deleteRecord'
import BulkBar from '../../components/ui/BulkBar'
import { useRowSelection } from '../../hooks/useRowSelection'
import type { Screen, BadgeStatus } from '../../app/types'
import { QuotationDialog, SaleDialog, type InquiryOption, type QuotationOption } from '../pipeline/PipelineDialogs'
import { useQuotations } from '../../hooks/useQuotations'
import { useInquiries } from '../../hooks/useInquiries'
import { useAppSettings } from '../../hooks/useAppSettings'
import Money from '../../components/ui/Money'

const QuotationList = () => {
  // Common removal reasons from System settings, offered as one-click picks.
  const removalReasons = useAppSettings()?.reasons.removal ?? []
  const [revision, setRevision] = useState(0)
  const [showQuotation, setShowQuotation] = useState(false)
  const [saleQuotationId, setSaleQuotationId] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const [viewRow, setViewRow] = useState<any>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  // Whether it has gone out to the customer, which is the question people actually ask of
  // this list -- the detailed status is a second question.
  const [sentFilter, setSentFilter] = useState<'' | 'sent' | 'unsent'>('')
  const [picFilter, setPicFilter] = useState('')
  const quotes = useQuotations(revision)
  const inquiries = useInquiries(revision)
  // Every inquiry this customer has raised, closed ones included: pricing a repeat order
  // is done against what they asked for before, and the converted and lost ones are the
  // most telling of all. The working list leaves those out.
  const allInquiries = useInquiries(revision, 'all')
  const quotePics = [...new Set(quotes.map(q => q.pic).filter(Boolean))].sort() as string[]
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const handleDelete = (q: any) => confirmDelete({
    what: 'Quotation',
    name: q.ref,
    endpoint: `/deals/quotations/${q.id}`,
    cacheKey: 'deals:quotations',
    onDeleted: () => setRevision(value => value + 1),
  })

  const filteredQuotes = quotes.filter(q => {
    const term = search.trim().toLowerCase()
    const searchMatch = !term || [q.co, q.contact, q.ref, q.category].some(value => String(value).toLowerCase().includes(term))
    const statusMatch = !statusFilter || q.status === statusFilter
    const picMatch = !picFilter || q.pic === picFilter
    const sentMatch = !sentFilter || (sentFilter === 'sent' ? q.sent : !q.sent)
    return searchMatch && statusMatch && picMatch && sentMatch
  }).sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime())

  const selection = useRowSelection(filteredQuotes.map(q => q.id))

  const handleBulkDelete = async () => {
    if (bulkDeleting) return
    setBulkDeleting(true)
    try {
      await confirmBulkDelete({
        what: 'quotation',
        ids: selection.selected,
        endpoint: id => `/deals/quotations/${id}`,
        cacheKey: 'deals:quotations',
        detail: 'A quotation already converted to a Sale is protected.',
        onDeleted: deletedIds => {
          selection.remove(deletedIds)
          if (deletedIds.length) setRevision(value => value + 1)
        },
      })
    } finally {
      setBulkDeleting(false)
    }
  }

  const updateQuotationStatus = async (id: string, status: string) => {
    setActionError('')
    try {
      await api.patch(`/deals/quotations/${id}/status`, { status })
      setRevision(value => value + 1)
    } catch (error: any) {
      setActionError(error.response?.data?.error?.message ?? error.message ?? 'Could not update the quotation.')
    }
  }

  const quotationActions: Record<string, string[]> = {
    Draft: ['Sent', 'Accepted', 'Rejected'],
    Sent: ['Viewed', 'Accepted', 'Rejected'],
    Viewed: ['Accepted', 'Rejected'],
    Accepted: ['Rejected'],
  }

  const removeQuotation = async (target: any) => {
    const id = typeof target === 'string' ? target : target.id
    const rowObj = typeof target === 'object' ? target : (quotes as any[]).find(q => q.id === id)
    const companyName = rowObj?.co || ''
    const { confirmed, reason, checked } = await askReason({
      title: 'Remove quotation',
      message: 'Why should this quotation be removed?',
      confirmLabel: 'Remove',
      danger: true,
      suggestions: removalReasons,
      checkboxLabel: companyName
        ? `Block entire company (${companyName}) and all associated contacts`
        : 'Block entire company and all associated contacts',
    })
    if (!confirmed || !reason) return
    setActionError('')
    try {
      await api.post(`/leads/quotation/${id}/remove`, { reason, blockCompany: checked ?? false })
      toast(checked ? `Entire company ${companyName ? `"${companyName}" ` : ''}blocked. Open inquiries and quotations elsewhere were kept and their owners notified.` : 'Quotation removed', 'success')
      setRevision(value => value + 1)
    } catch (error: any) {
      setActionError(error.response?.data?.error?.message ?? error.message ?? 'Could not remove the quotation.')
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {showQuotation && (
        <QuotationDialog
          inquiries={inquiries as InquiryOption[]}
          onClose={() => setShowQuotation(false)}
          onSaved={() => setRevision(value => value + 1)}
        />
      )}
      {saleQuotationId && (
        <SaleDialog
          quotations={quotes as QuotationOption[]}
          initialId={saleQuotationId}
          onClose={() => setSaleQuotationId(null)}
          onSaved={() => setRevision(value => value + 1)}
        />
      )}
      <div className="page-header">
        <div>
          <h1 className="page-title">Quotations</h1>
          <div className="page-desc">Quotes raised from approved inquiries. Mark them as the customer responds, then record the sale.</div>
        </div>
        <div className="page-actions">
          <RefreshButton cacheKey="deals:quotations" label="Quotations" onRefresh={() => setRevision(value => value + 1)} />
          <ExportMenu filename="quotations" data={exportColumns(filteredQuotes, [
            ['Quote', q => q.ref], ['Date', q => q.date], ['Company', q => q.co], ['Contact', q => q.contact],
            ['Category', q => q.category], ['Size', q => q.size], ['Condition', q => q.condition], ['Qty', q => q.qty],
            ['Total sell (USD)', q => q.sellTotal], ['Est. profit (USD)', q => q.profit], ['Margin', q => `${Number(q.margin).toFixed(1)}%`],
            ['Sent', q => (q.sent ? 'Sent' : 'Unsent')], ['Status', q => q.status], ['Source', q => q.source], ['PIC', q => q.pic],
          ])} />
          <Btn variant="primary" sm onClick={() => setShowQuotation(true)}><Ic n={I.plus} size={13} /> New quotation</Btn>
        </div>
      </div>

      <div className="stat-strip in-page" aria-label="Quotations by status">
        {[
          { label: 'Draft', tone: 'off' },
          { label: 'Sent', tone: 'info' },
          { label: 'Viewed', tone: 'info' },
          { label: 'Accepted', tone: 'ok' },
          { label: 'Rejected', tone: 'bad' },
          { label: 'Converted', tone: 'ok' },
        ].map(s => (
          <div key={s.label} className="stat-cell">
            <div className="stat-label"><span className={`status ${s.tone}`}>{s.label}</span></div>
            <div className="stat-value"><RollingNumber value={quotes.filter(q => q.status === s.label).length.toLocaleString()} /></div>
          </div>
        ))}
      </div>

      <div className="toolbar">
        <div className="search-field"><Ic n={I.search} size={13} /><input placeholder="Search quotations…" aria-label="Search quotations" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <select className="sel" aria-label="Status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          <option value="Draft">Draft</option>
          <option value="Sent">Sent</option>
          <option value="Viewed">Viewed</option>
          <option value="Accepted">Accepted</option>
          <option value="Rejected">Rejected</option>
          <option value="Converted">Converted</option>
        </select>
        <select className="sel" value={sentFilter} onChange={e => setSentFilter(e.target.value as '' | 'sent' | 'unsent')} aria-label="Sent or unsent">
          <option value="">Sent and unsent</option>
          <option value="sent">Sent</option>
          <option value="unsent">Unsent</option>
        </select>
        <select className="sel" aria-label="PIC" value={picFilter} onChange={e => setPicFilter(e.target.value)}><option value="">All PICs</option>{quotePics.map(p => <option key={p} value={p}>{p}</option>)}</select>
        <BulkBar count={selection.selected.length} busy={bulkDeleting} onDelete={handleBulkDelete} />
      </div>
      {actionError && <div role="alert" className="inline-error">{actionError}</div>}
      <div className="table-wrap">
        <table className="crm list">
          <thead><tr>
            <th className="col-check">
              <input
                ref={selection.selectAllRef}
                type="checkbox"
                className="cb"
                checked={selection.allSelected}
                disabled={bulkDeleting || filteredQuotes.length === 0}
                aria-label="Select all visible quotations"
                onChange={e => selection.toggleAll(e.target.checked)}
              />
            </th>
            <th>Quote</th><th>Date</th><th>Company</th><th>Category</th><th>Size</th><th>Condition</th>
            <th className="r">Qty</th><th className="r">Total sell</th><th className="r">Est. profit</th>
            <th className="r">Margin</th><th>Sent</th><th>Status</th><th>Source</th><th>PIC</th><th className="col-actions"><span className="sr-only">Actions</span></th>
          </tr></thead>
          {quotes.loading && filteredQuotes.length === 0 ? (
            <TableSkeleton rows={8} cols={16} asTable={true} />
          ) : (
            <tbody>
              {filteredQuotes.length === 0 && (
                <EmptyTableState
                  colSpan={16}
                  icon={I.quote}
                  title="No quotations found"
                  subtitle={search || statusFilter || picFilter
                    ? 'No quotations match your filters. Try clearing the search or dropdowns.'
                    : 'No quotations have been raised yet.'}
                  actionLabel="New quotation"
                  onAction={() => setShowQuotation(true)}
                />
              )}
            {filteredQuotes.map(q => (
              <tr key={q.ref} className={selection.isSelected(q.id) ? 'selected' : undefined}>
                <td className="col-check">
                  <input
                    type="checkbox"
                    className="cb"
                    checked={selection.isSelected(q.id)}
                    disabled={bulkDeleting}
                    aria-label={`Select quotation ${q.ref}`}
                    onChange={() => selection.toggle(q.id)}
                  />
                </td>
                <td><span className="ref-id">{q.ref}</span></td>
                <td>{q.date}</td>
                <td>
                  <div className="cell-main">{q.co}</div>
                  <div className="cell-sub">{q.contact}</div>
                </td>
                <td className="trunc" title={q.category}>{q.category}</td>
                <td className="mono">{q.size}</td>
                <td className="muted">{q.condition}</td>
                <td className="r">{q.qty}</td>
                <td className="r revenue-cell"><Money value={q.sellTotal} /></td>
                <td className="r profit-cell"><Money value={q.profit} /></td>
                <td className="r">{q.margin.toFixed(1)}%</td>
                <td><span className={`status ${q.sent ? 'ok' : 'warn'}`}>{q.sent ? 'Sent' : 'Unsent'}</span></td>
                <td><Badge status={q.status as BadgeStatus} /></td>
                <td><span className="ref-id" style={{ color: 'var(--t3)' }}>{q.source || '—'}</span></td>
                <td><ChipPIC label={q.pic} /></td>
                <td className="col-actions">
                  <div className="row-actions">
                    <Btn variant="ghost" sm onClick={() => setViewRow(q)}>View</Btn>
                    {(quotationActions[q.status] || []).length > 0 && (
                      <select className="sel" value="" aria-label={`Update ${q.ref} status`} onChange={e => { if (e.target.value) updateQuotationStatus(q.id, e.target.value) }} style={{ minWidth: 128 }}>
                        <option value="">Change status…</option>
                        {quotationActions[q.status].map(status => <option key={status} value={status}>Mark {status}</option>)}
                      </select>
                    )}
                    {q.status === 'Accepted' && <Btn variant="ghost" sm onClick={() => setSaleQuotationId(q.id)}>Record sale</Btn>}
                    {q.status !== 'Converted' && <Btn variant="ghost" sm onClick={() => removeQuotation(q)}>Remove</Btn>}
                    <Btn variant="ghost" sm className="icon-danger" title="Permanently delete this quotation" ariaLabel={`Delete quotation ${q.ref}`} onClick={() => handleDelete(q)}>
                      <Ic n={I.removed} size={13} />
                    </Btn>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          )}
        </table>
      </div>
      {viewRow && (
        <RecordDetailModal
          title={`Quotation ${viewRow.ref}`}
          onClose={() => setViewRow(null)}
          fields={[
            { label: 'Company', value: viewRow.co },
            { label: 'Contact', value: viewRow.contact },
            { label: 'Status', value: <Badge status={viewRow.status as BadgeStatus} /> },
            { label: 'Category', value: viewRow.category },
            { label: 'Quantity', value: viewRow.qty },
            { label: 'Total sell', value: <Money value={viewRow.sellTotal} /> },
            { label: 'Est. profit', value: <Money value={viewRow.profit} /> },
            { label: 'Margin', value: `${viewRow.margin.toFixed(1)}%` },
            { label: 'Source inquiry', value: viewRow.source },
            { label: 'PIC', value: viewRow.pic },
            { label: 'Size', value: viewRow.size },
            { label: 'Condition', value: viewRow.condition },
            { label: 'Sent to customer', value: viewRow.sent ? 'Yes' : 'Not yet' },
            { label: 'Date', value: viewRow.date },
          ]}
          width={620}
          extra={(() => {
            const history = allInquiries
              .filter(i => (viewRow.companyId && i.companyId === viewRow.companyId)
                || (viewRow.contactId && i.contactId === viewRow.contactId))
              .sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime())
            return (
              <div style={{ borderTop: '1px solid var(--border-s)', paddingTop: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--t4)', textTransform: 'uppercase', letterSpacing: 0.3, marginBottom: 6 }}>
                  Inquiry history for this customer
                </div>
                {history.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--t4)' }}>No inquiries on record for this customer.</div>
                ) : (
                  <div style={{ maxHeight: 210, overflow: 'auto', border: '1px solid var(--border-s)', borderRadius: 8 }}>
                    <table className="crm" style={{ width: '100%' }}>
                      <thead><tr><th>Date</th><th>Size</th><th>Condition</th><th className="r">Qty</th><th>Status</th></tr></thead>
                      <tbody>
                        {history.map(h => (
                          <tr key={h.id}>
                            <td className="mono" style={{ fontSize: 11.5 }}>{h.date}</td>
                            <td style={{ fontSize: 12 }}>{h.size}</td>
                            <td style={{ fontSize: 12 }}>{h.condition}</td>
                            <td className="r mono" style={{ fontSize: 12 }}>{h.qty}</td>
                            <td><Badge status={h.status as BadgeStatus} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )
          })()}
        />
      )}
    </div>
  )
}

// ─── Sales Tracker ────────────────────────────────────────────────────────────

export default QuotationList
