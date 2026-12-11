import React, { useState, useEffect } from 'react'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import EmptyTableState from '../../components/ui/EmptyTableState'
import { TableSkeleton } from '../../components/ui/SkeletonLoader'
import RefreshButton from '../../components/ui/RefreshButton'
import type { Screen, BadgeStatus } from '../../app/types'
import { exportToCSV, exportColumns } from '../../lib/exporters'
import { confirmBulkDelete, confirmDelete } from '../../lib/deleteRecord'
import { formatPhoneNumber } from '../../lib/formatters'

const RemovedSheet = () => {
  const [showPaste, setShowPaste] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [blockCompany, setBlockCompany] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [revision, setRevision] = useState(0)
  const [data, setData] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [bulkDeleting, setBulkDeleting] = useState(false)

  const detectedCount = pasteText.split('\n').map(line => line.trim()).filter(Boolean).length

  const submitPaste = async () => {
    if (!detectedCount) return
    setSubmitting(true)
    try {
      const res = await api.post('/leads/removed/bulk', {
        text: pasteText,
        reason: blockCompany ? 'Added from Removed Sheet (Company Block)' : 'Added from Removed Sheet',
        blockCompany,
      })
      const matched = (res.data.data || []).filter((r: any) => r.company_name || r.contact_name).length
      if (blockCompany) {
        toast(`${detectedCount} ${detectedCount === 1 ? 'entry' : 'entries'} processed — matched companies blocked. Open inquiries and quotations were kept and their owners notified.`, 'success')
      } else {
        toast(`${detectedCount} ${detectedCount === 1 ? 'entry' : 'entries'} suppressed — ${matched} matched an existing CRM contact.`, 'success')
      }
      setPasteText('')
      setBlockCompany(false)
      setShowPaste(false)
      setRevision(r => r + 1)
    } catch (err: any) {
      toast(err.response?.data?.error?.message ?? 'Could not process the pasted list.', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRestore = async (row: any) => {
    const label = row.contact ? `${row.contact} (${row.co || 'Company'})` : (row.co || row.email || row.phone || 'this entry')
    const { confirmed } = await askConfirm({
      title: 'Restore Removed Record',
      message: `Are you sure you want to restore ${label}? They will be unblocked and restored back to their active pipeline stage.`,
      confirmLabel: 'Restore Record',
    })
    if (!confirmed) return

    try {
      await api.post(`/leads/removed/${row.id}/restore`)
      toast(`${label} has been restored back to active pipeline.`, 'success')
      setSelected(prev => prev.filter(id => id !== row.id))
      setRevision(r => r + 1)
    } catch (err: any) {
      toast(err.response?.data?.error?.message ?? 'Could not restore record.', 'error')
    }
  }

  const handleBulkRestore = async () => {
    if (!selected.length) return
    const count = selected.length
    const { confirmed } = await askConfirm({
      title: 'Restore Selected Records',
      message: `Are you sure you want to restore ${count} selected record${count === 1 ? '' : 's'}? They will be unblocked and restored back to their active pipeline stage.`,
      confirmLabel: `Restore ${count} Record${count === 1 ? '' : 's'}`,
    })
    if (!confirmed) return

    try {
      const results = await Promise.allSettled(
        selected.map(id => api.post(`/leads/removed/${id}/restore`))
      )
      const failed = results.filter(r => r.status === 'rejected').length
      if (failed > 0) {
        toast(`${count - failed} records restored, ${failed} failed.`, 'error')
      } else {
        toast(`${count} record${count === 1 ? '' : 's'} restored back to active pipeline.`, 'success')
      }
      setSelected([])
      setRevision(r => r + 1)
    } catch (err: any) {
      toast(err.response?.data?.error?.message ?? 'Could not restore records.', 'error')
    }
  }

  // Restore puts the record back in its pipeline stage. Delete erases the Removed
  // Sheet row instead: the identity stops being suppressed, but nothing re-enters the
  // pipeline -- which is what clearing this sheet out means.
  const deletedDetail = 'The entry leaves this sheet and the identity is no longer blocked from outreach; the pipeline record it came from is not restored.'

  const handleDeleteEntry = (row: any) => confirmDelete({
    what: 'removed entry',
    name: row.contact || row.co || row.email || row.phone || 'This entry',
    endpoint: `/leads/removed/${row.id}`,
    detail: deletedDetail,
    onDeleted: () => {
      setSelected(prev => prev.filter(id => id !== row.id))
      setRevision(r => r + 1)
    },
  })

  const handleBulkDelete = async () => {
    if (bulkDeleting) return
    setBulkDeleting(true)
    try {
      await confirmBulkDelete({
        what: 'removed entry',
        ids: selected,
        endpoint: id => `/leads/removed/${id}`,
        detail: deletedDetail,
        onDeleted: deletedIds => {
          const done = new Set(deletedIds)
          setSelected(prev => prev.filter(id => !done.has(id)))
          if (deletedIds.length) setRevision(r => r + 1)
        },
      })
    } finally {
      setBulkDeleting(false)
    }
  }

  useEffect(() => {
    api.get('/leads/removed').then(response => {
      if (response.data.success) setData((response.data.data || []).map((row: any) => ({
        id: row.id,
        date: new Date(row.created_at).toLocaleDateString(),
        type: row.identity_type,
        phone: formatPhoneNumber(row.contacts?.phone_direct || row.contacts?.phone_2 || (row.identity_type === 'phone' ? row.normalized_value : '')),
        email: row.contacts?.email_active || row.contacts?.email_2 || (row.identity_type === 'email' ? row.normalized_value : ''),
        co: row.companies?.name || '',
        contact: `${row.contacts?.first_name || ''} ${row.contacts?.last_name || ''}`.trim(),
        reason: row.reason,
        channel: row.source,
        by: row.profiles?.full_name || row.profiles?.email || 'System',
        prevStatus: 'Proceed',
        currStatus: 'Removed',
      })))
    }).catch(console.error).finally(() => setLoading(false))
  }, [revision])
  const [typeFilter, setTypeFilter] = useState<'' | 'phone' | 'email' | 'company' | 'contact'>('')
  const filtered = data.filter(row => {
    const term = search.trim().toLowerCase()
    const typeMatch = !typeFilter || row.type === typeFilter
    const searchMatch = !term || [row.co, row.contact, row.phone, row.email, row.reason]
      .some(value => String(value || '').toLowerCase().includes(term))
    return typeMatch && searchMatch
  })
  const allFilteredSelected = filtered.length > 0 && filtered.every(r => selected.includes(r.id))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Opt-outs</h1>
          <div className="page-desc">People and companies that asked not to be contacted, or whose email bounced. Everything here is left out of calls, texts and email automatically.</div>
        </div>
        <div className="page-actions">
          <RefreshButton label="Removed records" onRefresh={() => setRevision(r => r + 1)} />
          <ExportMenu filename="removed" data={exportColumns(data, [
            ['Date', r => r.date],
            ['Type', r => (r.type === 'company' ? 'Company block' : r.type === 'contact' ? 'Contact' : r.type === 'phone' ? 'Phone only' : r.type === 'email' ? 'Email only' : r.type)],
            ['Phone', r => r.phone], ['Email', r => r.email], ['Company', r => r.co], ['Contact', r => r.contact],
            ['Reason', r => r.reason], ['Channel', r => r.channel], ['Was', r => r.prevStatus], ['Now', r => r.currStatus], ['Added by', r => r.by],
          ])} />
          <Btn variant="primary" sm onClick={() => setShowPaste(true)}><Ic n={I.plus} size={13} /> Paste opt-outs</Btn>
        </div>
      </div>
      <div className="toolbar">
        <div className="search-field"><Ic n={I.search} size={13} /><input placeholder="Company, contact, phone or reason…" aria-label="Search opt-outs" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <select className="sel" aria-label="Type" value={typeFilter} onChange={e => setTypeFilter(e.target.value as any)}>
          <option value="">All types</option>
          <option value="company">Company block</option>
          <option value="contact">Contact opt-out</option>
          <option value="phone">Phone only</option>
          <option value="email">Email only</option>
        </select>
        <div className="toolbar-right">
          <span className="count-label">{filtered.length.toLocaleString()} records</span>
        </div>
      </div>
      {selected.length > 0 && (
        <div className="bulk-bar" role="toolbar" aria-label="Actions for selected records">
          <span className="bulk-count">{selected.length.toLocaleString()} selected</span>
          <button type="button" aria-label="Restore selected" onClick={handleBulkRestore}><Ic n={I.sync} size={14} /><span className="bb-label">Restore to pipeline</span></button>
          <button type="button" aria-label="Delete selected" disabled={bulkDeleting} onClick={handleBulkDelete}><Ic n={I.removed} size={14} /><span className="bb-label">{bulkDeleting ? 'Deleting…' : 'Delete from opt-outs'}</span></button>
          <button type="button" className="bulk-close" aria-label="Clear selection" onClick={() => setSelected([])}><Ic n={I.x} size={14} /></button>
        </div>
      )}
      <div className="table-wrap">
        <table className="crm list">
          <thead><tr>
            <th className="col-check">
              <input
                type="checkbox"
                className="cb"
                aria-label="Select all records"
                checked={allFilteredSelected}
                onChange={e => {
                  if (e.target.checked) {
                    setSelected(Array.from(new Set([...selected, ...filtered.map(r => r.id)])))
                  } else {
                    const filteredIds = new Set(filtered.map(r => r.id))
                    setSelected(selected.filter(id => !filteredIds.has(id)))
                  }
                }}
              />
            </th>
            <th>Date</th><th>Type</th><th>Phone</th><th>Email</th>
            <th>Company</th><th>Contact</th><th>Reason</th><th>Channel</th>
            <th>Was</th><th>Now</th><th>Added by</th>
            <th className="col-actions"><span className="sr-only">Actions</span></th>
          </tr></thead>
          {loading && data.length === 0 ? <TableSkeleton rows={10} cols={13} /> : (
          <tbody>
            {filtered.length === 0 && (
              <EmptyTableState
                colSpan={13}
                icon={I.removed}
                title="No removed records found"
                subtitle={data.length > 0
                  ? 'No records match your search or filter. Try clearing them.'
                  : 'Nothing has been opted out or bounced. Records removed from the pipeline are listed here, and can be restored.'}
              />
            )}
            {filtered.map((r, i) => (
              <tr key={r.id || i} className={selected.includes(r.id) ? 'selected' : undefined}>
                <td className="col-check">
                  <input
                    type="checkbox"
                    className="cb"
                    aria-label={`Select ${r.co || r.contact || r.phone || r.email || 'record'}`}
                    checked={selected.includes(r.id)}
                    onChange={e => {
                      if (e.target.checked) {
                        setSelected(prev => [...prev, r.id])
                      } else {
                        setSelected(prev => prev.filter(id => id !== r.id))
                      }
                    }}
                  />
                </td>
                <td>{r.date}</td>
                <td><span className={`status ${r.type === 'company' ? 'warn' : 'bad'}`}>{r.type === 'company' ? 'Company block' : r.type === 'contact' ? 'Contact' : r.type === 'phone' ? 'Phone only' : r.type === 'email' ? 'Email only' : r.type}</span></td>
                <td className="mono">{r.phone || <span className="nil">—</span>}</td>
                <td className="trunc" title={r.email || undefined}>{r.email || <span className="nil">—</span>}</td>
                <td className="trunc" title={r.co || undefined} style={{ fontWeight: 500 }}>{r.co || <span className="nil">—</span>}</td>
                <td>{r.contact || <span className="nil">—</span>}</td>
                <td className="trunc" title={r.reason}>{r.reason}</td>
                <td className="muted">{r.channel}</td>
                <td><Badge status={r.prevStatus as BadgeStatus} /></td>
                <td><Badge status={r.currStatus as BadgeStatus} /></td>
                <td className="muted">{r.by}</td>
                <td className="col-actions">
                  <div className="row-actions">
                    <Btn variant="ghost" sm disabled={bulkDeleting} onClick={() => handleRestore(r)} title="Restore to the active pipeline">Restore</Btn>
                    <Btn variant="ghost" sm className="icon-danger" disabled={bulkDeleting} title="Erase this entry from the opt-out list" ariaLabel={`Delete opt-out ${r.company || r.contact || ''}`.trim()} onClick={() => handleDeleteEntry(r)}>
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

      {showPaste && (
        <div className="overlay" onClick={() => setShowPaste(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">Paste opt-outs and bounces</div>
              <Btn variant="ghost" sm className="btn-icon" ariaLabel="Close" onClick={() => setShowPaste(false)}><Ic n={I.x} size={14} /></Btn>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: 13, color: 'var(--t3)', margin: '0 0 12px' }}>One phone number, email address or company name per line. Matching records are removed from outreach.</p>
              <textarea
                className="inp"
                rows={8}
                autoFocus
                value={pasteText}
                onChange={e => setPasteText(e.target.value)}
                placeholder={'+1-206-555-0088\nbounce@example.com\nAcme Industrial Corp\n+1-701-555-0341'}
                style={{ height: 'auto', padding: '10px 12px', fontFamily: 'var(--mono)', fontSize: 12 }}
              />
              <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--t4)' }}>Detected: {detectedCount} {detectedCount === 1 ? 'entry' : 'entries'}</div>

              <div style={{ marginTop: 14, padding: '10px 12px', background: 'var(--s2)', borderRadius: 8, border: '1px solid var(--border-s)' }}>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', userSelect: 'none' }}>
                  <input
                    type="checkbox"
                    checked={blockCompany}
                    onChange={e => setBlockCompany(e.target.checked)}
                    style={{ accentColor: 'var(--red)', width: 16, height: 16, marginTop: 2, cursor: 'pointer' }}
                  />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--t1)' }}>Also block everyone at the same company</div>
                    <div style={{ fontSize: 12.5, color: 'var(--t3)', marginTop: 2 }}>
                      Everyone at a matched company goes on the opt-out list and leaves outreach for all PICs. Open inquiries and quotations stay with their owners, who get a notification.
                    </div>
                  </div>
                </label>
              </div>
            </div>
            <div className="modal-footer">
              <Btn variant="secondary" onClick={() => setShowPaste(false)}>Cancel</Btn>
              <Btn variant="danger" onClick={submitPaste} disabled={submitting || !detectedCount}>{submitting ? 'Removing…' : 'Match and remove'}</Btn>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Deliverability ───────────────────────────────────────────────────────────

export default RemovedSheet
