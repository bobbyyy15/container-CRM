import React, { useState } from 'react'
import RollingNumber from '../../components/ui/RollingNumber'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import { exportColumns } from '../../lib/exporters'
import RecordDetailModal from '../../components/ui/RecordDetailModal'
import EmptyTableState from '../../components/ui/EmptyTableState'
import RefreshButton from '../../components/ui/RefreshButton'
import { confirmDelete } from '../../lib/deleteRecord'
import type { Screen, BadgeStatus, NavIntent } from '../../app/types'
import { NewInquiryDialog, NewManualSaleDialog, type WarmLeadOption } from '../pipeline/PipelineDialogs'
import { useCustomers } from '../../hooks/useCustomers'
import { useWarmLeads } from '../../hooks/useWarmLeads'
import { isAdminRole } from '../../lib/scope'
import AccountInquiries from './AccountInquiries'
import { Skeleton, TableSkeleton, StatStripSkeleton } from '../../components/ui/SkeletonLoader'
import Money from '../../components/ui/Money'
import { useMoney } from '../../lib/money'

const ActiveClientsDashboard = ({ role, onNav }: { role?: string; onNav?: (s: Screen, intent?: NavIntent) => void }) => {
  const money = useMoney()
  const [tab, setTab] = useState('All')
  const [search, setSearch] = useState('')
  const [revision, setRevision] = useState(0)
  const [viewRow, setViewRow] = useState<any>(null)
  const [inquiryFor, setInquiryFor] = useState<{ identity: string; accountId: string } | null>(null)
  const [saleInitialData, setSaleInitialData] = useState<any | null>(null)
  const [showManualSale, setShowManualSale] = useState(false)
  const [showNewInquiry, setShowNewInquiry] = useState(false)

  // Scoped to personal active clients for sales managers. One row per customer account,
  // so a company with two accounts shows twice, each under its own Client ID.
  const customers = useCustomers(tab, search, revision, undefined, 'personal')
  // NewInquiryDialog requires the warm-lead options, same as every other caller.
  const warmLeads = useWarmLeads(revision)

  // Derive portfolio KPIs
  const activeCount = customers.filter(c => c.status === 'Active').length
  const floatingCount = customers.filter(c => c.status === 'Floating').length
  const totalUnits = customers.reduce((sum, c) => sum + (c.units || 0), 0)
  const totalRevenue = customers.reduce((sum, c) => sum + (c.revenue || 0), 0)
  const totalGrossProfit = customers.reduce((sum, c) => sum + (c.profit || 0), 0)
  const avgMargin = totalRevenue > 0 ? ((totalGrossProfit / totalRevenue) * 100).toFixed(1) : '0.0'

  const filtered = tab === 'All' ? customers : customers.filter(c => c.status === tab)

  const handleFastInquiry = (c: any) => {
    const identity = c.phone !== '-' ? c.phone : (c.email !== '-' ? c.email : c.co)
    setInquiryFor({ identity, accountId: c.id })
  }

  const canDelete = role === 'admin' || role === 'sales_manager'
  const isAdmin = isAdminRole(role)

  // Scoped to this manager's own PIC by the backend, so deleting here never
  // touches a colleague's sales for the same account.
  const handleDelete = (c: any) => confirmDelete({
    what: 'Client',
    name: c.co,
    endpoint: `/customers/${c.id}`,
    cacheKey: 'customers',
    detail: `Its ${c.sales} Won sale${c.sales === 1 ? '' : 's'} (${money.text(c.revenue)} revenue) will be deleted with it. Other accounts under the same company are not touched.`,
    onDeleted: () => setRevision(r => r + 1),
  })

  // A sale from here belongs to this account: no First Transaction question to get wrong.
  const handleFastSale = (c: any) => {
    setSaleInitialData({
      customerAccountId: c.id,
      companyName: c.co,
      contactPerson: c.contact !== '-' ? c.contact : '',
      phone: c.phone !== '-' ? c.phone : '',
      email: c.email !== '-' ? c.email : '',
      stateProvince: c.state !== '-' ? c.state : '',
      country: c.country !== '-' ? c.country : '',
    })
  }

  const openInquiry = onNav
    ? (inquiryId: string) => { setViewRow(null); onNav('inquiries', { inquiryId }) }
    : undefined

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">{isAdmin ? 'Active clients' : 'Your active clients'}</h1>
          <div className="page-desc">
            {isAdmin
              ? 'Every customer account with a purchase in the last three months, across the company. Start a repeat inquiry or sale straight from its row.'
              : 'Your repeat buyers: customer accounts you have sold to in the last three months. Start a repeat inquiry or sale straight from their row.'}
          </div>
        </div>
        <div className="page-actions">
          <RefreshButton cacheKey="customers" label="Active clients" onRefresh={() => setRevision(r => r + 1)} />
          <ExportMenu filename="active-clients" data={exportColumns(filtered, [
            ['Company', c => c.co], ['Contact', c => c.contact], ['Phone', c => c.phone], ['Email', c => c.email],
            ['State', c => c.state], ['First transaction', c => c.firstTransaction], ['Sales', c => c.sales], ['Units', c => c.units],
            ['Revenue (USD)', c => c.revenue], ['Gross profit (USD)', c => c.profit], ['Last purchase', c => c.last], ['Status', c => c.status],
          ])} />
          <Btn variant="secondary" sm onClick={() => setShowNewInquiry(true)}><Ic n={I.inquiry} size={13} /> New inquiry</Btn>
          <Btn variant="primary" sm onClick={() => setShowManualSale(true)}><Ic n={I.plus} size={13} /> Record sale</Btn>
        </div>
        {showNewInquiry && (
          <NewInquiryDialog
            isAdmin={role === 'admin'}
            warmLeads={warmLeads as WarmLeadOption[]}
            onClose={() => setShowNewInquiry(false)}
            onSaved={() => { setShowNewInquiry(false); setRevision(r => r + 1) }}
          />
        )}
        {showManualSale && (
          <NewManualSaleDialog
            isAdmin={role === 'admin'}
            onClose={() => setShowManualSale(false)}
            onSaved={() => { setShowManualSale(false); setRevision(r => r + 1) }}
          />
        )}
        {inquiryFor && (
          <NewInquiryDialog
            isAdmin={role === 'admin'}
            warmLeads={warmLeads as WarmLeadOption[]}
            initialIdentity={inquiryFor.identity}
            customerAccountId={inquiryFor.accountId}
            onClose={() => setInquiryFor(null)}
            onSaved={() => { setInquiryFor(null); setRevision(r => r + 1) }}
          />
        )}
        {saleInitialData && (
          <NewManualSaleDialog
            isAdmin={role === 'admin'}
            initialData={saleInitialData}
            onClose={() => setSaleInitialData(null)}
            onSaved={() => { setSaleInitialData(null); setRevision(r => r + 1) }}
          />
        )}
      </div>

      {customers.loading && customers.length === 0 ? <StatStripSkeleton count={5} inPage sub={false} /> : (
      <div className="stat-strip in-page" aria-label="Portfolio totals">
        {[
          { label: <span className="status ok">Active accounts</span>, val: activeCount.toLocaleString(), sub: null },
          { label: <span className="status warn">Floating accounts</span>, val: floatingCount.toLocaleString(), sub: null },
          { label: 'Units sold', val: totalUnits.toLocaleString(), sub: null },
          { label: 'Revenue', val: money.primary(totalRevenue, { round: true }), alt: money.secondary(totalRevenue, { round: true }), sub: null },
          { label: 'Gross profit', val: money.primary(totalGrossProfit, { round: true }), alt: money.secondary(totalGrossProfit, { round: true }), sub: `${avgMargin}% margin` },
        ].map((k, i) => (
          <div key={i} className="stat-cell">
            <div className="stat-label">{k.label}</div>
            <div className="stat-value"><RollingNumber value={k.val} />{k.alt && <span className="stat-alt">{k.alt}</span>}</div>
            {k.sub && <div className="stat-sub">{k.sub}</div>}
          </div>
        ))}
      </div>
      )}

      <div className="tabs">
        {['All', 'Active', 'Floating'].map(t => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>

      <div className="toolbar" style={{ paddingTop: 12 }}>
        <div className="search-field">
          <Ic n={I.search} size={13} />
          <input placeholder="Search by company…" aria-label="Search active clients" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="toolbar-right">
          <span className="count-label">{filtered.length.toLocaleString()} accounts</span>
        </div>
      </div>

      <div className="table-wrap">
        <table className="crm list">
          <thead>
            <tr>
              <th>Company</th>
              <th>Contact</th>
              <th>State</th>
              <th>First Transaction</th>
              <th className="r">Sales</th>
              <th className="r">Units</th>
              <th className="r">Revenue</th>
              <th className="r">Gross profit</th>
              <th>Last purchase</th>
              <th>Status</th>
              <th className="col-actions"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          {(customers.loading && filtered.length === 0) || customers.stale ? <TableSkeleton rows={10} cols={10} /> : (
          <tbody>
            {filtered.length === 0 ? (
              <EmptyTableState
                colSpan={11}
                icon={I.customer}
                title="No active clients found"
                subtitle={search || tab !== 'All'
                  ? 'No clients match your filters. Try clearing the search or filter tab.'
                  : 'Your portfolio fills up as your sales are won. Record a sale to get started.'}
                actionLabel="Record sale"
                onAction={() => setShowManualSale(true)}
              />
            ) : (
              filtered.map(c => (
                <tr key={c.id}>
                  <td>
                    <div className="cell-main" title={c.co}>{c.co}</div>
                    <div className="cell-sub">{c.phone !== '-' ? c.phone : (c.email !== '-' ? c.email : '')}</div>
                  </td>
                  <td>{c.contact}</td>
                  <td className="muted">{c.state}</td>
                  <td className="muted">{c.firstTransaction}</td>
                  <td className="r">{c.sales}</td>
                  <td className="r">{c.units}</td>
                  <td className="r revenue-cell"><Money value={c.revenue} /></td>
                  <td className="r profit-cell"><Money value={c.profit} /></td>
                  <td className="muted">{c.last}</td>
                  <td><Badge status={c.status as BadgeStatus} /></td>
                  <td className="col-actions">
                    <div className="row-actions">
                      <Btn variant="ghost" sm onClick={() => handleFastInquiry(c)} title="New inquiry for this client">Inquiry</Btn>
                      <Btn variant="ghost" sm onClick={() => handleFastSale(c)} title="Record a sale for this client">Sale</Btn>
                      <Btn variant="ghost" sm onClick={() => setViewRow(c)}>View</Btn>
                      {canDelete && (
                        <Btn variant="ghost" sm className="icon-danger" title="Delete this client and its Won sales" ariaLabel={`Delete ${c.co}`} onClick={() => handleDelete(c)}>
                          <Ic n={I.removed} size={13} />
                        </Btn>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
          )}
        </table>
      </div>

      {viewRow && (
        <RecordDetailModal
          title={viewRow.co}
          onClose={() => setViewRow(null)}
          width={620}
          fields={[
            { label: 'First transaction', value: viewRow.firstTransaction },
            { label: 'Contact', value: viewRow.contact },
            { label: 'Phone', value: viewRow.phone },
            { label: 'Email', value: viewRow.email },
            { label: 'State', value: viewRow.state },
            { label: 'Country', value: viewRow.country },
            { label: 'Status', value: <Badge status={viewRow.status as BadgeStatus} /> },
            { label: 'PIC', value: viewRow.pic },
            { label: 'Sales', value: viewRow.sales },
            { label: 'Units', value: viewRow.units },
            { label: 'Revenue', value: <Money value={viewRow.revenue} /> },
            { label: 'Gross profit', value: <Money value={viewRow.profit} /> },
            { label: 'Last purchase', value: viewRow.last },
          ]}
          extra={<AccountInquiries accountId={viewRow.id} companyId={viewRow.companyId} onOpen={openInquiry} />}
        />
      )}
    </div>
  )
}

export default ActiveClientsDashboard
