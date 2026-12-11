import React, { useState, useEffect } from 'react'
import RollingNumber from '../../components/ui/RollingNumber'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import EmptyTableState from '../../components/ui/EmptyTableState'
import { TableSkeleton } from '../../components/ui/SkeletonLoader'
import RefreshButton from '../../components/ui/RefreshButton'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import { exportColumns } from '../../lib/exporters'
import type { Screen, BadgeStatus } from '../../app/types'
import { useInventory, useInventorySummary } from '../../hooks/useInventory'
import { useCatalogList } from '../../hooks/useCatalogList'
import Money, { MoneyHint } from '../../components/ui/Money'

// ─── Monthly Report ───────────────────────────────────────────────────────────

// Shapes the report into the flat tables used by every export format, so the
// Excel workbook, the Google Sheet and the on-screen document never drift apart.

// ─── Admin pages ──────────────────────────────────────────────────────────────


// ── New / Edit form ──────────────────────────────────────────────────────
// Declared at module scope: defined inside the page they remounted on every parent
// render, which wiped whatever had been typed.
const InventoryForm = ({ initial, onClose, refresh }: { initial?: any; onClose: () => void; refresh: () => void }) => {
  const isEdit = !!initial?.id
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [form, setForm] = useState({
    container_size: initial?.container_size || '', container_condition: initial?.container_condition || '',
    container_category: initial?.container_category || 'Dry', vendor_supplier: initial?.vendor_supplier || '',
    depot_name: initial?.depot_name || '', city: initial?.city || '',
    state_province: initial?.state_province || '', country: initial?.country || 'USA',
    quantity_available: initial?.quantity_available ?? 0, quantity_reserved: initial?.quantity_reserved ?? 0,
    unit_cost: initial?.unit_cost ?? 0, target_sell_price: initial?.target_sell_price ?? 0, notes: initial?.notes || '',
  })
  const set = (k: string) => (e: React.ChangeEvent<any>) => setForm(f => ({ ...f, [k]: e.target.value }))
  // Reuse the same container_sizes/container_conditions/container_categories catalog that
  // Inquiries and Quotations already draw from -- the "Live Stock Check" widget on a ticket
  // matches by exact name against this catalog, so inventory has to speak the same
  // vocabulary or that lookup silently never finds a match.
  const SZ = useCatalogList('/catalog/sizes').map(s => s.name)
  const CD = useCatalogList('/catalog/conditions').map(c => c.name)
  const CT = useCatalogList('/catalog/categories').map(c => c.name)
  const handleSubmit = async () => {
    if (!form.container_size || !form.container_condition || !form.depot_name) { setFormError('Add a size, condition and depot to save.'); return }
    setSaving(true); setFormError('')
    try {
      const payload = { ...form, quantity_available: Number(form.quantity_available), quantity_reserved: Number(form.quantity_reserved), unit_cost: Number(form.unit_cost), target_sell_price: Number(form.target_sell_price) }
      isEdit ? await api.patch(`/inventory/${initial.id}`, payload) : await api.post('/inventory', payload)
      refresh(); onClose()
    } catch (e: any) { setFormError(e?.response?.data?.error?.message || "Couldn't save. Try again.") }
    finally { setSaving(false) }
  }
  return (
    <div className="overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal" style={{ width: 560 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header"><h2 className="modal-title">{isEdit ? 'Edit stock record' : 'Add stock'}</h2><Btn variant="ghost" sm className="btn-icon" onClick={onClose} ariaLabel="Close"><Ic n={I.x} size={14} /></Btn></div>
        <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          {formError && <div className="inline-error" role="alert" style={{ gridColumn:'1/-1', margin: 0 }}>{formError}</div>}
          <div style={{ gridColumn:'1/-1' }}><label className="form-label">Container size<span className="req" aria-hidden="true">*</span></label><select className="inp" value={form.container_size} onChange={set('container_size')}><option value="">Select…</option>{SZ.map(s=><option key={s}>{s}</option>)}</select></div>
          <div><label className="form-label">Condition<span className="req" aria-hidden="true">*</span></label><select className="inp" value={form.container_condition} onChange={set('container_condition')}><option value="">Select…</option>{CD.map(c=><option key={c}>{c}</option>)}</select></div>
          <div><label className="form-label">Category</label><select className="inp" value={form.container_category} onChange={set('container_category')}>{CT.map(c=><option key={c}>{c}</option>)}</select></div>
          <div style={{ gridColumn:'1/-1' }}><label className="form-label">Depot or yard<span className="req" aria-hidden="true">*</span></label><input className="inp" placeholder="e.g. Long Beach Depot A" value={form.depot_name} onChange={set('depot_name')} /></div>
          <div><label className="form-label">Vendor or supplier</label><input className="inp" placeholder="e.g. Maersk Surplus" value={form.vendor_supplier} onChange={set('vendor_supplier')} /></div>
          <div><label className="form-label">City</label><input className="inp" value={form.city} onChange={set('city')} /></div>
          <div><label className="form-label">State / province</label><input className="inp" value={form.state_province} onChange={set('state_province')} /></div>
          <div><label className="form-label">Country</label><input className="inp" value={form.country} onChange={set('country')} /></div>
          <div><label className="form-label">Units available</label><input className="inp" type="number" min={0} value={form.quantity_available} onChange={set('quantity_available')} /></div>
          <div><label className="form-label">Units reserved</label><input className="inp" type="number" min={0} value={form.quantity_reserved} onChange={set('quantity_reserved')} /></div>
          <div><label className="form-label">Unit cost (USD)</label><input className="inp" type="number" min={0} step="0.01" value={form.unit_cost} onChange={set('unit_cost')} /><MoneyHint value={form.unit_cost} /></div>
          <div><label className="form-label">Target sell price (USD)</label><input className="inp" type="number" min={0} step="0.01" value={form.target_sell_price} onChange={set('target_sell_price')} /><MoneyHint value={form.target_sell_price} /></div>
          <div style={{ gridColumn:'1/-1' }}><label className="form-label">Notes</label><textarea className="inp" rows={2} style={{ resize:'vertical' }} value={form.notes} onChange={set('notes')} /></div>
        </div>
        <div className="modal-footer"><button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button><button className="btn btn-primary" onClick={handleSubmit} disabled={saving}>{saving ? 'Saving…' : isEdit ? 'Save changes' : 'Add stock'}</button></div>
      </div>
    </div>
  )
}

// ── Paste Bulk Modal ─────────────────────────────────────────────────────
const PasteBulkModal = ({ onClose, refresh }: { onClose: () => void; refresh: () => void }) => {
  const [text, setText] = useState('')
  const [importing, setImporting] = useState(false)
  const [result, setResult] = useState<any>(null)
  const COLUMNS = ['container_size','container_condition','depot_name','vendor_supplier','city','state_province','country','quantity_available','unit_cost','target_sell_price']
  const parseText = (raw: string) => raw.trim().split('\n').filter(l=>l.trim()).map(line => {
    const cols = line.split('\t'); const row: any = {}
    COLUMNS.forEach((col, i) => { if (cols[i]) row[col] = cols[i].trim() }); return row
  })
  const rows = parseText(text)
  const handleImport = async () => {
    if (!rows.length) return; setImporting(true)
    try { const res = await api.post('/inventory/bulk', { rows }); setResult(res.data.data); refresh() }
    catch (e: any) { toast(e?.response?.data?.error?.message || 'Import failed', 'error') }
    finally { setImporting(false) }
  }
  return (
    <div className="overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal" style={{ width: 620 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header"><h2 className="modal-title">Paste stock rows</h2><Btn variant="ghost" sm className="btn-icon" onClick={onClose} ariaLabel="Close"><Ic n={I.x} size={14} /></Btn></div>
        <div className="modal-body">
          {result ? (
            <div style={{ textAlign:'center', padding:24 }}>
              <div className="stat-value" style={{ fontSize: 32, marginBottom: 6 }}>{result.imported}</div>
              <div className="muted">rows imported</div>
              {result.errors > 0 && <div className="status bad" style={{ marginTop: 8 }}>{result.errors} rows had problems and were skipped</div>}
            </div>
          ) : (
            <>
              <p className="muted" style={{ fontSize: 13, margin: '0 0 8px' }}>Copy rows from Excel and paste them below, with the columns in this order:</p>
              <div className="import-note" style={{ marginBottom: 12, fontSize: 12.5 }}>
                Size, condition, depot, vendor, city, state, country, quantity, unit cost, sell price
              </div>
              <textarea className="inp" rows={8} aria-label="Pasted stock rows" style={{ height: 'auto', padding: '10px 12px', fontFamily:'var(--mono)', fontSize: 12.5, resize:'vertical' }} placeholder="Paste rows here" value={text} onChange={e => setText(e.target.value)} />
              {rows.length > 0 && <div className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>{rows.length} rows found. First: {rows[0]?.container_size}, {rows[0]?.depot_name}</div>}
            </>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose}>{result ? 'Close' : 'Cancel'}</button>
          {!result && <button className="btn btn-primary" disabled={!text.trim() || importing} onClick={handleImport}>{importing ? 'Importing…' : rows.length ? `Import ${rows.length} rows` : 'Import'}</button>}
        </div>
      </div>
    </div>
  )
}

// ── Excel Import Modal ───────────────────────────────────────────────────
const ExcelImportModal = ({ onClose, refresh }: { onClose: () => void; refresh: () => void }) => {
  const [file, setFile] = useState<File | null>(null)
  const [rows, setRows] = useState<any[]>([])
  const [importing, setImporting] = useState(false)
  const [result, setResult] = useState<any>(null)
  const COLUMN_MAP: Record<string, string> = {
    'container size':'container_size','size':'container_size','condition':'container_condition','container condition':'container_condition',
    'depot':'depot_name','depot name':'depot_name','yard':'depot_name','vendor':'vendor_supplier','supplier':'vendor_supplier',
    'city':'city','state':'state_province','state/province':'state_province','country':'country',
    'quantity':'quantity_available','qty':'quantity_available','available':'quantity_available',
    'unit cost':'unit_cost','cost':'unit_cost','buying cost':'unit_cost','sell price':'target_sell_price','target price':'target_sell_price','notes':'notes',
  }
  const handleFile = async (f: File) => {
    setFile(f)
    const XLSX = await import('xlsx')
    const buf = await f.arrayBuffer()
    const wb = XLSX.read(buf, { type:'array' })
    const ws = wb.Sheets[wb.SheetNames[0]]
    const raw: any[] = XLSX.utils.sheet_to_json(ws, { defval:'' })
    const mapped = raw.map(row => {
      const out: any = {}
      Object.entries(row).forEach(([k,v]) => { const mk = COLUMN_MAP[k.toLowerCase().trim()]; if (mk) out[mk] = String(v).trim() })
      return out
    }).filter(r => r.container_size || r.depot_name)
    setRows(mapped)
  }
  const handleImport = async () => {
    if (!rows.length) return; setImporting(true)
    try { const res = await api.post('/inventory/bulk', { rows }); setResult(res.data.data); refresh() }
    catch (e: any) { toast(e?.response?.data?.error?.message || 'Import failed', 'error') }
    finally { setImporting(false) }
  }
  return (
    <div className="overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal" style={{ width: 600 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header"><h2 className="modal-title">Import stock from a file</h2><Btn variant="ghost" sm className="btn-icon" onClick={onClose} ariaLabel="Close"><Ic n={I.x} size={14} /></Btn></div>
        <div className="modal-body">
          {result ? (
            <div style={{ textAlign:'center', padding:24 }}>
              <div className="stat-value" style={{ fontSize: 32, marginBottom: 6 }}>{result.imported}</div>
              <div className="muted">rows imported</div>
              {result.errors > 0 && <div className="status bad" style={{ marginTop: 8 }}>{result.errors} rows had problems and were skipped</div>}
            </div>
          ) : (
            <>
              <div className="dropzone" style={{ marginBottom: 16 }} role="button" tabIndex={0}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); document.getElementById('inv-file-input')?.click() } }}
                onClick={() => document.getElementById('inv-file-input')?.click()}
                onDragOver={e => e.preventDefault()}
                onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleFile(f) }}>
                <div className="dropzone-title">{file ? file.name : 'Choose a file or drop it here'}</div>
                <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>.xlsx, .xls or .csv. Columns are matched from the header row.</div>
                <input id="inv-file-input" type="file" accept=".xlsx,.xls,.csv" style={{ display:'none' }} onChange={e => { if (e.target.files?.[0]) handleFile(e.target.files[0]) }} />
              </div>
              {rows.length > 0 && (
                <div className="import-note">
                  <div style={{ fontWeight: 500, color: 'var(--t2)', marginBottom: 4 }}>{rows.length} rows found. First few:</div>
                  {rows.slice(0,3).map((row,i) => <div key={i}>{row.container_size} · {row.container_condition} · {row.depot_name} · {row.quantity_available||0} units</div>)}
                </div>
              )}
            </>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose}>{result ? 'Close' : 'Cancel'}</button>
          {!result && rows.length > 0 && <button className="btn btn-primary" disabled={importing} onClick={handleImport}>{importing ? 'Importing…' : `Import ${rows.length} rows`}</button>}
        </div>
      </div>
    </div>
  )
}

const InventoryManagement = ({ role }: { role?: string }) => {
  const [search, setSearch]             = useState('')
  const [sizeFilter, setSizeFilter]     = useState('')
  const [condFilter, setCondFilter]     = useState('')
  const [depotFilter, setDepotFilter]   = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [revision, setRevision]         = useState(0)
  const [showNew, setShowNew]           = useState(false)
  const [showPaste, setShowPaste]       = useState(false)
  const [showImport, setShowImport]     = useState(false)
  const [editRow, setEditRow]           = useState<any>(null)

  const filters: Record<string, string> = {}
  if (search)       filters.search              = search
  if (sizeFilter)   filters.container_size      = sizeFilter
  if (condFilter)   filters.container_condition = condFilter
  if (depotFilter)  filters.depot_name          = depotFilter
  if (statusFilter) filters.status              = statusFilter

  const inventory = useInventory(filters, revision)
  const summary   = useInventorySummary(revision)
  const canWrite  = ['admin', 'procurement', 'operations'].includes(role ?? '')
  const refresh   = () => setRevision(r => r + 1)

  const sizes  = [...new Set(inventory.map((r: any) => r.container_size))].filter(Boolean).sort() as string[]
  const conds  = [...new Set(inventory.map((r: any) => r.container_condition))].filter(Boolean).sort() as string[]
  const depots = [...new Set(inventory.map((r: any) => r.depot_name))].filter(Boolean).sort() as string[]

  const handleStockDelta = async (id: string, field: 'available' | 'reserved', delta: number) => {
    try {
      await api.patch(`/inventory/${id}/stock`, {
        delta_available: field === 'available' ? delta : 0,
        delta_reserved:  field === 'reserved'  ? delta : 0,
      })
      refresh()
    } catch (e: any) { toast(e?.response?.data?.error?.message || 'Failed to adjust stock', 'error') }
  }

  const handleDelete = async (id: string) => {
    const { confirmed } = await askConfirm({
      title: 'Delete inventory record',
      message: 'Delete this inventory record? This cannot be undone.',
      danger: true,
      confirmLabel: 'Delete',
    })
    if (!confirmed) return
    try { await api.delete(`/inventory/${id}`); refresh() }
    catch (e: any) { toast(e?.response?.data?.error?.message || 'Failed to delete', 'error') }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {showNew    && <InventoryForm refresh={refresh} onClose={() => setShowNew(false)} />}
      {editRow    && <InventoryForm refresh={refresh} initial={editRow} onClose={() => setEditRow(null)} />}
      {showPaste  && <PasteBulkModal refresh={refresh} onClose={() => setShowPaste(false)} />}
      {showImport && <ExcelImportModal refresh={refresh} onClose={() => setShowImport(false)} />}

      <div className="page-header">
        <div>
          <h1 className="page-title">Stock</h1>
          <div className="page-desc">Container stock by depot and vendor. Sellable is available minus reserved.</div>
        </div>
        <div className="page-actions">
          <RefreshButton cacheKey="inventory" label="Inventory" onRefresh={refresh} />
          <ExportMenu filename="inventory" data={exportColumns(inventory, [
            ['Size', r => r.container_size], ['Category', r => r.container_category], ['Condition', r => r.container_condition],
            ['Depot', r => r.depot_name], ['Location', r => [r.city, r.state_province, r.country].filter(Boolean).join(', ')],
            ['Vendor', r => r.vendor_supplier], ['Available', r => r.quantity_available], ['Reserved', r => r.quantity_reserved],
            ['Unit cost (USD)', r => Number(r.unit_cost)], ['Target price (USD)', r => Number(r.target_sell_price || 0)], ['Status', r => r.status],
          ])} />
          {canWrite && (
            <>
              <Btn variant="secondary" sm onClick={() => setShowPaste(true)}><Ic n={I.copy} size={13} /> Paste bulk</Btn>
              <Btn variant="secondary" sm onClick={() => setShowImport(true)}><Ic n={I.upload} size={13} /> Import Excel</Btn>
              <Btn variant="primary" sm onClick={() => setShowNew(true)}><Ic n={I.plus} size={13} /> Add stock</Btn>
            </>
          )}
        </div>
      </div>

      <div className="stat-strip in-page" aria-label="Stock totals">
        {[
          { label: 'Units available', val: summary?.total_available ?? 0, tone: '' },
          { label: 'Units reserved', val: summary?.total_reserved ?? 0, tone: '' },
          { label: 'Records', val: summary?.total_records ?? 0, tone: '' },
          { label: 'Active depots', val: summary?.active_depots ?? 0, tone: '' },
          { label: 'Low stock', val: summary?.low_stock_count ?? 0, tone: 'warn' },
          { label: 'Out of stock', val: summary?.out_of_stock_count ?? 0, tone: 'bad' },
        ].map(k => (
          <div key={k.label} className="stat-cell">
            <div className="stat-label">{k.tone ? <span className={`status ${k.tone}`}>{k.label}</span> : k.label}</div>
            <div className="stat-value"><RollingNumber value={Number(k.val).toLocaleString()} /></div>
          </div>
        ))}
      </div>

      <div className="toolbar">
        <div className="search-field"><Ic n={I.search} size={13} /><input placeholder="Size, condition, depot, vendor…" aria-label="Search stock" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <select className="sel" aria-label="Size" value={sizeFilter}   onChange={e => setSizeFilter(e.target.value)}><option value="">All sizes</option>{sizes.map(s=><option key={s}>{s}</option>)}</select>
        <select className="sel" aria-label="Condition" value={condFilter}   onChange={e => setCondFilter(e.target.value)}><option value="">All conditions</option>{conds.map(c=><option key={c}>{c}</option>)}</select>
        <select className="sel" aria-label="Depot" value={depotFilter}  onChange={e => setDepotFilter(e.target.value)}><option value="">All depots</option>{depots.map(d=><option key={d}>{d}</option>)}</select>
        <select className="sel" aria-label="Stock status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="">All statuses</option><option>In Stock</option><option>Low Stock</option><option>Out of Stock</option><option>Reserved</option></select>
        <div className="toolbar-right">
          <span className="count-label">{inventory.length.toLocaleString()} records</span>
        </div>
      </div>

      <div className="table-wrap">
        <div>
          <table className="crm list">
            <thead><tr>
              <th>Container</th><th>Condition</th><th>Depot</th><th>Vendor</th>
              <th className="r">Available</th><th className="r">Reserved</th>
              <th className="r">Unit cost</th><th className="r">Target price</th>
              <th>Status</th>{canWrite && <th className="col-actions"><span className="sr-only">Actions</span></th>}
            </tr></thead>
            {(inventory.loading && inventory.length === 0) || inventory.stale ? (
              <TableSkeleton rows={8} cols={canWrite ? 10 : 9} asTable={true} />
            ) : (
              <tbody>
                {inventory.length === 0 ? (
                  <EmptyTableState
                    colSpan={canWrite ? 10 : 9}
                    icon={I.container}
                    title="No inventory records found"
                    subtitle={canWrite
                      ? 'Add a record by hand, or import a vendor sheet to load stock in bulk.'
                      : 'No container stock has been loaded yet.'}
                    actionLabel={canWrite ? 'Add stock' : undefined}
                    onAction={canWrite ? () => setShowNew(true) : undefined}
                  />
                ) : inventory.map((row: any) => {
                  const tone = ({ 'In Stock': 'ok', 'Low Stock': 'warn', 'Out of Stock': 'bad', 'Reserved': 'info' } as Record<string, string>)[row.status] ?? ''
                  return (
                    <tr key={row.id}>
                      <td><div className="cell-main">{row.container_size}</div><div className="cell-sub">{row.container_category}</div></td>
                      <td>{row.container_condition}</td>
                      <td><div className="cell-main" title={row.depot_name}>{row.depot_name}</div>{(row.city||row.state_province) && <div className="cell-sub">{[row.city,row.state_province,row.country].filter(Boolean).join(', ')}</div>}</td>
                      <td className="muted">{row.vendor_supplier||'—'}</td>
                      <td className="r">
                        <div className="stepper">
                          {canWrite && <button type="button" aria-label={`One fewer available at ${row.depot_name}`} onClick={() => handleStockDelta(row.id,'available',-1)}>−</button>}
                          <span>{row.quantity_available}</span>
                          {canWrite && <button type="button" aria-label={`One more available at ${row.depot_name}`} onClick={() => handleStockDelta(row.id,'available',1)}>+</button>}
                        </div>
                      </td>
                      <td className="r">{row.quantity_reserved}</td>
                      <td className="r"><Money value={Number(row.unit_cost)} /></td>
                      <td className="r"><Money value={Number(row.target_sell_price||0)} /></td>
                      <td><span className={`status ${tone}`}>{row.status}</span></td>
                      {canWrite && <td className="col-actions"><div className="row-actions"><Btn variant="ghost" sm className="btn-icon" title="Edit" ariaLabel={`Edit ${row.container_size} at ${row.depot_name}`} onClick={() => setEditRow(row)}><Ic n={I.edit} size={13} /></Btn>{role==='admin' && <Btn variant="ghost" sm className="icon-danger" title="Delete" ariaLabel={`Delete ${row.container_size} at ${row.depot_name}`} onClick={() => handleDelete(row.id)}><Ic n={I.removed} size={13} /></Btn>}</div></td>}
                    </tr>
                  )
                })}
              </tbody>
            )}
          </table>
        </div>
      </div>
    </div>
  )
}


export default InventoryManagement
