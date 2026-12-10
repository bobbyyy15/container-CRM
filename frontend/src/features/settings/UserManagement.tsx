import { useState, useEffect, useCallback } from 'react';
import { api } from '../../lib/api';
import { toast, askReason, askConfirm } from '../../lib/notify';
import RefreshButton from '../../components/ui/RefreshButton';
import { TableSkeleton } from '../../components/ui/SkeletonLoader';
import TransferPicDialog, { activePicOf } from './TransferPicDialog';
import PicAccessDialog, { grantSummary, type PicGrantRow } from './PicAccessDialog';

type Profile = {
  id: string;
  email: string;
  username: string | null;
  full_name: string | null;
  role: 'admin' | 'sales_manager' | 'procurement' | 'operations';
  status: 'active' | 'inactive';
  created_at: string;
  pics?: { id: string; name: string; status?: string }[];
};

const ROLES: Profile['role'][] = ['admin', 'sales_manager', 'procurement', 'operations'];
const STATUSES: Profile['status'][] = ['active', 'inactive'];
const ROLE_LABEL: Record<Profile['role'], string> = { admin: 'Admin', sales_manager: 'Sales manager', procurement: 'Procurement', operations: 'Operations' };
const STATUS_LABEL: Record<Profile['status'], string> = { active: 'Active', inactive: 'Inactive' };

