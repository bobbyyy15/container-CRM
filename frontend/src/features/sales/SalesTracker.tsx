import React, { useState, useEffect, useRef } from 'react'
import RollingNumber from '../../components/ui/RollingNumber'
import { api } from '../../lib/api'
import { toast, askConfirm } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge, ChipPIC, StatusSmartChip } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import EmptyTableState from '../../components/ui/EmptyTableState'
import { TableSkeleton } from '../../components/ui/SkeletonLoader'
import RefreshButton from '../../components/ui/RefreshButton'
import RecordDetailModal from '../../components/ui/RecordDetailModal'
import BulkBar from '../../components/ui/BulkBar'
import { useRowSelection } from '../../hooks/useRowSelection'
import { confirmBulkDelete } from '../../lib/deleteRecord'
import { invalidateCache } from '../../lib/dataCache'
import type { BadgeStatus } from '../../app/types'
import { NewManualSaleDialog, SaleDialog, type QuotationOption } from '../pipeline/PipelineDialogs'
import { useSales } from '../../hooks/useSales'
import EditSaleDialog from './EditSaleDialog'
import SalesImportDialog from './SalesImportDialog'
import { usePics } from '../pipeline/PipelineDialogs'
import { useQuotations } from '../../hooks/useQuotations'
import { formatDateOnly } from '../../hooks/mappers'

const COLUMN_COUNT = 19

import SegmentPill from '../../components/ui/SegmentPill'
import Money from '../../components/ui/Money'
import { useMoney } from '../../lib/money'

