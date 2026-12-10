import { useMemo, useState } from 'react';
import { api } from '../../lib/api';
import { toast, askConfirm } from '../../lib/notify';
import { Ic, I } from '../../components/ui/icons';

/** A row of pic_access_grants as GET /admin/pic-grants returns it. */
export type PicGrantRow = {
  id: string;
  grantee_profile_id: string;
  pic_id: string;
  can_edit: boolean;
  expires_at: string | null;
  created_at: string;
  pics: { name: string; status: string } | null;
};

const isLive = (g: PicGrantRow) =>
  g.pics?.status === 'active' && (!g.expires_at || new Date(g.expires_at).getTime() > Date.now());

/** Short label for the Users table: "Ken (can edit), Bob (view only)". */
export const grantSummary = (grants: PicGrantRow[]) =>
  grants.filter(isLive).map(g => `${g.pics?.name ?? 'PIC'} (${g.can_edit ? 'can edit' : 'view only'})`).join(', ');

const endOfDay = (date: string) => new Date(`${date}T23:59:59.999`).toISOString();
const dateInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const today = () => dateInput(new Date().toISOString());

export const PicAccessDialog = ({ user, ownPicId, grants, pics, onClose, onChanged }: {
  user: { id: string; name: string };
  ownPicId: string | null;
  grants: PicGrantRow[];
  pics: { id: string; name: string }[];
  onClose: () => void;
  onChanged: () => void;
}) => {
  const [picId, setPicId] = useState('');
  const [canEdit, setCanEdit] = useState(false);
  const [until, setUntil] = useState('');
  const [busy, setBusy] = useState(false);

  const mine = grants.filter(g => g.grantee_profile_id === user.id);
  const available = useMemo(
    () => pics.filter(p => p.id !== ownPicId && !mine.some(g => g.pic_id === p.id)),
    [pics, ownPicId, mine],
  );

  const save = async (body: { picId: string; canEdit: boolean; expiresAt: string | null }, done: string) => {
    setBusy(true);
    try {
      await api.post('/admin/pic-grants', { granteeProfileId: user.id, ...body });
      toast(done, 'success');
      onChanged();
      return true;
    } catch (err: any) {
      toast(err.response?.data?.error?.message ?? err.message, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    const pic = pics.find(p => p.id === picId);
    if (!pic) return;
    const ok = await save(
      { picId, canEdit, expiresAt: until ? endOfDay(until) : null },
      `${user.name} can now ${canEdit ? 'work' : 'view'} ${pic.name}'s prospects and warm leads.`,
    );
    if (ok) { setPicId(''); setCanEdit(false); setUntil(''); }
  };

  const remove = async (g: PicGrantRow) => {
    const { confirmed } = await askConfirm({
      title: `Remove ${user.name}'s access to ${g.pics?.name ?? 'this PIC'}?`,
      message: 'They stop seeing those records straight away. Nothing they already changed is undone.',
      confirmLabel: 'Remove access',
      danger: true,
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      await api.delete(`/admin/pic-grants/${g.id}`);
      toast('Access removed.', 'success');
      onChanged();
    } catch (err: any) {
      toast(err.response?.data?.error?.message ?? err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={`Access for ${user.name}`} onClick={busy ? undefined : onClose}>
      <div className="modal" style={{ width: 540 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Access for {user.name}</h2>
          <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Close" onClick={onClose} disabled={busy}>
            <Ic n={I.x} size={14} />
          </button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <p style={{ fontSize: 13.5, color: 'var(--t2)', lineHeight: 1.5, margin: 0 }}>
            Let {user.name} open another PIC's prospects and warm leads, for example to cover while someone is away.
            They keep their own PIC, so anything they add and every sale they close still counts as theirs.
            Deleting records and handing them to someone else stay with the owner.
          </p>

          {mine.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {mine.map(g => {
                const live = isLive(g);
                const name = g.pics?.name ?? 'Unknown PIC';
                return (
                  <div key={g.id} style={{
                    display: 'grid', gridTemplateColumns: '1fr auto auto auto', gap: 8, alignItems: 'center',
                    padding: '8px 10px', border: '1px solid var(--border-s)', borderRadius: 8,
                  }}>
                    <div style={{ minWidth: 0 }}>
                      <div className="cell-main">{name}</div>
                      <div className="cell-sub">
                        {g.pics?.status !== 'active' ? 'PIC no longer active'
                          : !live ? `Ended ${new Date(g.expires_at!).toLocaleDateString()}`
                          : g.expires_at ? `Until ${new Date(g.expires_at).toLocaleDateString()}` : 'No end date'}
                      </div>
                    </div>
                    <select
                      className="sel" style={{ height: 30 }} aria-label={`Access level for ${name}`}
                      value={g.can_edit ? 'edit' : 'view'} disabled={busy}
                      onChange={e => save({ picId: g.pic_id, canEdit: e.target.value === 'edit', expiresAt: g.expires_at && live ? g.expires_at : null },
                        `${user.name} ${e.target.value === 'edit' ? 'can now edit' : 'now has view-only access to'} ${name}'s records.`)}
                    >
                      <option value="view">View only</option>
                      <option value="edit">Can edit</option>
                    </select>
                    <input
                      type="date" className="inp" style={{ height: 30, width: 140 }} aria-label={`End date for ${name}`}
                      min={today()} value={live ? dateInput(g.expires_at) : ''} disabled={busy}
                      onChange={e => save({ picId: g.pic_id, canEdit: g.can_edit, expiresAt: e.target.value ? endOfDay(e.target.value) : null },
                        e.target.value ? `Access to ${name} now ends ${new Date(endOfDay(e.target.value)).toLocaleDateString()}.` : `Access to ${name} no longer ends.`)}
                    />
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(g)} disabled={busy}>Remove</button>
                  </div>
                );
              })}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="chart-title" style={{ fontSize: 13 }}>Give access to</div>
            {available.length === 0 ? (
              <div className="muted" style={{ fontSize: 13 }}>There are no other active PICs to add.</div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 8, alignItems: 'center' }}>
                <select className="sel" style={{ height: 32 }} aria-label="PIC" value={picId} onChange={e => setPicId(e.target.value)} disabled={busy}>
                  <option value="">Choose a PIC…</option>
                  {available.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <select className="sel" style={{ height: 32 }} aria-label="Access level" value={canEdit ? 'edit' : 'view'} onChange={e => setCanEdit(e.target.value === 'edit')} disabled={busy}>
                  <option value="view">View only</option>
                  <option value="edit">Can edit</option>
                </select>
                <input
                  type="date" className="inp" style={{ height: 32, width: 140 }} aria-label="End date (optional)" title="Optional: access ends after this day"
                  min={today()} value={until} onChange={e => setUntil(e.target.value)} disabled={busy}
                />
              </div>
            )}
            <div className="muted" style={{ fontSize: 12 }}>Leave the date empty to keep access until you remove it.</div>
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} disabled={busy}>Done</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={add} disabled={busy || !picId}>Give access</button>
        </div>
      </div>
    </div>
  );
};

export default PicAccessDialog;