export const UserManagement = () => {
  const [users, setUsers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [transferFrom, setTransferFrom] = useState<Profile | null>(null);
  const [grants, setGrants] = useState<PicGrantRow[]>([]);
  const [accessFor, setAccessFor] = useState<Profile | null>(null);

  // Separate from load() so the access dialog can refresh just the grants.
  const loadGrants = useCallback(async () => {
    try {
      const res = await api.get('/admin/pic-grants');
      setGrants(res.data.data ?? []);
    } catch {
      setGrants([]);
    }
  }, []);
  useEffect(() => { loadGrants(); }, [loadGrants]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, meRes] = await Promise.all([
        api.get('/admin/users'),
        api.get('/auth/me'),
      ]);
      setUsers(usersRes.data.data);
      setSelfId(meRes.data.data.id);
    } catch (err: any) {
      toast(`Error loading users: ${err.response?.data?.error?.message ?? err.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const update = async (id: string, payload: { role?: Profile['role']; status?: Profile['status'] }) => {
    const user = users.find(u => u.id === id);
    const who = user?.full_name || user?.username || user?.email || 'this user';
    const { confirmed } = await askConfirm(payload.role
      ? {
          title: `Make ${who} ${ROLE_LABEL[payload.role]}?`,
          message: payload.role === 'admin'
            ? 'Admins can see every record, manage users and change system settings.'
            : `Their access changes to what the ${ROLE_LABEL[payload.role]} role can see the next time they load a page.`,
          confirmLabel: 'Change role',
          danger: payload.role === 'admin',
        }
      : {
          title: payload.status === 'inactive' ? `Deactivate ${who}?` : `Reactivate ${who}?`,
          message: payload.status === 'inactive'
            ? 'They will be signed out and can no longer log in. Their records stay in the CRM.'
            : 'They will be able to log in again with their existing account.',
          confirmLabel: payload.status === 'inactive' ? 'Deactivate' : 'Reactivate',
          danger: payload.status === 'inactive',
        });
    if (!confirmed) return;
    setSavingId(id);
    try {
      const res = await api.patch(`/admin/users/${id}`, payload);
      setUsers(prev => prev.map(u => (u.id === id ? { ...u, ...res.data.data } : u)));
    } catch (err: any) {
      toast(`Error updating user: ${err.response?.data?.error?.message ?? err.message}`, 'error');
    } finally {
      setSavingId(null);
    }
  };

  const assignPic = async (id: string, fullName: string | null) => {
    const { confirmed, reason: picName } = await askReason({
      title: 'Assign PIC identity',
      message: 'Enter the PIC name to create and assign to this user.',
      confirmLabel: 'Assign',
      defaultValue: fullName || '',
    });
    if (!confirmed || !picName) return;
    setSavingId(id);
    try {
      await api.post(`/admin/users/${id}/pic`, { name: picName });
      load(); // Reload to fetch the join properly
    } catch (err: any) {
      toast(`Error assigning PIC: ${err.response?.data?.error?.message ?? err.message}`, 'error');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Users</h1>
          <div className="page-desc">Roles and account status for everyone in the CRM. A user needs a PIC identity to own pipeline records. Use Transfer when someone leaves, so their clients go to another sales manager. Use Other PICs to let a sales manager cover someone else's prospects and warm leads.</div>
        </div>
        <div className="page-actions">
          <RefreshButton label="Users" onRefresh={() => Promise.all([load(), loadGrants()])} />
        </div>
      </div>

      <div className="table-wrap">
        <table className="crm list">
          <thead>
            <tr>
              <th>User</th>
              <th>PIC identity</th>
              <th>Other PICs</th>
              <th>Role</th>
              <th>Status</th>
              <th>Created</th>
            </tr>
          </thead>
          {loading && users.length === 0 ? (
            <TableSkeleton rows={4} cols={6} asTable={true} />
          ) : (
            <tbody>
              {users.map(u => {
                const isSelf = u.id === selfId;
                const isSaving = savingId === u.id;
                const activePic = activePicOf(u);
                const name = u.full_name || u.username || u.email;
                return (
                  <tr key={u.id}>
                    <td>
                      <div className="cell-main">{name}{isSelf && <span className="muted" style={{ fontWeight: 400 }}> (you)</span>}</div>
                      <div className="cell-sub">{u.email}</div>
                    </td>
                    <td>
                      {activePic ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span className="status ok">{activePic.name}</span>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            onClick={() => setTransferFrom(u)}
                            disabled={isSaving}
                            title={`Hand ${activePic.name} and its records to another user`}
                          >
                            Transfer
                          </button>
                        </span>
                      ) : (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => assignPic(u.id, u.full_name)} disabled={isSaving}>
                          Assign PIC
                        </button>
                      )}
                    </td>
                    <td>
                      {u.role === 'admin' ? (
                        <span className="muted">Sees every PIC</span>
                      ) : u.role === 'sales_manager' ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: 260 }}>
                          {(() => {
                            const summary = grantSummary(grants.filter(g => g.grantee_profile_id === u.id));
                            return summary
                              ? <span className="truncate" title={summary} style={{ fontSize: 13 }}>{summary}</span>
                              : <span className="muted">None</span>;
                          })()}
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            onClick={() => setAccessFor(u)}
                            disabled={isSaving}
                            title={`Let ${name} open other PICs' prospects and warm leads`}
                          >
                            Manage
                          </button>
                        </span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      <select
                        className="sel"
                        aria-label={`Role for ${name}`}
                        value={u.role}
                        disabled={isSelf || isSaving}
                        title={isSelf ? 'Use a different admin account to change your own role.' : undefined}
                        onChange={e => update(u.id, { role: e.target.value as Profile['role'] })}
                        style={{ height: 30 }}
                      >
                        {ROLES.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                      </select>
                    </td>
                    <td>
                      <span className="status-select">
                        <span className="status-select-dot" style={{ background: u.status === 'active' ? 'var(--green-dot)' : 'var(--t4)' }} aria-hidden="true" />
                        <select
                          aria-label={`Status for ${name}`}
                          value={u.status}
                          disabled={isSelf || isSaving}
                          title={isSelf ? 'Use a different admin account to change your own status.' : undefined}
                          onChange={e => update(u.id, { status: e.target.value as Profile['status'] })}
                        >
                          {STATUSES.map(st => <option key={st} value={st}>{STATUS_LABEL[st]}</option>)}
                        </select>
                      </span>
                    </td>
                    <td className="muted">{new Date(u.created_at).toLocaleDateString()}</td>
                  </tr>
                );
              })}
            </tbody>
          )}
        </table>
      </div>

      {accessFor && (
        <PicAccessDialog
          user={{ id: accessFor.id, name: accessFor.full_name || accessFor.username || accessFor.email }}
          ownPicId={activePicOf(accessFor)?.id ?? null}
          grants={grants}
          pics={users.flatMap(u => (u.pics ?? []).filter(p => (p.status ?? 'active') === 'active').map(p => ({ id: p.id, name: p.name })))
            .sort((a, b) => a.name.localeCompare(b.name))}
          onClose={() => setAccessFor(null)}
          onChanged={loadGrants}
        />
      )}

      {transferFrom && (
        <TransferPicDialog
          source={transferFrom}
          users={users}
          onClose={() => setTransferFrom(null)}
          onDone={() => { setTransferFrom(null); load(); loadGrants(); }}
        />
      )}
    </div>
  );
};

