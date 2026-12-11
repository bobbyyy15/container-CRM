import React, { useState, useEffect, useRef } from 'react'
import RollingNumber from '../../components/ui/RollingNumber'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge, ChipPIC } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import RecordDetailModal from '../../components/ui/RecordDetailModal'
import EmptyTableState from '../../components/ui/EmptyTableState'
import { TableSkeleton } from '../../components/ui/SkeletonLoader'
import RefreshButton from '../../components/ui/RefreshButton'
import { confirmDelete } from '../../lib/deleteRecord'
import type { Screen, BadgeStatus } from '../../app/types'
import { NewInquiryDialog, QuotationDialog, type InquiryOption, type WarmLeadOption } from '../pipeline/PipelineDialogs'
import { useInquiries } from '../../hooks/useInquiries'
import { useWarmLeads } from '../../hooks/useWarmLeads'
import Money from '../../components/ui/Money'

const InquiryList = ({ role }: { role?: string }) => {
  const [revision, setRevision] = useState(0)
  const [showNewInquiry, setShowNewInquiry] = useState(false)
  const [quotationInquiryId, setQuotationInquiryId] = useState<string | null>(null)
  const [viewRow, setViewRow] = useState<any>(null)
  // Admins see every PIC's inquiries; the PIC filter below narrows the view.
  const INQUIRIES = useInquiries(revision, 'active', role === 'admin' ? 'all' : undefined)
  const warmLeads = useWarmLeads(revision)
  const [tab, setTab] = useState('All')
  const [lookup, setLookup] = useState('')
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; colField: string; colLabel: string } | null>(null);
  // These match the real inquiry.status values the backend actually sets (see
  // 031_inquiry_ticketing_and_notifications.sql) -- not a larger aspirational list.
  const tabs = ['All', 'Pending Validation', 'Under Review', 'Validation Rejected']
  const TAB_LABEL: Record<string, string> = { 'Pending Validation': 'Pending validation', 'Under Review': 'Approved', 'Validation Rejected': 'Validation rejected' }
  const [channel, setChannel] = useState('')
  const [picFilter, setPicFilter] = useState('')
  const pics = [...new Set(INQUIRIES.map(r => r.pic).filter(Boolean))].sort() as string[]
  const [actionError, setActionError] = useState('')
  const [addingWarmLeadId, setAddingWarmLeadId] = useState<string | null>(null)

  const handleDelete = (row: any) => confirmDelete({
    what: 'Inquiry',
    name: row.ref,
    endpoint: `/leads/inquiries/${row.id}`,
    cacheKey: 'leads:inquiries',
    onDeleted: () => setRevision(v => v + 1),
  })

  const applyAlternative = async (id: string) => {
    setActionError('')
    try {
      await api.post(`/leads/inquiries/${id}/apply-alternative`)
      setRevision(v => v + 1)
    } catch (err: any) {
      setActionError(err.response?.data?.error?.message ?? 'Could not apply the alternative offer.')
    }
  }

  const addToWarmLeads = async (id: string) => {
    setActionError('')
    setAddingWarmLeadId(id)
    try {
      await api.post(`/leads/inquiries/${id}/add-to-warm-leads`)
      toast('Inquiry added to Warm Leads.', 'success')
      setRevision(value => value + 1)
    } catch (err: any) {
      setActionError(err.response?.data?.error?.message ?? 'Could not add the inquiry to Warm Leads.')
    } finally {
      setAddingWarmLeadId(null)
    }
  }

  const filtered = INQUIRIES.filter(r => {
    const tabMatch = tab === 'All' || r.status === tab
    const term = lookup.trim().toLowerCase()
    const channelMatch = !channel || r.channel === channel
    const picMatch = !picFilter || r.pic === picFilter
    // Phone matching ignores formatting so "2065550088" finds "+1-206-555-0088".
    const digits = term.replace(/\D/g, '')
    const phoneMatch = digits.length >= 4 && String(r.phone).replace(/\D/g, '').includes(digits)
    return tabMatch && channelMatch && picMatch && (!term
      || phoneMatch
      || [r.company, r.contact, r.ref, r.category, r.phone, r.email].some(value => String(value).toLowerCase().includes(term)))
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {showNewInquiry && (
        <NewInquiryDialog
          isAdmin={role === 'admin'}
          warmLeads={warmLeads as WarmLeadOption[]}
          initialIdentity={lookup.trim() || undefined}
          onClose={() => setShowNewInquiry(false)}
          onSaved={() => { setShowNewInquiry(false); setRevision(value => value + 1); }}
        />
      )}
      {quotationInquiryId && (
        <QuotationDialog
          inquiries={INQUIRIES as InquiryOption[]}
          initialId={quotationInquiryId}
          onClose={() => setQuotationInquiryId(null)}
          onSaved={() => setRevision(value => value + 1)}
        />
      )}
      <div className="page-header">
        <div>
          <h1 className="page-title">Inquiries</h1>
          <div className="page-desc">Look up a caller by phone, email or company before logging a new inquiry.</div>
        </div>
        <div className="page-actions">
          <RefreshButton cacheKey="leads:inquiries" label="Inquiries" onRefresh={() => setRevision(v => v + 1)} />
          <ExportMenu data={filtered} filename="inquiries" />
          <Btn variant="primary" sm onClick={() => setShowNewInquiry(true)}><Ic n={I.plus} size={13} /> New inquiry</Btn>
        </div>
      </div>

      <div className="stat-strip in-page" aria-label="Inquiry counts">
        {[
          { label: 'Pending validation', val: INQUIRIES.filter(r => r.status === 'Pending Validation').length, tone: 'warn', sub: 'with Procurement' },
          { label: 'Approved', val: INQUIRIES.filter(r => r.status === 'Under Review').length, tone: 'ok', sub: 'ready to quote' },
          { label: 'Validation rejected', val: INQUIRIES.filter(r => r.status === 'Validation Rejected').length, tone: 'bad', sub: 'returned by Procurement' },
          { label: 'Quotation rejected', val: INQUIRIES.filter(r => r.status === 'Quotation Rejected').length, tone: 'bad', sub: 'customer said no' },
        ].map(s => (
          <div key={s.label} className="stat-cell">
            <div className="stat-label">{s.label}</div>
            <div className="stat-value"><RollingNumber value={s.val.toLocaleString()} /></div>
            <div className="stat-sub"><span className={`status ${s.tone}`}>{s.sub}</span></div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="tabs">
        {tabs.map(t => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>{TAB_LABEL[t] ?? t}</button>
        ))}
      </div>

      {/* Toolbar */}
      <div className="toolbar">
        <div className="search-field">
          <Ic n={I.search} size={13} />
          <input placeholder="Phone, email, company or ref…" aria-label="Search inquiries" value={lookup} onChange={e => setLookup(e.target.value)} />
        </div>
        <select className="sel" aria-label="Channel" value={channel} onChange={e => setChannel(e.target.value)}><option value="">All channels</option><option value="Email">Email</option><option value="Direct">Direct</option></select>
        <select className="sel" aria-label="PIC" value={picFilter} onChange={e => setPicFilter(e.target.value)}><option value="">All PICs</option>{pics.map(p => <option key={p} value={p}>{p}</option>)}</select>
        {lookup.trim() && (
          <div className="toolbar-right">
            <span className="count-label" role="status">
              {filtered.length === 0 ? 'No inquiries match' : `${filtered.length} ${filtered.length === 1 ? 'match' : 'matches'}`}
            </span>
            <Btn variant="ghost" sm onClick={() => setLookup('')}><Ic n={I.x} size={13} /> Clear</Btn>
          </div>
        )}
      </div>
      {actionError && <div role="alert" className="inline-error">{actionError}</div>}

      {/* Table */}
      <div className="table-wrap">
        {contextMenu && (
          <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 999 }} onClick={() => setContextMenu(null)} onContextMenu={(e) => { e.preventDefault(); setContextMenu(null); }} />
            <div style={{ position: 'fixed', top: contextMenu.y, left: contextMenu.x, zIndex: 1000, background: 'var(--ws)', border: '1px solid var(--border)', borderRadius: 8, padding: '4px', boxShadow: '0 8px 24px rgba(0,0,0,0.15)', minWidth: 160 }}>
              <div 
                style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', borderRadius: 4, fontSize: 13, color: 'var(--t2)', fontWeight: 500 }}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--s2)'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                onClick={() => {
                  const dataToCopy = filtered.map((r: any) => r[contextMenu.colField]).filter(Boolean).join('\n');
                  navigator.clipboard.writeText(dataToCopy);
                  setContextMenu(null);
                  toast(`Copied ${filtered.map((r: any) => r[contextMenu.colField]).filter(Boolean).length} ${contextMenu.colLabel.toLowerCase()}.`, 'success');
                }}
              >
                <Ic n={I.copy} size={14} style={{ color: 'var(--brand)' }} />
                Copy Column ({contextMenu.colLabel})
              </div>
            </div>
          </>
        )}
        <table className="crm list">
          <thead>
            <tr>
              <th>Inquiry</th><th>Received</th><th>Channel</th>
              <th 
                style={{ cursor: 'context-menu' }} 
                title="Right-click to copy all companies"
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextMenu({ x: e.clientX, y: e.clientY, colField: 'company', colLabel: 'Companies' });
                }}
              >Company</th>
              <th 
                style={{ cursor: 'context-menu' }} 
                title="Right-click to copy all contacts"
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextMenu({ x: e.clientX, y: e.clientY, colField: 'contact', colLabel: 'Contacts' });
                }}
              >Contact</th>
              <th>Category</th><th>Size</th><th className="r">Qty</th><th>Needed by</th><th>Entry path</th><th>Status</th><th>PIC</th>
              <th className="col-actions"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          {INQUIRIES.loading && filtered.length === 0 ? (
            <TableSkeleton rows={8} cols={13} asTable={true} />
          ) : (
            <tbody>
              {filtered.length === 0 && (
                <EmptyTableState
                  colSpan={13}
                  icon={I.inquiry}
                  title="No inquiries found"
                  subtitle={lookup || channel || picFilter || tab !== 'All'
                    ? 'No inquiries match your filters. Try clearing the search or filter tab.'
                    : 'No inquiries have been raised yet.'}
                  actionLabel="New inquiry"
                  onAction={() => setShowNewInquiry(true)}
                />
              )}
            {filtered.map(row => (
              <tr key={row.ref}>
                <td><span className="ref-id">{row.ref}</span></td>
                <td>
                  <div className="cell-main">{row.date}</div>
                  <div className="cell-sub">{row.time}</div>
                </td>
                <td>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Ic n={( { Phone: I.phone, Email: I.mail, SMS: I.inquiry, RingCentral: I.phone } as Record<string, string>)[String(row.channel)] || I.inquiry} size={13} style={{ color: 'var(--t4)' }} />
                    {row.channel}
                  </span>
                </td>
                <td className="trunc" title={row.company} style={{ fontWeight: 500, maxWidth: 240 }}>{row.company}</td>
                <td>{row.contact || <span className="nil">—</span>}</td>
                <td className="trunc" title={row.category}>{row.category}</td>
                <td className="mono">{row.size}</td>
                <td className="r">{row.qty}</td>
                <td className="mono">{row.neededBy}</td>
                <td className="muted">{row.entryOrigin === 'direct' ? 'Direct inquiry' : 'From warm lead'}</td>
                <td><Badge status={row.status as BadgeStatus} /></td>
                <td><ChipPIC label={row.pic} /></td>
                <td className="col-actions">
                  <div className="row-actions">
                    <Btn variant="ghost" sm onClick={() => setViewRow(row)}>View</Btn>
                    {['Under Review', 'Quotation Rejected'].includes(row.status) && (
                      <Btn variant="ghost" sm onClick={() => setQuotationInquiryId(row.id)}>Quote</Btn>
                    )}
                    {row.status === 'Validation Rejected' && row.hasAlternative && (
                      <Btn variant="ghost" sm onClick={() => applyAlternative(row.id)}>Use alternative</Btn>
                    )}
                    {!row.sourceWarmLeadId && !row.backfilledWarmLeadId && (
                      <Btn variant="ghost" sm disabled={addingWarmLeadId === row.id} onClick={() => addToWarmLeads(row.id)}>
                        {addingWarmLeadId === row.id ? 'Adding…' : 'To warm lead'}
                      </Btn>
                    )}
                    {row.backfilledWarmLeadId && <span className="status ok" style={{ fontSize: 12.5, padding: '0 6px' }}>In warm leads</span>}
                    <Btn variant="ghost" sm className="icon-danger" title="Permanently delete this inquiry" ariaLabel={`Delete inquiry ${row.ref}`} onClick={() => handleDelete(row)}>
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
          title={`Inquiry ${viewRow.ref}`}
          onClose={() => setViewRow(null)}
          fields={[
            { label: 'Company', value: viewRow.company },
            { label: 'Contact', value: viewRow.contact },
            { label: 'Channel', value: viewRow.channel },
            { label: 'Entry path', value: viewRow.entryOrigin === 'direct' ? 'Direct inquiry' : 'From warm lead' },
            { label: 'Status', value: <Badge status={viewRow.status as BadgeStatus} /> },
            { label: 'Category', value: viewRow.category },
            { label: 'Container size', value: viewRow.size },
            { label: 'Condition', value: viewRow.condition },
            { label: 'Quantity', value: viewRow.qty },
            { label: 'Needed by', value: viewRow.neededBy },
            { label: 'PIC', value: viewRow.pic },
            { label: 'Received', value: `${viewRow.date} ${viewRow.time}` },
            ...(viewRow.rejectionReason ? [{ label: 'Rejection reason', value: viewRow.rejectionReason }] : []),
            ...(viewRow.altSize ? [{ label: 'Alternative size', value: viewRow.altSize }] : []),
            ...(viewRow.altCondition ? [{ label: 'Alternative condition', value: viewRow.altCondition }] : []),
            ...(viewRow.altQuantity != null ? [{ label: 'Alternative quantity', value: viewRow.altQuantity }] : []),
            ...(viewRow.altAskingPrice != null ? [{ label: 'Alternative asking price', value: <Money value={viewRow.altAskingPrice} /> }] : []),
            ...(viewRow.altNotes ? [{ label: 'Alternative offer notes', value: viewRow.altNotes }] : []),
          ]}
        />
      )}
    </div>
  )
}


export default InquiryList
