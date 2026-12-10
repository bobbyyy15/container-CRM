import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { api } from '../../lib/api';
import { toast } from '../../lib/notify';
import { Ic, I } from '../../components/ui/icons';

export type TransferUser = {
  id: string;
  email: string;
  username: string | null;
  full_name: string | null;
  role: 'admin' | 'sales_manager' | 'procurement' | 'operations';
  status: 'active' | 'inactive';
  pics?: { id: string; name: string; status?: string }[];
};

type Mode = 'merge' | 'relink';

const COUNT_LABELS: [string, string][] = [
  ['prospect_clients', 'prospects'],
  ['warm_leads', 'warm leads'],
  ['inquiries', 'inquiries'],
  ['quotations', 'quotations'],
  ['sales', 'sales'],
  ['customer_accounts', 'customer accounts'],
  ['companies', 'client companies'],
];

export const activePicOf = (u: TransferUser) => u.pics?.find(p => (p.status ?? 'active') === 'active') ?? null;
export const displayName = (u: TransferUser) => u.full_name || u.username || u.email;

const optionStyle = (selected: boolean, disabled: boolean): CSSProperties => ({
  display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 8,
  border: `1px solid ${selected ? 'var(--brand)' : 'var(--border-s)'}`,
  background: selected ? 'var(--s2)' : 'transparent',
  cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.55 : 1,
});

