import React, { useState, useEffect } from 'react'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import type { Screen, BadgeStatus } from '../../app/types'
import { useContracts } from '../../hooks/useContracts'
import EmptyTableState from '../../components/ui/EmptyTableState'
import { TableSkeleton } from '../../components/ui/SkeletonLoader'
import RefreshButton from '../../components/ui/RefreshButton'
import { confirmDelete } from '../../lib/deleteRecord'

const Pickups = ({ role }: { role?: string }) => {
  const [pickStatus, setPickStatus] = useState('All Pickup Statuses');
  const [search, setSearch] = useState('');
  const [revision, setRevision] = useState(0);
  const [pickupDates, setPickupDates] = useState<Record<string, string>>({});
  const contracts = useContracts('All Statuses', pickStatus, search, revision);

  const canDelete = role === 'admin' || role === 'sales_manager';

  // A pickup row is a contract -- there is no separate pickup record -- so this
  // deletes the contract and releases its reserved stock, same as the Customer
  // Contracts screen. Worth spelling out, since the row is not labelled that way.
  const handleDelete = (c: any) => confirmDelete({
    what: 'Contract',
    name: c.ref,
    endpoint: `/contracts/${c.id}`,
    cacheKey: 'contracts',
    detail: `This pickup is contract ${c.ref}; deleting it removes the contract and releases its ${c.qty} reserved unit${c.qty === 1 ? '' : 's'} back into stock.`,
    onDeleted: () => setRevision(r => r + 1),
  });

  const handleUpdateStatus = async (contract: any, newStatus: string) => {
    try {
      const date = pickupDates[contract.id] ?? contract.pickupDateRaw;
      await api.patch(`/contracts/${contract.id}`, {
        pickup_status: newStatus,
        ...(date ? { pickup_date: new Date(`${date}T12:00:00`).toISOString() } : {}),
      });
      setRevision(r => r + 1);
      toast(`Pickup marked ${newStatus}`, 'success');
    } catch (err) {
      console.error(err);
      toast('Failed to update status', 'error');
    }
  };

  const pickupTransitions: Record<string, string[]> = {
    Pending: ['Scheduled'],
    Scheduled: ['Pending', 'Confirmed'],
    Confirmed: ['Scheduled', 'Picked Up'],
  };
  const savePickupDate = async (contract: any) => {
    const date = pickupDates[contract.id];
    if (!date) return;
    try {
      await api.patch(`/contracts/${contract.id}`, { pickup_date: new Date(`${date}T12:00:00`).toISOString() });
      toast('Pickup date saved', 'success');
      setRevision(value => value + 1);
    } catch (error: any) {
      toast(error.response?.data?.error?.message ?? 'Pickup date could not be saved', 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Pickups</h1>
          <div className="page-desc">Set pickup dates and move each pickup to its next step as the container leaves the yard.</div>
        </div>
        <div className="page-actions">
          <RefreshButton cacheKey="contracts" label="Pickups" onRefresh={() => setRevision(r => r + 1)} />
        </div>
      </div>
      
      <div className="toolbar">
        <div className="search-field"><Ic n={I.search} size={13} /><input placeholder="Search pickups…" aria-label="Search pickups" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <select className="sel" aria-label="Pickup status" value={pickStatus} onChange={e => setPickStatus(e.target.value)}>
          <option value="All Pickup Statuses">All pickup statuses</option>
          <option>Pending</option>
          <option>Scheduled</option>
          <option>Confirmed</option>
          <option>Picked Up</option>
          <option>Overdue</option>
        </select>
        <div className="toolbar-right">
          <span className="count-label">{contracts.length.toLocaleString()} pickups</span>
        </div>
      </div>

      <div className="table-wrap">
        <table className="crm list">
          <thead><tr>
            <th>Contract</th><th>Company</th><th>Container</th><th className="r">Qty</th>
            <th>Pickup date</th><th>Status</th><th>PIC</th><th className="col-actions">Next step</th>
          </tr></thead>
          {(contracts.loading && contracts.length === 0) || contracts.stale ? (
            <TableSkeleton rows={8} cols={8} asTable={true} />
          ) : (
            <tbody>
              {contracts.length === 0 && (
                <EmptyTableState
                  colSpan={8}
                  icon={I.pickup}
                  title="No pickups found"
                  subtitle={search || pickStatus !== 'All Pickup Statuses'
                    ? 'No pickups match your filters. Try clearing the search or dropdown.'
                    : 'Pickups appear here once contracts are raised against Won sales.'}
                />
              )}
            {contracts.map(c => (
              <tr key={c.id}>
                <td><span className="ref-id">{c.ref}</span></td>
                <td>
                  <div className="cell-main" title={c.co}>{c.co}</div>
                  <div className="cell-sub">{c.contact}</div>
                </td>
                <td>
                  <div className="cell-main">{c.size}</div>
                  <div className="cell-sub">{c.category}</div>
                </td>
                <td className="r">{c.qty}</td>
                <td><div style={{ display: 'flex', alignItems: 'center', gap: 4 }}><input type="date" className="inp" aria-label={`Pickup date for ${c.ref}`} value={pickupDates[c.id] ?? c.pickupDateRaw} onChange={e => setPickupDates(values => ({ ...values, [c.id]: e.target.value }))} disabled={c.storedPickStatus === 'Picked Up'} style={{ minWidth: 140, height: 30, padding: '0 8px', fontSize: 13 }} />{pickupDates[c.id] && pickupDates[c.id] !== c.pickupDateRaw && <Btn variant="ghost" sm onClick={() => savePickupDate(c)}>Save</Btn>}</div></td>
                <td>
                  <span className={`status ${c.pickStatus === 'Picked Up' ? 'ok' : c.pickStatus === 'Overdue' ? 'bad' : c.pickStatus === 'Confirmed' ? 'info' : 'warn'}`}>
                    {c.pickStatus}
                  </span>
                </td>
                <td><span className="pic">{c.pic || '—'}</span></td>
                <td className="col-actions">
                  <div className="row-actions">
                  <select 
                    className="sel" 
                    value=""
                    aria-label={`Update ${c.ref} pickup status`}
                    onChange={e => { if (e.target.value) handleUpdateStatus(c, e.target.value) }}
                    disabled={(pickupTransitions[c.storedPickStatus] || []).length === 0}
                    style={{ minWidth: 128 }}
                  >
                    <option value="">Next step…</option>
                    {(pickupTransitions[c.storedPickStatus] || []).map(next => <option key={next} value={next}>{next}</option>)}
                  </select>
                  {canDelete && c.storedPickStatus !== 'Picked Up' && c.status !== 'Completed' && (
                    <Btn variant="ghost" sm className="icon-danger" onClick={() => handleDelete(c)} title="Permanently delete the underlying contract" ariaLabel={`Delete contract ${c.ref}`}>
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
    </div>
  );
};

export default Pickups