const SalesTracker = ({ role }: { role?: string }) => {
  const [revision, setRevision] = useState(0)
  const [showSale, setShowSale] = useState(false)
  const [showManualSale, setShowManualSale] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [editingSale, setEditingSale] = useState<any>(null)
  const [statusFilter, setStatusFilter] = useState('')
  const [paymentFilter, setPaymentFilter] = useState('')
  const pics = usePics()
  const [viewRow, setViewRow] = useState<any>(null)
  const [search, setSearch] = useState('')
  const [picFilter, setPicFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [dateRange, setDateRange] = useState('All Time')
  const SALES = useSales(revision)
  const quotations = useQuotations(revision)
  const salesPics = [...new Set(SALES.map(s => s.pic).filter(Boolean))].sort() as string[]
  const salesCategories = [...new Set(SALES.map(s => s.category).filter(Boolean))].sort() as string[]
  const [bulkDeleting, setBulkDeleting] = useState(false)

  const filteredSales = SALES.filter(s => {
    const term = search.trim().toLowerCase()
    const searchMatch = !term || [s.invoiceNumber, s.releaseNumber, s.company, s.contact, s.category]
      .some(value => String(value ?? '').toLowerCase().includes(term))
    const picMatch = !picFilter || s.pic === picFilter
    const categoryMatch = !categoryFilter || s.category === categoryFilter
    let dateMatch = true
    if (dateRange !== 'All Time' && s.createdAt) {
      const saleDate = new Date(s.createdAt)
      const now = new Date()
      if (dateRange === 'This Month') {
        dateMatch = saleDate.getFullYear() === now.getFullYear() && saleDate.getMonth() === now.getMonth()
      } else if (dateRange === 'Last Month') {
        const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
        dateMatch = saleDate.getFullYear() === lastMonth.getFullYear() && saleDate.getMonth() === lastMonth.getMonth()
      }
    }
    const statusMatch = !statusFilter || s.status === statusFilter
    const paymentMatch = !paymentFilter || s.paymentStatus === paymentFilter
    return searchMatch && picMatch && categoryMatch && dateMatch && statusMatch && paymentMatch
  })

  // Cancelled sales stay on the list -- they are history -- but they are not money. The
  // totals above the table count only the sales that actually stand, the same rule the
  // dashboards apply by filtering on status = 'Won'.
  const countedSales = filteredSales.filter(s => s.status !== 'Cancelled')
  const cancelledCount = filteredSales.length - countedSales.length

  const totalBuy = countedSales.reduce((s, r) => s + r.totalBuy, 0)
  const totalSell = countedSales.reduce((s, r) => s + r.totalSell, 0)
  const totalProfit = countedSales.reduce((s, r) => s + r.profit, 0)
  const totalUnits = countedSales.reduce((s, r) => s + r.qty, 0)
  const totalMargin = totalSell > 0 ? totalProfit / totalSell * 100 : 0

  // Exported with the labels a person reads on screen, not the internal field names.
  const exportRows = filteredSales.map(s => ({
    'Invoice Number': s.invoiceNumber,
    'Release Number': s.releaseNumber,
    'Date': s.date,
    'Payment Date': s.paymentDateLabel,
    'Payment Status': s.paymentStatus,
    'Company': s.company,
    'Contact': s.contact,
    'Type': s.type,
    'Size': s.size,
    'Condition': s.condition,
    'Quantity': s.qty,
    'Buy / Unit': s.buyPU,
    'Sell / Unit': s.sellPU,
    'Total Buy': s.totalBuy,
    'Total Sell': s.totalSell,
    'Profit': s.profit,
    'Margin %': Number(s.margin.toFixed(1)),
    'PIC': s.pic,
    'Status': s.status,
  }))
  // Amounts in the currency the user chose (lib/money).
  const money = useMoney()

  const handleUpdateSaleStatus = async (id: string, ref: string, newStatus: string) => {
    try {
      await api.patch(`/deals/sales/${id}/status`, { status: newStatus })
      toast(`Sale ${ref} status updated to ${newStatus}.`, 'success')
      setRevision(value => value + 1)
    } catch (err: any) {
      toast(err.response?.data?.error?.message || 'Failed to update status.', 'error')
    }
  }

  const handleDeleteSale = async (id: string, ref: string) => {
    // askConfirm resolves to { confirmed }; checking the object itself let Cancel delete.
    const { confirmed } = await askConfirm({
      title: `Delete sale ${ref}?`,
      message: 'The sale record is removed for good. This cannot be undone.',
      confirmLabel: 'Delete sale',
      danger: true,
    })
    if (!confirmed) return
    try {
      await api.delete(`/deals/sales/${id}`)
      invalidateCache('deals:sales')
      toast(`Sale ${ref} deleted successfully.`, 'success')
      setRevision(value => value + 1)
    } catch (err: any) {
      toast(err.response?.data?.error?.message || 'Failed to delete sale.', 'error')
    }
  }

  const selection = useRowSelection(filteredSales.map(s => s.id))

  const handleBulkDelete = async () => {
    if (bulkDeleting) return
    setBulkDeleting(true)
    try {
      await confirmBulkDelete({
        what: 'sale',
        ids: selection.selected,
        endpoint: id => `/deals/sales/${id}`,
        cacheKey: 'deals:sales',
        detail: 'A sale with a contract, delivery or Masterpay payment against it is protected.',
        onDeleted: deletedIds => {
          selection.remove(deletedIds)
          if (deletedIds.length) setRevision(value => value + 1)
        },
      })
    } finally {
      setBulkDeleting(false)
    }
  }

  const muted = (text: string) => <span style={{ color: 'var(--t4)' }}>{text}</span>

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {showSale && (
        <SaleDialog
          quotations={quotations as QuotationOption[]}
          onClose={() => setShowSale(false)}
          onSaved={() => setRevision(value => value + 1)}
        />
      )}
      {showManualSale && (
        <NewManualSaleDialog
          isAdmin={role === 'admin'}
          onClose={() => setShowManualSale(false)}
          onSaved={() => setRevision(value => value + 1)}
        />
      )}
      {showImport && (
        <SalesImportDialog
          onClose={() => setShowImport(false)}
          onImported={() => setRevision(value => value + 1)}
        />
      )}
      {editingSale && (
        <EditSaleDialog
          sale={editingSale}
          pics={pics}
          onClose={() => setEditingSale(null)}
          onSaved={() => setRevision(value => value + 1)}
        />
      )}
      <div className="page-header">
        <div>
          <h1 className="page-title">Sales</h1>
          <div className="page-desc">Closed deals with buy and sell per unit. Totals follow the filters below and leave out cancelled sales.</div>
        </div>
        <div className="page-actions">
          <RefreshButton cacheKey="deals:sales" label="Sales" onRefresh={() => setRevision(value => value + 1)} />
          <ExportMenu data={exportRows} filename="sales" />
          <Btn variant="secondary" sm onClick={() => setShowImport(true)}><Ic n={I.export} size={13} /> Import sales</Btn>
          <Btn variant="secondary" sm onClick={() => setShowManualSale(true)}><Ic n={I.plus} size={13} /> Record manually</Btn>
          <Btn variant="primary" sm onClick={() => setShowSale(true)}><Ic n={I.plus} size={13} /> Sale from quotation</Btn>
        </div>
      </div>

      <div className="stat-strip in-page" aria-label="Totals for the sales in view">
        {[
          { label: 'Gross profit', val: money.primary(totalProfit, { round: true }), alt: money.secondary(totalProfit, { round: true }), sub: `${countedSales.length.toLocaleString()} sales, ${dateRange.toLowerCase()}${cancelledCount ? ` · ${cancelledCount} cancelled not counted` : ''}` },
          { label: 'Revenue', val: money.primary(totalSell, { round: true }), alt: money.secondary(totalSell, { round: true }), sub: '' },
          { label: 'Buying cost', val: money.primary(totalBuy, { round: true }), alt: money.secondary(totalBuy, { round: true }), sub: '' },
          { label: 'Units sold', val: totalUnits.toLocaleString(), sub: '' },
          { label: 'Avg margin', val: `${totalMargin.toFixed(1)}%`, sub: '' },
        ].map(k => (
          <div key={k.label} className="stat-cell">
            <div className="stat-label">{k.label}</div>
            <div className="stat-value"><RollingNumber value={k.val} />{k.alt && <span className="stat-alt">{k.alt}</span>}</div>
            {k.sub && <div className="stat-sub">{k.sub}</div>}
          </div>
        ))}
      </div>

      <div className="toolbar">
        <div className="search-field"><Ic n={I.search} size={13} /><input placeholder="Invoice, release or company…" aria-label="Search sales" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <select className="sel" aria-label="PIC" value={picFilter} onChange={e => setPicFilter(e.target.value)}><option value="">All PICs</option>{salesPics.map(p => <option key={p} value={p}>{p}</option>)}</select>
        <select className="sel" aria-label="Category" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}><option value="">All categories</option>{salesCategories.map(c => <option key={c} value={c}>{c}</option>)}</select>
        <select className="sel" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} aria-label="Sale status">
          <option value="">All statuses</option>
          <option value="Won">Won</option>
          <option value="Pending">Pending</option>
          <option value="Cancelled">Cancelled</option>
        </select>
        <select className="sel" value={paymentFilter} onChange={e => setPaymentFilter(e.target.value)} aria-label="Payment">
          <option value="">All payments</option>
          <option value="Paid">Paid</option>
          <option value="Partially Paid">Partially paid</option>
          <option value="Unpaid">Unpaid</option>
        </select>
        <div className="segmented" role="group" aria-label="Date range">
          <SegmentPill />
          {['This Month', 'Last Month', 'All Time'].map(r => (
            <button key={r} type="button" className={dateRange === r ? 'on' : ''} aria-pressed={dateRange === r} onClick={() => setDateRange(r)}>
              {r === 'This Month' ? 'This month' : r === 'Last Month' ? 'Last month' : 'All time'}
            </button>
          ))}
        </div>
        <BulkBar count={selection.selected.length} busy={bulkDeleting} onDelete={handleBulkDelete} />
      </div>

      <div className="table-wrap">
        <table className="crm list">
          <thead><tr>
            <th className="col-check">
              <input
                ref={selection.selectAllRef}
                type="checkbox"
                className="cb"
                checked={selection.allSelected}
                disabled={bulkDeleting || filteredSales.length === 0}
                aria-label="Select all visible sales"
                onChange={e => selection.toggleAll(e.target.checked)}
              />
            </th>
            <th>Invoice</th><th>Release</th><th>Date</th><th>Payment date</th><th>Company</th>
            <th>Type</th><th>Size</th><th>Condition</th><th className="r">Qty</th><th className="r">Tracking buy</th>
            <th className="r">Tracking sell</th><th className="r">Total buy</th><th className="r">Total sell</th>
            <th className="r">Profit</th><th className="r">Margin</th><th>PIC</th><th>Status</th>
            <th className="col-actions"><span className="sr-only">Actions</span></th>
          </tr></thead>
          {SALES.loading && filteredSales.length === 0 ? (
            <TableSkeleton rows={8} cols={COLUMN_COUNT} asTable={true} />
          ) : (
            <tbody key={`${dateRange}|${picFilter}|${categoryFilter}`}>
              {filteredSales.length === 0 && (
                <EmptyTableState
                  colSpan={COLUMN_COUNT}
                  icon={I.sales}
                  title="No sales records found"
                  subtitle={search || picFilter || categoryFilter || statusFilter || paymentFilter || dateRange !== 'All Time'
                    ? 'No sales match your filters. Try widening the date range or clearing the search.'
                    : 'No sales recorded yet. Convert an accepted quotation, or record one manually.'}
                  actionLabel="Record manually"
                  onAction={() => setShowManualSale(true)}
                />
              )}
            {filteredSales.map(s => (
              <tr key={s.id} className={selection.isSelected(s.id) ? 'selected' : undefined}>
                <td className="col-check">
                  <input
                    type="checkbox"
                    className="cb"
                    checked={selection.isSelected(s.id)}
                    disabled={bulkDeleting}
                    aria-label={`Select sale ${s.ref}`}
                    onChange={() => selection.toggle(s.id)}
                  />
                </td>
                <td>{s.invoiceNumber ? <span className="ref-id">{s.invoiceNumber}</span> : muted('—')}</td>
                <td className="mono">{s.releaseNumber || muted('—')}</td>
                <td>{s.date}</td>
                <td title="From Masterpay">
                  {s.paymentDate ? (
                    <>
                      {s.paymentDateLabel}
                      {s.paymentStatus === 'Partially Paid' && <div className="cell-sub">Partial</div>}
                    </>
                  ) : muted('Unpaid')}
                </td>
                <td>
                  <div className="cell-main">{s.company}</div>
                  <div className="cell-sub">{s.contact}</div>
                </td>
                <td>{s.type}</td>
                <td className="mono">{s.size}</td>
                <td className="muted">{s.condition}</td>
                <td className="r">{s.qty}</td>
                <td className="r cost-cell"><Money value={s.buyPU} /></td>
                <td className="r"><Money value={s.sellPU} /></td>
                <td className="r cost-cell"><Money value={s.totalBuy} /></td>
                <td className="r revenue-cell"><Money value={s.totalSell} /></td>
                <td className="r profit-cell"><Money value={s.profit} /></td>
                <td className="r">{s.margin.toFixed(1)}%</td>
                <td><ChipPIC label={s.pic} /></td>
                <td>
                  <StatusSmartChip
                    status={s.status}
                    onStatusChange={newStatus => handleUpdateSaleStatus(s.id, s.ref, newStatus)}
                  />
                </td>
                <td className="col-actions">
                  <div className="row-actions">
                    <Btn variant="ghost" sm onClick={() => setViewRow(s)}>View</Btn>
                    <Btn variant="ghost" sm onClick={() => setEditingSale(s)}>Edit</Btn>
                    <Btn variant="ghost" sm className="icon-danger" title={`Delete ${s.ref}`} ariaLabel={`Delete sale ${s.ref}`} onClick={() => handleDeleteSale(s.id, s.ref)}>
                      <Ic n={I.removed} size={13} />
                    </Btn>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          )}
          <tfoot>
            <tr>
              <td colSpan={9}>Totals, {countedSales.length.toLocaleString()} sales{cancelledCount ? ` (${cancelledCount} cancelled not counted)` : ''}</td>
              <td className="r">{totalUnits.toLocaleString()}</td>
              <td colSpan={2} />
              <td className="r"><Money value={totalBuy} /></td>
              <td className="r"><Money value={totalSell} /></td>
              <td className="r"><Money value={totalProfit} /></td>
              <td className="r">{totalMargin.toFixed(1)}%</td>
              <td colSpan={3} />
            </tr>
          </tfoot>
        </table>
      </div>
      {viewRow && (
        <RecordDetailModal
          title={`Sale ${viewRow.ref}`}
          onClose={() => setViewRow(null)}
          width={560}
          fields={[
            { label: 'Invoice number', value: viewRow.invoiceNumber || undefined },
            { label: 'Release number', value: viewRow.releaseNumber || undefined },
            { label: 'First transaction', value: formatDateOnly(viewRow.firstTransactionDate) || undefined },
            { label: 'Company', value: viewRow.company },
            { label: 'Contact', value: viewRow.contact },
            { label: 'Status', value: <Badge status={viewRow.status as BadgeStatus} /> },
            { label: 'Date', value: viewRow.date },
            { label: 'Payment status', value: viewRow.paymentStatus },
            { label: 'Payment date', value: viewRow.paymentDateLabel || 'Unpaid' },
            { label: 'Type', value: viewRow.type },
            { label: 'Size', value: viewRow.size },
            { label: 'Condition', value: viewRow.condition },
            { label: 'Quantity', value: viewRow.qty },
            { label: 'Tracking Buy', value: <Money value={viewRow.buyPU} /> },
            { label: 'Tracking Sell', value: <Money value={viewRow.sellPU} /> },
            { label: 'Total buy', value: <Money value={viewRow.totalBuy} /> },
            { label: 'Total sell', value: <Money value={viewRow.totalSell} /> },
            { label: 'Profit', value: <Money value={viewRow.profit} /> },
            { label: 'Profit margin', value: `${viewRow.margin.toFixed(1)}%` },
            { label: 'PIC', value: viewRow.pic },
          ]}
        />
      )}
    </div>
  )
}

export default SalesTracker
