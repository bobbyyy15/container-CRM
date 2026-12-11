import React, { useState } from 'react'
import { confirmDelete } from '../../lib/deleteRecord'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge, ChipPIC } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import { exportColumns } from '../../lib/exporters'
import RecordDetailModal from '../../components/ui/RecordDetailModal'
import EmptyTableState from '../../components/ui/EmptyTableState'
import { TableSkeleton } from '../../components/ui/SkeletonLoader'
import RefreshButton from '../../components/ui/RefreshButton'
import type { Screen, BadgeStatus, NavIntent } from '../../app/types'
import { NewManualSaleDialog, usePics } from '../pipeline/PipelineDialogs'
import { useCustomers } from '../../hooks/useCustomers'
import AccountInquiries from './AccountInquiries'
import Money from '../../components/ui/Money'
import { useMoney } from '../../lib/money'

const CustomerAccounts = ({ role, onNav }: { role?: string; onNav?: (s: Screen, intent?: NavIntent) => void }) => {
  const money = useMoney()
  const [tab, setTab] = useState('All');
  const [search, setSearch] = useState('');
  const [picFilter, setPicFilter] = useState('');
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [revision, setRevision] = useState(0);
  const [viewRow, setViewRow] = useState<any>(null);
  const pics = usePics();

  const isOpsOrAdmin = role === 'admin' || role === 'operations';
  const canDelete = role === 'admin' || role === 'sales_manager';

  // A row here is one customer account's Won sales, so deleting it deletes those sales.
  // Scoped to the selected PIC when one is filtered, otherwise the backend removes every
  // PIC's Won sales for that account -- never another account under the same company.
  const handleDelete = (c: any) => confirmDelete({
    what: 'Customer Account',
    name: c.co,
    endpoint: `/customers/${c.id}${picFilter ? `?pic_id=${picFilter}` : ''}`,
    cacheKey: 'customers',
    detail: `Its ${c.sales} Won sale${c.sales === 1 ? '' : 's'} (${money.text(c.revenue)} revenue) will be deleted with it.`,
    onDeleted: () => setRevision(r => r + 1),
  });
  const customers = useCustomers(tab, search, revision, undefined, 'master', picFilter || undefined);
  const filtered = tab === 'All' ? customers : customers.filter(c => c.status === tab);

  const openInquiry = onNav
    ? (inquiryId: string) => { setViewRow(null); onNav('inquiries', { inquiryId }) }
    : undefined;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Customer accounts</h1>
          <div className="page-desc">Every customer account, company-wide, built from won sales. One company can hold several accounts, each known by its own contact.</div>
        </div>
        <div className="page-actions">
          <RefreshButton cacheKey="customers" label="Customer accounts" onRefresh={() => setRevision(r => r + 1)} />
          <ExportMenu filename="customer-accounts" data={exportColumns(filtered, [
            ['Company', c => c.co], ['Contact', c => c.contact], ['Phone', c => c.phone], ['State', c => c.state], ['PIC', c => c.pic],
            ['First transaction', c => c.firstTransaction], ['Sales', c => c.sales], ['Units', c => c.units],
            ['Revenue (USD)', c => c.revenue], ['Gross profit (USD)', c => c.profit], ['Last purchase', c => c.last], ['Status', c => c.status],
          ])} />
          {/* Customers are derived from purchase history, so there's no standalone
              customer record to create: this records a sale, which adds the company. */}
          <Btn variant="primary" sm onClick={() => setShowNewCustomer(true)} title="Customers are created by recording a sale">
            <Ic n={I.plus} size={13} /> Record sale
          </Btn>
        </div>
        {showNewCustomer && (
          <NewManualSaleDialog
            isAdmin={role === 'admin'}
            onClose={() => setShowNewCustomer(false)}
            onSaved={() => { setShowNewCustomer(false); setRevision(r => r + 1); }}
          />
        )}
      </div>
      <div className="tabs">
        {['All', 'Active', 'Floating'].map(t => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>
      <div className="toolbar" style={{ paddingTop: 12 }}>
        <div className="search-field">
          <Ic n={I.search} size={13} />
          <input placeholder="Company, contact or phone…" aria-label="Search customer accounts" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        {isOpsOrAdmin && (
          <select className="sel" aria-label="PIC" value={picFilter} onChange={e => setPicFilter(e.target.value)}>
            <option value="">All PICs</option>
            {pics.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        <div className="toolbar-right">
          <span className="count-label">{filtered.length.toLocaleString()} accounts</span>
        </div>
      </div>
      <div className="table-wrap">
        <table className="crm list">
          <thead><tr>
            <th>Company</th><th>Contact</th><th>State</th><th>PIC</th><th>First Transaction</th>
            <th className="r">Sales</th><th className="r">Units</th><th className="r">Revenue</th>
            <th className="r">Gross profit</th><th>Last purchase</th><th>Status</th>
            <th className="col-actions"><span className="sr-only">Actions</span></th>
          </tr></thead>
          {(customers.loading && filtered.length === 0) || customers.stale ? (
            <TableSkeleton rows={8} cols={12} asTable={true} />
          ) : (
            <tbody>
              {filtered.length === 0 ? (
                <EmptyTableState
                  colSpan={12}
                  icon={I.customer}
                  title="No customer accounts found"
                  subtitle={search || tab !== 'All'
                    ? 'No accounts match your filters. Try clearing the search or filter tab.'
                    : 'Customer accounts are compiled from Won sales. Record a sale to create one.'}
                  actionLabel="Record sale"
                  onAction={() => setShowNewCustomer(true)}
                />
              ) : filtered.map(c => (
                <tr key={c.id}>
                  <td>
                    <div className="cell-main" title={c.co}>{c.co}</div>
                    <div className="cell-sub">{c.phone}</div>
                  </td>
                  <td>{c.contact}</td>
                  <td className="muted">{c.state}</td>
                  <td><ChipPIC label={c.pic} /></td>
                  <td className="muted">{c.firstTransaction}</td>
                  <td className="r">{c.sales}</td>
                  <td className="r">{c.units}</td>
                  <td className="r revenue-cell"><Money value={c.revenue} /></td>
                  <td className="r profit-cell"><Money value={c.profit} /></td>
                  <td className="muted">{c.last}</td>
                  <td><Badge status={c.status as BadgeStatus} /></td>
                  <td className="col-actions">
                    <div className="row-actions">
                      <Btn variant="ghost" sm onClick={() => setViewRow(c)}>View</Btn>
                      {canDelete && (
                        <Btn variant="ghost" sm className="icon-danger" onClick={() => handleDelete(c)} title="Delete this customer account and its Won sales" ariaLabel={`Delete ${c.co}`}>
                          <Ic n={I.removed} size={13} />
                        </Btn>
                      )}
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

export default CustomerAccounts
