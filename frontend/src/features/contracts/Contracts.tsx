import React, { useState, useEffect } from 'react'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge, ChipPIC } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import type { Screen, BadgeStatus } from '../../app/types'
import RecordDetailModal from '../../components/ui/RecordDetailModal'
import EmptyTableState from '../../components/ui/EmptyTableState'
import { TableSkeleton } from '../../components/ui/SkeletonLoader'
import RefreshButton from '../../components/ui/RefreshButton'
import { confirmDelete } from '../../lib/deleteRecord'
import { NewContractDialog } from '../pipeline/PipelineDialogs'
import { useContracts } from '../../hooks/useContracts'
import { useSales } from '../../hooks/useSales'
import Money from '../../components/ui/Money'

const Contracts = ({ role }: { role?: string }) => {
  const [status, setStatus] = useState('All Statuses');
  const [pickStatus, setPickStatus] = useState('All Pickup Statuses');
  const [search, setSearch] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [revision, setRevision] = useState(0);
  const [viewRow, setViewRow] = useState<any>(null);
  const contracts = useContracts(status, pickStatus, search, revision);
  // Re-fetch sales when clicking New Contract
  const sales = useSales(revision);
  const overdueContracts = contracts.filter(c => c.pickStatus === 'Overdue');
  // Operations progresses contracts but does not void them -- the backend enforces
  // the same split, this just keeps the button out of a role that would only 403.
  const canDelete = role === 'admin' || role === 'sales_manager';

  // Deleting releases the units this contract had reserved back into sellable
  // stock. A picked-up contract is refused server-side; hide the button for the
  // states that cannot be deleted rather than offering an error.
  const handleDelete = (c: any) => confirmDelete({
    what: 'Contract',
    name: c.ref,
    endpoint: `/contracts/${c.id}`,
    cacheKey: 'contracts',
    detail: c.qty ? `Its ${c.qty} reserved unit${c.qty === 1 ? '' : 's'} will be released back into stock.` : undefined,
    onDeleted: () => setRevision(r => r + 1),
  });
  const contractTransitions = (contract: any) => {
    if (contract.status === 'Pending Signature') return ['Active', 'Cancelled'];
    if (contract.status === 'Active') return contract.storedPickStatus === 'Picked Up' ? ['Completed'] : ['Cancelled'];
    return [];
  };
  const updateContractStatus = async (id: string, nextStatus: string) => {
    try {
      await api.patch(`/contracts/${id}`, { status: nextStatus });
      toast(`Contract marked ${nextStatus}`, 'success');
      setRevision(value => value + 1);
    } catch (error: any) {
      toast(error.response?.data?.error?.message ?? 'Contract status could not be updated', 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Contracts</h1>
          <div className="page-desc">Contracts raised against won sales, with their reserved stock and pickup date.</div>
        </div>
        <div className="page-actions">
          <RefreshButton cacheKey="contracts" label="Contracts" onRefresh={() => setRevision(r => r + 1)} />
          <Btn variant="primary" sm onClick={() => setShowNew(true)}><Ic n={I.plus} size={13} /> New contract</Btn>
          {showNew && <NewContractDialog sales={sales} onClose={() => setShowNew(false)} onSaved={() => { setShowNew(false); setRevision(r => r + 1); }} />}
        </div>
      </div>

      {overdueContracts.length > 0 && (
        <div role="alert" className="notice bad">
          {overdueContracts.length === 1
            ? <><b>1 pickup is overdue:</b> {overdueContracts[0].co}, {overdueContracts[0].ref}</>
            : <><b>{overdueContracts.length} pickups are overdue.</b> Filter by pickup status to see them.</>}
        </div>
      )}

      <div className="toolbar">
        <div className="search-field"><Ic n={I.search} size={13} /><input placeholder="Search contracts…" aria-label="Search contracts" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <select className="sel" aria-label="Contract status" value={status} onChange={e => setStatus(e.target.value)}><option value="All Statuses">All statuses</option><option>Pending Signature</option><option>Active</option><option>Completed</option><option>Cancelled</option></select>
        <select className="sel" aria-label="Pickup status" value={pickStatus} onChange={e => setPickStatus(e.target.value)}><option value="All Pickup Statuses">All pickup statuses</option><option>Pending</option><option>Scheduled</option><option>Confirmed</option><option>Picked Up</option><option>Overdue</option></select>
      </div>
      <div className="table-wrap">
        <table className="crm list">
          <thead><tr>
            <th>Contract</th><th>Company</th><th>Container</th><th className="r">Qty</th>
            <th className="r">Value</th><th>Pickup date</th><th>Pickup status</th>
            <th>Status</th><th>PIC</th><th>Source sale</th><th className="col-actions"><span className="sr-only">Actions</span></th>
          </tr></thead>
          {(contracts.loading && contracts.length === 0) || contracts.stale ? (
            <TableSkeleton rows={8} cols={11} asTable={true} />
          ) : (
            <tbody>
              {contracts.length === 0 && (
                <EmptyTableState
                  colSpan={11}
                  icon={I.contract}
                  title="No contracts found"
                  subtitle={search || status !== 'All Statuses' || pickStatus !== 'All Pickup Statuses'
                    ? 'No contracts match your filters. Try clearing the search or dropdowns.'
                    : 'Contracts are raised against Won sales. Create one to get started.'}
                  actionLabel="New contract"
                  onAction={() => setShowNew(true)}
                />
              )}
            {contracts.map(c => (
              <tr key={c.id}>
                <td><span className="ref-id">{c.ref}</span></td>
                <td>
                  <div className="cell-main" title={c.co}>{c.co}</div>
                  <div className="cell-sub">{c.contact}</div>
                </td>
                <td>{c.category} · {c.size}</td>
                <td className="r">{c.qty}</td>
                <td className="r revenue-cell"><Money value={c.value} /></td>
                <td>{c.pickup}</td>
                <td><Badge status={c.pickStatus as BadgeStatus} /></td>
                <td><Badge status={c.status as BadgeStatus} /></td>
                <td><ChipPIC label={c.pic} /></td>
                <td><span className="ref-id" style={{ color: 'var(--t3)' }}>{c.sale || '—'}</span></td>
                <td className="col-actions">
                  <div className="row-actions">
                    <Btn variant="ghost" sm onClick={() => setViewRow(c)}>View</Btn>
                    {contractTransitions(c).length > 0 && <select className="sel" value="" aria-label={`Update ${c.ref} status`} onChange={e => { if (e.target.value) updateContractStatus(c.id, e.target.value) }} style={{ minWidth: 128 }}><option value="">Change status…</option>{contractTransitions(c).map(next => <option key={next}>{next}</option>)}</select>}
                    {canDelete && c.storedPickStatus !== 'Picked Up' && c.status !== 'Completed' && (
                      <Btn variant="ghost" sm className="icon-danger" onClick={() => handleDelete(c)} title="Permanently delete this contract and release its stock" ariaLabel={`Delete contract ${c.ref}`}>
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
          title={`Contract ${viewRow.ref}`}
          onClose={() => setViewRow(null)}
          fields={[
            { label: 'Company', value: viewRow.co },
            { label: 'Contact', value: viewRow.contact },
            { label: 'Status', value: <Badge status={viewRow.status as BadgeStatus} /> },
            { label: 'Pickup status', value: <Badge status={viewRow.pickStatus as BadgeStatus} /> },
            { label: 'Container', value: `${viewRow.category} · ${viewRow.size}` },
            { label: 'Quantity', value: viewRow.qty },
            { label: 'Reserved inventory', value: viewRow.inventory },
            { label: 'Value', value: <Money value={viewRow.value} /> },
            { label: 'Pickup date', value: viewRow.pickup },
            { label: 'PIC', value: viewRow.pic },
            { label: 'Source sale', value: viewRow.sale },
          ]}
        />
      )}
    </div>
  )
}


export default Contracts