export const TransferPicDialog = ({ source, users, onClose, onDone }: {
  source: TransferUser;
  users: TransferUser[];
  onClose: () => void;
  onDone: () => void;
}) => {
  const sourcePic = activePicOf(source)!;
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [targetId, setTargetId] = useState('');
  const [mode, setMode] = useState<Mode>('merge');
  const [submitting, setSubmitting] = useState(false);
  // Merge only: people the target already has in their own Prospects / Warm Leads.
  const [dups, setDups] = useState<{ prospects: number; warm_leads: number } | null>(null);
  const [keepDuplicates, setKeepDuplicates] = useState(false);

  useEffect(() => {
    api.get(`/admin/pics/${sourcePic.id}/summary`)
      .then(res => setCounts(res.data.data.counts))
      .catch(() => setCounts(null));
  }, [sourcePic.id]);

  // Only active sales managers and admins can own pipeline records.
  const targets = useMemo(
    () => users.filter(u => u.id !== source.id && u.status === 'active' && (u.role === 'sales_manager' || u.role === 'admin')),
    [users, source.id],
  );
  const target = targets.find(u => u.id === targetId) ?? null;
  const targetPic = target ? activePicOf(target) : null;

  // Without a PIC of their own, the target can only receive this one.
  useEffect(() => {
    if (target && !targetPic) setMode('relink');
  }, [target, targetPic]);

  useEffect(() => {
    setDups(null);
    setKeepDuplicates(false);
    if (!target || !targetPic) return;
    let cancelled = false;
    api.get(`/admin/pics/${sourcePic.id}/duplicates`, { params: { target: target.id } })
      .then(res => { if (!cancelled) setDups(res.data.data); })
      .catch(() => { if (!cancelled) setDups(null); });
    return () => { cancelled = true; };
  }, [sourcePic.id, target?.id, targetPic?.id]);
  const dupTotal = dups ? dups.prospects + dups.warm_leads : 0;
  const dupSummary = dups
    ? [dups.prospects && `${dups.prospects} prospect${dups.prospects === 1 ? '' : 's'}`,
       dups.warm_leads && `${dups.warm_leads} warm lead${dups.warm_leads === 1 ? '' : 's'}`].filter(Boolean).join(' and ')
    : '';

  const total = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : null;
  const summary = counts
    ? COUNT_LABELS.filter(([k]) => counts[k] > 0).map(([k, label]) => `${counts[k].toLocaleString()} ${label}`).join(', ')
    : '';

  const submit = async () => {
    if (!target) return;
    setSubmitting(true);
    try {
      await api.post(`/admin/pics/${sourcePic.id}/transfer`, { targetProfileId: target.id, mode, keepDuplicates });
      toast(mode === 'merge'
        ? `Moved ${sourcePic.name}'s records to ${targetPic?.name ?? displayName(target)}.`
        : `${sourcePic.name} now belongs to ${displayName(target)}.`, 'success');
      onDone();
    } catch (err: any) {
      toast(`Transfer failed: ${err.response?.data?.error?.message ?? err.message}`, 'error');
      setSubmitting(false);
    }
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Transfer PIC" onClick={submitting ? undefined : onClose}>
      <div className="modal" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Transfer {sourcePic.name}</h2>
          <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Close" onClick={onClose} disabled={submitting}>
            <Ic n={I.x} size={14} />
          </button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p style={{ fontSize: 13.5, color: 'var(--t2)', lineHeight: 1.5, margin: 0 }}>
            {total === null
              ? 'Counting records…'
              : total === 0
                ? `${sourcePic.name} owns no pipeline records yet.`
                : `${sourcePic.name} owns ${summary}.`}
            {' '}Use this when {displayName(source)} leaves or hands over their clients.
          </p>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 500, color: 'var(--t1)' }}>
            Transfer to
            <select className="inp" value={targetId} onChange={e => setTargetId(e.target.value)} disabled={submitting}>
              <option value="">Select a sales manager or admin…</option>
              {targets.map(u => {
                const pic = activePicOf(u);
                return <option key={u.id} value={u.id}>{displayName(u)}{pic ? ` (PIC: ${pic.name})` : ' (no PIC)'}</option>;
              })}
            </select>
          </label>

          {target && (
            <div role="radiogroup" aria-label="Transfer mode" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label style={optionStyle(mode === 'merge', !targetPic)}>
                <input type="radio" name="transfer-mode" checked={mode === 'merge'} disabled={!targetPic || submitting} onChange={() => setMode('merge')} style={{ marginTop: 3 }} />
                <span>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--t1)' }}>Move the records into {targetPic ? targetPic.name : 'their PIC'}</span>
                  <span style={{ display: 'block', fontSize: 12.5, color: 'var(--t3)', lineHeight: 1.45 }}>
                    {targetPic
                      ? `Every record joins ${displayName(target)}'s existing book. ${sourcePic.name} is marked inactive; its activity history stays.`
                      : `${displayName(target)} has no PIC to merge into.`}
                  </span>
                </span>
              </label>
              {mode === 'merge' && dupTotal > 0 && (
                <div role="radiogroup" aria-label="Duplicates" style={{ display: 'flex', flexDirection: 'column', gap: 6, margin: '2px 0 4px 26px', padding: '10px 12px', borderRadius: 8, background: 'var(--s2)' }}>
                  <span style={{ fontSize: 12.5, color: 'var(--t1)', lineHeight: 1.45 }}>
                    {dupSummary} {dupTotal === 1 ? 'is' : 'are'} already in {targetPic!.name}'s list (same company and contact).
                  </span>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5, color: 'var(--t2)', cursor: 'pointer' }}>
                    <input type="radio" name="transfer-dups" checked={!keepDuplicates} disabled={submitting} onChange={() => setKeepDuplicates(false)} />
                    Keep one of each: {targetPic!.name}'s row stays, the copy is retired
                  </label>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5, color: 'var(--t2)', cursor: 'pointer' }}>
                    <input type="radio" name="transfer-dups" checked={keepDuplicates} disabled={submitting} onChange={() => setKeepDuplicates(true)} />
                    Keep both
                  </label>
                </div>
              )}
              <label style={optionStyle(mode === 'relink', false)}>
                <input type="radio" name="transfer-mode" checked={mode === 'relink'} disabled={submitting} onChange={() => setMode('relink')} style={{ marginTop: 3 }} />
                <span>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--t1)' }}>Give {sourcePic.name} to {displayName(target)}</span>
                  <span style={{ display: 'block', fontSize: 12.5, color: 'var(--t3)', lineHeight: 1.45 }}>
                    The PIC keeps its name, records, history and notifications, and {displayName(target)} works it from now on.
                    {targetPic ? ` Their current PIC (${targetPic.name}) is retired; this only works while it owns no records.` : ''}
                  </span>
                </span>
              </label>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>Cancel</button>
          <button className="btn btn-primary" onClick={submit} disabled={!target || submitting}>
            {submitting ? 'Transferring…' : 'Transfer'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default TransferPicDialog;
