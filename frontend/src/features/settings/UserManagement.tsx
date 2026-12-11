import { useState, useEffect, useCallback, useRef, type KeyboardEvent } from 'react';
import { api } from '../../lib/api';
import { toast, askReason, askConfirm } from '../../lib/notify';
import RefreshButton from '../../components/ui/RefreshButton';
import { TableSkeleton } from '../../components/ui/SkeletonLoader';
import TransferPicDialog, { activePicOf } from './TransferPicDialog';
import PicAccessDialog, { grantSummary, type PicGrantRow } from './PicAccessDialog';
import InviteUserDialog, { InviteLinkPanel, copyText } from './InviteUserDialog';
import { Ic, I } from '../../components/ui/icons';
import Avatar from '../../components/ui/Avatar';

type Profile = {
  id: string;
  email: string;
  username: string | null;
  full_name: string | null;
  /** Migration 085; missing on databases that haven't applied it. */
  avatar_path?: string | null;
  role: 'admin' | 'sales_manager' | 'procurement' | 'operations';
  status: 'active' | 'inactive';
  created_at: string;
  /** Set while they have been invited but never signed in. */
  invited_at?: string | null;
  pics?: { id: string; name: string; status?: string }[];
};

const ROLES: Profile['role'][] = ['admin', 'sales_manager', 'procurement', 'operations'];
const STATUSES: Profile['status'][] = ['active', 'inactive'];
const ROLE_LABEL: Record<Profile['role'], string> = { admin: 'Admin', sales_manager: 'Sales manager', procurement: 'Procurement', operations: 'Operations' };
const STATUS_LABEL: Record<Profile['status'], string> = { active: 'Active', inactive: 'Inactive' };

type MenuAction = { label: string; icon: string; run: () => void; danger?: boolean };

/** The "⋯" menu on an invited row. The table scrolls inside its own box, so the
 *  menu is fixed to the viewport (placed from the button) rather than clipped by it. */
