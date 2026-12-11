import React, { useState, useEffect, useRef } from 'react'
import RollingNumber from '../../components/ui/RollingNumber'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge, ChipPIC, StatusSmartChip } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import EmptyTableState from '../../components/ui/EmptyTableState'
import { TableSkeleton } from '../../components/ui/SkeletonLoader'
import RefreshButton from '../../components/ui/RefreshButton'
import RecordDetailModal from '../../components/ui/RecordDetailModal'
import type { Screen, BadgeStatus } from '../../app/types'
import { NewManualSaleDialog, SaleDialog, type QuotationOption } from '../pipeline/PipelineDialogs'
import { useSales } from '../../hooks/useSales'
import { useQuotations } from '../../hooks/useQuotations'
import SegmentPill from '../../components/ui/SegmentPill'
import Money from '../../components/ui/Money'
import { useMoney } from '../../lib/money'

const SalesTracker = ({ role }: { role?: string }) => {
  const [revision, setRevision] = useState(0)
  const [showSale, setShowSale] = useState(false)
  const [showManualSale, setShowManualSale] = useState(false)
  const [viewRow, setViewRow] = useState<any>(null)
  const [search, setSearch] = useState('')
  const [picFilter, setPicFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [dateRange, setDateRange] = useState('All Time')
  const SALES = useSales(revision)
  const quotations = useQuotations(revision)
  const salesPics = [...new Set(SALES.map(s => s.pic).filter(Boolean))].sort() as string[]
  const salesCategories = [...new Set(SALES.map(s => s.category).filter(Boolean))].sort() as string[]

  const filteredSales = SALES.filter(s => {
    const term = search.trim().toLowerCase()
    const searchMatch = !term || [s.company, s.contact, s.ref, s.category].some(value => String(value).toLowerCase().includes(term))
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
    return searchMatch && picMatch && categoryMatch && dateMatch
  })

  const totalBuy = filteredSales.reduce((s, r) => s + r.totalBuy, 0)
  const totalSell = filteredSales.reduce((s, r) => s + r.totalSell, 0)
  const totalProfit = filteredSales.reduce((s, r) => s + r.profit, 0)
  const totalUnits = filteredSales.reduce((s, r) => s + r.qty, 0)
  // Amounts in the currency the user chose (lib/money). Totals can pick up cents
  // from per-unit prices; those show as 2 decimals, never "x.5".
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
      toast(`Sale ${ref} deleted successfully.`, 'success')
      setRevision(value => value + 1)
    } catch (err: any) {
      toast(err.response?.data?.error?.message || 'Failed to delete sale.', 'error')
    }
  }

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
      <div className="page-header">
        <div>
          <h1 className="page-title">Sales</h1>
          <div className="page-desc">Closed deals with buy and sell per unit. Totals follow the filters below.</div>
        </div>
        <div className="page-actions">
          <RefreshButton cacheKey="deals:sales" label="Sales" onRefresh={() => setRevision(value => value + 1)} />
          <ExportMenu data={filteredSales} filename="sales" />
          <Btn variant="secondary" sm onClick={() => setShowManualSale(true)}><Ic n={I.plus} size={13} /> Record manually</Btn>
          <Btn variant="primary" sm onClick={() => setShowSale(true)}><Ic n={I.plus} size={13} /> Sale from quotation</Btn>
        </div>
      </div>

      <div className="stat-strip in-page" aria-label="Totals for the sales in view">
        {[
          { label: 'Gross profit', val: money.primary(totalProfit, { round: true }), alt: money.secondary(totalProfit, { round: true }), sub: `${filteredSales.length.toLocaleString()} sales, ${dateRange.toLowerCase()}` },
          { label: 'Revenue', val: money.primary(totalSell, { round: true }), alt: money.secondary(totalSell, { round: true }), sub: '' },
          { label: 'Buying cost', val: money.primary(totalBuy, { round: true }), alt: money.secondary(totalBuy, { round: true }), sub: '' },
          { label: 'Units sold', val: totalUnits.toLocaleString(), sub: '' },
          { label: 'Avg margin', val: `${(totalSell ? totalProfit / totalSell * 100 : 0).toFixed(1)}%`, sub: '' },
        ].map(k => (
          <div key={k.label} className="stat-cell">
            <div className="stat-label">{k.label}</div>
            <div className="stat-value"><RollingNumber value={k.val} />{k.alt && <span className="stat-alt">{k.alt}</span>}</div>
            {k.sub && <div className="stat-sub">{k.sub}</div>}
          </div>
        ))}
      </div>

      <div className="toolbar">
        <div className="search-field"><Ic n={I.search} size={13} /><input placeholder="Search sales…" aria-label="Search sales" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <select className="sel" aria-label="PIC" value={picFilter} onChange={e => setPicFilter(e.target.value)}><option value="">All PICs</option>{salesPics.map(p => <option key={p} value={p}>{p}</option>)}</select>
        <select className="sel" aria-label="Category" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}><option value="">All categories</option>{salesCategories.map(c => <option key={c} value={c}>{c}</option>)}</select>
        <div className="segmented" role="group" aria-label="Date range">
          <SegmentPill />
          {['This Month', 'Last Month', 'All Time'].map(r => (
            <button key={r} type="button" className={dateRange === r ? 'on' : ''} aria-pressed={dateRange === r} onClick={() => setDateRange(r)}>
              {r === 'This Month' ? 'This month' : r === 'Last Month' ? 'Last month' : 'All time'}
            </button>
          ))}
        </div>
      </div>

      <div className="table-wrap">
        <table className="crm list">
          <thead><tr>
            <th>Sale</th><th>Date</th><th>Company</th><th>Category</th><th>Size</th>
            <th>Condition</th><th className="r">Qty</th><th className="r">Tracking buy</th>
            <th className="r">Tracking sell</th><th className="r">Total buy</th><th className="r">Total sell</th>
            <th className="r">Profit</th><th className="r">Margin</th><th>PIC</th><th>Status</th>
            <th className="col-actions"><span className="sr-only">Actions</span></th>
          </tr></thead>
          {SALES.loading && filteredSales.length === 0 ? (
            <TableSkeleton rows={8} cols={16} asTable={true} />
          ) : (
            <tbody key={`${dateRange}|${picFilter}|${categoryFilter}`}>
              {filteredSales.length === 0 && (
                <EmptyTableState
                  colSpan={16}
                  icon={I.sales}
                  title="No sales records found"
                  subtitle={search || picFilter || categoryFilter || dateRange !== 'All Time'
                    ? 'No sales match your filters. Try widening the date range or clearing the search.'
                    : 'No sales recorded yet. Convert an accepted quotation, or record one manually.'}
                  actionLabel="Record manually"
                  onAction={() => setShowManualSale(true)}
                />
              )}
            {filteredSales.map(s => (
              <tr key={s.ref}>
                <td><span className="ref-id">{s.ref}</span></td>
                <td>{s.date}</td>
                <td>
                  <div className="cell-main">{s.company}</div>
                  <div className="cell-sub">{s.contact}</div>
                </td>
                <td className="trunc" title={s.category}>{s.category}</td>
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
              <td colSpan={6}>Totals, {filteredSales.length.toLocaleString()} sales</td>
              <td className="r">{totalUnits.toLocaleString()}</td>
              <td colSpan={2} />
              <td className="r"><Money value={totalBuy} /></td>
              <td className="r"><Money value={totalSell} /></td>
              <td className="r"><Money value={totalProfit} /></td>
              <td className="r">{(totalSell ? totalProfit / totalSell * 100 : 0).toFixed(1)}%</td>
              <td colSpan={3} />
            </tr>
          </tfoot>
        </table>
      </div>
      {viewRow && (
        <RecordDetailModal
          title={`Sale ${viewRow.ref}`}
          onClose={() => setViewRow(null)}
          fields={[
            { label: 'Company', value: viewRow.company },
            { label: 'Contact', value: viewRow.contact },
            { label: 'Status', value: <Badge status={viewRow.status as BadgeStatus} /> },
            { label: 'Category', value: viewRow.category },
            { label: 'Condition', value: viewRow.condition },
            { label: 'Quantity', value: viewRow.qty },
            { label: 'Tracking Buy', value: <Money value={viewRow.buyPU} /> },
            { label: 'Tracking Sell', value: <Money value={viewRow.sellPU} /> },
            { label: 'Total buy', value: <Money value={viewRow.totalBuy} /> },
            { label: 'Total sell', value: <Money value={viewRow.totalSell} /> },
            { label: 'Profit', value: <Money value={viewRow.profit} /> },
            { label: 'Margin', value: `${viewRow.margin.toFixed(1)}%` },
            { label: 'PIC', value: viewRow.pic },
            { label: 'Date', value: viewRow.date },
          ]}
        />
      )}
    </div>
  )
}

// ─── Active Clients Dashboard (Sales Core) ──────────────────────────────────

export default SalesTracker