const RowMenu = ({ label, actions, disabled }: { label: string; actions: MenuAction[]; disabled?: boolean }) => {
  const [pos, setPos] = useState<{ top: number; right: number; up: boolean } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const open = pos !== null;

  const close = useCallback((refocus = true) => {
    setPos(null);
    if (refocus) btnRef.current?.focus();
  }, []);

  const toggle = () => {
    if (open) return close();
    const r = btnRef.current!.getBoundingClientRect();
    const up = window.innerHeight - r.bottom < 150;
    setPos({ top: up ? r.top - 4 : r.bottom + 4, right: window.innerWidth - r.right, up });
  };

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const dismiss = () => close(false);
    // Any scroll would leave the fixed menu floating away from its row.
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [open, close]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') close(false);
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); items[0]?.focus(); }
    else if (e.key === 'End') { e.preventDefault(); items[items.length - 1]?.focus(); }
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="btn btn-ghost btn-xs row-menu-btn"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
        disabled={disabled}
      >
        <Ic n={I.more} size={15} />
      </button>
      {pos && (
        <>
          <div className="row-menu-backdrop" onClick={() => close(false)} />
          <div
            ref={menuRef}
            className={`menu row-menu${pos.up ? ' up' : ''}`}
            role="menu"
            aria-label={label}
            style={{ top: pos.top, right: pos.right }}
            onKeyDown={onKeyDown}
          >
            {actions.map(a => (
              <button
                key={a.label}
                type="button"
                role="menuitem"
                className={`menu-row${a.danger ? ' danger' : ''}`}
                onClick={() => { close(false); a.run(); }}
              >
                <Ic n={a.icon} size={14} /> {a.label}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
};

export const UserManagement = () => {
  const [users, setUsers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [transferFrom, setTransferFrom] = useState<Profile | null>(null);
  const [grants, setGrants] = useState<PicGrantRow[]>([]);
  const [accessFor, setAccessFor] = useState<Profile | null>(null);
  const [inviting, setInviting] = useState(false);
  const [linkFor, setLinkFor] = useState<{ email: string; link: string } | null>(null);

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

  // Usernames are a sign-in shortcut; the server checks the rules and that it's free.
  const changeUsername = async (u: Profile) => {
    const { confirmed, reason } = await askReason({
      title: u.username ? 'Change username' : 'Set a username',
      message: `${u.full_name || u.email} can type this instead of their email when signing in. 3 to 32 characters: letters, numbers, dots, dashes or underscores.`,
      confirmLabel: 'Save username',
      defaultValue: u.username ?? '',
      singleLine: true,
      placeholder: 'e.g. carl.gaa',
    });
    const next = reason?.trim().toLowerCase();
    if (!confirmed || !next || next === u.username) return;
    setSavingId(u.id);
    try {
      const res = await api.put(`/admin/users/${u.id}/username`, { username: next });
      setUsers(list => list.map(x => (x.id === u.id ? { ...x, username: res.data.data.username } : x)));
      toast(`Username set to ${res.data.data.username}.`, 'success');
    } catch (err: any) {
      toast(err.response?.data?.error?.message ?? err.message, 'error');
    } finally {
      setSavingId(null);
    }
  };

  const resendInvite = async (u: Profile) => {
    setSavingId(u.id);
    try {
      await api.post(`/admin/invites/${u.id}/resend`);
      toast(`Invite sent again to ${u.email}.`, 'success');
    } catch (err: any) {
      toast(err.response?.data?.error?.message ?? err.message, 'error');
    } finally {
      setSavingId(null);
    }
  };

  const copyInviteLink = async (u: Profile) => {
    const { confirmed } = await askConfirm({
      title: `Make a new invite link for ${u.email}?`,
      message: 'Use this when the invite email did not arrive or the link expired. The link in any email they already got stops working.',
      confirmLabel: 'Make link',
    });
    if (!confirmed) return;
    setSavingId(u.id);
    try {
      const res = await api.post(`/admin/invites/${u.id}/link`);
      const link = res.data.data.link as string;
      if (await copyText(link)) toast(`Invite link copied. Send it to ${u.email} yourself.`, 'success');
      else setLinkFor({ email: u.email, link });
    } catch (err: any) {
      toast(err.response?.data?.error?.message ?? err.message, 'error');
    } finally {
      setSavingId(null);
    }
  };

  const cancelInvite = async (u: Profile) => {
    const { confirmed } = await askConfirm({
      title: `Cancel the invite for ${u.email}?`,
      message: 'Their account and their empty PIC are deleted, and the invite link stops working. You can invite them again later.',
      confirmLabel: 'Cancel invite',
      cancelLabel: 'Keep invite',
      danger: true,
    });
    if (!confirmed) return;
    setSavingId(u.id);
    try {
      await api.delete(`/admin/invites/${u.id}`);
      toast(`Invite for ${u.email} cancelled.`, 'success');
      setUsers(prev => prev.filter(x => x.id !== u.id));
    } catch (err: any) {
      toast(err.response?.data?.error?.message ?? err.message, 'error');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Users</h1>
          <div className="page-desc">Invite people, and set roles and account status for everyone in the CRM. A user needs a PIC identity to own pipeline records. Use Transfer when someone leaves, so their clients go to another sales manager. Use Other PICs to let a sales manager cover someone else's prospects and warm leads.</div>
        </div>
        <div className="page-actions">
          <RefreshButton label="Users" onRefresh={() => Promise.all([load(), loadGrants()])} />
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setInviting(true)}>
            <Ic n={I.plus} size={13} /> Invite user
          </button>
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
                      <div className="user-cell">
                        <Avatar path={u.avatar_path} name={u.full_name || u.username} fallback={u.email} size={30} />
                        <div style={{ minWidth: 0 }}>
                          <div className="cell-main">{name}{isSelf && <span className="muted" style={{ fontWeight: 400 }}> (you)</span>}</div>
                          <div className="cell-sub">
                            <button
                              type="button" className="uname-btn" disabled={isSaving}
                              onClick={() => changeUsername(u)}
                              aria-label={u.username ? `Change username for ${name} (now ${u.username})` : `Set a username for ${name}`}
                            >
                              {u.username ? `@${u.username}` : 'Add username'}
                              <Ic n={I.edit} size={11} />
                            </button>
                            <span aria-hidden="true"> · </span>{u.email}
                          </div>
                        </div>
                      </div>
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
                      {u.invited_at ? (
                        <span className="invite-cell">
                          <span className="status warn">Invited</span>
                          <RowMenu
                            label={`Invite options for ${name}`}
                            disabled={isSaving}
                            actions={[
                              { label: 'Resend email', icon: I.mail, run: () => resendInvite(u) },
                              { label: 'Copy invite link', icon: I.link, run: () => copyInviteLink(u) },
                              { label: 'Cancel invite', icon: I.x, run: () => cancelInvite(u), danger: true },
                            ]}
                          />
                        </span>
                      ) : (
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
                      )}
                    </td>
                    <td className="muted">{u.invited_at ? `Invited ${new Date(u.invited_at).toLocaleDateString()}` : new Date(u.created_at).toLocaleDateString()}</td>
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

      {inviting && <InviteUserDialog onClose={() => setInviting(false)} onInvited={load} />}

      {linkFor && (
        <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="invite-link-title" onClick={() => setLinkFor(null)}>
          <div className="modal" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title" id="invite-link-title">Invite link</h2>
              <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Close" onClick={() => setLinkFor(null)}><Ic n={I.x} size={14} /></button>
            </div>
            <div className="modal-body">
              <InviteLinkPanel email={linkFor.email} link={linkFor.link} reason="A new invite link is ready." />
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setLinkFor(null)}>Done</button>
            </div>
          </div>
        </div>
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

